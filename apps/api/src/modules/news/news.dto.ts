import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { CursorQueryDto } from '../../common/pagination';

const TYPES = ['ANNOUNCEMENT', 'NEWS', 'POLICY', 'INTERNAL_INFO'] as const;
type NewsType = (typeof TYPES)[number];
const bool = () => Transform(({ value }) => value === true || value === 'true');

export class CreateNewsDto {
  @IsIn(TYPES) type!: NewsType;
  @IsString() @MinLength(3) @MaxLength(300) title!: string;
  @IsOptional() @IsString() @MaxLength(1000) summary?: string;
  @IsString() @MinLength(1) @MaxLength(100000) content!: string;
  @IsOptional() @IsIn(['INTERNAL', 'DEPARTMENT']) visibility?: 'INTERNAL' | 'DEPARTMENT';
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsIn(['DRAFT', 'PUBLISHED', 'SCHEDULED']) status?: 'DRAFT' | 'PUBLISHED' | 'SCHEDULED';
  @IsOptional() @IsDateString() publishAt?: string;
  @IsOptional() @IsDateString() expiresAt?: string;
  @IsOptional() @IsBoolean() isFeatured?: boolean;
  @IsOptional() @IsBoolean() isPinned?: boolean;
  @IsOptional() @IsString() @MaxLength(512) coverKey?: string;
}

export class UpdateNewsDto {
  @IsOptional() @IsIn(TYPES) type?: NewsType;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(300) title?: string;
  @IsOptional() @IsString() @MaxLength(1000) summary?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100000) content?: string;
  @IsOptional() @IsIn(['DRAFT', 'PUBLISHED', 'SCHEDULED', 'ARCHIVED']) status?: 'DRAFT' | 'PUBLISHED' | 'SCHEDULED' | 'ARCHIVED';
  @IsOptional() @IsDateString() publishAt?: string;
  @IsOptional() @IsDateString() expiresAt?: string;
  @IsOptional() @IsBoolean() isFeatured?: boolean;
  @IsOptional() @IsBoolean() isPinned?: boolean;
  @IsOptional() @IsString() @MaxLength(512) coverKey?: string;
}

export class NewsListQuery extends CursorQueryDto {
  @IsOptional() @IsIn(TYPES) type?: NewsType;
  @IsOptional() @bool() featured?: boolean;
}
