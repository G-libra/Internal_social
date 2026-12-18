import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '../../common/decorators';
import type { AuthUser } from '../../common/types';
import { CreateNewsDto, NewsListQuery, UpdateNewsDto } from './news.dto';
import { NewsService } from './news.service';

@ApiTags('news') @ApiBearerAuth() @Controller('news')
export class NewsController {
  constructor(private readonly news: NewsService) {}

  @Get() list(@CurrentUser() u: AuthUser, @Query() q: NewsListQuery) { return this.news.list(u, q); }
  @Get('manage') @RequirePermission('NEWS_PUBLISH') manage(@CurrentUser() u: AuthUser, @Query() q: NewsListQuery) { return this.news.manage(u, q); }
  @Get(':id') get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.news.get(u, id); }

  @Post() @RequirePermission('NEWS_PUBLISH')
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateNewsDto) { return this.news.create(u, dto); }

  @Patch(':id') @RequirePermission('NEWS_PUBLISH')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateNewsDto) { return this.news.update(u, id, dto); }

  @Delete(':id') @RequirePermission('NEWS_PUBLISH') @HttpCode(200)
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.news.remove(u, id); return null; }
}
