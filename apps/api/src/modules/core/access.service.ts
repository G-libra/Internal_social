import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import type { AuthUser, Resource, Scope } from '../../common/types';

export interface ScopeCtx { managedGroups: Set<string>; deptSubtree: Set<string> }

const TTL = 30_000;

export interface VisibilityOpts {
  /** column holding the creator: authorId | organizerId | uploadedById */
  ownerField: string;
  groups?: boolean;
  viewers?: boolean;
}

@Injectable()
export class AccessService {
  private users = new Map<string, { exp: number; user: AuthUser }>();
  private trees = new Map<string, { exp: number; sub: Set<string>; anc: Set<string> }>();
  constructor(private readonly prisma: PrismaService) {}

  /** Drop cached identity/permissions (call after role, permission or status changes). */
  invalidate(userId?: string): void {
    if (userId) this.users.delete(userId); else this.users.clear();
  }

  async loadUser(id: string): Promise<AuthUser | null> {
    const hit = this.users.get(id);
    if (hit && hit.exp > Date.now()) return hit.user;
    const u = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true, employeeId: true, email: true, fullName: true, position: true, departmentId: true,
        avatarKey: true, status: true, lockedUntil: true,
        roles: { select: { role: { select: { code: true, permissions: { select: { scope: true, permission: { select: { code: true } } } } } } } },
      },
    });
    if (!u) { this.users.delete(id); return null; }
    const perms: Record<string, Scope[]> = {};
    const roles: string[] = [];
    for (const ur of u.roles) {
      roles.push(ur.role.code);
      for (const rp of ur.role.permissions) {
        const list = (perms[rp.permission.code] ??= []);
        if (!list.includes(rp.scope)) list.push(rp.scope);
      }
    }
    // Contextual roles: being a group owner/admin/moderator or a department manager implies GROUP_ADMIN / DEPARTMENT_MANAGER
    // permissions (still limited by scope in the services). Cached up to TTL; call invalidate() after membership changes.
    const [groupStaff, managesDept] = await Promise.all([
      this.prisma.groupMember.findFirst({
        where: { userId: id, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN', 'MODERATOR'] }, group: { deletedAt: null } }, select: { groupId: true },
      }),
      this.prisma.department.findFirst({ where: { managerId: id }, select: { id: true } }),
    ]);
    const implicit = [groupStaff ? 'GROUP_ADMIN' : null, managesDept ? 'DEPARTMENT_MANAGER' : null].filter((c): c is string => !!c && !roles.includes(c));
    if (implicit.length) {
      const extra = await this.prisma.role.findMany({
        where: { code: { in: implicit } },
        select: { code: true, permissions: { select: { scope: true, permission: { select: { code: true } } } } },
      });
      for (const r of extra) {
        roles.push(r.code);
        for (const rp of r.permissions) {
          const list = (perms[rp.permission.code] ??= []);
          if (!list.includes(rp.scope)) list.push(rp.scope);
        }
      }
    }
    const locked = u.lockedUntil !== null && u.lockedUntil.getTime() > Date.now();
    const user: AuthUser = {
      id: u.id, employeeId: u.employeeId, email: u.email, fullName: u.fullName, position: u.position,
      departmentId: u.departmentId, avatarKey: u.avatarKey, status: locked && u.status === 'ACTIVE' ? 'LOCKED' : u.status,
      roles, perms,
    };
    this.users.set(id, { exp: Date.now() + TTL, user });
    return user;
  }

  has(user: AuthUser, code: string): boolean { return (user.perms[code]?.length ?? 0) > 0; }
  hasAll(user: AuthUser, code: string): boolean { return !!user.perms[code]?.includes('ALL'); }

  async departmentTree(deptId: string) {
    const hit = this.trees.get(deptId);
    if (hit && hit.exp > Date.now()) return hit;
    const [sub, anc] = await Promise.all([
      this.prisma.$queryRaw<{ id: string }[]>`
        WITH RECURSIVE t AS (SELECT id FROM departments WHERE id = ${deptId}::uuid
          UNION SELECT d.id FROM departments d JOIN t ON d.parent_id = t.id) SELECT id FROM t`,
      this.prisma.$queryRaw<{ id: string }[]>`
        WITH RECURSIVE t AS (SELECT id, parent_id FROM departments WHERE id = ${deptId}::uuid
          UNION SELECT d.id, d.parent_id FROM departments d JOIN t ON d.id = t.parent_id) SELECT id FROM t`,
    ]);
    const entry = { exp: Date.now() + 60_000, sub: new Set(sub.map((r) => r.id)), anc: new Set(anc.map((r) => r.id)) };
    this.trees.set(deptId, entry);
    return entry;
  }

  /** Context needed to evaluate DEPARTMENT/GROUP scopes synchronously for many resources. */
  async ctxFor(user: AuthUser): Promise<ScopeCtx> {
    const [members, tree] = await Promise.all([
      this.prisma.groupMember.findMany({
        where: { userId: user.id, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN', 'MODERATOR'] }, group: { deletedAt: null } },
        select: { groupId: true },
      }),
      user.departmentId ? this.departmentTree(user.departmentId) : Promise.resolve(null),
    ]);
    return { managedGroups: new Set(members.map((m) => m.groupId)), deptSubtree: tree?.sub ?? new Set() };
  }

  /** Does ANY scope the user holds for `code` cover this resource? DEPARTMENT and GROUP scopes include OWN. */
  allows(user: AuthUser, ctx: ScopeCtx, code: string, res: Resource): boolean {
    const scopes = user.perms[code];
    if (!scopes?.length) return false;
    const own = !!res.ownerId && res.ownerId === user.id;
    return scopes.some((s) => {
      if (s === 'ALL') return true;
      if (s === 'OWN') return own;
      if (s === 'DEPARTMENT') return own || (!!res.departmentId && ctx.deptSubtree.has(res.departmentId));
      return own || (!!res.groupId && ctx.managedGroups.has(res.groupId));
    });
  }

  async can(user: AuthUser, code: string, res: Resource): Promise<boolean> {
    if (this.hasAll(user, code)) return true;
    return this.allows(user, await this.ctxFor(user), code, res);
  }

  /**
   * Prisma OR-clauses implementing the four visibility levels (INTERNAL / DEPARTMENT / GROUP / CUSTOM).
   * A DEPARTMENT item is visible to members of that department and of its sub-departments.
   */
  async visibleClauses(user: AuthUser, o: VisibilityOpts): Promise<Record<string, unknown>[]> {
    const or: Record<string, unknown>[] = [{ visibility: 'INTERNAL' }, { [o.ownerField]: user.id }];
    if (user.departmentId) {
      const { anc } = await this.departmentTree(user.departmentId);
      or.push({ visibility: 'DEPARTMENT', departmentId: { in: [...anc] } });
    }
    if (o.groups) {
      or.push({ visibility: 'GROUP', group: { deletedAt: null, members: { some: { userId: user.id, status: 'ACTIVE' } } } });
    }
    if (o.viewers) or.push({ visibility: 'CUSTOM', viewers: { some: { userId: user.id } } });
    return or;
  }
}
