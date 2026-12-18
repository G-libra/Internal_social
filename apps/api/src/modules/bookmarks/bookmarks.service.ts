import { Injectable } from '@nestjs/common';
import { cursorArgs, toPage } from '../../common/pagination';
import type { AuthUser } from '../../common/types';
import { PrismaService } from '../../database/prisma.service';
import { DocumentsService } from '../documents/documents.service';
import { NewsService } from '../news/news.service';
import { PostsService } from '../posts/posts.service';
import { BookmarkDto, BookmarkListQuery } from './bookmarks.dto';

@Injectable()
export class BookmarksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly posts: PostsService,
    private readonly docs: DocumentsService,
    private readonly news: NewsService,
  ) {}

  async add(user: AuthUser, dto: BookmarkDto) {
    // you can only bookmark what you are allowed to see
    if (dto.targetType === 'POST') await this.posts.assertVisible(user, dto.targetId);
    else if (dto.targetType === 'DOCUMENT') await this.docs.assertVisible(user, dto.targetId);
    else await this.news.assertVisible(user, dto.targetId);
    await this.prisma.bookmark.createMany({ data: [{ userId: user.id, targetType: dto.targetType, targetId: dto.targetId }], skipDuplicates: true });
    return { bookmarked: true };
  }

  async remove(user: AuthUser, dto: BookmarkDto) {
    await this.prisma.bookmark.deleteMany({ where: { userId: user.id, targetType: dto.targetType, targetId: dto.targetId } });
    return { bookmarked: false };
  }

  async list(user: AuthUser, q: BookmarkListQuery) {
    const rows = await this.prisma.bookmark.findMany({
      where: { userId: user.id, targetType: q.type }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...cursorArgs(q),
    });
    const page = toPage(rows, q.limit);
    const ids = page.items.map((b) => b.targetId);
    // items the user can no longer see (deleted / permission lost) are silently dropped from the page
    const items = q.type === 'POST' ? await this.posts.byIds(user, ids) : q.type === 'DOCUMENT' ? await this.docs.byIds(user, ids) : await this.news.byIds(user, ids);
    return { type: q.type, items, pageInfo: page.pageInfo };
  }
}
