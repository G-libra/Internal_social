import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '../../common/decorators';
import type { AuthUser } from '../../common/types';
import { CreateEventDto, EventListQuery, RsvpDto, UpdateEventDto } from './events.dto';
import { EventsService } from './events.service';

@ApiTags('events') @ApiBearerAuth() @Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get() list(@CurrentUser() u: AuthUser, @Query() q: EventListQuery) { return this.events.list(u, q); }
  @Post() @RequirePermission('EVENT_MANAGE') create(@CurrentUser() u: AuthUser, @Body() dto: CreateEventDto) { return this.events.create(u, dto); }
  @Get(':id') get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.events.get(u, id); }

  @Patch(':id') @RequirePermission('EVENT_MANAGE')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEventDto) { return this.events.update(u, id, dto); }

  @Delete(':id') @RequirePermission('EVENT_MANAGE') @HttpCode(200)
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.events.remove(u, id); return null; }

  @Get(':id/participants') participants(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.events.participants(u, id); }

  @Put(':id/rsvp') rsvp(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RsvpDto) { return this.events.rsvp(u, id, dto.status); }
}
