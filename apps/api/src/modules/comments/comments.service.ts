import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '../../common/errors';
import { CursorQueryDto, cursorArgs, toPage } from '../../common/pagination';
import type { AuthUser } from '../../common/types';
import { sanitizePlain } from '../../common/utils/text';
import { PrismaService } from '../../database/prisma.service';
import { AccessService } from '../core/access.service';
import { AuditService } from '../core/audit.service';
import { NotificationsService, NotifyInput } from '../core/notifications.service';
import { StorageService, USER_BRIEF_SELECT } from '../core/storage.service';
import { PostsService } from '../posts/posts.service';
import { CreateCommentDto } from './comments.dto';

const INCLUDE = { author: { select: USER_BRIEF_SELECT } } satisfies Prisma.CommentInclude;
type Row = Prisma.CommentGetPayload<{ include: typeof INCLUDE }>;
const REPLY_PREVIEW = 2;

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly posts: PostsService,
  ) {}

  private async views(user: AuthUser, rows: Row[], postCtx: Map<string, { departmentId: string | null; groupId: string | null }>) {
    if (!rows.length) return [];
    const [mine, ctx] = await Promise.all([
      this.prisma.reaction.findMany({ where: { userId: user.id, targetType: 'COMMENT', targetId: { in: rows.map((r) => r.id) } }, select: { targetId: true, type: true } }),
      this.access.ctxFor(user),
    ]);
    const my = new Map(mine.map((r) => [r.targetId, r.type]));
    return Promise.all(rows.map(async (c) => {
      const deleted = c.deletedAt !== null;
      const post = postCtx.get(c.postId) ?? { departmentId: null, groupId: null };
      return {
        id: c.id, postId: c.postId, parentId: c.parentId, depth: c.depth, deleted,
        content: deleted ? null : c.content, author: deleted ? null : await this.storage.brief(c.author),
        reactionCount: c.reactionCount, replyCount: c.replyCount, createdAt: c.createdAt, editedAt: c.editedAt,
        myReaction: my.get(c.id) ?? null,
        can: {
          edit: !deleted && c.authorId === user.id,
          delete: !deleted && this.access.allows(user, ctx, 'POST_DELETE', { ownerId: c.authorId, departmentId: post.departmentId, groupId: post.groupId }),
        },
      };
    }));
  }

  async list(user: AuthUser, postId: string, q: CursorQueryDto) {
    const post = await this.posts.assertVisible(user, postId);
    const rows = await this.prisma.comment.findMany({
      where: { postId, parentId: null }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { ...INCLUDE, replies: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: REPLY_PREVIEW, include: INCLUDE } },
      ...cursorArgs(q),
    });
    const page = toPage(rows, q.limit);
    const flat: Row[] = page.items.flatMap((c) => [c, ...c.replies]);
    const ctx = new Map([[postId, { departmentId: post.departmentId, groupId: post.groupId }]]);
    const views = await this.views(user, flat, ctx);
    const byId = new Map(views.map((v) => [v.id, v]));
    return {
      items: page.items.map((c) => ({ ...byId.get(c.id)!, replies: c.replies.map((r) => byId.get(r.id)!) })),
      pageInfo: page.pageInfo,
    };
  }

  async replies(user: AuthUser, commentId: string, q: CursorQueryDto) {
    const parent = await this.prisma.comment.findUnique({ where: { id: commentId }, select: { postId: true } });
    if (!parent) throw Errors.notFound('Bình luận');
    const post = await this.posts.assertVisible(user, parent.postId);
    const rows = await this.prisma.comment.findMany({
      where: { parentId: commentId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: INCLUDE, ...cursorArgs(q),
    });
    const page = toPage(rows, q.limit);
    return { items: await this.views(user, page.items, new Map([[parent.postId, { departmentId: post.departmentId, groupId: post.groupId }]])), pageInfo: page.pageInfo };
  }

  async create(user: AuthUser, postId: string, dto: CreateCommentDto) {
    const post = await this.posts.assertVisible(user, postId);
    if (post.status !== 'PUBLISHED' || post.deletedAt) throw Errors.conflict('Không thể bình luận bài viết này');
    if (post.commentsDisabled) throw Errors.custom(403, 'COMMENTS_DISABLED', 'Bài viết đã tắt bình luận');
    const content = sanitizePlain(dto.content);
    if (!content) throw Errors.validation('Nội dung bình luận trống');

    let replyTarget: { id: string; authorId: string; depth: number; parentId: string | null } | null = null;
    if (dto.parentId) {
      replyTarget = await this.prisma.comment.findFirst({
        where: { id: dto.parentId, postId, deletedAt: null }, select: { id: true, authorId: true, depth: true, parentId: true },
      });
      if (!replyTarget) throw Errors.notFound('Bình luận được trả lời');
    }
    // Depth is capped at 2 (CHECK constraint). Replying to a depth-2 comment attaches to its parent (flattened thread).
    const attachTo = replyTarget ? (replyTarget.depth >= 2 ? replyTarget.parentId! : replyTarget.id) : null;
    const depth = replyTarget ? Math.min(replyTarget.depth + 1, 2) : 0;
    const mentionIds = dto.mentionIds?.length
      ? (await this.prisma.user.findMany({ where: { id: { in: dto.mentionIds }, status: 'ACTIVE', deletedAt: null }, select: { id: true } })).map((u) => u.id)
      : [];

    const comment = await this.prisma.$transaction(async (tx) => {
      const c = await tx.comment.create({
        data: { postId, parentId: attachTo, authorId: user.id, content, depth, mentions: { create: mentionIds.map((userId) => ({ userId })) } },
        include: INCLUDE,
      });
      await tx.post.update({ where: { id: postId }, data: { commentCount: { increment: 1 } } });
      if (attachTo) await tx.comment.update({ where: { id: attachTo }, data: { replyCount: { increment: 1 } } });
      return c;
    });

    const data = { postId, commentId: comment.id };
    const out: NotifyInput[] = [];
    const notified = new Set<string>([user.id]);
    if (replyTarget && !notified.has(replyTarget.authorId)) {
      notified.add(replyTarget.authorId);
      out.push({ recipientId: replyTarget.authorId, actorId: user.id, type: 'COMMENT_REPLY', targetType: 'COMMENT', targetId: comment.id, data });
    }
    if (!notified.has(post.authorId)) {
      notified.add(post.authorId);
      out.push({ recipientId: post.authorId, actorId: user.id, type: 'POST_COMMENT', targetType: 'COMMENT', targetId: comment.id, data });
    }
    for (const id of mentionIds) {
      if (notified.has(id)) continue;
      notified.add(id);
      out.push({ recipientId: id, actorId: user.id, type: 'MENTION', targetType: 'COMMENT', targetId: comment.id, data });
    }
    await this.notifications.notifyMany(out);
    return (await this.views(user, [comment], new Map([[postId, { departmentId: post.departmentId, groupId: post.groupId }]])))[0];
  }

  async update(user: AuthUser, id: string, content: string) {
    const c = await this.prisma.comment.findFirst({ where: { id, deletedAt: null }, include: INCLUDE });
    if (!c) throw Errors.notFound('Bình luận');
    if (c.authorId !== user.id) throw Errors.forbidden('Chỉ tác giả được sửa bình luận');
    const post = await this.posts.assertVisible(user, c.postId);
    const text = sanitizePlain(content);
    if (!text) throw Errors.validation('Nội dung bình luận trống');
    const updated = await this.prisma.comment.update({ where: { id }, data: { content: text, editedAt: new Date() }, include: INCLUDE });
    return (await this.views(user, [updated], new Map([[c.postId, { departmentId: post.departmentId, groupId: post.groupId }]])))[0];
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const c = await this.prisma.comment.findFirst({ where: { id, deletedAt: null }, include: { post: { select: { departmentId: true, groupId: true } } } });
    if (!c) throw Errors.notFound('Bình luận');
    if (!(await this.access.can(user, 'POST_DELETE', { ownerId: c.authorId, departmentId: c.post.departmentId, groupId: c.post.groupId }))) throw Errors.forbidden();
    await this.softDelete(id);
    await this.audit.log({ userId: user.id, action: 'COMMENT_DELETE', targetType: 'comment', targetId: id, metadata: { byAuthor: c.authorId === user.id } });
  }

  /** Shared with moderation. Idempotent: counters change only on the live -> deleted transition. */
  async softDelete(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const c = await tx.comment.findUnique({ where: { id }, select: { postId: true, parentId: true, deletedAt: true } });
      if (!c || c.deletedAt) return;
      await tx.comment.update({ where: { id }, data: { deletedAt: new Date() } });
      await tx.post.update({ where: { id: c.postId }, data: { commentCount: { decrement: 1 } } });
      if (c.parentId) await tx.comment.update({ where: { id: c.parentId }, data: { replyCount: { decrement: 1 } } });
    });
  }

  async react(user: AuthUser, id: string, type: 'LIKE' | 'LOVE' | 'HAHA' | 'WOW' | 'SAD' | 'ANGRY') {
    const c = await this.prisma.comment.findFirst({ where: { id, deletedAt: null }, select: { postId: true } });
    if (!c) throw Errors.notFound('Bình luận');
    await this.posts.assertVisible(user, c.postId);
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.reaction.findUnique({ where: { userId_targetType_targetId: { userId: user.id, targetType: 'COMMENT', targetId: id } } });
      if (existing) { if (existing.type !== type) await tx.reaction.update({ where: { id: existing.id }, data: { type } }); return; }
      await tx.reaction.create({ data: { userId: user.id, targetType: 'COMMENT', targetId: id, type } });
      await tx.comment.update({ where: { id }, data: { reactionCount: { increment: 1 } } });
    });
    const fresh = await this.prisma.comment.findUniqueOrThrow({ where: { id }, select: { reactionCount: true } });
    return { myReaction: type, reactionCount: fresh.reactionCount };
  }

  async unreact(user: AuthUser, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.reaction.deleteMany({ where: { userId: user.id, targetType: 'COMMENT', targetId: id } });
      if (r.count > 0) await tx.comment.update({ where: { id }, data: { reactionCount: { decrement: 1 } } });
    });
    const fresh = await this.prisma.comment.findUnique({ where: { id }, select: { reactionCount: true } });
    return { myReaction: null, reactionCount: fresh?.reactionCount ?? 0 };
  }
}
