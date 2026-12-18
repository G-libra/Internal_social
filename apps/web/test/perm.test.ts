import { describe, expect, it } from 'vitest';
import { has, hasAny, hasScope, isStaff } from '@/lib/perm';
import type { SessionUser } from '@/lib/types';

const u = (permissions: SessionUser['permissions']): SessionUser => ({
  id: '1', employeeId: 'E', email: 'a@b.c', fullName: 'A', position: null, departmentId: null, avatarUrl: null, roles: [], permissions,
});

describe('permission helpers (UI hints only)', () => {
  it('has / hasScope / hasAny', () => {
    const user = u({ POST_DELETE: ['OWN', 'GROUP'], USER_VIEW: ['ALL'] });
    expect(has(user, 'POST_DELETE')).toBe(true);
    expect(has(user, 'POST_MODERATE')).toBe(false);
    expect(hasScope(user, 'POST_DELETE', 'GROUP')).toBe(true);
    expect(hasScope(user, 'POST_DELETE', 'ALL')).toBe(false);
    expect(hasAny(user, ['X', 'USER_VIEW'])).toBe(true);
  });
  it('isStaff only for admin-type permissions', () => {
    expect(isStaff(u({ POST_CREATE: ['ALL'] }))).toBe(false);
    expect(isStaff(u({ AUDIT_VIEW: ['ALL'] }))).toBe(true);
    expect(isStaff(null)).toBe(false);
  });
});
