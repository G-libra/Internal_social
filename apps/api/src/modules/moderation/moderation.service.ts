import { Injectable } from '@nestjs/common';
import { ModerationAction, Prisma, ReportTarget } from '@prisma/client';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/types';
import { sanitizePlain } from '../../common/utils/text';
import { PrismaService } from '../../database/prisma.service';
import { AccessService } from '../core/access.service';
import { AuditService } from '../core/audit.service';
import { NotificationsService } from '../core/notifications.service';
import { StorageService, USER_BRIEF_SELECT } from '../core/storage.service';
import { CommentsService } from '../comments/comments.service';
import { PostsService } from '../posts/posts.service';
import { CreateReportDto, ReportQuery, ResolveReportDto } from './moderation.dto';

@Injectable()
export class ModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly posts: PostsService,
    private readonly comments: CommentsService,
  ) {}

  async create(user: AuthUser, dto: CreateReportDto) {
    let ownerId: string;
    if (dto.targetType === 'POST') {
      ownerId = (await this.posts.assertVisible(user, dto.targetId)).authorId;
    } else if (dto.targetType === 'COMMENT') {
      const c = await this.prisma.comment.findFirst({ where: { id: dto.targetId, deletedAt: null }, select: { authorId: true, postId: true } });
      if (!c) throw Errors.notFound('Bình luận');
      await this.posts.assertVisible(user, c.postId);
      ownerId = c.authorId;
    } else {
      const u = await this.prisma.user.findFirst({ where: { id: dto.targetId, deletedAt: null }, select: { id: true } });
      if (!u) throw Errors.notFound('Người dùng');
      ownerId = u.id;
    }
    if (ownerId === user.id) throw Errors.validation('Không thể báo cáo nội dung của chính bạn');
    try {
      const r = await this.prisma.report.create({
        data: { reporterId: user.id, targetType: dto.targetType, targetId: dto.targetId, reason: dto.reason, details: dto.details ? sanitizePlain(dto.details) : null },
      });
      await this.audit.log({ userId: user.id, action: 'REPORT_CREATE', targetType: dto.targetType.toLowerCase(), targetId: dto.targetId, metadata: { reason: dto.reason } });
      return { id: r.id, status: r.status };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw Errors.conflict('Bạn đã báo cáo nội dung này và đang chờ xử lý');
      throw e;
    }
  }

  private async scopeGroups(user: AuthUser): Promise<string[] | null> {
    if (this.access.hasAll(user, 'REPORT_VIEW')) return null;
    return [...(await this.access.ctxFor(user)).managedGroups];
  }

  async list(user: AuthUser, q: ReportQuery) {
    const groups = await this.scopeGroups(user);
    const status = q.status ?? null;
    const type = q.targetType ?? null;
    let ids: string[];
    let total: number;
    if (groups === null) {
      const where: Prisma.ReportWhereInput = { ...(status ? { status } : {}), ...(type ? { targetType: type } : {}) };
      const [t, rows] = await Promise.all([
        this.prisma.report.count({ where }),
        this.prisma.report.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize, select: { id: true } }),
      ]);
      total = t; ids = rows.map((r) => r.id);
    } else {
      const filter = Prisma.sql`
        (${status}::report_status IS NULL OR r.status = ${status}::report_status)
        AND (${type}::report_target IS NULL OR r.target_type = ${type}::report_target)
        AND (
          (r.target_type = 'POST' AND EXISTS (SELECT 1 FROM posts p WHERE p.id = r.target_id AND p.group_id = ANY(${groups}::uuid[])))
          OR (r.target_type = 'COMMENT' AND EXISTS (SELECT 1 FROM comments c JOIN posts p ON p.id = c.post_id WHERE c.id = r.target_id AND p.group_id = ANY(${groups}::uuid[])))
        )`;
      const [[{ n }], rows] = await Promise.all([
        this.prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM reports r WHERE ${filter}`,
        this.prisma.$queryRaw<{ id: string }[]>`SELECT r.id FROM reports r WHERE ${filter} ORDER BY r.created_at DESC, r.id DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`,
      ]);
      total = n; ids = rows.map((r) => r.id);
    }
    return { items: await this.hydrate(ids), total, page: q.page, pageSize: q.pageSize };
  }

  async get(user: AuthUser, id: string) {
    await this.assertCanSee(user, id);
    return (await this.hydrate([id]))[0];
  }

  private async assertCanSee(user: AuthUser, id: string) {
    const groups = await this.scopeGroups(user);
    const r = await this.prisma.report.findUnique({ where: { id } });
    if (!r) throw Errors.notFound('Báo cáo');
    if (groups === null) return r;
    const groupId = await this.targetGroup(r.targetType, r.targetId);
    if (!groupId || !groups.includes(groupId)) throw Errors.notFound('Báo cáo');
    return r;
  }

  private async targetGroup(type: ReportTarget, id: string): Promise<string | null> {
    if (type === 'POST') return (await this.prisma.post.findUnique({ where: { id }, select: { groupId: true } }))?.groupId ?? null;
    if (type === 'COMMENT') return (await this.prisma.comment.findUnique({ where: { id }, select: { post: { select: { groupId: true } } } }))?.post.groupId ?? null;
    return null;
  }

  /** Attach reporter + target preview using one query per entity type (no N+1). */
  private async hydrate(ids: string[]) {
    if (!ids.length) return [];
    const reports = await this.prisma.report.findMany({
      where: { id: { in: ids } },
      include: { reporter: { select: USER_BRIEF_SELECT }, resolvedBy: { select: USER_BRIEF_SELECT }, assignee: { select: USER_BRIEF_SELECT } },
    });
    reports.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    const of = (t: ReportTarget) => reports.filter((r) => r.targetType === t).map((r) => r.targetId);
    const [posts, comments, users] = await Promise.all([
      this.prisma.post.findMany({ where: { id: { in: of('POST') } }, select: { id: true, title: true, contentText: true, status: true, deletedAt: true, author: { select: USER_BRIEF_SELECT } } }),
      this.prisma.comment.findMany({ where: { id: { in: of('COMMENT') } }, select: { id: true, content: true, postId: true, deletedAt: true, author: { select: USER_BRIEF_SELECT } } }),
      this.prisma.user.findMany({ where: { id: { in: of('USER') } }, select: { ...USER_BRIEF_SELECT, status: true } }),
    ]);
    const postBy = new Map(posts.map((p) => [p.id, p]));
    const commentBy = new Map(comments.map((c) => [c.id, c]));
    const userBy = new Map(users.map((u) => [u.id, u]));
    return Promise.all(reports.map(async (r) => {
      let target: unknown = null;
      if (r.targetType === 'POST' && postBy.has(r.targetId)) {
        const p = postBy.get(r.targetId)!;
        target = { kind: 'POST', id: p.id, title: p.title, snippet: p.contentText.slice(0, 300), status: p.status, deleted: !!p.deletedAt, author: await this.storage.brief(p.author) };
      } else if (r.targetType === 'COMMENT' && commentBy.has(r.targetId)) {
        const c = commentBy.get(r.targetId)!;
        target = { kind: 'COMMENT', id: c.id, postId: c.postId, snippet: c.content.slice(0, 300), deleted: !!c.deletedAt, author: await this.storage.brief(c.author) };
      } else if (r.targetType === 'USER' && userBy.has(r.targetId)) {
        const u = userBy.get(r.targetId)!;
        target = { kind: 'USER', status: u.status, user: await this.storage.brief(u) };
      }
      return {
        id: r.id, targetType: r.targetType, targetId: r.targetId, reason: r.reason, details: r.details, status: r.status,
        actionTaken: r.actionTaken, resolutionNote: r.resolutionNote, createdAt: r.createdAt, resolvedAt: r.resolvedAt,
        reporter: await this.storage.brief(r.reporter), assignee: r.assignee ? await this.storage.brief(r.assignee) : null,
        resolvedBy: r.resolvedBy ? await this.storage.brief(r.resolvedBy) : null, target,
      };
    }));
  }

  async assign(user: AuthUser, id: string) {
    const r = await this.assertCanSee(user, id);
    if (r.status === 'RESOLVED' || r.status === 'DISMISSED') throw Errors.conflict('Báo cáo đã được xử lý');
    await this.prisma.report.update({ where: { id }, data: { status: 'IN_REVIEW', assigneeId: user.id } });
    return (await this.hydrate([id]))[0];
  }

  /** Workflow: Report -> Review -> Approve(dismiss) / Hide / Delete / Warn / Suspend, with audit trail. */
  async resolve(user: AuthUser, id: string, dto: ResolveReportDto) {
    if (!this.access.hasAll(user, 'REPORT_RESOLVE')) throw Errors.forbidden();
    const report = await this.prisma.report.findUnique({ where: { id } });
    if (!report) throw Errors.notFound('Báo cáo');
    if (report.status === 'RESOLVED' || report.status === 'DISMISSED') throw Errors.conflict('Báo cáo đã được xử lý');

    const authorId = await this.targetAuthor(report.targetType, report.targetId);
    const note = dto.note ? sanitizePlain(dto.note) : null;
    if ((dto.action === 'HIDE' || dto.action === 'DELETE') && report.targetType === 'USER') throw Errors.validation('Hành động này không áp dụng cho người dùng');

    switch (dto.action) {
      case 'APPROVE': break;
      case 'HIDE':
        if (report.targetType === 'POST') await this.posts.hide(report.targetId); else await this.comments.softDelete(report.targetId);
        break;
      case 'DELETE': {
        if (report.targetType === 'POST') {
          const p = await this.prisma.post.findUnique({ where: { id: report.targetId } });
          if (p && !p.deletedAt) await this.posts.softDelete(p.id, p.status === 'PUBLISHED');
        } else await this.comments.softDelete(report.targetId);
        break;
      }
      case 'WARN':
        if (authorId) {
          await this.notifications.notify({
            recipientId: authorId, actorId: user.id, type: 'MODERATION_WARNING', targetType: report.targetType, targetId: report.targetId,
            data: { reason: report.reason, note, targetType: report.targetType },
          });
        }
        break;
      case 'SUSPEND': {
        if (!authorId) throw Errors.notFound('Người dùng');
        if (authorId === user.id) throw Errors.forbidden();
        const target = await this.access.loadUser(authorId);
        if (target?.roles.includes('SUPER_ADMIN')) throw Errors.forbidden('Không thể đình chỉ Super Admin');
        await this.prisma.$transaction([
          this.prisma.user.update({ where: { id: authorId }, data: { status: 'SUSPENDED' } }),
          this.prisma.refreshToken.updateMany({ where: { userId: authorId, revokedAt: null }, data: { revokedAt: new Date() } }),
        ]);
        this.access.invalidate(authorId);
        break;
      }
    }

    const now = new Date();
    const status = dto.action === 'APPROVE' ? 'DISMISSED' : 'RESOLVED';
    // close every open report about the same target with the same decision
    await this.prisma.report.updateMany({
      where: { targetType: report.targetType, targetId: report.targetId, status: { in: ['OPEN', 'IN_REVIEW'] } },
      data: { status, resolvedById: user.id, resolvedAt: now, actionTaken: dto.action as ModerationAction, resolutionNote: note },
    });
    await this.audit.log({
      userId: user.id, action: 'CONTENT_MODERATED', targetType: report.targetType.toLowerCase(), targetId: report.targetId,
      metadata: { reportId: id, decision: dto.action, reason: report.reason, note },
    });
    return (await this.hydrate([id]))[0];
  }

  private async targetAuthor(type: ReportTarget, id: string): Promise<string | null> {
    if (type === 'POST') return (await this.prisma.post.findUnique({ where: { id }, select: { authorId: true } }))?.authorId ?? null;
    if (type === 'COMMENT') return (await this.prisma.comment.findUnique({ where: { id }, select: { authorId: true } }))?.authorId ?? null;
    return id;
  }
}
