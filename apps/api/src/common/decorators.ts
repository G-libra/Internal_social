import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthUser, RequestWithUser } from './types';

export const IS_PUBLIC = 'isPublic';
export const PERMISSIONS_KEY = 'permissions';

/** Skip authentication for this route. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Require at least ONE of the permission codes (scope is enforced inside the service via AccessService). */
export const RequirePermission = (...codes: string[]) => SetMetadata(PERMISSIONS_KEY, codes);
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest<RequestWithUser>().user;
});
