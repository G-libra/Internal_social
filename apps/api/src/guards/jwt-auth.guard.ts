import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC } from '../common/decorators';
import { Errors } from '../common/errors';
import type { RequestWithUser } from '../common/types';
import { getEnv } from '../config/env';
import { AccessService } from '../modules/core/access.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly jwt: JwtService, private readonly access: AccessService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    if (ctx.getType() !== 'http') return true;
    const req = ctx.switchToHttp().getRequest<RequestWithUser>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw Errors.unauthenticated();
    let sub: string;
    try {
      ({ sub } = await this.jwt.verifyAsync<{ sub: string }>(header.slice(7), { secret: getEnv().jwtSecret }));
    } catch { throw Errors.unauthenticated(); }
    const user = await this.access.loadUser(sub);
    if (!user || user.status !== 'ACTIVE') throw Errors.unauthenticated();
    req.user = user;
    return true;
  }
}
