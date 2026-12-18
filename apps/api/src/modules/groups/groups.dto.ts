import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { CursorQueryDto } from '../../common/pagination';

export class CreateGroupDto {
  @IsString() @MinLength(2) @MaxLength(160) name!: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsIn(['PUBLIC', 'PRIVATE']) privacy!: 'PUBLIC' | 'PRIVATE';
  @IsOptional() @IsBoolean() requirePostApproval?: boolean;
}

export class UpdateGroupDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) name?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsIn(['PUBLIC', 'PRIVATE']) privacy?: 'PUBLIC' | 'PRIVATE';
  @IsOptional() @IsBoolean() requirePostApproval?: boolean;
  @IsOptional() @IsString() @MaxLength(512) avatarKey?: string;
  @IsOptional() @IsString() @MaxLength(512) coverKey?: string;
}

export class GroupListQuery extends CursorQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() mine?: boolean;
}

export class MemberListQuery extends CursorQueryDto {
  @IsOptional() @IsIn(['ACTIVE', 'PENDING', 'INVITED']) status?: 'ACTIVE' | 'PENDING' | 'INVITED';
}

export class DecideRequestDto {
  @IsIn(['approve', 'reject']) action!: 'approve' | 'reject';
}

export class InviteDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsUUID('all', { each: true }) userIds!: string[];
}

export class SetRoleDto {
  @IsIn(['ADMIN', 'MODERATOR', 'MEMBER']) role!: 'ADMIN' | 'MODERATOR' | 'MEMBER';
}
