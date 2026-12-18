import type { Scope, SessionUser } from './types';

export const has = (u: SessionUser | null | undefined, code: string): boolean => (u?.permissions[code]?.length ?? 0) > 0;
export const hasScope = (u: SessionUser | null | undefined, code: string, scope: Scope): boolean => !!u?.permissions[code]?.includes(scope);
export const hasAny = (u: SessionUser | null | undefined, codes: string[]): boolean => codes.some((c) => has(u, c));
/** UI hint only. The API is the authority and re-checks every action. */
export const isStaff = (u: SessionUser | null | undefined): boolean =>
  hasAny(u, ['USER_CREATE', 'USER_UPDATE', 'REPORT_RESOLVE', 'AUDIT_VIEW', 'ROLE_MANAGE', 'SYSTEM_SETTING']);
