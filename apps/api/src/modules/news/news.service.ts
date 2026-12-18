import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '../../common/errors';
import { cursorArgs, toPage } from '../../common/pagination';
import type { AuthUser } from '../../common/types';
import { sanitizePlain, sanitizeRichText } from '../../common/utils/text';
import { PrismaService } from '../../database/prisma.service';
import { AccessService } from '../core/access.service';
import { AuditService } from '../core/audit.service';
import { RealtimeService } from '../core/realtime.service';
import { StorageService, USER_BRIEF_SELECT } from '../core/storage.service';
import { CreateNewsDto, NewsListQuery, UpdateNewsDto } from './news.dto';

const INCLUDE = { author: { select: USER_BRIEF_SELECT } } satisfies Prisma.NewsInclude;
type Row = Prisma.NewsGetPayload<{ include: typeof INCLUDE }>;

@Injectable()
export class NewsService {
  private readonly logger = new Logger(NewsService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly rt: RealtimeService,
  ) {}

  private async view(n: Row, full = false) {
    return {
      id: n.id, type: n.type, title: n.title, summary: n.summary, content: full ? n.content : undefined, visibility: n.visibility,
      departmentId: n.departmentId, status: n.status, isFeatured: n.isFeatured, isPinned: n.isPinned, publishAt: n.publishAt,
      publishedAt: n.publishedAt, expiresAt: n.expiresAt, viewCount: n.viewCount, createdAt: n.createdAt,
      coverUrl: await this.storage.sign(n.coverKey), author: await this.storage.brief(n.author),
    };
  }

  private async visibleWhere(user: AuthUser): Promise<Prisma.NewsWhereInput> {
    const clauses = (await this.access.visibleClauses(user, { ownerField: 'authorId' })) as Prisma.NewsWhereInput[];
    return { deletedAt: null, status: 'PUBLISHED', AND: [{ OR: clauses }, { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }] };
  }

  async list(user: AuthUser, q: NewsListQuery) {
    const rows = await this.prisma.news.findMany({
      where: { AND: [await this.visibleWhere(user)], ...(q.type ? { type: q.type } : {}), ...(q.featured ? { isFeatured: true } : {}) },
      orderBy: [{ isPinned: 'desc' }, { publishedAt: 'desc' }, { id: 'desc' }], include: INCLUDE, ...cursorArgs(q),
    });
    const page = toPage(rows, q.limit);
    return { items: await Promise.all(page.items.map((n) => this.view(n))), pageInfo: page.pageInfo };
  }

  async byIds(user: AuthUser, ids: string[]) {
    if (!ids.length) return [];
    const rows = await this.prisma.news.findMany({ where: { id: { in: ids }, AND: [await this.visibleWhere(user)] }, include: INCLUDE });
    rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    return Promise.all(rows.map((n) => this.view(n)));
  }

  async assertVisible(user: AuthUser, id: string): Promise<Row> {
    const n = await this.prisma.news.findFirst({ where: { id, AND: [await this.visibleWhere(user)] }, include: INCLUDE });
    if (!n) throw Errors.notFound('Tin tức');
    return n;
  }

  async get(user: AuthUser, id: string) {
    const n = await this.assertVisible(user, id);
    await this.prisma.news.update({ where: { id }, data: { viewCount: { increment: 1 } } });
    return this.view(n, true);
  }

  /** Management list: everything in scope (ALL = every item, otherwise own items), including drafts/scheduled/expired. */
  async manage(user: AuthUser, q: NewsListQuery) {
    const rows = await this.prisma.news.findMany({
      where: { deletedAt: null, ...(this.access.hasAll(user, 'NEWS_PUBLISH') ? {} : { authorId: user.id }), ...(q.type ? { type: q.type } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: INCLUDE, ...cursorArgs(q),
    });
    const page = toPage(rows, q.limit);
    return { items: await Promise.all(page.items.map((n) => this.view(n))), pageInfo: page.pageInfo };
  }

  private async scopeCheck(user: AuthUser, departmentId: string | null) {
    if (!(await this.access.can(user, 'NEWS_PUBLISH', { departmentId }))) throw Errors.forbidden('Bạn chỉ được đăng tin trong phạm vi phòng ban của mình');
  }

  async create(user: AuthUser, dto: CreateNewsDto) {
    const visibility = dto.visibility ?? 'INTERNAL';
    const departmentId = visibility === 'DEPARTMENT' ? dto.departmentId ?? user.departmentId : null;
    if (visibility === 'DEPARTMENT' && !departmentId) throw Errors.validation('Cần chọn phòng ban');
    await this.scopeCheck(user, departmentId);
    const status = dto.status ?? 'DRAFT';
    const now = new Date();
    const publishAt = dto.publishAt ? new Date(dto.publishAt) : null;
    if (status === 'SCHEDULED' && (!publishAt || publishAt <= now)) throw Errors.validation('Thời điểm xuất bản phải ở tương lai');
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    if (expiresAt && expiresAt <= (publishAt ?? now)) throw Errors.validation('Thời điểm hết hạn phải sau thời điểm xuất bản');
    if (dto.coverKey && !dto.coverKey.startsWith(`uploads/${user.id}/`)) throw Errors.validation('Ảnh bìa không hợp lệ');
    const n = await this.prisma.news.create({
      data: {
        type: dto.type, title: sanitizePlain(dto.title), summary: dto.summary ? sanitizePlain(dto.summary) : null, content: sanitizeRichText(dto.content),
        authorId: user.id, departmentId, visibility, status, isFeatured: dto.isFeatured ?? false, isPinned: dto.isPinned ?? false,
        publishAt: status === 'PUBLISHED' ? now : publishAt, publishedAt: status === 'PUBLISHED' ? now : null, expiresAt, coverKey: dto.coverKey ?? null,
      },
      include: INCLUDE,
    });
    if (status === 'PUBLISHED') await this.sideEffects(n);
    await this.audit.log({ userId: user.id, action: 'NEWS_CREATE', targetType: 'news', targetId: n.id, metadata: { status } });
    return this.view(n, true);
  }

  async update(user: AuthUser, id: string, dto: UpdateNewsDto) {
    const cur = await this.prisma.news.findFirst({ where: { id, deletedAt: null }, include: INCLUDE });
    if (!cur) throw Errors.notFound('Tin tức');
    await this.scopeCheck(user, cur.departmentId);
    if (!this.access.hasAll(user, 'NEWS_PUBLISH') && cur.authorId !== user.id) throw Errors.forbidden();
    const publishing = dto.status === 'PUBLISHED' && cur.status !== 'PUBLISHED';
    if (dto.status === 'SCHEDULED' && !(dto.publishAt ? new Date(dto.publishAt) > new Date() : cur.publishAt && cur.publishAt > new Date())) {
      throw Errors.validation('Thời điểm xuất bản phải ở tương lai');
    }
    const n = await this.prisma.news.update({
      where: { id },
      data: {
        type: dto.type, title: dto.title ? sanitizePlain(dto.title) : undefined, summary: dto.summary !== undefined ? sanitizePlain(dto.summary) : undefined,
        content: dto.content !== undefined ? sanitizeRichText(dto.content) : undefined, status: dto.status, isFeatured: dto.isFeatured, isPinned: dto.isPinned,
        publishAt: publishing ? new Date() : dto.publishAt ? new Date(dto.publishAt) : undefined, publishedAt: publishing ? new Date() : undefined,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : undefined,
        coverKey: dto.coverKey !== undefined && dto.coverKey.startsWith(`uploads/`) ? dto.coverKey : undefined,
      },
      include: INCLUDE,
    });
    if (publishing) await this.sideEffects(n);
    await this.audit.log({ userId: user.id, action: 'NEWS_UPDATE', targetType: 'news', targetId: id, metadata: { fields: Object.keys(dto) } });
    return this.view(n, true);
  }

  async remove(user: AuthUser, id: string) {
    const cur = await this.prisma.news.findFirst({ where: { id, deletedAt: null } });
    if (!cur) throw Errors.notFound('Tin tức');
    await this.scopeCheck(user, cur.departmentId);
    if (!this.access.hasAll(user, 'NEWS_PUBLISH') && cur.authorId !== user.id) throw Errors.forbidden();
    await this.prisma.news.update({ where: { id }, data: { deletedAt: new Date(), isPinned: false } });
    await this.audit.log({ userId: user.id, action: 'NEWS_DELETE', targetType: 'news', targetId: id });
  }

  /** Scheduler entry point: publish due items exactly once (guarded by status in the WHERE clause). */
  async publishDue(): Promise<number> {
    const due = await this.prisma.news.findMany({ where: { status: 'SCHEDULED', publishAt: { lte: new Date() }, deletedAt: null }, include: INCLUDE });
    let n = 0;
    for (const item of due) {
      const r = await this.prisma.news.updateMany({ where: { id: item.id, status: 'SCHEDULED' }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
      if (r.count === 1) { n++; await this.sideEffects(item); }
    }
    return n;
  }

  /** ANNOUNCEMENT / POLICY items notify the whole audience with a single bulk insert per 1000 users. */
  private async sideEffects(n: Row): Promise<void> {
    try {
      this.rt.broadcast('news:new', { id: n.id, title: n.title, type: n.type });
      if (n.type !== 'ANNOUNCEMENT' && n.type !== 'POLICY') return;
      const where: Prisma.UserWhereInput = { status: 'ACTIVE', deletedAt: null, id: { not: n.authorId } };
      if (n.visibility === 'DEPARTMENT' && n.departmentId) where.departmentId = { in: [...(await this.access.departmentTree(n.departmentId)).sub] };
      const users = await this.prisma.user.findMany({ where, select: { id: true } });
      for (let i = 0; i < users.length; i += 1000) {
        await this.prisma.notification.createMany({
          data: users.slice(i, i + 1000).map((u) => ({
            recipientId: u.id, actorId: n.authorId, type: 'ANNOUNCEMENT' as const, targetType: 'NEWS', targetId: n.id, data: { newsId: n.id, title: n.title },
          })),
        });
      }
      this.rt.broadcast('notification:refresh', {});
    } catch (e) {
      this.logger.error(`news side effects failed: ${(e as Error).message}`);
    }
  }
}
