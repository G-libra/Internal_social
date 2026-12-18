import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { CursorQueryDto } from '../../common/pagination';

export class BookmarkDto {
  @IsIn(['POST', 'DOCUMENT', 'NEWS']) targetType!: 'POST' | 'DOCUMENT' | 'NEWS';
  @IsUUID() targetId!: string;
}

export class BookmarkListQuery extends CursorQueryDto {
  @IsOptional() @IsIn(['POST', 'DOCUMENT', 'NEWS']) type: 'POST' | 'DOCUMENT' | 'NEWS' = 'POST';
}
