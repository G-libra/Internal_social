import { Transform } from 'class-transformer';
import { IsArray, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { CursorQueryDto } from '../../common/pagination';

const CATEGORIES = ['REGULATION', 'PROCEDURE', 'FORM', 'GUIDE', 'TRAINING'] as const;
type Category = (typeof CATEGORIES)[number];
const csv = () => Transform(({ value }) => (Array.isArray(value) ? value : typeof value === 'string' && value ? value.split(',').map((s) => s.trim()) : []));

/** Multipart form fields arrive as strings; arrays are comma-separated. */
export class CreateDocumentDto {
  @IsString() @MinLength(3) @MaxLength(300) title!: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsIn(CATEGORIES) category!: Category;
  @IsOptional() @IsIn(['INTERNAL', 'DEPARTMENT', 'GROUP', 'CUSTOM']) visibility?: 'INTERNAL' | 'DEPARTMENT' | 'GROUP' | 'CUSTOM';
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsUUID() groupId?: string;
  @IsOptional() @csv() @IsArray() @IsUUID('all', { each: true }) viewerIds?: string[];
}

export class NewVersionDto {
  @IsOptional() @IsString() @MaxLength(1000) changeNote?: string;
}

export class DocumentListQuery extends CursorQueryDto {
  @IsOptional() @IsIn(CATEGORIES) category?: Category;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
}

export class DownloadQuery {
  @IsOptional() @Transform(({ value }) => Number(value)) version?: number;
}
