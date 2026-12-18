import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength, ValidateNested,
} from 'class-validator';
import { CursorQueryDto, OffsetQueryDto } from '../../common/pagination';

export class UserDirectoryQuery extends CursorQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsUUID() departmentId?: string;
}

export class AdminUserQuery extends OffsetQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsIn(['PENDING', 'ACTIVE', 'INACTIVE', 'LOCKED', 'SUSPENDED']) status?: string;
  @IsOptional() @IsString() @MaxLength(48) role?: string;
}

class PrivacyDto {
  @IsOptional() @IsBoolean() showEmail?: boolean;
  @IsOptional() @IsBoolean() showPhone?: boolean;
}

export class UpdateUserDto {
  // self-service fields
  @IsOptional() @IsString() @Matches(/^[0-9+\-\s()]{6,20}$/) phone?: string;
  @IsOptional() @IsString() @MaxLength(2000) bio?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(50, { each: true }) skills?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(50, { each: true }) interests?: string[];
  @IsOptional() @IsString() @MaxLength(120) workLocation?: string;
  @IsOptional() @IsString() @MaxLength(512) avatarKey?: string;
  @IsOptional() @IsString() @MaxLength(512) coverKey?: string;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => PrivacyDto) privacy?: PrivacyDto;
  // privileged fields (USER_UPDATE with DEPARTMENT/ALL scope over the target)
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) fullName?: string;
  @IsOptional() @IsString() @MaxLength(120) position?: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsDateString() joinDate?: string;
}

export class CreateUserDto {
  @IsString() @MinLength(1) @MaxLength(32) employeeId!: string;
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(2) @MaxLength(120) fullName!: string;
  @IsOptional() @IsString() @Matches(/^[0-9+\-\s()]{6,20}$/) phone?: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsString() @MaxLength(120) position?: string;
  @IsOptional() @IsDateString() joinDate?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) roleCodes?: string[];
}

export class AssignRolesDto {
  @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) roleCodes!: string[];
}
