import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { parse } from 'csv-parse/sync';
import { Errors } from '../../common/errors';
import { cursorArgs, toPage } from '../../common/pagination';
import type { AuthUser } from '../../common/types';
import { ascii } from '../../common/utils/text';
import { PrismaService } from '../../database/prisma.service';
import { AccessService } from '../core/access.service';
import { AuditService } from '../core/audit.service';
import { NotificationsService } from '../core/notifications.service';
import { StorageService } from '../core/storage.service';
import { AuthService } from '../auth/auth.service';
import { AdminUserQuery, AssignRolesDto, CreateUserDto, UpdateUserDto, UserDirectoryQuery } from './users.dto';

const PUBLIC_SELECT = {
  id: true, employeeId: true, fullName: true, position: true, departmentId: true, avatarKey: true, coverKey: true,
  email: true, phone: true, joinDate: true, workLocation: true, bio: true, skills: true, interests: true, settings: true,
  followerCount: true, followingCount: true, status: true, createdAt: true, lastLoginAt: true,
  department: { select: { id: true, name: true } },
} satisfies Prisma.UserSelect;
type UserRow = Prisma.UserGetPayload<{ select: typeof PUBLIC_SELECT }>;

const MAX_IMPORT_ROWS = 2000;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly auth: AuthService,
  ) {}

  /** Respect per-user privacy settings; admins/self always see everything. */
  private async view(u: UserRow, actor: AuthUser, full = false) {
    const privacy = ((u.settings as Record<string, unknown> | null)?.privacy ?? {}) as { showEmail?: boolean; showPhone?: boolean };
    const privileged = full || u.id === actor.id || this.access.hasAll(actor, 'USER_UPDATE');
    return {
      id: u.id, employeeId: u.employeeId, fullName: u.fullName, position: u.position, department: u.department,
      avatarUrl: await this.storage.sign(u.avatarKey), coverUrl: await this.storage.sign(u.coverKey),
      email: privileged || privacy.showEmail !== false ? u.email : null,
      phone: privileged || privacy.showPhone !== false ? u.phone : null,
      joinDate: u.joinDate, workLocation: u.workLocation, bio: u.bio, skills: u.skills, interests: u.interests,
      followerCount: u.followerCount, followingCount: u.followingCount, status: privileged ? u.status : undefined,
      privacy: u.id === actor.id ? { showEmail: privacy.showEmail !== false, showPhone: privacy.showPhone !== false } : undefined,
    };
  }

  /** Accent-insensitive name/ID search; returns ids ranked by relevance. */
  async searchIds(q: string, limit = 100): Promise<string[]> {
    const term = ascii(q.toLowerCase()).replace(/[^a-z0-9\s]/g, ' ').trim();
    if (!term) return [];
    const like = `%${term.replace(/\s+/g, '%')}%`;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM users
       WHERE deleted_at IS NULL
         AND (search_vector @@ plainto_tsquery('simple', immutable_unaccent(${term}))
              OR immutable_unaccent(lower(full_name)) LIKE ${like}
              OR lower(employee_id) LIKE ${like})
       ORDER BY ts_rank(search_vector, plainto_tsquery('simple', immutable_unaccent(${term}))) DESC, full_name ASC
       LIMIT ${limit}`;
    return rows.map((r) => r.id);
  }

  async directory(actor: AuthUser, q: UserDirectoryQuery) {
    if (q.q) {
      const ids = await this.searchIds(q.q);
      const rows = await this.prisma.user.findMany({
        where: { id: { in: ids }, status: 'ACTIVE', deletedAt: null, ...(q.departmentId ? { departmentId: q.departmentId } : {}) },
        select: PUBLIC_SELECT,
      });
      rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      return { items: await Promise.all(rows.slice(0, q.limit).map((u) => this.view(u, actor))), pageInfo: { nextCursor: null, hasMore: false } };
    }
    const rows = await this.prisma.user.findMany({
      where: { status: 'ACTIVE', deletedAt: null, ...(q.departmentId ? { departmentId: q.departmentId } : {}) },
      select: PUBLIC_SELECT, orderBy: [{ fullName: 'asc' }, { id: 'asc' }], ...cursorArgs(q),
    });
    const page = toPage(rows, q.limit);
    return { items: await Promise.all(page.items.map((u) => this.view(u, actor))), pageInfo: page.pageInfo };
  }

  /** Joined within the last 60 days (right-hand "Nhân viên mới" panel). */
  async newcomers(actor: AuthUser) {
    const since = new Date(Date.now() - 60 * 86_400_000);
    const rows = await this.prisma.user.findMany({
      where: { status: 'ACTIVE', deletedAt: null, joinDate: { gte: since } }, orderBy: [{ joinDate: 'desc' }, { id: 'asc' }], take: 8, select: PUBLIC_SELECT,
    });
    return Promise.all(rows.map((u) => this.view(u, actor)));
  }

  async briefs(ids: string[]) {
    const rows = await this.prisma.user.findMany({ where: { id: { in: ids }, status: 'ACTIVE', deletedAt: null }, select: { id: true, fullName: true, position: true, avatarKey: true } });
    return Promise.all(rows.map((r) => this.storage.brief(r)));
  }

  async getProfile(actor: AuthUser, id: string) {
    const u = await this.prisma.user.findFirst({ where: { id, deletedAt: null }, select: PUBLIC_SELECT });
    if (!u || (u.status !== 'ACTIVE' && !this.access.has(actor, 'USER_UPDATE') && u.id !== actor.id)) throw Errors.notFound('Người dùng');
    const [follow, postCount] = await Promise.all([
      this.prisma.follow.findUnique({ where: { followerId_followeeId: { followerId: actor.id, followeeId: id } } }),
      this.prisma.post.count({ where: { authorId: id, status: 'PUBLISHED', deletedAt: null, visibility: 'INTERNAL' } }),
    ]);
    return { ...(await this.view(u, actor)), isFollowing: !!follow, isMe: u.id === actor.id, postCount };
  }

  private async assertManageable(actor: AuthUser, targetId: string) {
    const target = await this.prisma.user.findFirst({
      where: { id: targetId, deletedAt: null },
      select: { id: true, departmentId: true, roles: { select: { role: { select: { code: true } } } } },
    });
    if (!target) throw Errors.notFound('Người dùng');
    if (target.roles.some((r) => r.role.code === 'SUPER_ADMIN') && !actor.roles.includes('SUPER_ADMIN') && target.id !== actor.id) {
      throw Errors.forbidden('Chỉ Super Admin được thao tác trên Super Admin');
    }
    return target;
  }

  async update(actor: AuthUser, id: string, dto: UpdateUserDto) {
    const target = await this.assertManageable(actor, id);
    const canBasic = await this.access.can(actor, 'USER_UPDATE', { ownerId: target.id, departmentId: target.departmentId });
    if (!canBasic) throw Errors.forbidden();
    const privileged = await this.access.can(actor, 'USER_UPDATE', { departmentId: target.departmentId });
    const wantsPrivileged = [dto.fullName, dto.position, dto.departmentId, dto.joinDate].some((v) => v !== undefined);
    if (wantsPrivileged && !privileged) throw Errors.forbidden('Bạn không được sửa các trường này');
    if (dto.departmentId !== undefined && !this.access.hasAll(actor, 'USER_UPDATE')) throw Errors.forbidden('Chỉ quản trị viên được chuyển phòng ban');
    for (const key of [dto.avatarKey, dto.coverKey]) {
      if (key !== undefined && !key.startsWith(`uploads/${target.id}/`)) throw Errors.validation('Tệp ảnh không hợp lệ');
    }
    if (dto.departmentId && !(await this.prisma.department.findUnique({ where: { id: dto.departmentId } }))) throw Errors.notFound('Phòng ban');

    const current = await this.prisma.user.findUniqueOrThrow({ where: { id }, select: { settings: true } });
    const settings = { ...((current.settings as Record<string, unknown>) ?? {}), ...(dto.privacy ? { privacy: dto.privacy } : {}) };
    const data: Prisma.UserUncheckedUpdateInput = {
      phone: dto.phone, bio: dto.bio, skills: dto.skills, interests: dto.interests, workLocation: dto.workLocation,
      avatarKey: dto.avatarKey, coverKey: dto.coverKey, fullName: dto.fullName, position: dto.position, departmentId: dto.departmentId,
      joinDate: dto.joinDate ? new Date(dto.joinDate) : undefined, settings: settings as Prisma.InputJsonValue,
    };
    await this.prisma.user.update({ where: { id }, data });
    this.access.invalidate(id);
    await this.audit.log({ userId: actor.id, action: 'USER_UPDATE', targetType: 'user', targetId: id, metadata: { fields: Object.keys(dto) } });
    return this.getProfile(actor, id);
  }

  private async resolveRoles(actor: AuthUser, codes: string[] | undefined): Promise<string[]> {
    const wanted = [...new Set(['EMPLOYEE', ...(codes ?? [])])];
    if (wanted.includes('SUPER_ADMIN') && !actor.roles.includes('SUPER_ADMIN')) throw Errors.forbidden('Chỉ Super Admin được cấp vai trò Super Admin');
    const roles = await this.prisma.role.findMany({ where: { code: { in: wanted } }, select: { id: true, code: true } });
    if (roles.length !== wanted.length) throw Errors.validation('Vai trò không hợp lệ');
    return roles.map((r) => r.id);
  }

  async create(actor: AuthUser, dto: CreateUserDto) {
    if (dto.departmentId && !(await this.prisma.department.findUnique({ where: { id: dto.departmentId } }))) throw Errors.notFound('Phòng ban');
    const roleIds = await this.resolveRoles(actor, dto.roleCodes);
    const user = await this.prisma.user.create({
      data: {
        employeeId: dto.employeeId.trim(), email: dto.email.trim().toLowerCase(), fullName: dto.fullName.trim(), phone: dto.phone,
        departmentId: dto.departmentId, position: dto.position, joinDate: dto.joinDate ? new Date(dto.joinDate) : null,
        status: 'PENDING', passwordHash: null, roles: { create: roleIds.map((roleId) => ({ roleId })) },
      },
    });
    await this.auth.sendResetLink(user.id, user.email, 'Kích hoạt tài khoản');
    await this.audit.log({ userId: actor.id, action: 'USER_CREATE', targetType: 'user', targetId: user.id, metadata: { email: user.email } });
    return this.getProfile(actor, user.id);
  }

  /** CSV import (header: employee_id,email,full_name,phone,department_code,position,join_date). Excel users: "Save as CSV (UTF-8)". */
  async importCsv(actor: AuthUser, buffer: Buffer) {
    let records: Record<string, string>[];
    try {
      records = parse(buffer, { columns: (h: string[]) => h.map((x) => x.trim().toLowerCase()), skip_empty_lines: true, trim: true, bom: true });
    } catch { throw Errors.validation('Tệp CSV không đọc được'); }
    if (records.length > MAX_IMPORT_ROWS) throw Errors.validation(`Tối đa ${MAX_IMPORT_ROWS} dòng mỗi lần import`);
    const depts = new Map((await this.prisma.department.findMany({ select: { id: true, code: true } })).map((d) => [d.code.toLowerCase(), d.id]));
    const employeeRole = await this.prisma.role.findUniqueOrThrow({ where: { code: 'EMPLOYEE' } });
    const result = { created: 0, skipped: 0, errors: [] as { row: number; message: string }[] };
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    for (const [i, r] of records.entries()) {
      const row = i + 2; // header is row 1
      const email = (r.email ?? '').toLowerCase();
      if (!r.employee_id || !emailRe.test(email) || !r.full_name) { result.errors.push({ row, message: 'Thiếu employee_id/email/full_name hoặc email sai' }); continue; }
      let departmentId: string | null = null;
      if (r.department_code) {
        departmentId = depts.get(r.department_code.toLowerCase()) ?? null;
        if (!departmentId) { result.errors.push({ row, message: `Không có phòng ban ${r.department_code}` }); continue; }
      }
      const joinDate = r.join_date ? new Date(r.join_date) : null;
      if (joinDate && Number.isNaN(joinDate.getTime())) { result.errors.push({ row, message: 'join_date sai định dạng (YYYY-MM-DD)' }); continue; }
      try {
        const u = await this.prisma.user.create({
          data: {
            employeeId: r.employee_id.slice(0, 32), email, fullName: r.full_name.slice(0, 120), phone: r.phone?.slice(0, 20) || null,
            departmentId, position: r.position?.slice(0, 120) || null, joinDate, status: 'PENDING',
            roles: { create: [{ roleId: employeeRole.id }] },
          },
        });
        await this.auth.sendResetLink(u.id, u.email, 'Kích hoạt tài khoản');
        result.created++;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') { result.skipped++; result.errors.push({ row, message: 'Email hoặc mã nhân viên đã tồn tại' }); }
        else result.errors.push({ row, message: 'Lỗi không xác định' });
      }
    }
    await this.audit.log({ userId: actor.id, action: 'USER_IMPORT', metadata: { created: result.created, skipped: result.skipped, errors: result.errors.length } });
    return result;
  }

  private async setStatus(actor: AuthUser, id: string, status: 'ACTIVE' | 'INACTIVE' | 'LOCKED', action: string) {
    if (id === actor.id) throw Errors.forbidden('Không thể thay đổi trạng thái của chính bạn');
    const target = await this.assertManageable(actor, id);
    if (!(await this.access.can(actor, 'USER_UPDATE', { departmentId: target.departmentId }))) throw Errors.forbidden();
    await this.prisma.user.update({
      where: { id },
      data: { status, ...(status === 'ACTIVE' ? { lockedUntil: null, failedLoginCount: 0 } : {}) },
    });
    if (status !== 'ACTIVE') await this.prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    this.access.invalidate(id);
    await this.audit.log({ userId: actor.id, action, targetType: 'user', targetId: id });
    return { id, status };
  }
  lock(actor: AuthUser, id: string) { return this.setStatus(actor, id, 'LOCKED', 'USER_LOCKED'); }
  unlock(actor: AuthUser, id: string) { return this.setStatus(actor, id, 'ACTIVE', 'USER_UNLOCKED'); }
  disable(actor: AuthUser, id: string) { return this.setStatus(actor, id, 'INACTIVE', 'USER_DISABLED'); }

  async remove(actor: AuthUser, id: string) {
    if (id === actor.id) throw Errors.forbidden('Không thể xóa chính bạn');
    await this.assertManageable(actor, id);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: { deletedAt: new Date(), status: 'INACTIVE', email: `${id}@deleted.invalid`, employeeId: `DEL-${id.slice(0, 8)}`, phone: null, passwordHash: null, bio: null },
      }),
      this.prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    this.access.invalidate(id);
    await this.audit.log({ userId: actor.id, action: 'USER_DELETE', targetType: 'user', targetId: id });
  }

  async adminResetPassword(actor: AuthUser, id: string) {
    const target = await this.assertManageable(actor, id);
    if (!(await this.access.can(actor, 'USER_UPDATE', { departmentId: target.departmentId }))) throw Errors.forbidden();
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id }, select: { email: true } });
    await this.auth.sendResetLink(id, u.email, 'Đặt lại mật khẩu do quản trị viên yêu cầu');
    await this.audit.log({ userId: actor.id, action: 'USER_PASSWORD_RESET_SENT', targetType: 'user', targetId: id });
  }

  async assignRoles(actor: AuthUser, id: string, dto: AssignRolesDto) {
    // Role assignment is an ALL-scope capability: OWN/DEPARTMENT scopes of USER_UPDATE must never allow self-promotion.
    if (!this.access.hasAll(actor, 'USER_UPDATE')) throw Errors.forbidden();
    const target = await this.assertManageable(actor, id);
    const current = target.roles.map((r) => r.role.code);
    const roleIds = await this.resolveRoles(actor, dto.roleCodes);
    const nextCodes = new Set(['EMPLOYEE', ...dto.roleCodes]);
    if (current.includes('SUPER_ADMIN') && !nextCodes.has('SUPER_ADMIN')) {
      const count = await this.prisma.userRole.count({ where: { role: { code: 'SUPER_ADMIN' }, user: { deletedAt: null, status: 'ACTIVE' } } });
      if (count <= 1) throw Errors.conflict('Phải còn ít nhất một Super Admin');
    }
    await this.prisma.$transaction([
      this.prisma.userRole.deleteMany({ where: { userId: id } }),
      this.prisma.userRole.createMany({ data: roleIds.map((roleId) => ({ userId: id, roleId })) }),
    ]);
    this.access.invalidate(id);
    await this.audit.log({ userId: actor.id, action: 'ROLE_ASSIGNED', targetType: 'user', targetId: id, metadata: { from: current, to: [...nextCodes] } });
    return { id, roles: [...nextCodes] };
  }

  async follow(actor: AuthUser, id: string) {
    if (id === actor.id) throw Errors.validation('Không thể tự theo dõi chính mình');
    const target = await this.prisma.user.findFirst({ where: { id, deletedAt: null, status: 'ACTIVE' }, select: { id: true } });
    if (!target) throw Errors.notFound('Người dùng');
    const created = await this.prisma.$transaction(async (tx) => {
      const r = await tx.follow.createMany({ data: [{ followerId: actor.id, followeeId: id }], skipDuplicates: true });
      if (r.count > 0) {
        await tx.user.update({ where: { id }, data: { followerCount: { increment: 1 } } });
        await tx.user.update({ where: { id: actor.id }, data: { followingCount: { increment: 1 } } });
      }
      return r.count > 0;
    });
    if (created) await this.notifications.notify({ recipientId: id, actorId: actor.id, type: 'NEW_FOLLOWER', targetType: 'USER', targetId: actor.id });
    return { following: true };
  }

  async unfollow(actor: AuthUser, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.follow.deleteMany({ where: { followerId: actor.id, followeeId: id } });
      if (r.count > 0) {
        await tx.user.update({ where: { id }, data: { followerCount: { decrement: 1 } } });
        await tx.user.update({ where: { id: actor.id }, data: { followingCount: { decrement: 1 } } });
      }
    });
    return { following: false };
  }

  async follows(actor: AuthUser, id: string, kind: 'followers' | 'following') {
    const rows = await this.prisma.follow.findMany({
      where: kind === 'followers' ? { followeeId: id } : { followerId: id },
      orderBy: { createdAt: 'desc' }, take: 100,
      select: { follower: { select: PUBLIC_SELECT }, followee: { select: PUBLIC_SELECT } },
    });
    return Promise.all(rows.map((r) => this.view(kind === 'followers' ? r.follower : r.followee, actor)));
  }

  /** Admin listing: every status, with roles. */
  async adminList(actor: AuthUser, q: AdminUserQuery) {
    const ids = q.q ? await this.searchIds(q.q, 500) : null;
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(ids ? { id: { in: ids } } : {}),
      ...(q.departmentId ? { departmentId: q.departmentId } : {}),
      ...(q.status ? { status: q.status as Prisma.EnumUserStatusFilter['equals'] } : {}),
      ...(q.role ? { roles: { some: { role: { code: q.role } } } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where, orderBy: [{ fullName: 'asc' }, { id: 'asc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize,
        select: { ...PUBLIC_SELECT, roles: { select: { role: { select: { code: true } } } } },
      }),
    ]);
    const items = await Promise.all(rows.map(async (u) => ({ ...(await this.view(u, actor, true)), roles: u.roles.map((r) => r.role.code), lastLoginAt: u.lastLoginAt, createdAt: u.createdAt })));
    return { items, total, page: q.page, pageSize: q.pageSize };
  }
}
