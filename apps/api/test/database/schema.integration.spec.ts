/**
 * Database integration tests (PHASE 2).
 * Requires: a migrated PostgreSQL (prisma migrate deploy, incl. manual migration 001)
 * reachable through DATABASE_URL. Uses its own uniquely named rows and removes them
 * afterwards, so it is safe to run against a seeded development database.
 * Run: npm run test:db
 */
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';

const prisma = new PrismaClient();
const created = { users: [] as string[], posts: [] as string[] };
const runId = randomUUID().slice(0, 8);

async function makeUser(fullName = `Test User ${runId}`) {
  const id = randomUUID();
  const user = await prisma.user.create({
    data: {
      id,
      employeeId: `T-${runId}-${created.users.length}`,
      email: `t-${runId}-${created.users.length}@test.local`,
      fullName,
    },
  });
  created.users.push(user.id);
  return user;
}

async function makePost(authorId: string) {
  const post = await prisma.post.create({
    data: {
      authorId,
      content: '<p>test</p>',
      contentText: 'test',
      status: 'PUBLISHED',
      publishedAt: new Date(),
    },
  });
  created.posts.push(post.id);
  return post;
}

afterAll(async () => {
  // children first; polymorphic rows (reactions/reports) are removed explicitly
  await prisma.reaction.deleteMany({ where: { targetId: { in: created.posts } } });
  await prisma.comment.deleteMany({ where: { postId: { in: created.posts } } });
  await prisma.post.deleteMany({ where: { id: { in: created.posts } } });
  await prisma.report.deleteMany({ where: { reporterId: { in: created.users } } });
  await prisma.user.deleteMany({ where: { id: { in: created.users } } });
  await prisma.$disconnect();
});

describe('CHECK constraints', () => {
  it('rejects a follow of oneself', async () => {
    const u = await makeUser();
    await expect(prisma.follow.create({ data: { followerId: u.id, followeeId: u.id } })).rejects.toThrow(
      /follows_no_self_chk/,
    );
  });

  it('rejects GROUP visibility without a group', async () => {
    const u = await makeUser();
    await expect(
      prisma.post.create({ data: { authorId: u.id, content: 'x', visibility: 'GROUP', groupId: null } }),
    ).rejects.toThrow(/posts_visibility_group_chk/);
  });

  it('rejects a PUBLISHED post without published_at', async () => {
    const u = await makeUser();
    await expect(
      prisma.post.create({ data: { authorId: u.id, content: 'x', status: 'PUBLISHED', publishedAt: null } }),
    ).rejects.toThrow(/posts_published_at_chk/);
  });

  it('rejects comment depth > 2 and inconsistent parent/depth', async () => {
    const u = await makeUser();
    const p = await makePost(u.id);
    await expect(
      prisma.comment.create({ data: { postId: p.id, authorId: u.id, content: 'x', depth: 3 } }),
    ).rejects.toThrow(/comments_depth_chk/);
    await expect(
      prisma.comment.create({ data: { postId: p.id, authorId: u.id, content: 'x', depth: 1, parentId: null } }),
    ).rejects.toThrow(/comments_parent_chk/);
  });

  it('rejects upper-case emails', async () => {
    await expect(
      prisma.user.create({
        data: { employeeId: `U-${runId}`, email: `Upper-${runId}@test.local`, fullName: 'Upper' },
      }),
    ).rejects.toThrow(/users_email_lower_chk/);
  });
});

describe('Unique constraints', () => {
  it('allows one reaction per user per target', async () => {
    const u = await makeUser();
    const p = await makePost(u.id);
    const data = { userId: u.id, targetType: 'POST' as const, targetId: p.id, type: 'LIKE' as const };
    await prisma.reaction.create({ data });
    await expect(prisma.reaction.create({ data: { ...data, type: 'LOVE' } })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('allows only one OPEN report per reporter+target, but re-reporting after resolution', async () => {
    const author = await makeUser();
    const reporter = await makeUser();
    const moderator = await makeUser();
    const p = await makePost(author.id);
    const base = { reporterId: reporter.id, targetType: 'POST' as const, targetId: p.id, reason: 'SPAM' as const };

    const first = await prisma.report.create({ data: base });
    await expect(prisma.report.create({ data: base })).rejects.toMatchObject({ code: 'P2002' });

    // resolved status requires resolver, timestamp and action (reports_resolution_chk)
    await expect(
      prisma.report.update({ where: { id: first.id }, data: { status: 'RESOLVED' } }),
    ).rejects.toThrow(/reports_resolution_chk/);

    await prisma.report.update({
      where: { id: first.id },
      data: { status: 'RESOLVED', resolvedById: moderator.id, resolvedAt: new Date(), actionTaken: 'WARN' },
    });
    await expect(prisma.report.create({ data: base })).resolves.toBeDefined();
  });
});

describe('audit_logs is append-only', () => {
  it('allows INSERT but blocks UPDATE, DELETE and TRUNCATE', async () => {
    const row = await prisma.auditLog.create({
      data: { action: `TEST_${runId}`, targetType: 'test', metadata: { runId } },
    });
    await expect(
      prisma.auditLog.update({ where: { id: row.id }, data: { action: 'TAMPERED' } }),
    ).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(/append-only/);
    await expect(prisma.$executeRawUnsafe('TRUNCATE TABLE audit_logs')).rejects.toThrow(/append-only/);
    const still = await prisma.auditLog.findUnique({ where: { id: row.id } });
    expect(still?.action).toBe(`TEST_${runId}`);
  });
});

describe('Vietnamese full-text search', () => {
  it('immutable_unaccent strips diacritics including đ', async () => {
    const [row] = await prisma.$queryRaw<{ v: string }[]>`SELECT immutable_unaccent('Nguyễn Đình Hoàng') AS v`;
    expect(row.v).toBe('Nguyen Dinh Hoang');
  });

  it('finds a user by an unaccented, lower-case query', async () => {
    const name = `Nguyễn Văn Thử${runId}`;
    const u = await makeUser(name);
    const q = `nguyen van thu${runId}`;
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM users
       WHERE search_vector @@ plainto_tsquery('simple', immutable_unaccent(${q}))
         AND id = ${u.id}::uuid`;
    expect(rows.map((r) => r.id)).toContain(u.id);
  });
});

describe('reconcile_counters()', () => {
  it('repairs drifted counters and is idempotent', async () => {
    const u = await makeUser();
    const p = await makePost(u.id);
    // Reaction inserted WITHOUT bumping posts.reaction_count -> drift
    await prisma.reaction.create({
      data: { userId: u.id, targetType: 'POST', targetId: p.id, type: 'LIKE' },
    });
    const before = await prisma.post.findUniqueOrThrow({ where: { id: p.id } });
    expect(before.reactionCount).toBe(0);

    const [first] = await prisma.$queryRaw<{ fixed: bigint }[]>`SELECT reconcile_counters() AS fixed`;
    expect(first.fixed >= 1n).toBe(true);
    const after = await prisma.post.findUniqueOrThrow({ where: { id: p.id } });
    expect(after.reactionCount).toBe(1);

    const [second] = await prisma.$queryRaw<{ fixed: bigint }[]>`SELECT reconcile_counters() AS fixed`;
    expect(second.fixed).toBe(0n);
  });
});
