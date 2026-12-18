import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators';
import { CursorQueryDto } from '../../common/pagination';
import type { AuthUser } from '../../common/types';
import { PresenceService } from '../core/presence.service';
import { UsersService } from '../users/users.service';
import { AddMembersDto, CreateConversationDto, SendMessageDto, UpdateConversationDto } from './chat.dto';
import { ChatService } from './chat.service';

@ApiTags('chat') @ApiBearerAuth() @Controller()
export class ChatController {
  constructor(private readonly chat: ChatService, private readonly presence: PresenceService, private readonly users: UsersService) {}

  @Get('conversations') list(@CurrentUser() u: AuthUser) { return this.chat.list(u); }
  @Post('conversations') create(@CurrentUser() u: AuthUser, @Body() dto: CreateConversationDto) { return this.chat.create(u, dto); }
  @Get('conversations/:id') get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.chat.get(u, id); }
  @Patch('conversations/:id') update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateConversationDto) { return this.chat.update(u, id, dto); }

  @Post('conversations/:id/members') @HttpCode(200)
  add(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddMembersDto) { return this.chat.addMembers(u, id, dto.userIds); }

  @Delete('conversations/:id/members/:userId') @HttpCode(200)
  async removeMember(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string) {
    await this.chat.removeMember(u, id, userId);
    return null;
  }

  @Get('conversations/:id/messages')
  messages(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: CursorQueryDto) { return this.chat.messages(u, id, q); }

  @Post('conversations/:id/messages') @Throttle({ default: { limit: 60, ttl: 60_000 } })
  send(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SendMessageDto) { return this.chat.send(u, id, dto); }

  @Post('conversations/:id/read') @HttpCode(200)
  read(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.chat.markRead(u, id); }

  @Delete('messages/:id') @HttpCode(200)
  async deleteMessage(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.chat.deleteMessage(u, id); return null; }

  @Get('presence/online')
  async online() { return this.users.briefs(await this.presence.onlineIds(100)); }
}
