import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../common/decorators';
import { Errors } from '../common/errors';
import type { RequestWithUser } from '../common/types';
import { AccessService } from '../modules/core/access.service';

/** Coarse gate: the user must hold at least one listed permission in ANY scope. Resource-level scope is checked in services. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly access: AccessService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[] | undefined>(PERMISSIONS_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (!required?.length) return true;
    const user = ctx.switchToHttp().getRequest<RequestWithUser>().user;
    if (!user || !required.some((c) => this.access.has(user, c))) throw Errors.forbidden();
    return true;
  }
}
