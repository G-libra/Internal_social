import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateCommentDto {
  @IsString() @MinLength(1) @MaxLength(5000) content!: string;
  @IsOptional() @IsUUID() parentId?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsUUID('all', { each: true }) mentionIds?: string[];
}

export class UpdateCommentDto {
  @IsString() @MinLength(1) @MaxLength(5000) content!: string;
}

export class CommentReactionDto {
  @IsIn(['LIKE', 'LOVE', 'HAHA', 'WOW', 'SAD', 'ANGRY']) type!: 'LIKE' | 'LOVE' | 'HAHA' | 'WOW' | 'SAD' | 'ANGRY';
}
