import { Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { CurrentUser } from '../../common/decorators';
import { CursorQueryDto } from '../../common/pagination';
import type { AuthUser } from '../../common/types';
import { NotificationsService } from '../core/notifications.service';

class NotificationQuery extends CursorQueryDto {
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() unread?: boolean;
}

@ApiTags('notifications') @ApiBearerAuth() @Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get() list(@CurrentUser() u: AuthUser, @Query() q: NotificationQuery) { return this.notifications.list(u.id, q); }
  @Get('unread-count') count(@CurrentUser() u: AuthUser) { return this.notifications.unreadCount(u.id); }
  @Patch('read-all') readAll(@CurrentUser() u: AuthUser) { return this.notifications.markAllRead(u.id); }
  @Patch(':id/read') read(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.notifications.markRead(u.id, id); }
}
