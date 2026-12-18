/**
 * Development seed:  npm run seed            (refuses if users already exist)
 *                    npm run seed -- --reset (truncates everything EXCEPT audit_logs, then seeds)
 *
 * Safety
 *  - Refuses to run when NODE_ENV=production.
 *  - Demo password comes ONLY from SEED_DEFAULT_PASSWORD (min 12 chars); nothing is hard-coded.
 *  - Runs in a single transaction: either all data is created or none.
 *  - Denormalized counters are computed in memory and then verified against the database with
 *    reconcile_counters() (manual migration 001). Any drift aborts the seed.
 *  - Media/document rows reference deterministic storage keys ("seed/documents/<id>/v<n>.<ext>").
 *    The objects themselves are uploaded by the storage seeding step added with the Storage module
 *    (PHASE 3); until then previews/downloads of seeded documents return 404 by design.
 */
import { PrismaClient, Prisma } from '@prisma/client';
import { fakerVI as faker } from '@faker-js/faker';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { PERMISSIONS, ROLES, ROLE_PERMISSIONS } from './seed/permissions';
import * as C from './seed/corpus';

// ---------------------------------------------------------------------------
// Configuration & guards
// ---------------------------------------------------------------------------
const COUNTS = {
  users: 100,
  groups: 20,
  posts: 500,
  comments: 1000,
  notifications: 500,
  documents: 100,
  events: 20,
  news: C.NEWS_ITEMS.length,
  reports: 15,
  directChats: 10,
  groupChats: 2,
  messagesPerChat: 20,
  shares: 80,
  bookmarks: { posts: 150, documents: 30, news: 20 },
} as const;

if (process.env.NODE_ENV === 'production') {
  console.error('Seed refused: NODE_ENV=production.');
  process.exit(1);
}
const DEMO_PASSWORD = process.env.SEED_DEFAULT_PASSWORD;
if (!DEMO_PASSWORD || DEMO_PASSWORD.length < 12) {
  console.error('Seed refused: set SEED_DEFAULT_PASSWORD (at least 12 characters) in the environment.');
  process.exit(1);
}
const RESET = process.argv.includes('--reset');

faker.seed(20260101); // deterministic structure; dates are relative to "now"

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const prisma = new PrismaClient();
const NOW = new Date();
const DAY = 86_400_000;
const HOUR = 3_600_000;

const ago = (ms: number) => new Date(NOW.getTime() - ms);
const addMs = (d: Date, ms: number) => new Date(d.getTime() + ms);
const minDate = (a: Date, b: Date) => (a.getTime() <= b.getTime() ? a : b);
const between = (from: Date, to: Date): Date =>
  from.getTime() >= to.getTime() ? new Date(from) : faker.date.between({ from, to });
const pick = <T>(a: readonly T[]): T => faker.helpers.arrayElement(a);
const pickN = <T>(a: readonly T[], n: number): T[] =>
  n <= 0 ? [] : faker.helpers.arrayElements([...a], Math.min(n, a.length));
const chance = (p: number) => faker.datatype.boolean({ probability: p });
const int = (min: number, max: number) => faker.number.int({ min, max });
const wpick = <T extends string>(items: [number, T][]): T =>
  faker.helpers.weightedArrayElement(items.map(([weight, value]) => ({ weight, value })));
const chunk = <T>(a: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
};
const ascii = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
const slugify = (s: string) => ascii(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

type Tx = Prisma.TransactionClient;
async function bulk<T>(rows: T[], fn: (batch: T[]) => Promise<unknown>, size = 1000): Promise<void> {
  for (const batch of chunk(rows, size)) await fn(batch);
}

interface Person {
  id: string;
  name: string;
  deptId: string;
  active: boolean;
}

// ---------------------------------------------------------------------------
// Build phase (pure, in memory) + persist phase (single transaction)
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  if (!RESET && (await prisma.user.count()) > 0) {
    console.error('Database already contains users. Re-run with "--reset" to wipe and reseed (audit_logs is preserved).');
    process.exit(1);
  }

  console.log('Hashing demo password (argon2id)...');
  const passwordHash = await argon2.hash(DEMO_PASSWORD as string, { type: argon2.argon2id });

  // ---- RBAC ---------------------------------------------------------------
  const roleId = new Map<string, string>(ROLES.map((r) => [r.code, randomUUID()]));
  const permissionId = new Map<string, string>(PERMISSIONS.map((p) => [p.code, randomUUID()]));
  const roleRows: Prisma.RoleCreateManyInput[] = ROLES.map((r) => ({
    id: roleId.get(r.code) as string,
    code: r.code,
    name: r.name,
    description: r.description,
    isSystem: true,
  }));
  const permissionRows: Prisma.PermissionCreateManyInput[] = PERMISSIONS.map((p) => ({
    id: permissionId.get(p.code) as string,
    code: p.code,
    module: p.module,
    description: p.description,
  }));
  const rolePermissionRows: Prisma.RolePermissionCreateManyInput[] = [];
  for (const role of ROLES) {
    for (const [code, scope] of Object.entries(ROLE_PERMISSIONS[role.code])) {
      rolePermissionRows.push({
        roleId: roleId.get(role.code) as string,
        permissionId: permissionId.get(code) as string,
        scope,
      });
    }
  }

  // ---- Departments --------------------------------------------------------
  const deptId = new Map<string, string>(C.DEPARTMENTS.map((d) => [d.code, randomUUID()]));
  const departmentRows: Prisma.DepartmentCreateManyInput[] = C.DEPARTMENTS.map((d, idx) => ({
    id: deptId.get(d.code) as string,
    code: d.code,
    name: d.name,
    description: d.description,
    parentId: d.parentCode ? (deptId.get(d.parentCode) as string) : null,
    sortOrder: idx,
  }));
  const deptIds = [...deptId.values()];

  // ---- Users --------------------------------------------------------------
  const userRows: Prisma.UserCreateManyInput[] = [];
  const people: Person[] = [];
  const demoEmails = ['admin@company.local', 'manager@company.local', 'employee@company.local'];
  const demoProfiles = [
    { name: 'Quản trị hệ thống', dept: 'CNTT', position: 'Quản trị hệ thống' },
    { name: 'Trần Quản Lý', dept: 'BGD', position: 'Phó giám đốc' },
    { name: 'Nguyễn Nhân Viên', dept: 'CNTT', position: 'Kỹ sư phần mềm' },
  ];
  for (let i = 0; i < COUNTS.users; i++) {
    const id = randomUUID();
    const isDemo = i < 3;
    const name = isDemo ? demoProfiles[i].name : faker.person.fullName();
    const dId = isDemo ? (deptId.get(demoProfiles[i].dept) as string) : deptIds[i % deptIds.length];
    let status: Prisma.UserCreateManyInput['status'] = 'ACTIVE';
    let lockedUntil: Date | null = null;
    let failed = 0;
    if (i === COUNTS.users - 5 || i === COUNTS.users - 4) status = 'INACTIVE';
    if (i === COUNTS.users - 3) {
      status = 'LOCKED';
      lockedUntil = addMs(NOW, 15 * 60_000);
      failed = 5;
    }
    if (i === COUNTS.users - 2) status = 'PENDING';
    if (i === COUNTS.users - 1) status = 'SUSPENDED';

    const createdAt = between(ago(700 * DAY), ago(100 * DAY));
    userRows.push({
      id,
      employeeId: `EMP${String(i + 1).padStart(4, '0')}`,
      email: isDemo ? demoEmails[i] : `user${String(i).padStart(3, '0')}@company.local`,
      passwordHash,
      fullName: name,
      phone: `09${faker.string.numeric(8)}`,
      departmentId: dId,
      position: isDemo ? demoProfiles[i].position : pick(C.POSITIONS),
      status,
      joinDate: between(ago(2000 * DAY), createdAt),
      workLocation: pick(C.LOCATIONS),
      bio: chance(0.6) ? 'Yêu thích làm việc nhóm và học hỏi điều mới mỗi ngày.' : null,
      skills: pickN(C.SKILLS, int(2, 5)),
      interests: pickN(C.INTERESTS, int(1, 3)),
      failedLoginCount: failed,
      lockedUntil,
      lastLoginAt: status === 'ACTIVE' ? between(ago(14 * DAY), NOW) : null,
      passwordChangedAt: createdAt,
      createdAt,
      updatedAt: createdAt,
    });
    people.push({ id, name, deptId: dId, active: status === 'ACTIVE' });
  }
  const userRowById = new Map<string, Prisma.UserCreateManyInput>(userRows.map((r) => [r.id as string, r]));
  const active = people.filter((p) => p.active);
  const activeIds = active.map((p) => p.id);
  const adminId = people[0].id;
  const managerId = people[1].id;

  // ---- User roles ---------------------------------------------------------
  const userRoleRows: Prisma.UserRoleCreateManyInput[] = [];
  const userRoleKeys = new Set<string>();
  const grant = (userId: string, code: string) => {
    const key = `${userId}:${code}`;
    if (userRoleKeys.has(key)) return;
    userRoleKeys.add(key);
    userRoleRows.push({ userId, roleId: roleId.get(code) as string });
  };
  for (const p of people) grant(p.id, 'EMPLOYEE');
  grant(adminId, 'SUPER_ADMIN');
  grant(managerId, 'ADMIN');
  const demoIds = new Set(people.slice(0, 3).map((p) => p.id));
  const moderators = pickN(active.filter((p) => !demoIds.has(p.id)), 3);
  for (const m of moderators) grant(m.id, 'MODERATOR');
  const departmentManagers = new Map<string, string>(); // deptId -> userId
  for (const dId of deptIds) {
    const candidates = active.filter((p) => p.deptId === dId && !demoIds.has(p.id));
    const mgr = candidates[0] ?? pick(active);
    departmentManagers.set(dId, mgr.id);
    grant(mgr.id, 'DEPARTMENT_MANAGER');
  }
  const moderatorIds = [adminId, managerId, ...moderators.map((m) => m.id)];
  const uploaderIds = [adminId, managerId, ...departmentManagers.values()];

  // ---- Follows ------------------------------------------------------------
  const followRows: Prisma.FollowCreateManyInput[] = [];
  const followKeys = new Set<string>();
  for (const p of active) {
    for (const target of pickN(activeIds.filter((id) => id !== p.id), int(3, 8))) {
      const key = `${p.id}:${target}`;
      if (followKeys.has(key)) continue;
      followKeys.add(key);
      followRows.push({ followerId: p.id, followeeId: target, createdAt: between(ago(300 * DAY), NOW) });
    }
  }
  for (const f of followRows) {
    const follower = userRowById.get(f.followerId as string) as Prisma.UserCreateManyInput;
    const followee = userRowById.get(f.followeeId as string) as Prisma.UserCreateManyInput;
    follower.followingCount = (follower.followingCount ?? 0) + 1;
    followee.followerCount = (followee.followerCount ?? 0) + 1;
  }

  // ---- Groups -------------------------------------------------------------
  const groupRows: Prisma.GroupCreateManyInput[] = [];
  const groupMemberRows: Prisma.GroupMemberCreateManyInput[] = [];
  const activeMembersByGroup = new Map<string, string[]>();
  const ownerByGroup = new Map<string, string>();
  for (const g of C.GROUPS.slice(0, COUNTS.groups)) {
    const id = randomUUID();
    const ownerId = pick(activeIds);
    const createdAt = between(ago(400 * DAY), ago(60 * DAY));
    const others = pickN(activeIds.filter((u) => u !== ownerId), int(5, 29));
    const memberIds = [ownerId, ...others];
    memberIds.forEach((userId, idx) => {
      const role = idx === 0 ? 'OWNER' : idx === 1 ? 'ADMIN' : idx <= 3 ? 'MODERATOR' : 'MEMBER';
      const requestedAt = between(createdAt, NOW);
      groupMemberRows.push({
        groupId: id,
        userId,
        role,
        status: 'ACTIVE',
        requestedAt: idx === 0 ? createdAt : requestedAt,
        joinedAt: idx === 0 ? createdAt : requestedAt,
      });
    });
    if (g.privacy === 'PRIVATE') {
      for (const userId of pickN(activeIds.filter((u) => !memberIds.includes(u)), int(1, 3))) {
        groupMemberRows.push({
          groupId: id,
          userId,
          role: 'MEMBER',
          status: 'PENDING',
          requestedAt: between(ago(10 * DAY), NOW),
          joinedAt: null,
        });
      }
    }
    activeMembersByGroup.set(id, memberIds);
    ownerByGroup.set(id, ownerId);
    groupRows.push({
      id,
      name: g.name,
      slug: g.slug,
      description: g.description,
      privacy: g.privacy,
      ownerId,
      requirePostApproval: g.privacy === 'PRIVATE',
      memberCount: memberIds.length,
      createdAt,
      updatedAt: createdAt,
    });
  }
  const groupIds = groupRows.map((g) => g.id as string);

  // ---- Posts --------------------------------------------------------------
  interface LivePost {
    id: string;
    authorId: string;
    publishedAt: Date;
    commentsDisabled: boolean;
  }
  const hashtagMap = new Map<string, { id: string; displayName: string }>();
  const postRows: Prisma.PostCreateManyInput[] = [];
  const postViewerRows: Prisma.PostViewerCreateManyInput[] = [];
  const postMentionRows: Prisma.PostMentionCreateManyInput[] = [];
  const postHashtagRows: Prisma.PostHashtagCreateManyInput[] = [];
  const livePosts: LivePost[] = [];

  for (let i = 0; i < COUNTS.posts; i++) {
    const id = randomUUID();
    const kind = wpick<'internal' | 'group' | 'department' | 'custom'>([
      [55, 'internal'],
      [20, 'group'],
      [20, 'department'],
      [5, 'custom'],
    ]);
    let authorId: string;
    let groupId: string | null = null;
    let departmentId: string | null = null;
    let visibility: Prisma.PostCreateManyInput['visibility'] = 'INTERNAL';
    if (kind === 'group') {
      groupId = pick(groupIds);
      authorId = pick(activeMembersByGroup.get(groupId) as string[]);
      visibility = 'GROUP';
    } else if (kind === 'department') {
      const author = pick(active);
      authorId = author.id;
      departmentId = author.deptId;
      visibility = 'DEPARTMENT';
    } else {
      authorId = pick(activeIds);
      if (kind === 'custom') {
        visibility = 'CUSTOM';
        for (const userId of pickN(activeIds.filter((u) => u !== authorId), int(2, 4))) {
          postViewerRows.push({ postId: id, userId });
        }
      }
    }

    const status = wpick<'PUBLISHED' | 'DRAFT' | 'HIDDEN'>([
      [93, 'PUBLISHED'],
      [4, 'DRAFT'],
      [3, 'HIDDEN'],
    ]);
    const publishedAt = status === 'DRAFT' ? null : between(ago(90 * DAY), ago(HOUR));
    const createdAt = publishedAt ?? between(ago(7 * DAY), NOW);
    const deletedAt =
      status === 'PUBLISHED' && publishedAt && chance(0.02)
        ? minDate(addMs(publishedAt, int(1, 72) * HOUR), NOW)
        : null;
    const isPinned = status === 'PUBLISHED' && !deletedAt && kind === 'internal' && chance(0.03);
    const commentsDisabled = chance(0.03);

    const sentences = pickN(C.POST_SENTENCES, int(1, 3)).join(' ');
    const tags = pickN(C.HASHTAGS, int(0, 3));
    const mentionee = chance(0.1) ? pick(activeIds.filter((u) => u !== authorId)) : null;
    const mentionName = mentionee ? (people.find((p) => p.id === mentionee) as Person).name : null;

    const contentText =
      sentences + (mentionName ? ` @${mentionName}` : '') + (tags.length ? `\n${tags.map((t) => `#${t}`).join(' ')}` : '');
    const content =
      `<p>${esc(sentences)}</p>` +
      (mentionee ? `<p><span data-mention="${mentionee}">@${esc(mentionName as string)}</span></p>` : '') +
      (tags.length ? `<p>${tags.map((t) => `<span data-hashtag="${ascii(t).toLowerCase()}">#${t}</span>`).join(' ')}</p>` : '');

    if (mentionee) postMentionRows.push({ postId: id, userId: mentionee });
    for (const t of tags) {
      const name = ascii(t).toLowerCase();
      if (!hashtagMap.has(name)) hashtagMap.set(name, { id: randomUUID(), displayName: t });
      postHashtagRows.push({ postId: id, hashtagId: (hashtagMap.get(name) as { id: string }).id, createdAt });
    }

    postRows.push({
      id,
      authorId,
      groupId,
      departmentId,
      title: chance(0.3) ? pick(C.POST_TITLES) : null,
      content,
      contentText,
      visibility,
      status,
      isPinned,
      pinnedAt: isPinned ? publishedAt : null,
      commentsDisabled,
      publishedAt,
      deletedAt,
      createdAt,
      updatedAt: createdAt,
    });
    if (status === 'PUBLISHED' && !deletedAt && publishedAt) {
      livePosts.push({ id, authorId, publishedAt, commentsDisabled });
    }
  }
  const postRowById = new Map<string, Prisma.PostCreateManyInput>(postRows.map((r) => [r.id as string, r]));

  // ---- Reactions (posts) --------------------------------------------------
  const reactionWeights: [number, Prisma.ReactionCreateManyInput['type']][] = [
    [60, 'LIKE'], [15, 'LOVE'], [10, 'HAHA'], [7, 'WOW'], [4, 'SAD'], [4, 'ANGRY'],
  ];
  const postReactionRows: Prisma.ReactionCreateManyInput[] = [];
  for (const lp of livePosts) {
    const k = Math.floor(faker.number.float({ min: 0, max: 1 }) ** 2 * 13);
    for (const userId of pickN(activeIds, k)) {
      postReactionRows.push({
        id: randomUUID(),
        userId,
        targetType: 'POST',
        targetId: lp.id,
        type: wpick(reactionWeights),
        createdAt: between(lp.publishedAt, NOW),
        updatedAt: NOW,
      });
    }
    const row = postRowById.get(lp.id) as Prisma.PostCreateManyInput;
    row.reactionCount = (row.reactionCount ?? 0) + k;
  }
  // pickN returns min(k, activeIds.length) items; k <= 12 < activeIds.length, so counts above are exact.

  // ---- Comments -----------------------------------------------------------
  interface CommentRef {
    id: string;
    postId: string;
    authorId: string;
    depth: number;
    createdAt: Date;
    deleted: boolean;
    parentId: string | null;
  }
  const commentRows: Prisma.CommentCreateManyInput[] = [];
  const commentRefs: CommentRef[] = [];
  const commentsByPost = new Map<string, CommentRef[]>();
  const commentRowById = new Map<string, Prisma.CommentCreateManyInput>();
  const commentablePosts = livePosts.filter((p) => !p.commentsDisabled);
  for (let i = 0; i < COUNTS.comments; i++) {
    const post = pick(commentablePosts);
    const siblings = commentsByPost.get(post.id) ?? [];
    const candidates = siblings.filter((c) => !c.deleted && c.depth < 2);
    const parent = candidates.length > 0 && chance(0.4) ? pick(candidates) : null;
    const createdAt = between(parent ? parent.createdAt : post.publishedAt, NOW);
    const deleted = chance(0.02);
    const ref: CommentRef = {
      id: randomUUID(),
      postId: post.id,
      authorId: pick(activeIds),
      depth: parent ? parent.depth + 1 : 0,
      createdAt,
      deleted,
      parentId: parent ? parent.id : null,
    };
    const row: Prisma.CommentCreateManyInput = {
      id: ref.id,
      postId: ref.postId,
      parentId: ref.parentId,
      authorId: ref.authorId,
      content: pick(C.COMMENT_SENTENCES),
      depth: ref.depth,
      deletedAt: deleted ? minDate(addMs(createdAt, int(1, 24) * HOUR), NOW) : null,
      createdAt,
      updatedAt: createdAt,
    };
    commentRows.push(row);
    commentRefs.push(ref);
    commentRowById.set(ref.id, row);
    siblings.push(ref);
    commentsByPost.set(post.id, siblings);
    if (!deleted) {
      const postRow = postRowById.get(post.id) as Prisma.PostCreateManyInput;
      postRow.commentCount = (postRow.commentCount ?? 0) + 1;
      if (parent) {
        const parentRow = commentRowById.get(parent.id) as Prisma.CommentCreateManyInput;
        parentRow.replyCount = (parentRow.replyCount ?? 0) + 1;
      }
    }
  }
  const commentRefById = new Map<string, CommentRef>(commentRefs.map((c) => [c.id, c]));

  // ---- Reactions (comments) -----------------------------------------------
  const commentReactionRows: Prisma.ReactionCreateManyInput[] = [];
  for (const c of commentRefs) {
    if (c.deleted || !chance(0.3)) continue;
    const users = pickN(activeIds, int(1, 3));
    for (const userId of users) {
      commentReactionRows.push({
        id: randomUUID(),
        userId,
        targetType: 'COMMENT',
        targetId: c.id,
        type: wpick(reactionWeights),
        createdAt: between(c.createdAt, NOW),
        updatedAt: NOW,
      });
    }
    const row = commentRowById.get(c.id) as Prisma.CommentCreateManyInput;
    row.reactionCount = (row.reactionCount ?? 0) + users.length;
  }

  // ---- Shares -------------------------------------------------------------
  const shareRows: Prisma.ShareCreateManyInput[] = [];
  for (let i = 0; i < COUNTS.shares; i++) {
    const lp = pick(livePosts);
    shareRows.push({
      id: randomUUID(),
      postId: lp.id,
      userId: pick(activeIds),
      note: chance(0.2) ? 'Chia sẻ lại cho mọi người.' : null,
      createdAt: between(lp.publishedAt, NOW),
    });
    const row = postRowById.get(lp.id) as Prisma.PostCreateManyInput;
    row.shareCount = (row.shareCount ?? 0) + 1;
  }

  // ---- Chat ---------------------------------------------------------------
  const conversationRows: Prisma.ConversationCreateManyInput[] = [];
  const conversationMemberRows: Prisma.ConversationMemberCreateManyInput[] = [];
  const messageRows: Prisma.MessageCreateManyInput[] = [];
  const convMembers = new Map<string, string[]>();
  const directKeys = new Set<string>();
  const chatSpecs: { type: 'DIRECT' | 'GROUP'; name: string | null; members: string[] }[] = [];
  while (chatSpecs.filter((c) => c.type === 'DIRECT').length < COUNTS.directChats) {
    const [a, b] = pickN(activeIds, 2);
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (directKeys.has(key)) continue;
    directKeys.add(key);
    chatSpecs.push({ type: 'DIRECT', name: key, members: [a, b] }); // name carries the key until mapped below
  }
  const groupChatNames = ['Nhóm dự án Alpha', 'Nhóm kỹ thuật CNTT'];
  for (let i = 0; i < COUNTS.groupChats; i++) {
    chatSpecs.push({ type: 'GROUP', name: groupChatNames[i % groupChatNames.length], members: pickN(activeIds, int(5, 8)) });
  }
  for (const spec of chatSpecs) {
    const id = randomUUID();
    const start = between(ago(14 * DAY), ago(2 * DAY));
    const creator = spec.members[0];
    let t = start.getTime();
    let last: Prisma.MessageCreateManyInput | null = null;
    for (let m = 0; m < COUNTS.messagesPerChat; m++) {
      t += int(1, 180) * 60_000;
      last = {
        id: randomUUID(),
        conversationId: id,
        senderId: pick(spec.members),
        type: 'TEXT',
        content: pick(C.CHAT_LINES),
        createdAt: new Date(Math.min(t, NOW.getTime())),
      };
      messageRows.push(last);
    }
    const lastAt = (last as Prisma.MessageCreateManyInput).createdAt as Date;
    conversationRows.push({
      id,
      type: spec.type,
      name: spec.type === 'GROUP' ? spec.name : null,
      directKey: spec.type === 'DIRECT' ? spec.name : null,
      createdById: creator,
      lastMessageAt: lastAt,
      lastMessagePreview: String((last as Prisma.MessageCreateManyInput).content).slice(0, 200),
      createdAt: start,
      updatedAt: lastAt,
    });
    for (const userId of spec.members) {
      conversationMemberRows.push({
        conversationId: id,
        userId,
        role: spec.type === 'GROUP' && userId === creator ? 'ADMIN' : 'MEMBER',
        lastReadAt: chance(0.5) ? lastAt : null,
        joinedAt: start,
      });
    }
    convMembers.set(id, spec.members);
  }

  // ---- News ---------------------------------------------------------------
  const newsRows: Prisma.NewsCreateManyInput[] = C.NEWS_ITEMS.map((n, idx) => {
    const draft = idx === 8;
    const scheduled = idx === 9;
    const publishedAt = draft || scheduled ? null : between(ago(60 * DAY), ago(DAY));
    const publishAt = scheduled ? addMs(NOW, 3 * DAY) : publishedAt;
    const createdAt = publishedAt ?? ago(2 * DAY);
    const published = !draft && !scheduled;
    return {
      id: randomUUID(),
      type: n.type,
      title: n.title,
      summary: n.summary,
      content: `<p>${esc(n.summary)}</p><p>${esc(pickN(C.POST_SENTENCES, 2).join(' '))}</p>`,
      authorId: idx % 2 === 0 ? adminId : managerId,
      visibility: 'INTERNAL',
      status: draft ? 'DRAFT' : scheduled ? 'SCHEDULED' : 'PUBLISHED',
      isFeatured: published && [0, 2, 4].includes(idx),
      isPinned: published && idx === 0,
      publishAt,
      publishedAt,
      expiresAt: idx === 0 ? addMs(NOW, 10 * DAY) : scheduled ? addMs(NOW, 30 * DAY) : null,
      viewCount: published ? int(10, 600) : 0,
      createdAt,
      updatedAt: createdAt,
    };
  });
  const publishedNews = newsRows.filter((n) => n.status === 'PUBLISHED');

  // ---- Documents ----------------------------------------------------------
  const MIME: Record<string, string> = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  };
  const categories: C.DocCategorySeed[] = ['REGULATION', 'PROCEDURE', 'FORM', 'GUIDE', 'TRAINING'];
  const documentRows: Prisma.DocumentCreateManyInput[] = [];
  const documentVersionRows: Prisma.DocumentVersionCreateManyInput[] = [];
  const documentViewerRows: Prisma.DocumentViewerCreateManyInput[] = [];
  for (let i = 0; i < COUNTS.documents; i++) {
    const id = randomUUID();
    const category = categories[i % categories.length];
    const title = `${pick(C.DOC_TITLES[category])} số ${int(1, 99)}/2026`;
    const ext =
      category === 'FORM' ? pick(['docx', 'xlsx']) : category === 'TRAINING' ? pick(['pptx', 'pdf']) : pick(['pdf', 'docx']);
    const visibility = wpick<'INTERNAL' | 'DEPARTMENT' | 'CUSTOM'>([[70, 'INTERNAL'], [25, 'DEPARTMENT'], [5, 'CUSTOM']]);
    const uploadedById = pick(uploaderIds);
    if (visibility === 'CUSTOM') {
      for (const userId of pickN(activeIds, int(2, 3))) documentViewerRows.push({ documentId: id, userId });
    }
    const versions = wpick<'1' | '2' | '3'>([[60, '1'], [30, '2'], [10, '3']]);
    const versionCount = Number(versions);
    let at = between(ago(300 * DAY), ago(30 * DAY));
    const createdAt = at;
    for (let v = 1; v <= versionCount; v++) {
      if (v > 1) at = minDate(addMs(at, int(7, 60) * DAY), NOW);
      documentVersionRows.push({
        id: randomUUID(),
        documentId: id,
        version: v,
        storageKey: `seed/documents/${id}/v${v}.${ext}`,
        fileName: `${slugify(title)}.${ext}`,
        mimeType: MIME[ext],
        sizeBytes: BigInt(int(50_000, 8_000_000)),
        checksumSha256: null,
        changeNote: v === 1 ? 'Phát hành lần đầu' : 'Cập nhật nội dung theo quy định mới',
        uploadedById,
        createdAt: at,
      });
    }
    documentRows.push({
      id,
      title,
      description: `Tài liệu thuộc nhóm ${category.toLowerCase()} dành cho cán bộ nhân viên.`,
      category,
      visibility,
      departmentId: visibility === 'DEPARTMENT' ? pick(deptIds) : null,
      uploadedById,
      currentVersion: versionCount,
      downloadCount: int(0, 200),
      createdAt,
      updatedAt: at,
    });
  }

  // ---- Events -------------------------------------------------------------
  const eventRows: Prisma.EventCreateManyInput[] = [];
  const eventParticipantRows: Prisma.EventParticipantCreateManyInput[] = [];
  for (let i = 0; i < COUNTS.events; i++) {
    const id = randomUUID();
    const upcoming = i < 12;
    const start = upcoming ? between(addMs(NOW, DAY), addMs(NOW, 60 * DAY)) : between(ago(60 * DAY), ago(DAY));
    start.setHours(int(8, 17), 0, 0, 0);
    const end = addMs(start, int(1, 4) * HOUR);
    const kind = wpick<'internal' | 'group' | 'department'>([[60, 'internal'], [20, 'group'], [20, 'department']]);
    let groupId: string | null = null;
    let departmentId: string | null = null;
    let visibility: Prisma.EventCreateManyInput['visibility'] = 'INTERNAL';
    let pool = activeIds;
    if (kind === 'group') {
      groupId = pick(groupIds);
      pool = activeMembersByGroup.get(groupId) as string[];
      visibility = 'GROUP';
    } else if (kind === 'department') {
      departmentId = pick(deptIds);
      visibility = 'DEPARTMENT';
    }
    const participants = pickN(pool, int(5, 40));
    let going = 0;
    for (const userId of participants) {
      const rsvp = wpick<'GOING' | 'MAYBE' | 'NOT_GOING'>([[60, 'GOING'], [25, 'MAYBE'], [15, 'NOT_GOING']]);
      if (rsvp === 'GOING') going++;
      eventParticipantRows.push({ eventId: id, userId, rsvp, respondedAt: between(addMs(start, -14 * DAY), minDate(start, NOW)) });
    }
    const createdAt = minDate(addMs(start, -14 * DAY), ago(HOUR));
    eventRows.push({
      id,
      title: pick(C.EVENT_TITLES),
      description: 'Sự kiện nội bộ dành cho cán bộ nhân viên. Vui lòng xác nhận tham dự.',
      startAt: start,
      endAt: end,
      location: pick(C.EVENT_LOCATIONS),
      organizerId: pick(pool),
      groupId,
      departmentId,
      visibility,
      capacity: chance(0.25) ? going + int(5, 30) : null,
      goingCount: going,
      createdAt,
      updatedAt: createdAt,
    });
  }

  // ---- Reports ------------------------------------------------------------
  const reportRows: Prisma.ReportCreateManyInput[] = [];
  const reportKeys = new Set<string>();
  const reportStatuses: Prisma.ReportCreateManyInput['status'][] = [
    ...Array<'OPEN'>(6).fill('OPEN'),
    ...Array<'IN_REVIEW'>(3).fill('IN_REVIEW'),
    ...Array<'RESOLVED'>(4).fill('RESOLVED'),
    ...Array<'DISMISSED'>(2).fill('DISMISSED'),
  ];
  const liveComments = commentRefs.filter((c) => !c.deleted);
  for (const status of reportStatuses.slice(0, COUNTS.reports)) {
    let row: Prisma.ReportCreateManyInput | null = null;
    for (let attempt = 0; attempt < 50 && !row; attempt++) {
      const isPost = chance(0.7);
      const targetId = isPost ? pick(livePosts).id : pick(liveComments).id;
      const targetAuthor = isPost
        ? (postRowById.get(targetId) as Prisma.PostCreateManyInput).authorId
        : (commentRefById.get(targetId) as CommentRef).authorId;
      const reporterId = pick(activeIds.filter((u) => u !== targetAuthor));
      const key = `${reporterId}:${isPost ? 'POST' : 'COMMENT'}:${targetId}`;
      if (reportKeys.has(key)) continue;
      reportKeys.add(key);
      const createdAt = between(ago(20 * DAY), ago(2 * DAY));
      const closed = status === 'RESOLVED' || status === 'DISMISSED';
      const handler = status === 'OPEN' ? null : pick(moderatorIds);
      row = {
        id: randomUUID(),
        reporterId,
        targetType: isPost ? 'POST' : 'COMMENT',
        targetId,
        reason: pick(['SPAM', 'INAPPROPRIATE', 'HARASSMENT', 'MISINFORMATION', 'POLICY_VIOLATION', 'OTHER'] as const),
        details: pick(C.REPORT_DETAILS),
        status,
        assigneeId: handler,
        resolvedById: closed ? handler : null,
        resolvedAt: closed ? between(createdAt, NOW) : null,
        actionTaken: closed ? (status === 'RESOLVED' ? 'WARN' : 'APPROVE') : null,
        resolutionNote: closed ? (status === 'RESOLVED' ? 'Đã nhắc nhở người đăng.' : 'Nội dung không vi phạm chính sách.') : null,
        createdAt,
        updatedAt: createdAt,
      };
    }
    if (row) reportRows.push(row);
  }

  // ---- Bookmarks ----------------------------------------------------------
  const bookmarkRows: Prisma.BookmarkCreateManyInput[] = [];
  const bookmarkKeys = new Set<string>();
  const addBookmarks = (type: 'POST' | 'DOCUMENT' | 'NEWS', targetIds: string[], count: number) => {
    let made = 0;
    let guard = 0;
    while (made < count && guard++ < count * 20) {
      const userId = pick(activeIds);
      const targetId = pick(targetIds);
      const key = `${userId}:${type}:${targetId}`;
      if (bookmarkKeys.has(key)) continue;
      bookmarkKeys.add(key);
      bookmarkRows.push({ id: randomUUID(), userId, targetType: type, targetId, createdAt: between(ago(30 * DAY), NOW) });
      made++;
    }
  };
  addBookmarks('POST', livePosts.map((p) => p.id), COUNTS.bookmarks.posts);
  addBookmarks('DOCUMENT', documentRows.map((d) => d.id as string), COUNTS.bookmarks.documents);
  addBookmarks('NEWS', publishedNews.map((n) => n.id as string), COUNTS.bookmarks.news);

  // ---- Notifications (derived from real rows so targets always exist) -------
  const notificationRows: Prisma.NotificationCreateManyInput[] = [];
  const topComments = liveComments.filter((c) => c.depth === 0);
  const replies = liveComments.filter((c) => c.depth > 0);
  const pendingMembers = groupMemberRows.filter((m) => m.status === 'PENDING');
  const postAuthor = (postId: string) => (postRowById.get(postId) as Prisma.PostCreateManyInput).authorId;
  const notificationTypes: [number, Prisma.NotificationCreateManyInput['type']][] = [
    [30, 'POST_REACTION'], [20, 'POST_COMMENT'], [10, 'COMMENT_REPLY'], [5, 'MENTION'], [10, 'NEW_FOLLOWER'],
    [10, 'NEW_MESSAGE'], [3, 'GROUP_JOIN_REQUEST'], [5, 'POST_APPROVED'], [7, 'ANNOUNCEMENT'],
  ];
  type NotificationDraft = Omit<Prisma.NotificationCreateManyInput, 'type' | 'id' | 'readAt'>;
  let attempts = 0;
  while (notificationRows.length < COUNTS.notifications && attempts++ < 50_000) {
    const type = wpick(notificationTypes);
    let d: NotificationDraft | null = null;
    switch (type) {
      case 'POST_REACTION': {
        const r = pick(postReactionRows);
        d = { recipientId: postAuthor(r.targetId), actorId: r.userId, targetType: 'POST', targetId: r.targetId, data: { postId: r.targetId, reaction: r.type }, createdAt: r.createdAt };
        break;
      }
      case 'POST_COMMENT': {
        const c = pick(topComments);
        d = { recipientId: postAuthor(c.postId), actorId: c.authorId, targetType: 'COMMENT', targetId: c.id, data: { postId: c.postId, commentId: c.id }, createdAt: c.createdAt };
        break;
      }
      case 'COMMENT_REPLY': {
        const c = pick(replies);
        const parent = commentRefById.get(c.parentId as string) as CommentRef;
        d = { recipientId: parent.authorId, actorId: c.authorId, targetType: 'COMMENT', targetId: c.id, data: { postId: c.postId, commentId: c.id, parentId: parent.id }, createdAt: c.createdAt };
        break;
      }
      case 'MENTION': {
        if (postMentionRows.length === 0) break;
        const m = pick(postMentionRows);
        const post = postRowById.get(m.postId) as Prisma.PostCreateManyInput;
        d = { recipientId: m.userId, actorId: post.authorId, targetType: 'POST', targetId: post.id as string, data: { postId: post.id as string }, createdAt: (post.publishedAt ?? post.createdAt) as Date };
        break;
      }
      case 'NEW_FOLLOWER': {
        const f = pick(followRows);
        d = { recipientId: f.followeeId, actorId: f.followerId, targetType: 'USER', targetId: f.followerId, data: {}, createdAt: f.createdAt as Date };
        break;
      }
      case 'NEW_MESSAGE': {
        const msg = pick(messageRows);
        const others = (convMembers.get(msg.conversationId) as string[]).filter((u) => u !== msg.senderId);
        d = { recipientId: pick(others), actorId: msg.senderId, targetType: 'CONVERSATION', targetId: msg.conversationId, data: { conversationId: msg.conversationId }, createdAt: msg.createdAt as Date };
        break;
      }
      case 'GROUP_JOIN_REQUEST': {
        if (pendingMembers.length === 0) break;
        const p = pick(pendingMembers);
        d = { recipientId: ownerByGroup.get(p.groupId) as string, actorId: p.userId, targetType: 'GROUP', targetId: p.groupId, data: { groupId: p.groupId }, createdAt: p.requestedAt as Date };
        break;
      }
      case 'POST_APPROVED': {
        const lp = pick(livePosts);
        d = { recipientId: lp.authorId, actorId: pick(moderatorIds), targetType: 'POST', targetId: lp.id, data: { postId: lp.id }, createdAt: lp.publishedAt };
        break;
      }
      case 'ANNOUNCEMENT': {
        const n = pick(publishedNews);
        d = { recipientId: pick(activeIds), actorId: n.authorId, targetType: 'NEWS', targetId: n.id as string, data: { newsId: n.id as string }, createdAt: n.publishedAt as Date };
        break;
      }
      default:
        break;
    }
    if (!d || d.recipientId === d.actorId) continue;
    notificationRows.push({
      id: randomUUID(),
      type,
      ...d,
      readAt: chance(0.4) ? between(d.createdAt as Date, NOW) : null,
    });
  }
  if (notificationRows.length < COUNTS.notifications) {
    throw new Error(`Could only generate ${notificationRows.length}/${COUNTS.notifications} notifications`);
  }

  // ---- Hashtags & settings ------------------------------------------------
  const livePostIds = new Set(livePosts.map((p) => p.id));
  const hashtagUse = new Map<string, number>();
  for (const ph of postHashtagRows) {
    if (livePostIds.has(ph.postId)) hashtagUse.set(ph.hashtagId, (hashtagUse.get(ph.hashtagId) ?? 0) + 1);
  }
  const hashtagRows: Prisma.HashtagCreateManyInput[] = [...hashtagMap.entries()].map(([name, h]) => ({
    id: h.id,
    name,
    displayName: h.displayName,
    postCount: hashtagUse.get(h.id) ?? 0,
  }));

  const settingRows: Prisma.SystemSettingCreateManyInput[] = [
    { key: 'auth.maxFailedLogins', value: 5, description: 'Số lần đăng nhập sai trước khi khóa tài khoản' },
    { key: 'auth.lockMinutes', value: 15, description: 'Thời gian khóa tài khoản (phút)' },
    { key: 'auth.captchaAfterFailures', value: 3, description: 'Hiện CAPTCHA sau số lần sai này' },
    { key: 'auth.accessTokenMinutes', value: 15, description: 'Thời hạn access token (phút)' },
    { key: 'auth.refreshTokenDays', value: 7, description: 'Thời hạn refresh token (ngày)' },
    { key: 'comments.maxDepth', value: 2, description: 'Độ sâu tối đa của bình luận (khớp CHECK comments_depth_chk)' },
    { key: 'posts.maxMediaPerPost', value: 10, description: 'Số tệp đính kèm tối đa cho mỗi bài viết' },
    { key: 'upload.maxFileMb', value: 50, description: 'Dung lượng tối đa mỗi tệp tải lên (MB)' },
    { key: 'upload.allowedMimeTypes', value: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'application/pdf', ...Object.values(MIME), 'application/zip'], description: 'Danh sách MIME được phép' },
    { key: 'feed.pageSize', value: 20, description: 'Số bài viết mỗi trang bảng tin' },
    { key: 'audit.retentionDays', value: 730, description: 'Số ngày lưu nhật ký hoạt động' },
  ];

  // -------------------------------------------------------------------------
  // Persist phase
  // -------------------------------------------------------------------------
  console.log('Writing to database...');
  await prisma.$transaction(
    async (tx: Tx) => {
      if (RESET) {
        const tables = await tx.$queryRaw<{ tablename: string }[]>`
          SELECT tablename FROM pg_tables
           WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'audit_logs')`;
        if (tables.length > 0) {
          const list = tables.map((t) => `"${t.tablename}"`).join(', ');
          await tx.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
        }
      }

      await tx.role.createMany({ data: roleRows });
      await tx.permission.createMany({ data: permissionRows });
      await tx.rolePermission.createMany({ data: rolePermissionRows });
      await tx.department.createMany({ data: departmentRows });
      await bulk(userRows, (data) => tx.user.createMany({ data }));
      await tx.userRole.createMany({ data: userRoleRows });
      for (const [dId, userId] of departmentManagers) {
        await tx.department.update({ where: { id: dId }, data: { managerId: userId } });
      }
      await bulk(followRows, (data) => tx.follow.createMany({ data }));
      await tx.group.createMany({ data: groupRows });
      await bulk(groupMemberRows, (data) => tx.groupMember.createMany({ data }));
      await tx.hashtag.createMany({ data: hashtagRows });
      await bulk(postRows, (data) => tx.post.createMany({ data }));
      await bulk(postViewerRows, (data) => tx.postViewer.createMany({ data }));
      await bulk(postMentionRows, (data) => tx.postMention.createMany({ data }));
      await bulk(postHashtagRows, (data) => tx.postHashtag.createMany({ data }));
      await bulk(commentRows, (data) => tx.comment.createMany({ data }));
      await bulk([...postReactionRows, ...commentReactionRows], (data) => tx.reaction.createMany({ data }));
      await bulk(shareRows, (data) => tx.share.createMany({ data }));
      await bulk(conversationRows, (data) => tx.conversation.createMany({ data }));
      await bulk(conversationMemberRows, (data) => tx.conversationMember.createMany({ data }));
      await bulk(messageRows, (data) => tx.message.createMany({ data }));
      await tx.news.createMany({ data: newsRows });
      await tx.document.createMany({ data: documentRows });
      await bulk(documentVersionRows, (data) => tx.documentVersion.createMany({ data }));
      await bulk(documentViewerRows, (data) => tx.documentViewer.createMany({ data }));
      await bulk(eventRows, (data) => tx.event.createMany({ data }));
      await bulk(eventParticipantRows, (data) => tx.eventParticipant.createMany({ data }));
      await bulk(reportRows, (data) => tx.report.createMany({ data }));
      await bulk(bookmarkRows, (data) => tx.bookmark.createMany({ data }));
      await bulk(notificationRows, (data) => tx.notification.createMany({ data }));
      await tx.systemSetting.createMany({ data: settingRows });

      // Self-test: counters computed in memory must equal what the database derives.
      let fixed: bigint;
      try {
        const res = await tx.$queryRaw<{ fixed: bigint }[]>`SELECT reconcile_counters() AS fixed`;
        fixed = res[0].fixed;
      } catch (err) {
        throw new Error(
          `reconcile_counters() failed - was prisma/manual/001_constraints_search_audit.sql applied? (${(err as Error).message})`,
        );
      }
      if (fixed !== 0n) {
        throw new Error(`Seed counters are inconsistent: reconcile_counters() corrected ${fixed} rows. Aborting.`);
      }

      await tx.auditLog.create({
        data: {
          action: 'SYSTEM_SEED',
          targetType: 'system',
          metadata: {
            users: userRows.length, departments: departmentRows.length, groups: groupRows.length,
            posts: postRows.length, comments: commentRows.length, notifications: notificationRows.length,
            documents: documentRows.length, events: eventRows.length, reset: RESET,
          },
        },
      });
    },
    { timeout: 10 * 60_000, maxWait: 30_000 },
  );

  console.table({
    users: userRows.length,
    departments: departmentRows.length,
    groups: groupRows.length,
    posts: postRows.length,
    comments: commentRows.length,
    reactions: postReactionRows.length + commentReactionRows.length,
    notifications: notificationRows.length,
    documents: documentRows.length,
    events: eventRows.length,
    news: newsRows.length,
    reports: reportRows.length,
  });
  console.log('Seed complete. Demo accounts: admin@company.local, manager@company.local, employee@company.local');
  console.log('Password = value of SEED_DEFAULT_PASSWORD.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
