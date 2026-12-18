import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, RequirePermission } from '../../common/decorators';
import type { AuthUser } from '../../common/types';
import { CreatePostDto, FeedQueryDto, ReactionDto, ReactionListQuery, ShareDto, UpdatePostDto } from './posts.dto';
import { PostsService } from './posts.service';

@ApiTags('posts') @ApiBearerAuth() @Controller('posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Get() @RequirePermission('POST_VIEW')
  feed(@CurrentUser() u: AuthUser, @Query() q: FeedQueryDto) { return this.posts.feed(u, q); }

  @Get('pinned') @RequirePermission('POST_VIEW')
  pinned(@CurrentUser() u: AuthUser, @Query('groupId') groupId?: string) { return this.posts.pinned(u, groupId); }

  @Get('featured') @RequirePermission('POST_VIEW')
  featured(@CurrentUser() u: AuthUser) { return this.posts.featured(u); }

  @Post() @RequirePermission('POST_CREATE') @Throttle({ default: { limit: 20, ttl: 60_000 } })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreatePostDto) { return this.posts.create(u, dto); }

  @Get(':id') @RequirePermission('POST_VIEW')
  get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.posts.get(u, id); }

  @Patch(':id') @RequirePermission('POST_UPDATE')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePostDto) { return this.posts.update(u, id, dto); }

  @Delete(':id') @RequirePermission('POST_DELETE') @HttpCode(200)
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.posts.remove(u, id); return null; }

  @Post(':id/pin') @RequirePermission('POST_MODERATE') @HttpCode(200)
  pin(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.posts.setPinned(u, id, true); }

  @Delete(':id/pin') @RequirePermission('POST_MODERATE')
  unpin(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.posts.setPinned(u, id, false); }

  @Post(':id/approve') @RequirePermission('POST_MODERATE') @HttpCode(200)
  approve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.posts.approve(u, id); }

  @Put(':id/reaction') @RequirePermission('POST_VIEW')
  react(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReactionDto) { return this.posts.react(u, id, dto.type); }

  @Delete(':id/reaction') @RequirePermission('POST_VIEW')
  unreact(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.posts.unreact(u, id); }

  @Get(':id/reactions') @RequirePermission('POST_VIEW')
  reactions(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: ReactionListQuery) { return this.posts.reactions(u, id, q); }

  @Post(':id/share') @RequirePermission('POST_VIEW') @HttpCode(200)
  share(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ShareDto) { return this.posts.share(u, id, dto.note); }
}
