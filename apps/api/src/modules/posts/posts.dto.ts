import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUrl, IsUUID, MaxLength,
} from 'class-validator';
import { CursorQueryDto } from '../../common/pagination';

const bool = () => Transform(({ value }) => value === true || value === 'true');

export class CreatePostDto {
  @IsOptional() @IsString() @MaxLength(300) title?: string;
  @IsString() @MaxLength(50000) content!: string;
  @IsOptional() @IsIn(['INTERNAL', 'DEPARTMENT', 'GROUP', 'CUSTOM']) visibility?: 'INTERNAL' | 'DEPARTMENT' | 'GROUP' | 'CUSTOM';
  @IsOptional() @IsUUID() groupId?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID('all', { each: true }) viewerIds?: string[];
  @IsOptional() @IsIn(['DRAFT', 'PUBLISHED']) status?: 'DRAFT' | 'PUBLISHED';
  @IsOptional() @IsBoolean() commentsDisabled?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(512, { each: true }) attachmentKeys?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { each: true }) links?: string[];
}

export class UpdatePostDto {
  @IsOptional() @IsString() @MaxLength(300) title?: string;
  @IsOptional() @IsString() @MaxLength(50000) content?: string;
  @IsOptional() @IsIn(['INTERNAL', 'DEPARTMENT', 'CUSTOM']) visibility?: 'INTERNAL' | 'DEPARTMENT' | 'CUSTOM';
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID('all', { each: true }) viewerIds?: string[];
  @IsOptional() @IsBoolean() commentsDisabled?: boolean;
  @IsOptional() @IsBoolean() publish?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(512, { each: true }) attachmentKeys?: string[];
}

export class FeedQueryDto extends CursorQueryDto {
  @IsOptional() @IsIn(['feed', 'drafts', 'pending']) scope: 'feed' | 'drafts' | 'pending' = 'feed';
  @IsOptional() @IsUUID() groupId?: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsUUID() authorId?: string;
  @IsOptional() @IsString() @MaxLength(80) hashtag?: string;
  @IsOptional() @bool() excludePinned?: boolean;
}

export class ReactionDto {
  @IsIn(['LIKE', 'LOVE', 'HAHA', 'WOW', 'SAD', 'ANGRY']) type!: 'LIKE' | 'LOVE' | 'HAHA' | 'WOW' | 'SAD' | 'ANGRY';
}

export class ReactionListQuery extends CursorQueryDto {
  @IsOptional() @IsIn(['LIKE', 'LOVE', 'HAHA', 'WOW', 'SAD', 'ANGRY']) type?: string;
}

export class ShareDto {
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class IdListDto {
  @Type(() => String) @IsArray() @IsUUID('all', { each: true }) ids!: string[];
}
