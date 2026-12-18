import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { AuthService } from '../../src/modules/auth/auth.service';
import { API, PASSWORD, createTestApp, makeUser } from './helpers';

let app: INestApplication;
let prisma: PrismaClient;
beforeAll(async () => ({ app, prisma } = await createTestApp()));
afterAll(async () => { await app.close(); await prisma.$disconnect(); });

const cookieOf = (res: request.Response): string => {
  const raw = (res.headers['set-cookie'] as unknown as string[] | undefined)?.find((c) => c.startsWith('rt='));
  return raw ?? '';
};
const tokenIn = (setCookie: string) => /rt=([^;]*)/.exec(setCookie)?.[1] ?? '';

describe('Login', () => {
  it('returns an access token, the session user, and an HttpOnly SameSite=Strict refresh cookie', async () => {
    const u = await makeUser(prisma);
    const res = await request(app.getHttpServer()).post(`${API}/auth/login`).send({ email: u.email, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, message: 'Success' });
    expect(res.body.data.accessToken).toEqual(expect.any(String));
    expect(res.body.data.user.permissions.POST_CREATE).toContain('ALL');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    const c = cookieOf(res);
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=Strict/i);
    expect(c).toMatch(/Path=\/api\/v1\/auth/i);
    const me = await request(app.getHttpServer()).get(`${API}/auth/me`).set('Authorization', `Bearer ${res.body.data.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.email).toBe(u.email);
  });

  it('gives the same generic error for unknown email and wrong password', async () => {
    const u = await makeUser(prisma);
    const a = await request(app.getHttpServer()).post(`${API}/auth/login`).send({ email: u.email, password: 'Wrong1234Pass' });
    const b = await request(app.getHttpServer()).post(`${API}/auth/login`).send({ email: 'nobody@test.local', password: 'Wrong1234Pass' });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(a.body.error.message).toBe(b.body.error.message);
  });

  it('locks the account after 5 consecutive failures, even for the correct password', async () => {
    const u = await makeUser(prisma);
    const svc = app.get(AuthService); // failures driven through the service: the HTTP route is rate limited at 10/min
    for (let i = 0; i < 5; i++) {
      await expect(svc.login({ email: u.email, password: 'Wrong1234Pass' }, {})).rejects.toMatchObject({ response: { code: 'INVALID_CREDENTIALS' } });
    }
    const locked = await request(app.getHttpServer()).post(`${API}/auth/login`).send({ email: u.email, password: PASSWORD });
    expect(locked.status).toBe(403);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
    const audit = await prisma.auditLog.findFirst({ where: { userId: u.id, action: 'ACCOUNT_AUTO_LOCKED' } });
    expect(audit).not.toBeNull();
  });

  it('refuses disabled accounts', async () => {
    const u = await makeUser(prisma, { status: 'INACTIVE' });
    const r = await request(app.getHttpServer()).post(`${API}/auth/login`).send({ email: u.email, password: PASSWORD });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('ACCOUNT_DISABLED');
  });

  it('validates input', async () => {
    const r = await request(app.getHttpServer()).post(`${API}/auth/login`).send({ email: 'not-an-email', password: '' });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(r.body.error.details)).toBe(true);
  });
});

describe('Refresh token rotation', () => {
  const refresh = (cookieValue?: string, xhr = true) => {
    const r = request(app.getHttpServer()).post(`${API}/auth/refresh`);
    if (cookieValue) r.set('Cookie', `rt=${cookieValue}`);
    if (xhr) r.set('X-Requested-With', 'XMLHttpRequest');
    return r;
  };
  // log in through the service (the HTTP login route is rate limited at 10/min)
  const session = async () => {
    const u = await makeUser(prisma);
    return app.get(AuthService).login({ email: u.email, password: PASSWORD }, {});
  };

  it('rotates the token and rejects replay of the old one by revoking the whole family', async () => {
    const s = await session();
    const r1 = await refresh(s.refreshToken);
    expect(r1.status).toBe(200);
    const rt2 = tokenIn(cookieOf(r1));
    expect(rt2).not.toBe('');
    expect(rt2).not.toBe(s.refreshToken);

    const replay = await refresh(s.refreshToken);
    expect(replay.status).toBe(401);
    const afterReplay = await refresh(rt2); // family was revoked
    expect(afterReplay.status).toBe(401);
  });

  it('requires the X-Requested-With header (CSRF defence)', async () => {
    const s = await session();
    const r = await refresh(s.refreshToken, false);
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('CSRF_REJECTED');
  });

  it('rejects a foreign Origin', async () => {
    const s = await session();
    const r = await refresh(s.refreshToken).set('Origin', 'https://evil.example');
    expect(r.status).toBe(403);
  });

  it('logout revokes the session', async () => {
    const s = await session();
    const out = await request(app.getHttpServer()).post(`${API}/auth/logout`).set('Cookie', `rt=${s.refreshToken}`).set('X-Requested-With', 'XMLHttpRequest');
    expect(out.status).toBe(200);
    expect((await refresh(s.refreshToken)).status).toBe(401);
  });
});

describe('Password reset', () => {
  it('does not reveal whether the email exists', async () => {
    const known = await makeUser(prisma);
    const a = await request(app.getHttpServer()).post(`${API}/auth/forgot-password`).send({ email: known.email });
    const b = await request(app.getHttpServer()).post(`${API}/auth/forgot-password`).send({ email: 'ghost@test.local' });
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(a.body.data).toEqual(b.body.data);
  });

  it('rejects weak passwords and invalid tokens', async () => {
    const weak = await request(app.getHttpServer()).post(`${API}/auth/reset-password`).send({ token: 'x'.repeat(30), newPassword: 'short' });
    expect(weak.status).toBe(400);
    const bad = await request(app.getHttpServer()).post(`${API}/auth/reset-password`).send({ token: 'x'.repeat(30), newPassword: 'Strong1234Pass' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_TOKEN');
  });
});
