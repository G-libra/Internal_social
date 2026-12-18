import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module';
import { NewsModule } from '../news/news.module';
import { PostsModule } from '../posts/posts.module';
import { BookmarksController } from './bookmarks.controller';
import { BookmarksService } from './bookmarks.service';

@Module({ imports: [PostsModule, DocumentsModule, NewsModule], controllers: [BookmarksController], providers: [BookmarksService] })
export class BookmarksModule {}
