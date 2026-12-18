import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/types';
import { PrismaService } from '../../database/prisma.service';
import { AccessService } from '../core/access.service';
import { AuditService } from '../core/audit.service';
import { SettingsService } from '../core/settings.service';
import { StorageService, USER_BRIEF_SELECT } from '../core/storage.service';
import { AuditQuery, SetRolePermissionsDto, StatsQuery } from './admin.dto';

type Range = StatsQuery['range'];
// Whitelisted constants only: these fragments are interpolated with Prisma.raw, never user input.
const RANGES: Record<Range, { interval: string; unit: string; step: string }> = {
  day: { interval: '24 hours', unit: 'hour', step: '1 hour' },
  week: { interval: '7 days', unit: 'day', step: '1 day' },
  month: { interval: '30 days', unit: 'day', step: '1 day' },
  quarter: { interval: '90 days', unit: 'week', step: '1 week' },
  year: { interval: '365 days', unit: 'month', step: '1 month' },
};
const SUPER = 'SUPER_ADMIN';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly storage: StorageService,
  ) {}

  /** One bucketed series (zero-filled via generate_series). `table`/`ts`/`agg` come from the code below, never from requests. */
  private series(r: Range, table: string, ts: string, opts: { where?: string; agg?: string } = {}) {
    const c = RANGES[r];
    return this.prisma.$queryRaw<{ bucket: Date; value: number }[]>(Prisma.sql`
      WITH b AS (
        SELECT generate_series(date_trunc(${c.unit}, now() - ${c.interval}::interval), date_trunc(${c.unit}, now()), ${c.step}::interval) AS t
      )
      SELECT b.t AS bucket, COALESCE(${Prisma.raw(opts.agg ?? 'count(x.*)')}, 0)::int AS value
        FROM b LEFT JOIN ${Prisma.raw(table)} x
          ON date_trunc(${c.unit}, x.${Prisma.raw(ts)}) = b.t ${Prisma.raw(opts.where ? `AND ${opts.where}` : '')}
       GROUP BY b.t ORDER BY b.t`);
  }

  async stats(q: StatsQuery) {
    const r = q.range;
    const interval = RANGES[r].interval;
    const [kpi, userGrowth, postGrowth, reactions, comments, shares, active, reportsSeries, reportStatus, newUsers] = await Promise.all([
      this.prisma.$queryRaw<Record<string, number | bigint>[]>`
        SELECT
          (SELECT count(*) FROM users WHERE deleted_at IS NULL)::int AS "totalUsers",
          (SELECT count(*) FROM users WHERE deleted_at IS NULL AND status = 'ACTIVE')::int AS "activeUsers",
          (SELECT count(*) FROM posts WHERE deleted_at IS NULL AND status = 'PUBLISHED')::int AS "totalPosts",
          (SELECT count(*) FROM posts WHERE deleted_at IS NULL AND status = 'PUBLISHED' AND published_at >= date_trunc('day', now()))::int AS "postsToday",
          (SELECT count(*) FROM comments WHERE deleted_at IS NULL)::int AS "comments",
          (SELECT count(*) FROM reports WHERE status IN ('OPEN','IN_REVIEW'))::int AS "openReports",
          (SELECT count(*) FROM groups WHERE deleted_at IS NULL)::int AS "groups",
          ((SELECT COALESCE(sum(size_bytes), 0) FROM document_versions)
            + (SELECT COALESCE(sum(size_bytes), 0) FROM post_media)
            + (SELECT COALESCE(sum(size_bytes), 0) FROM message_attachments))::float8 AS "storageBytes"`,
      this.series(r, 'users', 'created_at', { where: 'x.deleted_at IS NULL' }),
      this.series(r, 'posts', 'published_at', { where: "x.status = 'PUBLISHED' AND x.deleted_at IS NULL" }),
      this.series(r, 'reactions', 'created_at'),
      this.series(r, 'comments', 'created_at', { where: 'x.deleted_at IS NULL' }),
      this.series(r, 'shares', 'created_at'),
      this.series(r, 'audit_logs', 'created_at', { where: "x.action = 'LOGIN'", agg: 'count(DISTINCT x.user_id)' }),
      this.series(r, 'reports', 'created_at'),
      this.prisma.$queryRaw<{ status: string; n: number }[]>`
        SELECT status::text AS status, count(*)::int AS n FROM reports WHERE created_at >= now() - ${interval}::interval GROUP BY status`,
      this.prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM users WHERE deleted_at IS NULL AND created_at >= now() - ${interval}::interval`,
    ]);
    const sum = (a: { bucket: Date; value: number }[], b: { bucket: Date; value: number }[], c: { bucket: Date; value: number }[]) => a.map((x, i) => ({ bucket: x.bucket, value: x.value + (b[i]?.value ?? 0) + (c[i]?.value ?? 0) }));
    return {
      range: r,
      kpi: { ...kpi[0], newUsers: newUsers[0].n },
      charts: {
        userGrowth, postGrowth, activeUsers: active,
        engagement: sum(reactions, comments, shares),
        moderation: { created: reportsSeries, byStatus: reportStatus },
      },
    };
  }

  async auditLogs(q: AuditQuery) {
    const where: Prisma.AuditLogWhereInput = {
      ...(q.userId ? { userId: q.userId } : {}), ...(q.action ? { action: q.action } : {}), ...(q.targetType ? { targetType: q.targetType } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) } } : {}),
    };
    const rows = await this.prisma.auditLog.findMany({
      where, orderBy: { id: 'desc' }, take: q.limit + 1, ...(q.cursor ? { cursor: { id: BigInt(q.cursor) }, skip: 1 } : {}),
    });
    const hasMore = rows.length > q.limit;
    const items = hasMore ? rows.slice(0, q.limit) : rows;
    const userIds = [...new Set(items.map((i) => i.userId).filter((x): x is string => !!x))];
    const users = userIds.length ? await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: USER_BRIEF_SELECT }) : [];
    const by = new Map(users.map((u) => [u.id, u]));
    return {
      items: await Promise.all(items.map(async (a) => ({
        id: a.id.toString(), action: a.action, targetType: a.targetType, targetId: a.targetId, ip: a.ip, userAgent: a.userAgent,
        requestId: a.requestId, metadata: a.metadata, createdAt: a.createdAt,
        user: a.userId && by.has(a.userId) ? await this.storage.brief(by.get(a.userId)!) : a.userId ? { id: a.userId, fullName: '(đã xóa)' } : null,
      }))),
      pageInfo: { nextCursor: hasMore ? items[items.length - 1].id.toString() : null, hasMore },
    };
  }

  // ------------------------------------------------------------------ roles & permission matrix
  async roles() {
    const [roles, perms, counts] = await Promise.all([
      this.prisma.role.findMany({ orderBy: { code: 'asc' }, include: { permissions: { include: { permission: { select: { code: true } } } } } }),
      this.prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { code: 'asc' }] }),
      this.prisma.userRole.groupBy({ by: ['roleId'], _count: { _all: true } }),
    ]);
    const count = new Map(counts.map((c) => [c.roleId, c._count._all]));
    return {
      permissions: perms.map((p) => ({ code: p.code, module: p.module, description: p.description })),
      roles: roles.map((r) => ({
        id: r.id, code: r.code, name: r.name, description: r.description, isSystem: r.isSystem, userCount: count.get(r.id) ?? 0,
        locked: r.code === SUPER,
        permissions: r.permissions.map((rp) => ({ code: rp.permission.code, scope: rp.scope })),
      })),
    };
  }

  async setRolePermissions(actor: AuthUser, roleId: string, dto: SetRolePermissionsDto) {
    const role = await this.prisma.role.findUnique({ where: { id: roleId }, include: { permissions: { include: { permission: { select: { code: true } } } } } });
    if (!role) throw Errors.notFound('Vai trò');
    if (role.code === SUPER) throw Errors.forbidden('Không thể thay đổi quyền của Super Admin');
    const codes = new Set<string>();
    for (const g of dto.permissions) {
      if (codes.has(g.code)) throw Errors.validation(`Quyền ${g.code} bị trùng`);
      codes.add(g.code);
    }
    const perms = await this.prisma.permission.findMany({ where: { code: { in: [...codes] } } });
    if (perms.length !== codes.size) throw Errors.validation('Có quyền không tồn tại');
    const idOf = new Map(perms.map((p) => [p.code, p.id]));
    const before = role.permissions.map((p) => `${p.permission.code}:${p.scope}`).sort();
    await this.prisma.$transaction([
      this.prisma.rolePermission.deleteMany({ where: { roleId } }),
      this.prisma.rolePermission.createMany({ data: dto.permissions.map((g) => ({ roleId, permissionId: idOf.get(g.code)!, scope: g.scope })) }),
    ]);
    this.access.invalidate(); // every cached identity may be affected
    const after = dto.permissions.map((g) => `${g.code}:${g.scope}`).sort();
    await this.audit.log({
      userId: actor.id, action: 'PERMISSION_CHANGED', targetType: 'role', targetId: roleId,
      metadata: { role: role.code, added: after.filter((x) => !before.includes(x)), removed: before.filter((x) => !after.includes(x)) },
    });
    return this.roles();
  }

  // ------------------------------------------------------------------ settings
  async allSettings() { return this.settings.all(); }

  async updateSetting(actor: AuthUser, key: string, value: unknown) {
    const row = await this.prisma.systemSetting.findUnique({ where: { key } });
    if (!row) throw Errors.notFound('Cấu hình');
    const kind = (v: unknown) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);
    if (kind(value) !== kind(row.value)) throw Errors.validation(`Giá trị phải có kiểu ${kind(row.value)}`);
    await this.settings.set(key, value as Prisma.InputJsonValue, actor.id);
    await this.audit.log({ userId: actor.id, action: 'SETTING_CHANGED', targetType: 'setting', targetId: key, metadata: { from: row.value as Prisma.InputJsonValue, to: value as Prisma.InputJsonValue } });
    return this.allSettings();
  }
}
