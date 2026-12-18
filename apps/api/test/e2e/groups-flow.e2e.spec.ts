import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { api, createTestApp, makeUser, tokenFor } from './helpers';

let app: INestApplication;
let prisma: PrismaClient;
beforeAll(async () => ({ app, prisma } = await createTestApp()));
afterAll(async () => { await app.close(); await prisma.$disconnect(); });

describe('Login -> Create Group -> Join Group -> Create Post', () => {
  it('private group: request, approval, group-only posts', async () => {
    const [owner, member, outsider] = [await makeUser(prisma), await makeUser(prisma), await makeUser(prisma)];
    const [to, tm, tx] = [await tokenFor(app, owner.id), await tokenFor(app, member.id), await tokenFor(app, outsider.id)];

    const g = await api(app, to).post('/groups').send({ name: 'Dự án Z', privacy: 'PRIVATE', description: 'test' });
    expect(g.status).toBe(201);
    const gid = g.body.data.id;
    expect(g.body.data.myMembership).toMatchObject({ role: 'OWNER', status: 'ACTIVE' });

    const join = await api(app, tm).post(`/groups/${gid}/join`);
    expect(join.body.data.status).toBe('PENDING');
    expect((await api(app, tm).post(`/groups/${gid}/join`)).status).toBe(409);
    expect((await api(app, tm).post('/posts').send({ content: 'x', groupId: gid })).status).toBe(403); // pending members cannot post

    // the owner is notified, and a plain member cannot approve
    const notes = await api(app, to).get('/notifications');
    expect(notes.body.data.items.map((n: { type: string }) => n.type)).toContain('GROUP_JOIN_REQUEST');
    expect((await api(app, tx).patch(`/groups/${gid}/join-requests/${member.id}`).send({ action: 'approve' })).status).toBe(403);

    expect((await api(app, to).patch(`/groups/${gid}/join-requests/${member.id}`).send({ action: 'approve' })).status).toBe(200);
    expect((await api(app, to).get(`/groups/${gid}`)).body.data.memberCount).toBe(2);

    const post = await api(app, tm).post('/posts').send({ content: 'Chào cả nhóm', groupId: gid });
    expect(post.status).toBe(201);
    expect(post.body.data).toMatchObject({ visibility: 'GROUP', status: 'PUBLISHED' });

    expect((await api(app, to).get(`/posts/${post.body.data.id}`)).status).toBe(200);
    expect((await api(app, tx).get(`/posts/${post.body.data.id}`)).status).toBe(404);
    const outsiderFeed = await api(app, tx).get('/posts?limit=100');
    expect(outsiderFeed.body.data.items.map((p: { id: string }) => p.id)).not.toContain(post.body.data.id);
    expect((await api(app, tx).get(`/groups/${gid}/members`)).status).toBe(403);
  });

  it('public group: instant join, leave, and the owner cannot leave', async () => {
    const [owner, user] = [await makeUser(prisma), await makeUser(prisma)];
    const [to, tu] = [await tokenFor(app, owner.id), await tokenFor(app, user.id)];
    const gid = (await api(app, to).post('/groups').send({ name: 'Câu lạc bộ', privacy: 'PUBLIC' })).body.data.id;
    expect((await api(app, tu).post(`/groups/${gid}/join`)).body.data.status).toBe('ACTIVE');
    expect((await api(app, tu).del(`/groups/${gid}/members/me`)).status).toBe(200);
    expect((await api(app, to).get(`/groups/${gid}`)).body.data.memberCount).toBe(1);
    expect((await api(app, to).del(`/groups/${gid}/members/me`)).status).toBe(409);
  });

  it('only owners/admins manage the group; moderators cannot remove admins', async () => {
    const [owner, admin, mod, plain] = [await makeUser(prisma), await makeUser(prisma), await makeUser(prisma), await makeUser(prisma)];
    const to = await tokenFor(app, owner.id);
    const gid = (await api(app, to).post('/groups').send({ name: 'Nhóm quyền', privacy: 'PUBLIC' })).body.data.id;
    for (const u of [admin, mod, plain]) await api(app, await tokenFor(app, u.id)).post(`/groups/${gid}/join`);
    expect((await api(app, to).put(`/groups/${gid}/members/${admin.id}/role`).send({ role: 'ADMIN' })).status).toBe(200);
    expect((await api(app, to).put(`/groups/${gid}/members/${mod.id}/role`).send({ role: 'MODERATOR' })).status).toBe(200);
    const tmod = await tokenFor(app, mod.id);
    expect((await api(app, tmod).del(`/groups/${gid}/members/${admin.id}`)).status).toBe(403);
    expect((await api(app, tmod).patch(`/groups/${gid}`).send({ name: 'Hijack' })).status).toBe(403);
    expect((await api(app, tmod).del(`/groups/${gid}/members/${plain.id}`)).status).toBe(200);
    expect((await api(app, await tokenFor(app, plain.id)).del(`/groups/${gid}`)).status).toBe(403);
  });

  it('posts need approval when the group requires it', async () => {
    const [owner, member] = [await makeUser(prisma), await makeUser(prisma)];
    const [to, tm] = [await tokenFor(app, owner.id), await tokenFor(app, member.id)];
    const gid = (await api(app, to).post('/groups').send({ name: 'Có duyệt', privacy: 'PUBLIC', requirePostApproval: true })).body.data.id;
    await api(app, tm).post(`/groups/${gid}/join`);
    const p = (await api(app, tm).post('/posts').send({ content: 'chờ duyệt', groupId: gid })).body.data;
    expect(p.status).toBe('PENDING_REVIEW');
    const pending = await api(app, to).get(`/posts?scope=pending&groupId=${gid}`);
    expect(pending.body.data.items.map((x: { id: string }) => x.id)).toContain(p.id);
    expect((await api(app, to).post(`/posts/${p.id}/approve`)).body.data.status).toBe('PUBLISHED');
    expect((await api(app, tm).get('/notifications')).body.data.items.map((n: { type: string }) => n.type)).toContain('POST_APPROVED');
  });
});
