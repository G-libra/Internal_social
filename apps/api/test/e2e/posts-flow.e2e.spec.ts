import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { api, createTestApp, makeDepartment, makeUser, tokenFor } from './helpers';

let app: INestApplication;
let prisma: PrismaClient;
beforeAll(async () => ({ app, prisma } = await createTestApp()));
afterAll(async () => { await app.close(); await prisma.$disconnect(); });

describe('Login -> Create Post -> Like -> Comment -> Notification', () => {
  it('runs the whole flow with consistent counters and notifications', async () => {
    const [author, fan] = [await makeUser(prisma), await makeUser(prisma)];
    const [ta, tf] = [await tokenFor(app, author.id), await tokenFor(app, fan.id)];

    const created = await api(app, ta).post('/posts').send({ content: '<p>Xin chào #CongNghe</p><script>alert(1)</script>' });
    expect(created.status).toBe(201);
    const post = created.body.data;
    expect(post.content).not.toMatch(/<script/i);
    expect(post.hashtags.map((h: { name: string }) => h.name)).toContain('congnghe');

    const like = await api(app, tf).put(`/posts/${post.id}/reaction`).send({ type: 'LOVE' });
    expect(like.status).toBe(200);
    expect(like.body.data).toMatchObject({ myReaction: 'LOVE', reactionCount: 1 });
    const again = await api(app, tf).put(`/posts/${post.id}/reaction`).send({ type: 'LIKE' }); // change, not double count
    expect(again.body.data.reactionCount).toBe(1);

    const comment = await api(app, tf).post(`/posts/${post.id}/comments`).send({ content: 'Bài viết hay quá!' });
    expect(comment.status).toBe(201);

    const fresh = await api(app, ta).get(`/posts/${post.id}`);
    expect(fresh.body.data).toMatchObject({ reactionCount: 1, commentCount: 1 });

    const notes = await api(app, ta).get('/notifications');
    const types = notes.body.data.items.map((n: { type: string }) => n.type);
    expect(types).toEqual(expect.arrayContaining(['POST_REACTION', 'POST_COMMENT']));
    const unread = await api(app, ta).get('/notifications/unread-count');
    expect(unread.body.data.unreadCount).toBeGreaterThanOrEqual(2);
    await api(app, ta).patch('/notifications/read-all');
    expect((await api(app, ta).get('/notifications/unread-count')).body.data.unreadCount).toBe(0);

    const removed = await api(app, tf).del(`/posts/${post.id}/reaction`);
    expect(removed.body.data.reactionCount).toBe(0);
  });

  it('never notifies users about their own actions', async () => {
    const u = await makeUser(prisma);
    const t = await tokenFor(app, u.id);
    const p = (await api(app, t).post('/posts').send({ content: 'mine' })).body.data;
    await api(app, t).put(`/posts/${p.id}/reaction`).send({ type: 'LIKE' });
    await api(app, t).post(`/posts/${p.id}/comments`).send({ content: 'self comment' });
    expect((await api(app, t).get('/notifications/unread-count')).body.data.unreadCount).toBe(0);
  });
});

describe('Comment threads', () => {
  it('limits depth to 3 levels by flattening deeper replies, and keeps counters exact', async () => {
    const [a, b] = [await makeUser(prisma), await makeUser(prisma)];
    const [ta, tb] = [await tokenFor(app, a.id), await tokenFor(app, b.id)];
    const post = (await api(app, ta).post('/posts').send({ content: 'thread' })).body.data;
    const c0 = (await api(app, tb).post(`/posts/${post.id}/comments`).send({ content: 'c0' })).body.data;
    const c1 = (await api(app, ta).post(`/posts/${post.id}/comments`).send({ content: 'c1', parentId: c0.id })).body.data;
    const c2 = (await api(app, tb).post(`/posts/${post.id}/comments`).send({ content: 'c2', parentId: c1.id })).body.data;
    const c3 = (await api(app, ta).post(`/posts/${post.id}/comments`).send({ content: 'c3', parentId: c2.id })).body.data;
    expect([c0.depth, c1.depth, c2.depth, c3.depth]).toEqual([0, 1, 2, 2]);
    expect(c3.parentId).toBe(c1.id);

    const list = await api(app, ta).get(`/posts/${post.id}/comments`);
    expect(list.body.data.items[0].replies.length).toBeGreaterThan(0);
    expect((await api(app, ta).get(`/posts/${post.id}`)).body.data.commentCount).toBe(4);

    expect((await api(app, tb).del(`/comments/${c2.id}`)).status).toBe(200);
    expect((await api(app, tb).del(`/comments/${c2.id}`)).status).toBe(404); // idempotent counters
    expect((await api(app, ta).get(`/posts/${post.id}`)).body.data.commentCount).toBe(3);
  });

  it('honours "comments disabled"', async () => {
    const [a, b] = [await makeUser(prisma), await makeUser(prisma)];
    const post = (await api(app, await tokenFor(app, a.id)).post('/posts').send({ content: 'quiet', commentsDisabled: true })).body.data;
    const r = await api(app, await tokenFor(app, b.id)).post(`/posts/${post.id}/comments`).send({ content: 'hi' });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('COMMENTS_DISABLED');
  });
});

describe('Visibility (broken access control)', () => {
  it('CUSTOM posts are visible only to the chosen people', async () => {
    const [a, chosen, other] = [await makeUser(prisma), await makeUser(prisma), await makeUser(prisma)];
    const post = (await api(app, await tokenFor(app, a.id)).post('/posts').send({ content: 'secret', visibility: 'CUSTOM', viewerIds: [chosen.id] })).body.data;
    const tc = await tokenFor(app, chosen.id);
    const to = await tokenFor(app, other.id);
    expect((await api(app, tc).get(`/posts/${post.id}`)).status).toBe(200);
    expect((await api(app, to).get(`/posts/${post.id}`)).status).toBe(404);
    expect((await api(app, to).put(`/posts/${post.id}/reaction`).send({ type: 'LIKE' })).status).toBe(404);
    expect((await api(app, to).post(`/posts/${post.id}/comments`).send({ content: 'x' })).status).toBe(404);
    const feed = await api(app, to).get('/posts?limit=100');
    expect(feed.body.data.items.map((p: { id: string }) => p.id)).not.toContain(post.id);
  });

  it('DEPARTMENT posts are visible only inside the department', async () => {
    const [d1, d2] = [await makeDepartment(prisma), await makeDepartment(prisma)];
    const [author, mate, outsider] = [
      await makeUser(prisma, { departmentId: d1.id }), await makeUser(prisma, { departmentId: d1.id }), await makeUser(prisma, { departmentId: d2.id }),
    ];
    const post = (await api(app, await tokenFor(app, author.id)).post('/posts').send({ content: 'dept only', visibility: 'DEPARTMENT' })).body.data;
    expect((await api(app, await tokenFor(app, mate.id)).get(`/posts/${post.id}`)).status).toBe(200);
    expect((await api(app, await tokenFor(app, outsider.id)).get(`/posts/${post.id}`)).status).toBe(404);
  });

  it('drafts are private to the author', async () => {
    const [a, b] = [await makeUser(prisma), await makeUser(prisma)];
    const draft = (await api(app, await tokenFor(app, a.id)).post('/posts').send({ content: 'wip', status: 'DRAFT' })).body.data;
    expect(draft.status).toBe('DRAFT');
    expect((await api(app, await tokenFor(app, b.id)).get(`/posts/${draft.id}`)).status).toBe(404);
  });

  it('employees cannot edit, delete or pin other people\'s posts', async () => {
    const [a, b] = [await makeUser(prisma), await makeUser(prisma)];
    const post = (await api(app, await tokenFor(app, a.id)).post('/posts').send({ content: 'mine' })).body.data;
    const tb = await tokenFor(app, b.id);
    expect((await api(app, tb).patch(`/posts/${post.id}`).send({ content: 'hacked' })).status).toBe(403);
    expect((await api(app, tb).del(`/posts/${post.id}`)).status).toBe(403);
    expect((await api(app, tb).post(`/posts/${post.id}/pin`)).status).toBe(403);
  });

  it('a moderator (POST_MODERATE) can pin and delete any post', async () => {
    const [a, mod] = [await makeUser(prisma), await makeUser(prisma, { roles: ['MODERATOR'] })];
    const post = (await api(app, await tokenFor(app, a.id)).post('/posts').send({ content: 'pin me' })).body.data;
    const tm = await tokenFor(app, mod.id);
    expect((await api(app, tm).post(`/posts/${post.id}/pin`)).body.data.isPinned).toBe(true);
    expect((await api(app, tm).del(`/posts/${post.id}`)).status).toBe(200);
    expect((await api(app, await tokenFor(app, a.id)).get(`/posts/${post.id}`)).status).toBe(404);
  });
});

describe('Validation', () => {
  it('rejects empty posts and unknown fields with VALIDATION_ERROR', async () => {
    const u = await makeUser(prisma);
    const t = await tokenFor(app, u.id);
    expect((await api(app, t).post('/posts').send({ content: '' })).status).toBe(400);
    const r = await api(app, t).post('/posts').send({ content: 'x', isAdmin: true });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION_ERROR');
    expect((await api(app, t).get('/posts/not-a-uuid')).status).toBe(400);
  });
});
