import { AccessService, ScopeCtx } from '../../src/modules/core/access.service';
import type { AuthUser, Scope } from '../../src/common/types';

const svc = new AccessService(null as never);
const user = (perms: Record<string, Scope[]>): AuthUser => ({
  id: 'u1', employeeId: 'E1', email: 'u@x', fullName: 'U', position: null, departmentId: 'd1', avatarKey: null, status: 'ACTIVE', roles: [], perms,
});
const ctx: ScopeCtx = { managedGroups: new Set(['g1']), deptSubtree: new Set(['d1', 'd2']) };

describe('AccessService.allows (scope evaluation)', () => {
  it('denies when the permission is absent', () => {
    expect(svc.allows(user({}), ctx, 'POST_DELETE', { ownerId: 'u1' })).toBe(false);
  });
  it('ALL allows anything', () => {
    expect(svc.allows(user({ POST_DELETE: ['ALL'] }), ctx, 'POST_DELETE', { ownerId: 'other', departmentId: 'zzz' })).toBe(true);
  });
  it('OWN allows only own resources', () => {
    const u = user({ POST_UPDATE: ['OWN'] });
    expect(svc.allows(u, ctx, 'POST_UPDATE', { ownerId: 'u1' })).toBe(true);
    expect(svc.allows(u, ctx, 'POST_UPDATE', { ownerId: 'u2', departmentId: 'd1' })).toBe(false);
  });
  it('DEPARTMENT covers the department subtree and own items', () => {
    const u = user({ POST_UPDATE: ['DEPARTMENT'] });
    expect(svc.allows(u, ctx, 'POST_UPDATE', { ownerId: 'u2', departmentId: 'd2' })).toBe(true);
    expect(svc.allows(u, ctx, 'POST_UPDATE', { ownerId: 'u2', departmentId: 'd9' })).toBe(false);
    expect(svc.allows(u, ctx, 'POST_UPDATE', { ownerId: 'u1', departmentId: 'd9' })).toBe(true);
  });
  it('GROUP covers only groups the user manages', () => {
    const u = user({ POST_MODERATE: ['GROUP'] });
    expect(svc.allows(u, ctx, 'POST_MODERATE', { groupId: 'g1' })).toBe(true);
    expect(svc.allows(u, ctx, 'POST_MODERATE', { groupId: 'g2' })).toBe(false);
    expect(svc.allows(u, ctx, 'POST_MODERATE', {})).toBe(false);
  });
  it('multiple scopes combine (any match wins)', () => {
    const u = user({ POST_DELETE: ['OWN', 'GROUP'] });
    expect(svc.allows(u, ctx, 'POST_DELETE', { ownerId: 'x', groupId: 'g1' })).toBe(true);
  });
  it('hasAll / has reflect granted scopes', () => {
    const u = user({ A: ['GROUP'], B: ['ALL'] });
    expect(svc.has(u, 'A')).toBe(true);
    expect(svc.hasAll(u, 'A')).toBe(false);
    expect(svc.hasAll(u, 'B')).toBe(true);
    expect(svc.has(u, 'C')).toBe(false);
  });
});
