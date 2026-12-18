import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { CurrentUser, Public } from '../../common/decorators';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/types';
import { getEnv } from '../../config/env';
import { ChangePasswordDto, ForgotPasswordDto, LoginDto, ResetPasswordDto } from './auth.dto';
import { AuthService } from './auth.service';

const COOKIE = 'rt';
const COOKIE_PATH = '/api/v1/auth';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  private meta(req: Request) { return { ip: req.ip, userAgent: String(req.headers['user-agent'] ?? '').slice(0, 512) }; }

  /**
   * CSRF defence for the two cookie-authenticated endpoints (the API itself uses Bearer tokens, which browsers never
   * attach automatically): SameSite=Strict cookie + mandatory custom header + Origin allow-list.
   */
  private assertSameOrigin(req: Request): void {
    if (req.headers['x-requested-with'] !== 'XMLHttpRequest') throw Errors.custom(403, 'CSRF_REJECTED', 'Yêu cầu bị từ chối');
    const origin = req.headers.origin;
    if (origin && !getEnv().corsOrigins.includes(origin)) throw Errors.custom(403, 'CSRF_REJECTED', 'Yêu cầu bị từ chối');
  }

  private setCookie(res: Response, token: string, persistent: boolean, maxAgeMs: number): void {
    res.cookie(COOKIE, token, {
      httpOnly: true, secure: getEnv().isProd, sameSite: 'strict', path: COOKIE_PATH,
      ...(persistent ? { maxAge: maxAgeMs } : {}),
    });
  }

  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('login') @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.login(dto, this.meta(req));
    this.setCookie(res, r.refreshToken, r.persistent, r.maxAgeMs);
    return { accessToken: r.accessToken, user: r.user };
  }

  @Public() @Throttle({ default: { limit: 30, ttl: 60_000 } }) @Post('refresh') @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertSameOrigin(req);
    try {
      const r = await this.auth.refresh((req.cookies as Record<string, string> | undefined)?.[COOKIE], this.meta(req));
      this.setCookie(res, r.refreshToken, r.persistent, r.maxAgeMs);
      return { accessToken: r.accessToken, user: r.user };
    } catch (e) {
      res.clearCookie(COOKIE, { path: COOKIE_PATH });
      throw e;
    }
  }

  @Public() @Post('logout') @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertSameOrigin(req);
    await this.auth.logout((req.cookies as Record<string, string> | undefined)?.[COOKIE]);
    res.clearCookie(COOKIE, { path: COOKIE_PATH });
    return null;
  }

  @Public() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('forgot-password') @HttpCode(200)
  async forgot(@Body() dto: ForgotPasswordDto) {
    await this.auth.forgotPassword(dto.email);
    return { message: 'Nếu email tồn tại, liên kết đặt lại mật khẩu đã được gửi.' };
  }

  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('reset-password') @HttpCode(200)
  async reset(@Body() dto: ResetPasswordDto) {
    await this.auth.resetPassword(dto.token, dto.newPassword);
    return null;
  }

  @ApiBearerAuth() @Get('me')
  async me(@CurrentUser() user: AuthUser) { return this.auth.sessionUser(user); }

  @ApiBearerAuth() @Post('change-password') @HttpCode(200)
  async change(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    await this.auth.changePassword(user.id, dto);
    return null;
  }
}
