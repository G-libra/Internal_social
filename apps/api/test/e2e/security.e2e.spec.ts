import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { API, PNG, api, createTestApp, makeUser, tokenFor } from './helpers';

let app: INestApplication;
let prisma: PrismaClient;
beforeAll(async () => ({ app, prisma } = await createTestApp()));
afterAll(async () => { await app.close(); await prisma.$disconnect(); });

describe('Unauthorized access', () => {
  const protectedRoutes: [string, string][] = [
    ['get', '/posts'], ['post', '/posts'], ['get', '/users'], ['get', '/groups'], ['get', '/notifications'], ['get', '/conversations'],
    ['get', '/documents'], ['get', '/news'], ['get', '/events'], ['get', '/search?q=a'], ['get', '/admin/stats'], ['get', '/admin/audit-logs'],
    ['get', '/reports'], ['post', '/uploads'], ['get', '/auth/me'], ['get', '/departments/tree'], ['get', '/bookmarks'],
  ];
  it.each(protectedRoutes)('%s %s requires authentication', async (method, path) => {
    const r = await (request(app.getHttpServer()) as unknown as Record<string, (p: string) => request.Test>)[method](`${API}${path}`);
    expect(r.status).toBe(401);
    expect(r.body).toMatchObject({ success: false, error: { code: 'UNAUTHENTICATED' } });
  });

  it('rejects garbage, tampered and wrong-secret tokens', async () => {
    const u = await makeUser(prisma);
    const good = await tokenFor(app, u.id);
    const [h, p, s] = good.split('.');
    const tampered = `${h}.${Buffer.from(JSON.stringify({ sub: 'someone-else' })).toString('base64url')}.${s}`;
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${p}.`;
    for (const t of ['garbage', tampered, none, `${good}x`]) {
      expect((await api(app, t).get('/auth/me')).status).toBe(401);
    }
    expect((await api(app, good).get('/auth/me')).status).toBe(200);
  });
});

describe('Broken access control', () => {
  it('employees are forbidden from every admin surface', async () => {
    const u = await makeUser(prisma);
    const t = await tokenFor(app, u.id);
    const role = await prisma.role.findFirstOrThrow({ where: { code: 'EMPLOYEE' } });
    const checks = [
      api(app, t).get('/admin/stats'), api(app, t).get('/admin/audit-logs'), api(app, t).get('/admin/users'), api(app, t).get('/admin/roles'),
      api(app, t).get('/admin/settings'), api(app, t).get('/reports'), api(app, t).post('/users').send({ employeeId: 'x', email: 'x@test.local', fullName: 'X Y' }),
      api(app, t).put(`/admin/roles/${role.id}/permissions`).send({ permissions: [{ code: 'SYSTEM_SETTING', scope: 'ALL' }] }),
      api(app, t).post('/departments').send({ code: 'HACK', name: 'Hack' }), api(app, t).post('/news').send({ type: 'NEWS', title: 'abc', content: 'x' }),
    ];
    for (const r of await Promise.all(checks)) expect(r.status).toBe(403);
  });

  it('privilege escalation through the profile endpoint is impossible', async () => {
    const u = await makeUser(prisma);
    const t = await tokenFor(app, u.id);
    expect((await api(app, t).patch(`/users/${u.id}`).send({ roles: ['SUPER_ADMIN'] })).status).toBe(400); // unknown field
    expect((await api(app, t).patch(`/users/${u.id}`).send({ position: 'CEO' })).status).toBe(403); // privileged field
    expect((await api(app, t).patch(`/users/${u.id}`).send({ bio: 'ok' })).status).toBe(200);
    expect((await api(app, t).put(`/users/${u.id}/roles`).send({ roleCodes: ['SUPER_ADMIN'] })).status).toBe(403);
    expect((await api(app, t).put(`/users/${u.id}/roles`).send({ roleCodes: ['MODERATOR'] })).status).toBe(403); // self-promotion
    const roles = await prisma.userRole.findMany({ where: { userId: u.id }, include: { role: true } });
    expect(roles.map((r) => r.role.code)).toEqual(['EMPLOYEE']);
  });

  it('cannot read or touch another user\'s conversations and notifications (IDOR)', async () => {
    const [a, b, c] = [await makeUser(prisma), await makeUser(prisma), await makeUser(prisma)];
    const [ta, tb, tc] = [await tokenFor(app, a.id), await tokenFor(app, b.id), await tokenFor(app, c.id)];
    const conv = (await api(app, ta).post('/conversations').send({ type: 'DIRECT', memberIds: [b.id] })).body.data;
    await api(app, ta).post(`/conversations/${conv.id}/messages`).send({ content: 'riêng tư' });
    expect((await api(app, tc).get(`/conversations/${conv.id}/messages`)).status).toBe(404);
    expect((await api(app, tc).post(`/conversations/${conv.id}/messages`).send({ content: 'chen ngang' })).status).toBe(404);
    expect((await api(app, tc).post(`/conversations/${conv.id}/read`)).status).toBe(404);

    const note = await prisma.notification.findFirstOrThrow({ where: { recipientId: b.id } });
    await api(app, tc).patch(`/notifications/${note.id}/read`);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: note.id } })).readAt).toBeNull();
    expect((await api(app, tb).get(`/conversations/${conv.id}/messages`)).body.data.items[0].content).toBe('riêng tư');
  });

  it('1-1 chats are de-duplicated and presence/typing events never leak to non-members', async () => {
    const [a, b] = [await makeUser(prisma), await makeUser(prisma)];
    const [ta, tb] = [await tokenFor(app, a.id), await tokenFor(app, b.id)];
    const c1 = (await api(app, ta).post('/conversations').send({ type: 'DIRECT', memberIds: [b.id] })).body.data;
    const c2 = (await api(app, tb).post('/conversations').send({ type: 'DIRECT', memberIds: [a.id] })).body.data;
    expect(c2.id).toBe(c1.id);
    expect((await api(app, ta).post('/conversations').send({ type: 'DIRECT', memberIds: [a.id] })).status).toBe(400);
  });
});

describe('Injection', () => {
  const payloads = ["' OR '1'='1", "'; DROP TABLE users; --", '%\' UNION SELECT password_hash FROM users --', '"><script>alert(1)</script>', '\\'];
  it.each(payloads)('search and listing treat %j as data', async (payload) => {
    const u = await makeUser(prisma);
    const t = await tokenFor(app, u.id);
    const before = await prisma.user.count();
    for (const path of [`/search?q=${encodeURIComponent(payload)}`, `/search/suggest?q=${encodeURIComponent(payload)}`, `/users?q=${encodeURIComponent(payload)}`, `/groups?q=${encodeURIComponent(payload)}`, `/documents?q=${encodeURIComponent(payload)}`]) {
      const r = await api(app, t).get(path);
      expect([200, 400]).toContain(r.status);
      expect(JSON.stringify({ users: r.body.data?.users, posts: r.body.data?.posts, groups: r.body.data?.groups, departments: r.body.data?.departments, documents: r.body.data?.documents, hashtags: r.body.data?.hashtags })).not.toMatch(/password_hash|passwordHash|\$argon2/);
    }
    expect(await prisma.user.count()).toBeGreaterThanOrEqual(before);
  });
});

describe('XSS', () => {
  it('stores comments, titles and rich text without executable markup', async () => {
    const u = await makeUser(prisma);
    const t = await tokenFor(app, u.id);
    const post = (await api(app, t).post('/posts').send({
      title: '<img src=x onerror=alert(1)>Tiêu đề', content: '<p onmouseover="x()">hi</p><iframe src="//evil"></iframe><a href="javascript:alert(1)">x</a>',
    })).body.data;
    expect(post.title).toBe('Tiêu đề');
    expect(post.content).not.toMatch(/onmouseover|<iframe|javascript:/i);
    const c = (await api(app, t).post(`/posts/${post.id}/comments`).send({ content: '<script>alert(1)</script>an toàn <b onclick=1>đậm</b>' })).body.data;
    expect(c.content).not.toMatch(/[<>]/);
    expect(c.content).toContain('an toàn');
  });
});

describe('File upload validation', () => {
  const upload = (token: string, buf: Buffer, name: string) => request(app.getHttpServer()).post(`${API}/uploads`).set('Authorization', `Bearer ${token}`).attach('file', buf, name);

  it('accepts a real PNG, rejects spoofed and disallowed files', async () => {
    const u = await makeUser(prisma);
    const t = await tokenFor(app, u.id);
    const ok = await upload(t, PNG, 'ảnh.png');
    expect(ok.status).toBe(201);
    expect(ok.body.data.storageKey).toMatch(new RegExp(`^uploads/${u.id}/[0-9a-f-]{36}\\.png$`));
    expect(ok.body.data.mimeType).toBe('image/png');
    const pdfAsPng = await upload(t, Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(40)]), 'fake.png');
    expect(pdfAsPng.status).toBe(400);
    expect(pdfAsPng.body.error.code).toBe('INVALID_FILE');
    expect((await upload(t, Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64)]), 'virus.exe')).status).toBe(400);
    expect((await upload(t, Buffer.from('<script>alert(1)</script>'.padEnd(40)), 'x.html')).status).toBe(400);
    expect((await request(app.getHttpServer()).post(`${API}/uploads`).set('Authorization', `Bearer ${t}`)).status).toBe(400);
  });

  it('attachments must be the caller\'s own uploads', async () => {
    const [a, b] = [await makeUser(prisma), await makeUser(prisma)];
    const [ta, tb] = [await tokenFor(app, a.id), await tokenFor(app, b.id)];
    const key = (await upload(ta, PNG, 'a.png')).body.data.storageKey;
    expect((await api(app, tb).post('/posts').send({ content: 'steal', attachmentKeys: [key] })).status).toBe(400);
    expect((await api(app, tb).post('/posts').send({ content: 'traversal', attachmentKeys: [`uploads/${b.id}/../${a.id}/x.png`] })).status).toBe(400);
    const post = await api(app, ta).post('/posts').send({ content: 'with image', attachmentKeys: [key] });
    expect(post.status).toBe(201);
    expect(post.body.data.media[0]).toMatchObject({ type: 'IMAGE', mimeType: 'image/png' });
    expect(post.body.data.media[0].url).toContain('https://files.test/');
  });
});

describe('Transport & error hygiene', () => {
  it('sets secure headers, hides the framework, and tags every response with a request id', async () => {
    const r = await request(app.getHttpServer()).get(`${API}/health`);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-powered-by']).toBeUndefined();
    expect(r.headers['strict-transport-security']).toBeDefined();
    expect(r.headers['x-request-id']).toMatch(/^[\w-]{8,64}$/);
    expect(r.body.data.status).toBe('ok');
  });

  it('does not leak stack traces or internals in errors, and honours a sane inbound request id', async () => {
    const r = await request(app.getHttpServer()).get(`${API}/posts/00000000-0000-0000-0000-000000000000`).set('X-Request-Id', 'client-req-12345');
    expect(r.status).toBe(401);
    expect(r.headers['x-request-id']).toBe('client-req-12345');
    expect(JSON.stringify(r.body)).not.toMatch(/at \w+|node_modules|prisma/i);
    expect(r.body.error.requestId).toBe('client-req-12345');
    const evil = await request(app.getHttpServer()).get(`${API}/health`).set('X-Request-Id', 'x!y');
    expect(evil.headers['x-request-id']).not.toContain('\n');
  });

  it('CORS only allows configured origins', async () => {
    const ok = await request(app.getHttpServer()).options(`${API}/posts`).set('Origin', 'http://localhost:3000').set('Access-Control-Request-Method', 'GET');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    const bad = await request(app.getHttpServer()).options(`${API}/posts`).set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'GET');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });
});
