import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, RequirePermission } from '../../common/decorators';
import { CursorQueryDto } from '../../common/pagination';
import type { AuthUser } from '../../common/types';
import { CommentReactionDto, CreateCommentDto, UpdateCommentDto } from './comments.dto';
import { CommentsService } from './comments.service';

@ApiTags('comments') @ApiBearerAuth() @Controller()
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Get('posts/:postId/comments') @RequirePermission('POST_VIEW')
  list(@CurrentUser() u: AuthUser, @Param('postId', ParseUUIDPipe) postId: string, @Query() q: CursorQueryDto) { return this.comments.list(u, postId, q); }

  @Post('posts/:postId/comments') @RequirePermission('POST_VIEW') @Throttle({ default: { limit: 40, ttl: 60_000 } })
  create(@CurrentUser() u: AuthUser, @Param('postId', ParseUUIDPipe) postId: string, @Body() dto: CreateCommentDto) { return this.comments.create(u, postId, dto); }

  @Get('comments/:id/replies') @RequirePermission('POST_VIEW')
  replies(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: CursorQueryDto) { return this.comments.replies(u, id, q); }

  @Patch('comments/:id') @RequirePermission('POST_VIEW')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCommentDto) { return this.comments.update(u, id, dto.content); }

  @Delete('comments/:id') @RequirePermission('POST_VIEW') @HttpCode(200)
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.comments.remove(u, id); return null; }

  @Put('comments/:id/reaction') @RequirePermission('POST_VIEW')
  react(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CommentReactionDto) { return this.comments.react(u, id, dto.type); }

  @Delete('comments/:id/reaction') @RequirePermission('POST_VIEW')
  unreact(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.comments.unreact(u, id); }
}
