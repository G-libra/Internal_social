import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';
import { CursorQueryDto } from '../../common/pagination';

export class CreateEventDto {
  @IsString() @MinLength(3) @MaxLength(300) title!: string;
  @IsOptional() @IsString() @MaxLength(10000) description?: string;
  @IsDateString() startAt!: string;
  @IsDateString() endAt!: string;
  @IsOptional() @IsString() @MaxLength(300) location?: string;
  @IsOptional() @IsIn(['INTERNAL', 'DEPARTMENT', 'GROUP']) visibility?: 'INTERNAL' | 'DEPARTMENT' | 'GROUP';
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsUUID() groupId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) capacity?: number;
}

export class UpdateEventDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(300) title?: string;
  @IsOptional() @IsString() @MaxLength(10000) description?: string;
  @IsOptional() @IsDateString() startAt?: string;
  @IsOptional() @IsDateString() endAt?: string;
  @IsOptional() @IsString() @MaxLength(300) location?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) capacity?: number;
  @IsOptional() isCancelled?: boolean;
}

export class EventListQuery extends CursorQueryDto {
  @IsOptional() @IsIn(['upcoming', 'past', 'mine']) scope: 'upcoming' | 'past' | 'mine' = 'upcoming';
}

export class RsvpDto {
  @IsIn(['GOING', 'MAYBE', 'NOT_GOING']) status!: 'GOING' | 'MAYBE' | 'NOT_GOING';
}
