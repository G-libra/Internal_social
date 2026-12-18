import { Injectable } from '@nestjs/common';
import { GroupRole, Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { Errors } from '../../common/errors';
import { cursorArgs, toPage } from '../../common/pagination';
import type { AuthUser } from '../../common/types';
import { sanitizePlain, slugify } from '../../common/utils/text';
import { PrismaService } from '../../database/prisma.service';
import { AccessService } from '../core/access.service';
import { AuditService } from '../core/audit.service';
import { NotificationsService } from '../core/notifications.service';
import { StorageService, USER_BRIEF_SELECT } from '../core/storage.service';
import { CreateGroupDto, GroupListQuery, MemberListQuery, UpdateGroupDto } from './groups.dto';

const RANK: Record<GroupRole, number> = { OWNER: 4, ADMIN: 3, MODERATOR: 2, MEMBER: 1 };
const GROUP_INCLUDE = { owner: { select: USER_BRIEF_SELECT } } satisfies Prisma.GroupInclude;
type GroupRow = Prisma.GroupGetPayload<{ include: typeof GROUP_INCLUDE }>;

@Injectable()
export class GroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
  ) {}

  private membership(groupId: string, userId: string) {
    return this.prisma.groupMember.findUnique({ where: { groupId_userId: { groupId, userId } } });
  }

  /** ALL scope always passes; GROUP scope requires one of `roles` inside this very group. */
  private async authorize(user: AuthUser, code: string, groupId: string, roles: GroupRole[]): Promise<void> {
    if (this.access.hasAll(user, code)) return;
    if (!this.access.has(user, code)) throw Errors.forbidden();
    const m = await this.membership(groupId, user.id);
    if (!m || m.status !== 'ACTIVE' || !roles.includes(m.role)) throw Errors.forbidden();
  }

  private async load(id: string): Promise<GroupRow> {
    const g = await this.prisma.group.findFirst({ where: { id, deletedAt: null }, include: GROUP_INCLUDE });
    if (!g) throw Errors.notFound('Nhóm');
    return g;
  }

  private async views(user: AuthUser, groups: GroupRow[]) {
    const mine = groups.length
      ? await this.prisma.groupMember.findMany({ where: { userId: user.id, groupId: { in: groups.map((g) => g.id) } } })
      : [];
    const by = new Map(mine.map((m) => [m.groupId, m]));
    return Promise.all(groups.map(async (g) => {
      const m = by.get(g.id);
      const manage = this.access.hasAll(user, 'GROUP_UPDATE') || (m?.status === 'ACTIVE' && (m.role === 'OWNER' || m.role === 'ADMIN'));
      return {
        id: g.id, name: g.name, slug: g.slug, description: g.description, privacy: g.privacy, memberCount: g.memberCount,
        requirePostApproval: g.requirePostApproval, createdAt: g.createdAt, owner: await this.storage.brief(g.owner),
        avatarUrl: await this.storage.sign(g.avatarKey), coverUrl: await this.storage.sign(g.coverKey),
        myMembership: m ? { role: m.role, status: m.status } : null,
        can: { manage, manageMembers: this.access.hasAll(user, 'GROUP_MANAGE_MEMBER') || (m?.status === 'ACTIVE' && m.role !== 'MEMBER') },
      };
    }));
  }

  async list(user: AuthUser, q: GroupListQuery) {
    const where: Prisma.GroupWhereInput = {
      deletedAt: null,
      ...(q.q ? { name: { contains: q.q, mode: 'insensitive' } } : {}),
      ...(q.mine ? { members: { some: { userId: user.id, status: 'ACTIVE' } } } : {}),
    };
    const rows = await this.prisma.group.findMany({ where, orderBy: [{ memberCount: 'desc' }, { id: 'asc' }], include: GROUP_INCLUDE, ...cursorArgs(q) });
    const page = toPage(rows, q.limit);
    return { items: await this.views(user, page.items), pageInfo: page.pageInfo };
  }

  async get(user: AuthUser, id: string) { return (await this.views(user, [await this.load(id)]))[0]; }

  /** Used by search: preserves the given (ranked) order, hides deleted groups. */
  async byIds(user: AuthUser, ids: string[]) {
    if (!ids.length) return [];
    const rows = await this.prisma.group.findMany({ where: { id: { in: ids }, deletedAt: null }, include: GROUP_INCLUDE });
    rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    return this.views(user, rows);
  }

  async create(user: AuthUser, dto: CreateGroupDto) {
    if (!this.access.has(user, 'GROUP_CREATE')) throw Errors.forbidden();
    const slug = `${slugify(dto.name).slice(0, 60) || 'group'}-${randomBytes(2).toString('hex')}`;
    const g = await this.prisma.group.create({
      data: {
        name: sanitizePlain(dto.name), slug, description: dto.description ? sanitizePlain(dto.description) : null, privacy: dto.privacy,
        requirePostApproval: dto.requirePostApproval ?? false, ownerId: user.id, memberCount: 1,
        members: { create: { userId: user.id, role: 'OWNER', status: 'ACTIVE', joinedAt: new Date() } },
      },
      select: { id: true },
    });
    this.access.invalidate(user.id);
    await this.audit.log({ userId: user.id, action: 'GROUP_CREATE', targetType: 'group', targetId: g.id });
    return this.get(user, g.id);
  }

  async update(user: AuthUser, id: string, dto: UpdateGroupDto) {
    await this.load(id);
    await this.authorize(user, 'GROUP_UPDATE', id, ['OWNER', 'ADMIN']);
    for (const key of [dto.avatarKey, dto.coverKey]) {
      if (key !== undefined && !key.startsWith(`uploads/${user.id}/`)) throw Errors.validation('Tệp ảnh không hợp lệ');
    }
    await this.prisma.group.update({
      where: { id },
      data: { ...dto, name: dto.name ? sanitizePlain(dto.name) : undefined, description: dto.description !== undefined ? sanitizePlain(dto.description) : undefined },
    });
    await this.audit.log({ userId: user.id, action: 'GROUP_UPDATE', targetType: 'group', targetId: id, metadata: { fields: Object.keys(dto) } });
    return this.get(user, id);
  }

  async remove(user: AuthUser, id: string) {
    await this.load(id);
    await this.authorize(user, 'GROUP_DELETE', id, ['OWNER']);
    await this.prisma.group.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ userId: user.id, action: 'GROUP_DELETE', targetType: 'group', targetId: id });
  }

  // ------------------------------------------------------------------ members
  async members(user: AuthUser, id: string, q: MemberListQuery) {
    const g = await this.load(id);
    const mine = await this.membership(id, user.id);
    const isMember = mine?.status === 'ACTIVE';
    const status = q.status ?? 'ACTIVE';
    if (g.privacy === 'PRIVATE' && !isMember && !this.access.hasAll(user, 'GROUP_MANAGE_MEMBER')) throw Errors.forbidden('Nhóm riêng tư');
    if (status !== 'ACTIVE' && !(isMember && mine!.role !== 'MEMBER') && !this.access.hasAll(user, 'GROUP_MANAGE_MEMBER')) throw Errors.forbidden();
    const rows = await this.prisma.groupMember.findMany({
      where: { groupId: id, status }, orderBy: [{ requestedAt: 'asc' }, { userId: 'asc' }],
      include: { user: { select: USER_BRIEF_SELECT } },
      take: q.limit + 1, ...(q.cursor ? { cursor: { groupId_userId: { groupId: id, userId: q.cursor } }, skip: 1 } : {}),
    });
    const hasMore = rows.length > q.limit;
    const items = hasMore ? rows.slice(0, q.limit) : rows;
    return {
      items: await Promise.all(items.map(async (m) => ({ user: await this.storage.brief(m.user), role: m.role, status: m.status, requestedAt: m.requestedAt, joinedAt: m.joinedAt }))),
      pageInfo: { nextCursor: hasMore ? items[items.length - 1].userId : null, hasMore },
    };
  }

  private async managerIds(groupId: string): Promise<string[]> {
    const rows = await this.prisma.groupMember.findMany({ where: { groupId, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN'] } }, select: { userId: true } });
    return rows.map((r) => r.userId);
  }

  async join(user: AuthUser, id: string) {
    const g = await this.load(id);
    const existing = await this.membership(id, user.id);
    if (existing?.status === 'ACTIVE') throw Errors.conflict('Bạn đã là thành viên');
    if (existing?.status === 'PENDING') throw Errors.conflict('Yêu cầu tham gia đang chờ duyệt');
    const direct = g.privacy === 'PUBLIC' || existing?.status === 'INVITED';
    await this.prisma.$transaction(async (tx) => {
      await tx.groupMember.upsert({
        where: { groupId_userId: { groupId: id, userId: user.id } },
        create: { groupId: id, userId: user.id, role: 'MEMBER', status: direct ? 'ACTIVE' : 'PENDING', joinedAt: direct ? new Date() : null },
        update: { status: direct ? 'ACTIVE' : 'PENDING', joinedAt: direct ? new Date() : null },
      });
      if (direct) await tx.group.update({ where: { id }, data: { memberCount: { increment: 1 } } });
    });
    if (!direct) {
      await this.notifications.notifyMany((await this.managerIds(id)).map((recipientId) => ({
        recipientId, actorId: user.id, type: 'GROUP_JOIN_REQUEST' as const, targetType: 'GROUP', targetId: id, data: { groupId: id },
      })));
    }
    return { status: direct ? 'ACTIVE' : 'PENDING' };
  }

  async leave(user: AuthUser, id: string) {
    const m = await this.membership(id, user.id);
    if (!m) return;
    if (m.role === 'OWNER') throw Errors.conflict('Chủ nhóm không thể rời nhóm; hãy chuyển quyền hoặc xóa nhóm');
    await this.removeMembership(id, user.id, m.status);
  }

  private async removeMembership(groupId: string, userId: string, status: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.groupMember.delete({ where: { groupId_userId: { groupId, userId } } });
      if (status === 'ACTIVE') await tx.group.update({ where: { id: groupId }, data: { memberCount: { decrement: 1 } } });
    });
    this.access.invalidate(userId);
  }

  async decideRequest(user: AuthUser, id: string, userId: string, action: 'approve' | 'reject') {
    await this.load(id);
    await this.authorize(user, 'GROUP_MANAGE_MEMBER', id, ['OWNER', 'ADMIN', 'MODERATOR']);
    const m = await this.membership(id, userId);
    if (!m || m.status !== 'PENDING') throw Errors.notFound('Yêu cầu tham gia');
    if (action === 'reject') await this.removeMembership(id, userId, 'PENDING');
    else {
      await this.prisma.$transaction([
        this.prisma.groupMember.update({ where: { groupId_userId: { groupId: id, userId } }, data: { status: 'ACTIVE', joinedAt: new Date() } }),
        this.prisma.group.update({ where: { id }, data: { memberCount: { increment: 1 } } }),
      ]);
      this.access.invalidate(userId);
      await this.notifications.notify({ recipientId: userId, actorId: user.id, type: 'GROUP_INVITE', targetType: 'GROUP', targetId: id, data: { groupId: id, kind: 'join_approved' } });
    }
    await this.audit.log({ userId: user.id, action: action === 'approve' ? 'GROUP_MEMBER_APPROVED' : 'GROUP_MEMBER_REJECTED', targetType: 'group', targetId: id, metadata: { userId } });
    return { userId, action };
  }

  async invite(user: AuthUser, id: string, userIds: string[]) {
    await this.load(id);
    await this.authorize(user, 'GROUP_MANAGE_MEMBER', id, ['OWNER', 'ADMIN', 'MODERATOR']);
    const valid = await this.prisma.user.findMany({ where: { id: { in: userIds }, status: 'ACTIVE', deletedAt: null }, select: { id: true } });
    const r = await this.prisma.groupMember.createMany({ data: valid.map((u) => ({ groupId: id, userId: u.id, role: 'MEMBER' as const, status: 'INVITED' as const })), skipDuplicates: true });
    await this.notifications.notifyMany(valid.map((u) => ({
      recipientId: u.id, actorId: user.id, type: 'GROUP_INVITE' as const, targetType: 'GROUP', targetId: id, data: { groupId: id, kind: 'invite' },
    })));
    return { invited: r.count };
  }

  async declineInvite(user: AuthUser, id: string) {
    const m = await this.membership(id, user.id);
    if (m?.status === 'INVITED') await this.removeMembership(id, user.id, 'INVITED');
  }

  async removeMember(user: AuthUser, id: string, userId: string) {
    await this.load(id);
    await this.authorize(user, 'GROUP_MANAGE_MEMBER', id, ['OWNER', 'ADMIN', 'MODERATOR']);
    const target = await this.membership(id, userId);
    if (!target) throw Errors.notFound('Thành viên');
    if (target.role === 'OWNER') throw Errors.forbidden('Không thể xóa chủ nhóm');
    if (!this.access.hasAll(user, 'GROUP_MANAGE_MEMBER')) {
      const me = await this.membership(id, user.id);
      if (!me || RANK[me.role] <= RANK[target.role]) throw Errors.forbidden('Bạn không đủ quyền với thành viên này');
    }
    await this.removeMembership(id, userId, target.status);
    await this.audit.log({ userId: user.id, action: 'GROUP_MEMBER_REMOVED', targetType: 'group', targetId: id, metadata: { userId } });
  }

  async setRole(user: AuthUser, id: string, userId: string, role: 'ADMIN' | 'MODERATOR' | 'MEMBER') {
    await this.load(id);
    await this.authorize(user, 'GROUP_UPDATE', id, ['OWNER']);
    const target = await this.membership(id, userId);
    if (!target || target.status !== 'ACTIVE') throw Errors.notFound('Thành viên');
    if (target.role === 'OWNER') throw Errors.forbidden('Không đổi vai trò của chủ nhóm');
    await this.prisma.groupMember.update({ where: { groupId_userId: { groupId: id, userId } }, data: { role } });
    this.access.invalidate(userId);
    await this.audit.log({ userId: user.id, action: 'GROUP_ROLE_CHANGED', targetType: 'group', targetId: id, metadata: { userId, role } });
    return { userId, role };
  }
}
