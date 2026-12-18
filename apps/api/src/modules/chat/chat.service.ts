import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '../../common/errors';
import { CursorQueryDto, cursorArgs, toPage } from '../../common/pagination';
import type { AuthUser } from '../../common/types';
import { sanitizePlain } from '../../common/utils/text';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../core/notifications.service';
import { RealtimeService } from '../core/realtime.service';
import { StorageService, USER_BRIEF_SELECT } from '../core/storage.service';
import { UploadsService } from '../core/uploads.service';
import { CreateConversationDto, SendMessageDto, UpdateConversationDto } from './chat.dto';

const CONV_INCLUDE = { members: { where: { leftAt: null }, include: { user: { select: USER_BRIEF_SELECT } } } } satisfies Prisma.ConversationInclude;
type ConvRow = Prisma.ConversationGetPayload<{ include: typeof CONV_INCLUDE }>;
const MSG_INCLUDE = {
  sender: { select: USER_BRIEF_SELECT }, attachments: true,
  replyTo: { select: { id: true, content: true, deletedAt: true, sender: { select: { id: true, fullName: true } } } },
} satisfies Prisma.MessageInclude;
type MsgRow = Prisma.MessageGetPayload<{ include: typeof MSG_INCLUDE }>;

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly uploads: UploadsService,
    private readonly rt: RealtimeService,
    private readonly notifications: NotificationsService,
  ) {}

  private async assertMember(conversationId: string, userId: string) {
    const m = await this.prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } } });
    if (!m || m.leftAt) throw Errors.notFound('Cuộc trò chuyện'); // 404: do not reveal conversations you are not in
    return m;
  }

  private async memberIds(conversationId: string): Promise<string[]> {
    const rows = await this.prisma.conversationMember.findMany({ where: { conversationId, leftAt: null }, select: { userId: true } });
    return rows.map((r) => r.userId);
  }

  private async convViews(user: AuthUser, convs: ConvRow[]) {
    const unread = new Map<string, number>();
    if (convs.length) {
      const rows = await this.prisma.$queryRaw<{ id: string; unread: number }[]>`
        SELECT cm.conversation_id AS id, count(m.id)::int AS unread
          FROM conversation_members cm
          JOIN messages m ON m.conversation_id = cm.conversation_id AND m.deleted_at IS NULL AND m.sender_id <> cm.user_id
                         AND m.created_at > COALESCE(cm.last_read_at, '-infinity'::timestamptz)
         WHERE cm.user_id = ${user.id}::uuid AND cm.left_at IS NULL
           AND cm.conversation_id IN (${Prisma.join(convs.map((c) => Prisma.sql`${c.id}::uuid`))})
         GROUP BY cm.conversation_id`;
      for (const r of rows) unread.set(r.id, r.unread);
    }
    return Promise.all(convs.map(async (c) => {
      const members = await Promise.all(c.members.map(async (m) => ({ ...(await this.storage.brief(m.user)), role: m.role, lastReadAt: m.lastReadAt })));
      const other = c.type === 'DIRECT' ? members.find((m) => m.id !== user.id) : undefined;
      return {
        id: c.id, type: c.type, name: c.type === 'DIRECT' ? other?.fullName ?? 'Cuộc trò chuyện' : c.name,
        avatarUrl: c.type === 'DIRECT' ? other?.avatarUrl ?? null : await this.storage.sign(c.avatarKey),
        members, lastMessageAt: c.lastMessageAt, lastMessagePreview: c.lastMessagePreview, unreadCount: unread.get(c.id) ?? 0,
      };
    }));
  }

  async list(user: AuthUser) {
    const convs = await this.prisma.conversation.findMany({
      where: { members: { some: { userId: user.id, leftAt: null } } },
      orderBy: [{ lastMessageAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }], take: 100, include: CONV_INCLUDE,
    });
    return this.convViews(user, convs);
  }

  async get(user: AuthUser, id: string) {
    await this.assertMember(id, user.id);
    const c = await this.prisma.conversation.findUniqueOrThrow({ where: { id }, include: CONV_INCLUDE });
    return (await this.convViews(user, [c]))[0];
  }

  async create(user: AuthUser, dto: CreateConversationDto) {
    const others = [...new Set(dto.memberIds)].filter((id) => id !== user.id);
    const valid = await this.prisma.user.findMany({ where: { id: { in: others }, status: 'ACTIVE', deletedAt: null }, select: { id: true } });
    if (valid.length !== others.length || others.length === 0) throw Errors.validation('Danh sách thành viên không hợp lệ');

    if (dto.type === 'DIRECT') {
      if (others.length !== 1) throw Errors.validation('Chat 1-1 cần đúng một người nhận');
      const directKey = [user.id, others[0]].sort().join(':');
      const found = await this.prisma.conversation.findUnique({ where: { directKey } });
      const id = found?.id ?? (await this.createDirect(user.id, others[0], directKey));
      await this.prisma.conversationMember.updateMany({ where: { conversationId: id, userId: user.id }, data: { leftAt: null } });
      return this.get(user, id);
    }
    if (!dto.name) throw Errors.validation('Cần đặt tên nhóm chat');
    const conv = await this.prisma.conversation.create({
      data: {
        type: 'GROUP', name: sanitizePlain(dto.name), createdById: user.id,
        members: { create: [{ userId: user.id, role: 'ADMIN' }, ...others.map((userId) => ({ userId }))] },
      },
    });
    return this.get(user, conv.id);
  }

  private async createDirect(a: string, b: string, directKey: string): Promise<string> {
    try {
      const c = await this.prisma.conversation.create({
        data: { type: 'DIRECT', directKey, createdById: a, members: { create: [{ userId: a }, { userId: b }] } },
      });
      return c.id;
    } catch (e) {
      // two people opened the chat simultaneously: the unique direct_key makes the loser reuse the winner's row
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return (await this.prisma.conversation.findUniqueOrThrow({ where: { directKey } })).id;
      }
      throw e;
    }
  }

  private async assertGroupAdmin(conversationId: string, userId: string) {
    const conv = await this.prisma.conversation.findUnique({ where: { id: conversationId } });
    const m = await this.assertMember(conversationId, userId);
    if (!conv || conv.type !== 'GROUP') throw Errors.validation('Chỉ áp dụng cho nhóm chat');
    if (m.role !== 'ADMIN') throw Errors.forbidden('Chỉ quản trị nhóm chat được thực hiện');
  }

  async update(user: AuthUser, id: string, dto: UpdateConversationDto) {
    await this.assertGroupAdmin(id, user.id);
    if (dto.avatarKey !== undefined && !dto.avatarKey.startsWith(`uploads/${user.id}/`)) throw Errors.validation('Tệp ảnh không hợp lệ');
    await this.prisma.conversation.update({ where: { id }, data: { name: dto.name ? sanitizePlain(dto.name) : undefined, avatarKey: dto.avatarKey } });
    await this.systemMessage(id, user.id, `${user.fullName} đã cập nhật thông tin nhóm`);
    return this.get(user, id);
  }

  async addMembers(user: AuthUser, id: string, userIds: string[]) {
    await this.assertGroupAdmin(id, user.id);
    const valid = await this.prisma.user.findMany({ where: { id: { in: userIds }, status: 'ACTIVE', deletedAt: null }, select: { id: true, fullName: true } });
    for (const u of valid) {
      await this.prisma.conversationMember.upsert({
        where: { conversationId_userId: { conversationId: id, userId: u.id } },
        create: { conversationId: id, userId: u.id }, update: { leftAt: null, joinedAt: new Date() },
      });
    }
    if (valid.length) await this.systemMessage(id, user.id, `${user.fullName} đã thêm ${valid.map((v) => v.fullName).join(', ')}`);
    return this.get(user, id);
  }

  async removeMember(user: AuthUser, id: string, userId: string) {
    if (userId !== user.id) await this.assertGroupAdmin(id, user.id);
    else await this.assertMember(id, user.id);
    const conv = await this.prisma.conversation.findUniqueOrThrow({ where: { id } });
    if (conv.type !== 'GROUP') throw Errors.validation('Không thể rời chat 1-1');
    await this.prisma.conversationMember.update({ where: { conversationId_userId: { conversationId: id, userId } }, data: { leftAt: new Date() } });
    await this.systemMessage(id, user.id, userId === user.id ? `${user.fullName} đã rời nhóm` : `${user.fullName} đã xóa một thành viên`);
    this.rt.emitToUser(userId, 'conversation:removed', { conversationId: id });
  }

  private async systemMessage(conversationId: string, senderId: string, content: string) {
    const msg = await this.prisma.message.create({ data: { conversationId, senderId, type: 'SYSTEM', content }, include: MSG_INCLUDE });
    await this.prisma.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: msg.createdAt, lastMessagePreview: content.slice(0, 200) } });
    this.rt.emitToUsers(await this.memberIds(conversationId), 'message:new', await this.msgView(msg));
  }

  private async msgView(m: MsgRow) {
    const deleted = m.deletedAt !== null;
    return {
      id: m.id, conversationId: m.conversationId, type: m.type, createdAt: m.createdAt, editedAt: m.editedAt, deleted,
      content: deleted ? null : m.content, sender: await this.storage.brief(m.sender),
      replyTo: m.replyTo ? { id: m.replyTo.id, content: m.replyTo.deletedAt ? null : m.replyTo.content?.slice(0, 120) ?? null, senderName: m.replyTo.sender.fullName } : null,
      attachments: deleted ? [] : await Promise.all(m.attachments.map(async (a) => ({
        id: a.id, fileName: a.fileName, mimeType: a.mimeType, sizeBytes: Number(a.sizeBytes), url: await this.storage.sign(a.storageKey),
      }))),
    };
  }

  async messages(user: AuthUser, id: string, q: CursorQueryDto) {
    await this.assertMember(id, user.id);
    const rows = await this.prisma.message.findMany({
      where: { conversationId: id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: MSG_INCLUDE, ...cursorArgs(q),
    });
    const page = toPage(rows, q.limit);
    return { items: await Promise.all(page.items.map((m) => this.msgView(m))), pageInfo: page.pageInfo };
  }

  async send(user: AuthUser, id: string, dto: SendMessageDto) {
    await this.assertMember(id, user.id);
    const files = await this.uploads.resolveOwned(user.id, dto.attachmentKeys ?? []);
    const text = dto.content ? sanitizePlain(dto.content) : '';
    if (!text && files.length === 0) throw Errors.validation('Tin nhắn trống');
    if (dto.replyToId && !(await this.prisma.message.findFirst({ where: { id: dto.replyToId, conversationId: id } }))) throw Errors.validation('Tin nhắn trả lời không hợp lệ');
    const first = files[0]?.mimeType;
    const type = !first ? 'TEXT' : first.startsWith('image/') ? 'IMAGE' : first.startsWith('audio/') ? 'VOICE' : 'FILE';
    const preview = text || (type === 'IMAGE' ? '[Hình ảnh]' : type === 'VOICE' ? '[Tin nhắn thoại]' : '[Tệp đính kèm]');

    const msg = await this.prisma.$transaction(async (tx) => {
      const m = await tx.message.create({
        data: {
          conversationId: id, senderId: user.id, type, content: text || null, replyToId: dto.replyToId ?? null,
          attachments: { create: files.map((f) => ({ storageKey: f.storageKey, fileName: f.fileName, mimeType: f.mimeType, sizeBytes: BigInt(f.sizeBytes) })) },
        },
        include: MSG_INCLUDE,
      });
      await tx.conversation.update({ where: { id }, data: { lastMessageAt: m.createdAt, lastMessagePreview: preview.slice(0, 200) } });
      await tx.conversationMember.update({ where: { conversationId_userId: { conversationId: id, userId: user.id } }, data: { lastReadAt: m.createdAt } });
      return m;
    });
    const view = await this.msgView(msg);
    const members = await this.memberIds(id);
    this.rt.emitToUsers(members, 'message:new', view);

    // One unread NEW_MESSAGE notification per conversation (cleared when the conversation is opened).
    const recipients = members.filter((m) => m !== user.id);
    const already = await this.prisma.notification.findMany({
      where: { recipientId: { in: recipients }, type: 'NEW_MESSAGE', targetId: id, readAt: null }, select: { recipientId: true },
    });
    const skip = new Set(already.map((a) => a.recipientId));
    await this.notifications.notifyMany(recipients.filter((r) => !skip.has(r)).map((recipientId) => ({
      recipientId, actorId: user.id, type: 'NEW_MESSAGE' as const, targetType: 'CONVERSATION', targetId: id, data: { conversationId: id, preview: preview.slice(0, 80) },
    })));
    return view;
  }

  async deleteMessage(user: AuthUser, messageId: string) {
    const m = await this.prisma.message.findFirst({ where: { id: messageId, senderId: user.id, deletedAt: null, type: { not: 'SYSTEM' } } });
    if (!m) throw Errors.notFound('Tin nhắn');
    await this.assertMember(m.conversationId, user.id);
    await this.prisma.message.update({ where: { id: messageId }, data: { deletedAt: new Date() } });
    this.rt.emitToUsers(await this.memberIds(m.conversationId), 'message:deleted', { conversationId: m.conversationId, messageId });
  }

  async markRead(user: AuthUser, id: string) {
    await this.assertMember(id, user.id);
    const at = new Date();
    await this.prisma.$transaction([
      this.prisma.conversationMember.update({ where: { conversationId_userId: { conversationId: id, userId: user.id } }, data: { lastReadAt: at } }),
      this.prisma.notification.updateMany({ where: { recipientId: user.id, type: 'NEW_MESSAGE', targetId: id, readAt: null }, data: { readAt: at } }),
    ]);
    this.rt.emitToUsers(await this.memberIds(id), 'message:seen', { conversationId: id, userId: user.id, at });
    return { conversationId: id, readAt: at };
  }
}
