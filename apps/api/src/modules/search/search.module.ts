import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module';
import { GroupsModule } from '../groups/groups.module';
import { PostsModule } from '../posts/posts.module';
import { UsersModule } from '../users/users.module';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

@Module({ imports: [UsersModule, PostsModule, GroupsModule, DocumentsModule], controllers: [SearchController], providers: [SearchService] })
export class SearchModule {}
