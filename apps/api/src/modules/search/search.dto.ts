import { Transform, Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';

export const SEARCH_TYPES = ['all', 'users', 'posts', 'groups', 'departments', 'documents', 'hashtags'] as const;

export class SearchQuery {
  @IsString() @MinLength(1) @MaxLength(100) @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value)) q!: string;
  @IsOptional() @IsIn(SEARCH_TYPES) type: (typeof SEARCH_TYPES)[number] = 'all';
  @IsOptional() @IsIn(['relevance', 'recent']) sort: 'relevance' | 'recent' = 'relevance';
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsIn(['REGULATION', 'PROCEDURE', 'FORM', 'GUIDE', 'TRAINING']) category?: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
}

export class SuggestQuery {
  @IsString() @MinLength(1) @MaxLength(60) @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value)) q!: string;
}
