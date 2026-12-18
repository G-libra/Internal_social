import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, RequirePermission } from '../../common/decorators';
import type { AuthUser } from '../../common/types';
import { CreateReportDto, ReportQuery, ResolveReportDto } from './moderation.dto';
import { ModerationService } from './moderation.service';

@ApiTags('moderation') @ApiBearerAuth() @Controller('reports')
export class ModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @Post() @Throttle({ default: { limit: 10, ttl: 60_000 } })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateReportDto) { return this.moderation.create(u, dto); }

  @Get() @RequirePermission('REPORT_VIEW')
  list(@CurrentUser() u: AuthUser, @Query() q: ReportQuery) { return this.moderation.list(u, q); }

  @Get(':id') @RequirePermission('REPORT_VIEW')
  get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.moderation.get(u, id); }

  @Patch(':id/assign') @RequirePermission('REPORT_VIEW')
  assign(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.moderation.assign(u, id); }

  @Patch(':id/resolve') @RequirePermission('REPORT_RESOLVE') @HttpCode(200)
  resolve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResolveReportDto) { return this.moderation.resolve(u, id, dto); }
}
