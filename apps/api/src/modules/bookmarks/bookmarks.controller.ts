import { Body, Controller, Delete, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators';
import type { AuthUser } from '../../common/types';
import { BookmarkDto, BookmarkListQuery } from './bookmarks.dto';
import { BookmarksService } from './bookmarks.service';

@ApiTags('bookmarks') @ApiBearerAuth() @Controller('bookmarks')
export class BookmarksController {
  constructor(private readonly bookmarks: BookmarksService) {}
  @Get() list(@CurrentUser() u: AuthUser, @Query() q: BookmarkListQuery) { return this.bookmarks.list(u, q); }
  @Post() add(@CurrentUser() u: AuthUser, @Body() dto: BookmarkDto) { return this.bookmarks.add(u, dto); }
  @Delete() remove(@CurrentUser() u: AuthUser, @Body() dto: BookmarkDto) { return this.bookmarks.remove(u, dto); }
}
