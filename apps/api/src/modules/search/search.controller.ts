import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { CurrentUser } from '../../common/decorators';
import type { AuthUser } from '../../common/types';
import { SearchQuery, SuggestQuery } from './search.dto';
import { SearchService } from './search.service';

class TrendingQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(30) days: number = 7;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(20) limit: number = 10;
}

@ApiTags('search') @ApiBearerAuth() @Controller()
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get('search') @Throttle({ default: { limit: 60, ttl: 60_000 } })
  run(@CurrentUser() u: AuthUser, @Query() q: SearchQuery) { return this.search.search(u, q); }

  @Get('search/suggest') @Throttle({ default: { limit: 120, ttl: 60_000 } })
  suggest(@CurrentUser() u: AuthUser, @Query() q: SuggestQuery) { return this.search.suggest(u, q.q); }

  @Get('hashtags/trending')
  trending(@Query() q: TrendingQuery) { return this.search.trending(q.days, q.limit); }
}
