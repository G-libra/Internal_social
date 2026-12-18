import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '../../common/errors';
import { cursorArgs, toPage } from '../../common/pagination';
import type { AuthUser } from '../../common/types';
import { extractHashtags, extractMentionIds, sanitizePlain, sanitizeRichText, toPlainText } from '../../common/utils/text';
import { PrismaService } from '../../database/prisma.service';
import { AccessService } from '../core/access.service';
import { AuditService } from '../core/audit.service';
import { NotificationsService } from '../core/notifications.service';
import { StorageService, USER_BRIEF_SELECT } from '../core/storage.service';
import { UploadsService } from '../core/uploads.service';
import { CreatePostDto, FeedQueryDto, ReactionListQuery, UpdatePostDto } from './posts.dto';

const INCLUDE = {
  author: { select: USER_BRIEF_SELECT },
  group: { select: { id: true, name: true } },
  department: { select: { id: true, name: true } },
  media: { orderBy: { sortOrder: 'asc' } },
  hashtags: { select: { hashtag: { select: { name: true, displayName: true } } } },
} satisfies Prisma.PostInclude;
type PostRow = Prisma.PostGetPayload<{ include: typeof INCLUDE }>;

@Injectable()
export class PostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly uploads: UploadsService,
    private readonly notifications: NotificationsService,
  ) {}

  // ------------------------------------------------------------------ reading
  /** Batch-enrich a page of posts: exactly 3 extra queries regardless of page size (no N+1). */
  async enrich(user: AuthUser, posts: PostRow[]) {
    if (posts.length === 0) return [];
    const ids = posts.map((p) => p.id);
    const [mine, marks, ctx] = await Promise.all([
      this.prisma.reaction.findMany({ where: { userId: user.id, targetType: 'POST', targetId: { in: ids } }, select: { targetId: true, type: true } }),
      this.prisma.bookmark.findMany({ where: { userId: user.id, targetType: 'POST', targetId: { in: ids } }, select: { targetId: true } }),
      this.access.ctxFor(user),
    ]);
    const myReaction = new Map(mine.map((r) => [r.targetId, r.type]));
    const bookmarked = new Set(marks.map((b) => b.targetId));
    return Promise.all(posts.map(async (p) => {
      const res = { ownerId: p.authorId, departmentId: p.departmentId, groupId: p.groupId };
      return {
        id: p.id, title: p.title, content: p.content, visibility: p.visibility, status: p.status,
        isPinned: p.isPinned, commentsDisabled: p.commentsDisabled, deleted: p.deletedAt !== null,
        reactionCount: p.reactionCount, commentCount: p.commentCount, shareCount: p.shareCount,
        publishedAt: p.publishedAt, createdAt: p.createdAt, editedAt: p.editedAt,
        author: await this.storage.brief(p.author), group: p.group, department: p.visibility === 'DEPARTMENT' ? p.department : null,
        media: await Promise.all(p.media.map(async (m) => ({
          id: m.id, type: m.type, fileName: m.fileName, mimeType: m.mimeType, sizeBytes: m.sizeBytes === null ? null : Number(m.sizeBytes),
          url: m.type === 'LINK' ? m.url : await this.storage.sign(m.storageKey),
        }))),
        hashtags: p.hashtags.map((h) => h.hashtag),
        myReaction: myReaction.get(p.id) ?? null, bookmarked: bookmarked.has(p.id),
        can: {
          edit: this.access.allows(user, ctx, 'POST_UPDATE', res),
          delete: this.access.allows(user, ctx, 'POST_DELETE', res),
          moderate: this.access.allows(user, ctx, 'POST_MODERATE', res),
        },
      };
    }));
  }

  private async visibleWhere(user: AuthUser): Promise<Prisma.PostWhereInput> {
    const clauses = (await this.access.visibleClauses(user, { ownerField: 'authorId', groups: true, viewers: true })) as Prisma.PostWhereInput[];
    return { status: 'PUBLISHED', deletedAt: null, OR: clauses };
  }

  async feed(user: AuthUser, q: FeedQueryDto) {
    let where: Prisma.PostWhereInput;
    let orderBy: Prisma.PostOrderByWithRelationInput[];
    if (q.scope === 'drafts') {
      where = { authorId: user.id, status: 'DRAFT', deletedAt: null };
      orderBy = [{ createdAt: 'desc' }, { id: 'desc' }];
    } else if (q.scope === 'pending') {
      if (!this.access.has(user, 'POST_MODERATE')) throw Errors.forbidden();
      const ctx = await this.access.ctxFor(user);
      where = {
        status: 'PENDING_REVIEW', deletedAt: null,
        ...(this.access.hasAll(user, 'POST_MODERATE') ? {} : { groupId: { in: [...ctx.managedGroups] } }),
      };
      orderBy = [{ createdAt: 'desc' }, { id: 'desc' }];
    } else {
      where = {
        AND: [await this.visibleWhere(user)],
        ...(q.groupId ? { groupId: q.groupId } : {}),
        ...(q.departmentId ? { departmentId: q.departmentId } : {}),
        ...(q.authorId ? { authorId: q.authorId } : {}),
        ...(q.hashtag ? { hashtags: { some: { hashtag: { name: q.hashtag.replace(/^#/, '').toLowerCase() } } } } : {}),
        ...(q.excludePinned ? { isPinned: false } : {}),
      };
      orderBy = [{ publishedAt: 'desc' }, { id: 'desc' }];
    }
    const rows = await this.prisma.post.findMany({ where, orderBy, include: INCLUDE, ...cursorArgs(q) });
    const page = toPage(rows, q.limit);
    return { items: await this.enrich(user, page.items), pageInfo: page.pageInfo };
  }

  /** Visible published posts for the given ids, in the given order (search results, bookmarks). */
  async byIds(user: AuthUser, ids: string[]) {
    if (!ids.length) return [];
    const rows = await this.prisma.post.findMany({ where: { id: { in: ids }, AND: [await this.visibleWhere(user)] }, include: INCLUDE });
    rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    return this.enrich(user, rows);
  }

  async pinned(user: AuthUser, groupId?: string) {
    const rows = await this.prisma.post.findMany({
      where: { AND: [await this.visibleWhere(user)], isPinned: true, ...(groupId ? { groupId } : {}) },
      orderBy: { pinnedAt: 'desc' }, take: 5, include: INCLUDE,
    });
    return this.enrich(user, rows);
  }

  /** "Bài viết nổi bật": most engaged visible posts of the last 14 days. */
  async featured(user: AuthUser) {
    const since = new Date(Date.now() - 14 * 86_400_000);
    const rows = await this.prisma.post.findMany({
      where: { AND: [await this.visibleWhere(user)], publishedAt: { gte: since } },
      orderBy: [{ commentCount: 'desc' }, { reactionCount: 'desc' }, { id: 'desc' }], take: 5, include: INCLUDE,
    });
    return this.enrich(user, rows);
  }

  /** Visible post or 404 (404, not 403, so existence of hidden posts is not revealed). */
  private async findVisible(user: AuthUser, id: string): Promise<PostRow> {
    if (this.access.hasAll(user, 'POST_MODERATE')) {
      const p = await this.prisma.post.findUnique({ where: { id }, include: INCLUDE });
      if (p) return p;
    } else {
      const clauses = (await this.access.visibleClauses(user, { ownerField: 'authorId', groups: true, viewers: true })) as Prisma.PostWhereInput[];
      const ctx = await this.access.ctxFor(user);
      const p = await this.prisma.post.findFirst({
        where: {
          id, deletedAt: null,
          OR: [
            { authorId: user.id },
            { status: 'PUBLISHED', OR: clauses },
            ...(this.access.has(user, 'POST_MODERATE') && ctx.managedGroups.size ? [{ status: 'PENDING_REVIEW' as const, groupId: { in: [...ctx.managedGroups] } }] : []),
          ],
        },
        include: INCLUDE,
      });
      if (p) return p;
    }
    throw Errors.notFound('Bài viết');
  }

  async assertVisible(user: AuthUser, id: string): Promise<PostRow> { return this.findVisible(user, id); }

  async get(user: AuthUser, id: string) {
    const p = await this.findVisible(user, id);
    return (await this.enrich(user, [p]))[0];
  }

  // ------------------------------------------------------------------ writing
  private async syncHashtags(tx: Prisma.TransactionClient, postId: string, text: string, wasLive: boolean, willBeLive: boolean) {
    const old = await tx.postHashtag.findMany({ where: { postId }, select: { hashtagId: true } });
    if (wasLive && old.length) await tx.hashtag.updateMany({ where: { id: { in: old.map((o) => o.hashtagId) } }, data: { postCount: { decrement: 1 } } });
    await tx.postHashtag.deleteMany({ where: { postId } });
    const ids: string[] = [];
    for (const t of extractHashtags(text)) {
      const h = await tx.hashtag.upsert({ where: { name: t.name }, create: { name: t.name, displayName: t.displayName }, update: {}, select: { id: true } });
      ids.push(h.id);
    }
    if (ids.length) {
      await tx.postHashtag.createMany({ data: ids.map((hashtagId) => ({ postId, hashtagId })) });
      if (willBeLive) await tx.hashtag.updateMany({ where: { id: { in: ids } }, data: { postCount: { increment: 1 } } });
    }
  }

  private mediaRows(files: { storageKey: string; fileName: string; mimeType: string; sizeBytes: number }[], links: string[]) {
    const rows: Prisma.PostMediaCreateWithoutPostInput[] = files.map((f, i) => ({
      type: f.mimeType.startsWith('image/') ? 'IMAGE' : f.mimeType.startsWith('video/') ? 'VIDEO' : 'FILE',
      storageKey: f.storageKey, fileName: f.fileName, mimeType: f.mimeType, sizeBytes: BigInt(f.sizeBytes), sortOrder: i,
    }));
    links.forEach((url, i) => rows.push({ type: 'LINK', url, sortOrder: files.length + i }));
    return rows;
  }

  private async activeUserIds(ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    const rows = await this.prisma.user.findMany({ where: { id: { in: ids }, status: 'ACTIVE', deletedAt: null }, select: { id: true } });
    return rows.map((r) => r.id);
  }

  async create(user: AuthUser, dto: CreatePostDto) {
    if (!this.access.has(user, 'POST_CREATE')) throw Errors.forbidden();
    const html = sanitizeRichText(dto.content);
    const text = toPlainText(html);
    const files = await this.uploads.resolveOwned(user.id, dto.attachmentKeys ?? []);
    const links = dto.links ?? [];
    if (!text && files.length === 0 && links.length === 0) throw Errors.validation('Bài viết không được để trống');

    let visibility: 'INTERNAL' | 'DEPARTMENT' | 'GROUP' | 'CUSTOM' = dto.visibility ?? 'INTERNAL';
    let status: 'DRAFT' | 'PUBLISHED' | 'PENDING_REVIEW' = dto.status ?? 'PUBLISHED';
    if (dto.groupId) {
      const m = await this.prisma.groupMember.findUnique({
        where: { groupId_userId: { groupId: dto.groupId, userId: user.id } },
        include: { group: { select: { requirePostApproval: true, deletedAt: true } } },
      });
      if (!m || m.status !== 'ACTIVE' || m.group.deletedAt) throw Errors.forbidden('Bạn không phải thành viên của nhóm này');
      visibility = 'GROUP';
      if (status === 'PUBLISHED' && m.group.requirePostApproval && m.role === 'MEMBER') status = 'PENDING_REVIEW';
    } else if (visibility === 'GROUP') throw Errors.validation('Cần chọn nhóm cho bài viết nhóm');
    if (visibility === 'DEPARTMENT' && !user.departmentId) throw Errors.validation('Bạn chưa thuộc phòng ban nào');
    const viewerIds = visibility === 'CUSTOM' ? (await this.activeUserIds(dto.viewerIds ?? [])).filter((id) => id !== user.id) : [];
    if (visibility === 'CUSTOM' && viewerIds.length === 0) throw Errors.validation('Cần chọn ít nhất một người được xem');
    const mentionIds = (await this.activeUserIds(extractMentionIds(html))).filter((id) => id !== user.id);
    const live = status === 'PUBLISHED';

    const post = await this.prisma.$transaction(async (tx) => {
      const created = await tx.post.create({
        data: {
          authorId: user.id, groupId: dto.groupId ?? null, departmentId: user.departmentId,
          title: dto.title ? sanitizePlain(dto.title) || null : null, content: html, contentText: text,
          visibility, status, publishedAt: status === 'DRAFT' ? null : new Date(), commentsDisabled: dto.commentsDisabled ?? false,
          media: { create: this.mediaRows(files, links) },
          viewers: { create: viewerIds.map((userId) => ({ userId })) },
          mentions: { create: mentionIds.map((userId) => ({ userId })) },
        },
        select: { id: true },
      });
      await this.syncHashtags(tx, created.id, text, false, live);
      return created;
    });
    if (live) {
      await this.notifications.notifyMany(mentionIds.map((recipientId) => ({
        recipientId, actorId: user.id, type: 'MENTION' as const, targetType: 'POST', targetId: post.id, data: { postId: post.id },
      })));
    }
    await this.audit.log({ userId: user.id, action: 'POST_CREATE', targetType: 'post', targetId: post.id, metadata: { visibility, status } });
    return this.get(user, post.id);
  }

  async update(user: AuthUser, id: string, dto: UpdatePostDto) {
    const post = await this.prisma.post.findFirst({ where: { id, deletedAt: null } });
    if (!post) throw Errors.notFound('Bài viết');
    if (!(await this.access.can(user, 'POST_UPDATE', { ownerId: post.authorId, departmentId: post.departmentId, groupId: post.groupId }))) throw Errors.forbidden();
    if (post.groupId && dto.visibility) throw Errors.validation('Không đổi quyền xem của bài viết trong nhóm');

    const html = dto.content !== undefined ? sanitizeRichText(dto.content) : post.content;
    const text = dto.content !== undefined ? toPlainText(html) : post.contentText;
    const visibility = dto.visibility ?? post.visibility;
    if (visibility === 'DEPARTMENT' && !post.departmentId) throw Errors.validation('Bài viết không có phòng ban');
    const wasLive = post.status === 'PUBLISHED';
    let status = post.status;
    if (dto.publish && post.status === 'DRAFT') status = 'PUBLISHED';
    const willBeLive = status === 'PUBLISHED';
    const files = dto.attachmentKeys ? await this.uploads.resolveOwned(post.authorId, dto.attachmentKeys) : null;
    const mentionIds = dto.content !== undefined ? (await this.activeUserIds(extractMentionIds(html))).filter((u) => u !== post.authorId) : null;
    const viewerIds = visibility === 'CUSTOM' && dto.viewerIds ? (await this.activeUserIds(dto.viewerIds)).filter((u) => u !== post.authorId) : null;
    if (visibility === 'CUSTOM' && dto.visibility === 'CUSTOM' && (!viewerIds || viewerIds.length === 0)) throw Errors.validation('Cần chọn ít nhất một người được xem');

    await this.prisma.$transaction(async (tx) => {
      await tx.post.update({
        where: { id },
        data: {
          title: dto.title !== undefined ? sanitizePlain(dto.title) || null : undefined, content: html, contentText: text, visibility, status,
          commentsDisabled: dto.commentsDisabled, editedAt: wasLive || dto.content !== undefined ? new Date() : undefined,
          publishedAt: status === 'PUBLISHED' && !post.publishedAt ? new Date() : undefined,
        },
      });
      if (files) {
        const keep = await tx.postMedia.findMany({ where: { postId: id, type: 'LINK' } });
        await tx.postMedia.deleteMany({ where: { postId: id, type: { not: 'LINK' } } });
        await tx.postMedia.createMany({ data: this.mediaRows(files, []).map((m) => ({ ...(m as Prisma.PostMediaCreateManyInput), postId: id, sortOrder: (m.sortOrder ?? 0) + keep.length })) });
      }
      if (viewerIds) {
        await tx.postViewer.deleteMany({ where: { postId: id } });
        await tx.postViewer.createMany({ data: viewerIds.map((userId) => ({ postId: id, userId })) });
      } else if (visibility !== 'CUSTOM') await tx.postViewer.deleteMany({ where: { postId: id } });
      if (mentionIds) {
        await tx.postMention.deleteMany({ where: { postId: id } });
        await tx.postMention.createMany({ data: mentionIds.map((userId) => ({ postId: id, userId })) });
      }
      if (dto.content !== undefined || wasLive !== willBeLive) await this.syncHashtags(tx, id, text, wasLive, willBeLive);
    });
    await this.audit.log({ userId: user.id, action: 'POST_UPDATE', targetType: 'post', targetId: id, metadata: { fields: Object.keys(dto) } });
    return this.get(user, id);
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const post = await this.prisma.post.findFirst({ where: { id, deletedAt: null } });
    if (!post) throw Errors.notFound('Bài viết');
    if (!(await this.access.can(user, 'POST_DELETE', { ownerId: post.authorId, departmentId: post.departmentId, groupId: post.groupId }))) throw Errors.forbidden();
    await this.softDelete(id, post.status === 'PUBLISHED');
    await this.audit.log({ userId: user.id, action: 'POST_DELETE', targetType: 'post', targetId: id, metadata: { byAuthor: post.authorId === user.id } });
  }

  /** Shared by author delete and moderation. Keeps hashtag counters consistent. */
  async softDelete(id: string, wasLive: boolean): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.post.update({ where: { id }, data: { deletedAt: new Date(), isPinned: false, pinnedAt: null } });
      if (wasLive) {
        const tags = await tx.postHashtag.findMany({ where: { postId: id }, select: { hashtagId: true } });
        if (tags.length) await tx.hashtag.updateMany({ where: { id: { in: tags.map((t) => t.hashtagId) } }, data: { postCount: { decrement: 1 } } });
      }
    });
  }

  /** Moderation hide (keeps the row, removes it from feeds). */
  async hide(id: string): Promise<void> {
    const post = await this.prisma.post.findUnique({ where: { id } });
    if (!post || post.status !== 'PUBLISHED') return;
    await this.prisma.$transaction(async (tx) => {
      await tx.post.update({ where: { id }, data: { status: 'HIDDEN', isPinned: false, pinnedAt: null } });
      const tags = await tx.postHashtag.findMany({ where: { postId: id }, select: { hashtagId: true } });
      if (tags.length) await tx.hashtag.updateMany({ where: { id: { in: tags.map((t) => t.hashtagId) } }, data: { postCount: { decrement: 1 } } });
    });
  }

  private async moderatorOf(user: AuthUser, id: string) {
    const post = await this.prisma.post.findFirst({ where: { id, deletedAt: null } });
    if (!post) throw Errors.notFound('Bài viết');
    if (!(await this.access.can(user, 'POST_MODERATE', { ownerId: null, departmentId: post.departmentId, groupId: post.groupId }))) throw Errors.forbidden();
    return post;
  }

  async setPinned(user: AuthUser, id: string, pinned: boolean) {
    const post = await this.moderatorOf(user, id);
    if (pinned && post.status !== 'PUBLISHED') throw Errors.validation('Chỉ ghim được bài đã đăng');
    await this.prisma.post.update({ where: { id }, data: { isPinned: pinned, pinnedAt: pinned ? new Date() : null } });
    await this.audit.log({ userId: user.id, action: pinned ? 'POST_PIN' : 'POST_UNPIN', targetType: 'post', targetId: id });
    return this.get(user, id);
  }

  async approve(user: AuthUser, id: string) {
    const post = await this.moderatorOf(user, id);
    if (post.status !== 'PENDING_REVIEW') throw Errors.conflict('Bài viết không ở trạng thái chờ duyệt');
    await this.prisma.$transaction(async (tx) => {
      await tx.post.update({ where: { id }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
      const tags = await tx.postHashtag.findMany({ where: { postId: id }, select: { hashtagId: true } });
      if (tags.length) await tx.hashtag.updateMany({ where: { id: { in: tags.map((t) => t.hashtagId) } }, data: { postCount: { increment: 1 } } });
    });
    await this.notifications.notify({ recipientId: post.authorId, actorId: user.id, type: 'POST_APPROVED', targetType: 'POST', targetId: id, data: { postId: id } });
    await this.audit.log({ userId: user.id, action: 'POST_APPROVE', targetType: 'post', targetId: id });
    return this.get(user, id);
  }

  // ------------------------------------------------------------------ reactions & shares
  async react(user: AuthUser, id: string, type: 'LIKE' | 'LOVE' | 'HAHA' | 'WOW' | 'SAD' | 'ANGRY') {
    const post = await this.findVisible(user, id);
    if (post.status !== 'PUBLISHED' || post.deletedAt) throw Errors.conflict('Không thể thả cảm xúc cho bài viết này');
    const isNew = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.reaction.findUnique({ where: { userId_targetType_targetId: { userId: user.id, targetType: 'POST', targetId: id } } });
      if (existing) {
        if (existing.type !== type) await tx.reaction.update({ where: { id: existing.id }, data: { type } });
        return false;
      }
      await tx.reaction.create({ data: { userId: user.id, targetType: 'POST', targetId: id, type } });
      await tx.post.update({ where: { id }, data: { reactionCount: { increment: 1 } } });
      return true;
    });
    if (isNew) {
      await this.notifications.notify({ recipientId: post.authorId, actorId: user.id, type: 'POST_REACTION', targetType: 'POST', targetId: id, data: { postId: id, reaction: type } });
    }
    const fresh = await this.prisma.post.findUniqueOrThrow({ where: { id }, select: { reactionCount: true } });
    return { myReaction: type, reactionCount: fresh.reactionCount };
  }

  async unreact(user: AuthUser, id: string) {
    await this.findVisible(user, id);
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.reaction.deleteMany({ where: { userId: user.id, targetType: 'POST', targetId: id } });
      if (r.count > 0) await tx.post.update({ where: { id }, data: { reactionCount: { decrement: 1 } } });
    });
    const fresh = await this.prisma.post.findUniqueOrThrow({ where: { id }, select: { reactionCount: true } });
    return { myReaction: null, reactionCount: fresh.reactionCount };
  }

  async reactions(user: AuthUser, id: string, q: ReactionListQuery) {
    await this.findVisible(user, id);
    const where = { targetType: 'POST' as const, targetId: id, ...(q.type ? { type: q.type as 'LIKE' } : {}) };
    const [rows, summary] = await Promise.all([
      this.prisma.reaction.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...cursorArgs(q),
        select: { id: true, type: true, createdAt: true, user: { select: USER_BRIEF_SELECT } },
      }),
      this.prisma.reaction.groupBy({ by: ['type'], where: { targetType: 'POST', targetId: id }, _count: { _all: true } }),
    ]);
    const page = toPage(rows, q.limit);
    return {
      summary: Object.fromEntries(summary.map((s) => [s.type, s._count._all])),
      items: await Promise.all(page.items.map(async (r) => ({ id: r.id, type: r.type, createdAt: r.createdAt, user: await this.storage.brief(r.user) }))),
      pageInfo: page.pageInfo,
    };
  }

  async share(user: AuthUser, id: string, note?: string) {
    await this.findVisible(user, id);
    await this.prisma.$transaction([
      this.prisma.share.create({ data: { postId: id, userId: user.id, note: note ? sanitizePlain(note) || null : null } }),
      this.prisma.post.update({ where: { id }, data: { shareCount: { increment: 1 } } }),
    ]);
    const fresh = await this.prisma.post.findUniqueOrThrow({ where: { id }, select: { shareCount: true } });
    return { shareCount: fresh.shareCount };
  }
}
