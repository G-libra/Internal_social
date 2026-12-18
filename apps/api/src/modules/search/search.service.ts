import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/types';
import { ascii } from '../../common/utils/text';
import { PrismaService } from '../../database/prisma.service';
import { DocumentsService } from '../documents/documents.service';
import { GroupsService } from '../groups/groups.service';
import { FeedQueryDto } from '../posts/posts.dto';
import { PostsService } from '../posts/posts.service';
import { UsersService } from '../users/users.service';
import { SearchQuery } from './search.dto';

/**
 * Search never returns what the caller may not see: PostgreSQL FTS only produces candidate ids, then each id is
 * re-fetched through the same visibility filters used by the feature modules (posts/documents/groups).
 */
@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly posts: PostsService,
    private readonly groups: GroupsService,
    private readonly docs: DocumentsService,
  ) {}

  /** "nguyen van a" -> "nguyen:* & van:* & a:*" (accent-insensitive prefix match). */
  private tsq(q: string): string | null {
    const tokens = ascii(q.toLowerCase()).split(/[^a-z0-9]+/).filter(Boolean).slice(0, 8);
    return tokens.length ? tokens.map((t) => `${t}:*`).join(' & ') : null;
  }
  private like(q: string): string { return `%${ascii(q.toLowerCase()).replace(/[%_\\]/g, '').trim().replace(/\s+/g, '%')}%`; }

  async search(user: AuthUser, q: SearchQuery) {
    const all = q.type === 'all';
    const limit = q.limit ?? (all ? 5 : 20);
    const want = (t: string) => all || q.type === t;
    const [users, posts, groups, departments, documents, hashtags] = await Promise.all([
      want('users') ? this.users.directory(user, { q: q.q, limit, ...(q.departmentId ? { departmentId: q.departmentId } : {}) }).then((r) => r.items) : [],
      want('posts') ? this.searchPosts(user, q, limit) : [],
      want('groups') ? this.searchGroups(user, q.q, limit) : [],
      want('departments') ? this.searchDepartments(q.q, limit) : [],
      want('documents') ? this.searchDocuments(user, q, limit) : [],
      want('hashtags') ? this.searchHashtags(q.q, Math.max(limit, 10)) : [],
    ]);
    return { query: q.q, users, posts, groups, departments, documents, hashtags };
  }

  private async searchPosts(user: AuthUser, q: SearchQuery, limit: number) {
    if (q.q.startsWith('#')) {
      const feed = await this.posts.feed(user, Object.assign(new FeedQueryDto(), { scope: 'feed', hashtag: q.q.slice(1), limit }));
      return feed.items;
    }
    const tsq = this.tsq(q.q);
    if (!tsq) return [];
    const order = q.sort === 'recent'
      ? Prisma.sql`published_at DESC`
      : Prisma.sql`ts_rank(search_vector, to_tsquery('simple', ${tsq})) DESC, published_at DESC`;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM posts
       WHERE status = 'PUBLISHED' AND deleted_at IS NULL AND search_vector @@ to_tsquery('simple', ${tsq})
         AND (${q.from ?? null}::timestamptz IS NULL OR published_at >= ${q.from ?? null}::timestamptz)
         AND (${q.to ?? null}::timestamptz IS NULL OR published_at <= ${q.to ?? null}::timestamptz)
         AND (${q.departmentId ?? null}::uuid IS NULL OR department_id = ${q.departmentId ?? null}::uuid)
       ORDER BY ${order} LIMIT 100`;
    return (await this.posts.byIds(user, rows.map((r) => r.id))).slice(0, limit);
  }

  private async searchGroups(user: AuthUser, q: string, limit: number) {
    const tsq = this.tsq(q);
    if (!tsq) return [];
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM groups
       WHERE deleted_at IS NULL AND (search_vector @@ to_tsquery('simple', ${tsq}) OR immutable_unaccent(lower(name)) LIKE ${this.like(q)})
       ORDER BY ts_rank(search_vector, to_tsquery('simple', ${tsq})) DESC, member_count DESC LIMIT 50`;
    return (await this.groups.byIds(user, rows.map((r) => r.id))).slice(0, limit);
  }

  private async searchDepartments(q: string, limit: number) {
    const tsq = this.tsq(q);
    if (!tsq) return [];
    return this.prisma.$queryRaw<{ id: string; code: string; name: string }[]>`
      SELECT id, code, name FROM departments
       WHERE search_vector @@ to_tsquery('simple', ${tsq}) OR immutable_unaccent(lower(name)) LIKE ${this.like(q)}
       ORDER BY name LIMIT ${limit}`;
  }

  private async searchDocuments(user: AuthUser, q: SearchQuery, limit: number) {
    const tsq = this.tsq(q.q);
    if (!tsq) return [];
    const order = q.sort === 'recent' ? Prisma.sql`created_at DESC` : Prisma.sql`ts_rank(search_vector, to_tsquery('simple', ${tsq})) DESC, created_at DESC`;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM documents
       WHERE deleted_at IS NULL AND (search_vector @@ to_tsquery('simple', ${tsq}) OR immutable_unaccent(lower(title)) LIKE ${this.like(q.q)})
         AND (${q.category ?? null}::text IS NULL OR category::text = ${q.category ?? null}::text)
       ORDER BY ${order} LIMIT 100`;
    return (await this.docs.byIds(user, rows.map((r) => r.id))).slice(0, limit);
  }

  private searchHashtags(q: string, limit: number) {
    const term = ascii(q.toLowerCase().replace(/^#/, '')).replace(/[^a-z0-9_]/g, '');
    if (!term) return Promise.resolve([]);
    return this.prisma.$queryRaw<{ name: string; displayName: string; postCount: number }[]>`
      SELECT name, display_name AS "displayName", post_count AS "postCount" FROM hashtags
       WHERE name LIKE ${term + '%'} ORDER BY post_count DESC, name LIMIT ${limit}`;
  }

  /** Lightweight autocomplete: ids + labels only, no per-item enrichment. */
  async suggest(user: AuthUser, raw: string) {
    const [users, hashtags, groups, departments] = await Promise.all([
      this.users.directory(user, { q: raw, limit: 5 }).then((r) => r.items.map((u) => ({ id: u.id, label: u.fullName, sub: u.position, avatarUrl: u.avatarUrl }))),
      this.searchHashtags(raw, 5),
      this.prisma.$queryRaw<{ id: string; name: string }[]>`
        SELECT id, name FROM groups WHERE deleted_at IS NULL AND immutable_unaccent(lower(name)) LIKE ${this.like(raw)} ORDER BY member_count DESC LIMIT 3`,
      this.searchDepartments(raw, 3),
    ]);
    return { users, hashtags, groups, departments };
  }

  /** Time-decayed score; only INTERNAL-visibility posts count so private hashtags never leak into the public list. */
  async trending(days: number, limit: number) {
    const rows = await this.prisma.$queryRaw<{ name: string; displayName: string; posts: number; score: number }[]>`
      SELECT h.name, h.display_name AS "displayName", count(DISTINCT p.id)::int AS posts,
             sum((1 + 0.5 * p.reaction_count + 0.7 * p.comment_count)
                 * exp(-extract(epoch FROM (now() - ph.created_at)) / 86400.0 / (${days}::float8 / 2.0)))::float8 AS score
        FROM post_hashtags ph
        JOIN hashtags h ON h.id = ph.hashtag_id
        JOIN posts p ON p.id = ph.post_id
       WHERE p.status = 'PUBLISHED' AND p.deleted_at IS NULL AND p.visibility = 'INTERNAL'
         AND ph.created_at > now() - make_interval(days => ${days}::int)
       GROUP BY h.id ORDER BY score DESC LIMIT ${limit}`;
    return rows;
  }
}
