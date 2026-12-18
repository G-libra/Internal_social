import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/types';
import { getEnv } from '../../config/env';
import { PrismaService } from '../../database/prisma.service';
import { AccessService } from '../core/access.service';
import { AuditService } from '../core/audit.service';
import { MailService } from '../core/mail.service';
import { SettingsService } from '../core/settings.service';
import { StorageService } from '../core/storage.service';
import { ChangePasswordDto, LoginDto } from './auth.dto';

export interface ClientMeta { ip?: string; userAgent?: string }
const SESSION_TTL_MS = 12 * 3_600_000; // non-"remember me" sessions
const RESET_TTL_MS = 30 * 60_000;
const invalid = () => Errors.custom(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng');

@Injectable()
export class AuthService {
  private dummyHash?: string;
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly access: AccessService,
    private readonly storage: StorageService,
  ) {}

  private hashToken(raw: string): string {
    return createHmac('sha256', getEnv().refreshSecret).update(raw).digest('hex');
  }

  /** Burn comparable CPU time for unknown accounts so response time does not reveal which emails exist. */
  private async fakeVerify(password: string): Promise<void> {
    this.dummyHash ??= await argon2.hash('dummy-password-for-timing', { type: argon2.argon2id });
    await argon2.verify(this.dummyHash, password).catch(() => false);
  }

  private async verifyCaptcha(token: string | undefined, ip?: string): Promise<boolean> {
    const secret = getEnv().captchaSecret;
    if (!secret) return true; // CAPTCHA disabled until CAPTCHA_SECRET is configured (Cloudflare Turnstile)
    if (!token) return false;
    try {
      const body = new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) });
      const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
      return ((await r.json()) as { success?: boolean }).success === true;
    } catch { return false; }
  }

  async login(dto: LoginDto, meta: ClientMeta) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({ where: { email, deletedAt: null } });
    if (!user || !user.passwordHash) {
      await this.fakeVerify(dto.password);
      await this.audit.log({ action: 'LOGIN_FAILED', metadata: { email, reason: 'unknown_account' } });
      throw invalid();
    }
    const [maxFailed, lockMinutes, captchaAfter] = await Promise.all([
      this.settings.get('auth.maxFailedLogins', 5),
      this.settings.get('auth.lockMinutes', 15),
      this.settings.get('auth.captchaAfterFailures', 3),
    ]);
    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      await this.audit.log({ userId: user.id, action: 'LOGIN_BLOCKED', metadata: { reason: 'locked' } });
      throw Errors.custom(403, 'ACCOUNT_LOCKED', `Tài khoản tạm khóa đến ${user.lockedUntil.toISOString()}`);
    }
    if (user.failedLoginCount >= captchaAfter && getEnv().captchaSecret && !(await this.verifyCaptcha(dto.captchaToken, meta.ip))) {
      throw Errors.custom(400, 'CAPTCHA_REQUIRED', 'Vui lòng xác minh CAPTCHA');
    }

    if (!(await argon2.verify(user.passwordHash, dto.password).catch(() => false))) {
      const updated = await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: { increment: 1 } } });
      const lock = updated.failedLoginCount >= maxFailed;
      if (lock) {
        await this.prisma.user.update({ where: { id: user.id }, data: { lockedUntil: new Date(now.getTime() + lockMinutes * 60_000), failedLoginCount: 0 } });
        this.access.invalidate(user.id);
      }
      await this.audit.log({ userId: user.id, action: lock ? 'ACCOUNT_AUTO_LOCKED' : 'LOGIN_FAILED', metadata: { failures: updated.failedLoginCount } });
      const err = invalid();
      if (!lock && updated.failedLoginCount >= captchaAfter && getEnv().captchaSecret) {
        throw Errors.custom(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng; cần xác minh CAPTCHA');
      }
      throw err;
    }

    if (user.status !== 'ACTIVE') {
      await this.audit.log({ userId: user.id, action: 'LOGIN_BLOCKED', metadata: { reason: user.status } });
      throw Errors.custom(403, 'ACCOUNT_DISABLED', user.status === 'PENDING' ? 'Tài khoản chưa được kích hoạt' : 'Tài khoản đã bị vô hiệu hóa hoặc khóa');
    }

    await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now } });
    const authUser = await this.access.loadUser(user.id);
    if (!authUser) throw Errors.unauthenticated();
    const familyId = randomUUID();
    const ttl = dto.remember ? (await this.settings.get('auth.refreshTokenDays', 7)) * 86_400_000 : SESSION_TTL_MS;
    const refresh = await this.createRefreshToken(user.id, familyId, ttl, meta);
    await this.audit.log({ userId: user.id, action: 'LOGIN', metadata: { remember: !!dto.remember } });
    return { accessToken: await this.signAccess(user.id), refreshToken: refresh, persistent: !!dto.remember, maxAgeMs: ttl, user: await this.sessionUser(authUser) };
  }

  private async signAccess(userId: string): Promise<string> {
    const minutes = await this.settings.get('auth.accessTokenMinutes', 15);
    return this.jwt.signAsync({ sub: userId }, { secret: getEnv().jwtSecret, expiresIn: minutes * 60 });
  }

  private async createRefreshToken(userId: string, familyId: string, ttlMs: number, meta: ClientMeta): Promise<string> {
    const raw = randomBytes(48).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        userId, familyId, tokenHash: this.hashToken(raw), expiresAt: new Date(Date.now() + ttlMs),
        ip: meta.ip?.slice(0, 64) ?? null, userAgent: meta.userAgent?.slice(0, 512) ?? null,
      },
    });
    return raw;
  }

  /** Rotating refresh. Presenting an already-used token means theft or replay: the whole token family is revoked. */
  async refresh(raw: string | undefined, meta: ClientMeta) {
    if (!raw) throw Errors.unauthenticated();
    const tok = await this.prisma.refreshToken.findUnique({ where: { tokenHash: this.hashToken(raw) } });
    if (!tok) throw Errors.unauthenticated();
    const now = new Date();
    const revokeFamily = async (reason: string) => {
      await this.prisma.refreshToken.updateMany({ where: { familyId: tok.familyId, revokedAt: null }, data: { revokedAt: now } });
      await this.audit.log({ userId: tok.userId, action: 'REFRESH_TOKEN_REUSE', metadata: { reason, familyId: tok.familyId } });
    };
    if (tok.revokedAt) { await revokeFamily('reused'); throw Errors.unauthenticated(); }
    if (tok.expiresAt <= now) throw Errors.unauthenticated();
    const user = await this.access.loadUser(tok.userId);
    if (!user || user.status !== 'ACTIVE') throw Errors.unauthenticated();

    const claimed = await this.prisma.refreshToken.updateMany({ where: { id: tok.id, revokedAt: null }, data: { revokedAt: now } });
    if (claimed.count === 0) { await revokeFamily('race'); throw Errors.unauthenticated(); }
    const ttl = tok.expiresAt.getTime() - tok.createdAt.getTime();
    const next = await this.createRefreshToken(tok.userId, tok.familyId, ttl, meta);
    return { accessToken: await this.signAccess(tok.userId), refreshToken: next, persistent: ttl > SESSION_TTL_MS + 3_600_000, maxAgeMs: ttl, user: await this.sessionUser(user) };
  }

  async logout(raw: string | undefined): Promise<void> {
    if (!raw) return;
    const tok = await this.prisma.refreshToken.findUnique({ where: { tokenHash: this.hashToken(raw) } });
    if (!tok) return;
    await this.prisma.refreshToken.updateMany({ where: { familyId: tok.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit.log({ userId: tok.userId, action: 'LOGOUT' });
  }

  async forgotPassword(emailRaw: string): Promise<void> {
    const user = await this.prisma.user.findFirst({ where: { email: emailRaw.trim().toLowerCase(), deletedAt: null, status: { in: ['ACTIVE', 'PENDING'] } } });
    if (!user) return; // identical response either way: no account enumeration
    await this.sendResetLink(user.id, user.email, 'Đặt lại mật khẩu');
    await this.audit.log({ userId: user.id, action: 'PASSWORD_RESET_REQUESTED' });
  }

  /** Also used by admin "reset password" and user import (activation link). */
  async sendResetLink(userId: string, email: string, subject: string): Promise<void> {
    const raw = randomBytes(32).toString('base64url');
    await this.prisma.passwordResetToken.deleteMany({ where: { userId, usedAt: null } });
    await this.prisma.passwordResetToken.create({ data: { userId, tokenHash: this.hashToken(raw), expiresAt: new Date(Date.now() + RESET_TTL_MS) } });
    const link = `${getEnv().appUrl}/reset-password?token=${raw}`;
    await this.mail.send(email, subject, `Nhấp vào liên kết sau để đặt mật khẩu (hiệu lực 30 phút):\n${link}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này.`);
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const rec = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash: this.hashToken(token) } });
    if (!rec || rec.usedAt || rec.expiresAt <= new Date()) throw Errors.custom(400, 'INVALID_TOKEN', 'Liên kết không hợp lệ hoặc đã hết hạn');
    const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: rec.userId },
        data: { passwordHash, passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null, mustChangePassword: false },
      }),
      this.prisma.user.updateMany({ where: { id: rec.userId, status: 'PENDING' }, data: { status: 'ACTIVE' } }),
      this.prisma.passwordResetToken.update({ where: { id: rec.id }, data: { usedAt: new Date() } }),
      this.prisma.refreshToken.updateMany({ where: { userId: rec.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    this.access.invalidate(rec.userId);
    await this.audit.log({ userId: rec.userId, action: 'PASSWORD_RESET_COMPLETED' });
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.passwordHash || !(await argon2.verify(user.passwordHash, dto.currentPassword).catch(() => false))) {
      throw Errors.custom(400, 'INVALID_CREDENTIALS', 'Mật khẩu hiện tại không đúng');
    }
    const passwordHash = await argon2.hash(dto.newPassword, { type: argon2.argon2id });
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash, passwordChangedAt: new Date(), mustChangePassword: false } }),
      this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await this.audit.log({ userId, action: 'PASSWORD_CHANGED' });
  }

  async sessionUser(u: AuthUser) {
    return {
      id: u.id, employeeId: u.employeeId, email: u.email, fullName: u.fullName, position: u.position,
      departmentId: u.departmentId, avatarUrl: await this.storage.sign(u.avatarKey), roles: u.roles, permissions: u.perms,
    };
  }
}
