import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { api, createTestApp, makeUser, tokenFor } from './helpers';

let app: INestApplication;
let prisma: PrismaClient;
beforeAll(async () => ({ app, prisma } = await createTestApp()));
afterAll(async () => { await app.close(); await prisma.$disconnect(); });

describe('Admin -> Create User -> Assign Role -> Disable User', () => {
  it('manages the user lifecycle and records an audit trail', async () => {
    const admin = await makeUser(prisma, { roles: ['ADMIN'] });
    const ta = await tokenFor(app, admin.id);
    const tag = randomUUID().slice(0, 8);

    const created = await api(app, ta).post('/users').send({ employeeId: `NEW-${tag}`, email: `NEW-${tag}@Test.local`, fullName: 'Nhân viên mới' });
    expect(created.status).toBe(201);
    const id = created.body.data.id;
    expect(created.body.data.status).toBe('PENDING');
    expect((await prisma.user.findUniqueOrThrow({ where: { id } })).email).toBe(`new-${tag}@test.local`); // normalised

    const dup = await api(app, ta).post('/users').send({ employeeId: `NEW-${tag}`, email: `other-${tag}@test.local`, fullName: 'Trùng mã' });
    expect(dup.status).toBe(409);

    await prisma.user.update({ where: { id }, data: { status: 'ACTIVE' } }); // activation via the e-mailed link
    const roles = await api(app, ta).put(`/users/${id}/roles`).send({ roleCodes: ['MODERATOR'] });
    expect(roles.body.data.roles.sort()).toEqual(['EMPLOYEE', 'MODERATOR']);
    const asNew = await tokenFor(app, id);
    expect((await api(app, asNew).get('/reports')).status).toBe(200); // REPORT_VIEW granted by the new role

    expect((await api(app, ta).post(`/users/${id}/disable`)).status).toBe(200);
    expect((await api(app, asNew).get('/auth/me')).status).toBe(401); // existing token stops working after the cache window
    const actions = (await prisma.auditLog.findMany({ where: { userId: admin.id }, select: { action: true } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['USER_CREATE', 'ROLE_ASSIGNED', 'USER_DISABLED']));
  });

  it('only a Super Admin can grant SUPER_ADMIN, and an admin cannot lock themselves', async () => {
    const admin = await makeUser(prisma, { roles: ['ADMIN'] });
    const victim = await makeUser(prisma);
    const ta = await tokenFor(app, admin.id);
    expect((await api(app, ta).put(`/users/${victim.id}/roles`).send({ roleCodes: ['SUPER_ADMIN'] })).status).toBe(403);
    expect((await api(app, ta).post(`/users/${admin.id}/lock`)).status).toBe(403);
  });

  it('exposes the permission matrix to Super Admin only and audits changes', async () => {
    const [sa, admin] = [await makeUser(prisma, { roles: ['SUPER_ADMIN'] }), await makeUser(prisma, { roles: ['ADMIN'] })];
    expect((await api(app, await tokenFor(app, admin.id)).get('/admin/roles')).status).toBe(403);
    const ts = await tokenFor(app, sa.id);
    const matrix = await api(app, ts).get('/admin/roles');
    expect(matrix.status).toBe(200);
    const moderator = matrix.body.data.roles.find((r: { code: string }) => r.code === 'MODERATOR');
    const superRole = matrix.body.data.roles.find((r: { code: string }) => r.code === 'SUPER_ADMIN');
    expect((await api(app, ts).put(`/admin/roles/${superRole.id}/permissions`).send({ permissions: [] })).status).toBe(403);
    const next = [...moderator.permissions, { code: 'NEWS_PUBLISH', scope: 'DEPARTMENT' }];
    const updated = await api(app, ts).put(`/admin/roles/${moderator.id}/permissions`).send({ permissions: next });
    expect(updated.status).toBe(200);
    const changed = await prisma.auditLog.findFirst({ where: { action: 'PERMISSION_CHANGED', userId: sa.id }, orderBy: { id: 'desc' } });
    expect(JSON.stringify(changed?.metadata)).toContain('NEWS_PUBLISH:DEPARTMENT');
    await api(app, ts).put(`/admin/roles/${moderator.id}/permissions`).send({ permissions: moderator.permissions }); // restore default
  });
});

describe('Moderation workflow: report -> review -> action', () => {
  it('hides a reported post, closes duplicate reports, and logs the decision', async () => {
    const [author, r1, r2, mod] = [await makeUser(prisma), await makeUser(prisma), await makeUser(prisma), await makeUser(prisma, { roles: ['MODERATOR'] })];
    const post = (await api(app, await tokenFor(app, author.id)).post('/posts').send({ content: 'spam spam #quangcao' })).body.data;
    const rep1 = await api(app, await tokenFor(app, r1.id)).post('/reports').send({ targetType: 'POST', targetId: post.id, reason: 'SPAM' });
    expect(rep1.status).toBe(201);
    expect((await api(app, await tokenFor(app, r1.id)).post('/reports').send({ targetType: 'POST', targetId: post.id, reason: 'SPAM' })).status).toBe(409);
    await api(app, await tokenFor(app, r2.id)).post('/reports').send({ targetType: 'POST', targetId: post.id, reason: 'INAPPROPRIATE' });
    expect((await api(app, await tokenFor(app, author.id)).post('/reports').send({ targetType: 'POST', targetId: post.id, reason: 'SPAM' })).status).toBe(400);
    expect((await api(app, await tokenFor(app, r1.id)).get('/reports')).status).toBe(403);

    const tm = await tokenFor(app, mod.id);
    const resolved = await api(app, tm).patch(`/reports/${rep1.body.data.id}/resolve`).send({ action: 'HIDE', note: 'Quảng cáo' });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data).toMatchObject({ status: 'RESOLVED', actionTaken: 'HIDE' });
    expect((await prisma.report.findMany({ where: { targetId: post.id } })).every((r) => r.status === 'RESOLVED')).toBe(true);
    expect((await prisma.post.findUniqueOrThrow({ where: { id: post.id } })).status).toBe('HIDDEN');
    expect((await api(app, await tokenFor(app, r2.id)).get(`/posts/${post.id}`)).status).toBe(404);
    expect((await api(app, tm).patch(`/reports/${rep1.body.data.id}/resolve`).send({ action: 'DELETE' })).status).toBe(409);
    expect(await prisma.auditLog.findFirst({ where: { action: 'CONTENT_MODERATED', userId: mod.id, targetId: post.id } })).not.toBeNull();
  });

  it('warn notifies the author; suspend blocks the account', async () => {
    const [author, reporter, mod] = [await makeUser(prisma), await makeUser(prisma), await makeUser(prisma, { roles: ['MODERATOR'] })];
    const post = (await api(app, await tokenFor(app, author.id)).post('/posts').send({ content: 'bad' })).body.data;
    const rep = (await api(app, await tokenFor(app, reporter.id)).post('/reports').send({ targetType: 'POST', targetId: post.id, reason: 'HARASSMENT' })).body.data;
    const tm = await tokenFor(app, mod.id);
    await api(app, tm).patch(`/reports/${rep.id}/resolve`).send({ action: 'WARN' });
    expect((await api(app, await tokenFor(app, author.id)).get('/notifications')).body.data.items.map((n: { type: string }) => n.type)).toContain('MODERATION_WARNING');

    const rep2 = (await api(app, await tokenFor(app, reporter.id)).post('/reports').send({ targetType: 'POST', targetId: post.id, reason: 'POLICY_VIOLATION' })).body.data;
    await api(app, tm).patch(`/reports/${rep2.id}/resolve`).send({ action: 'SUSPEND' });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: author.id } })).status).toBe('SUSPENDED');
  });
});
