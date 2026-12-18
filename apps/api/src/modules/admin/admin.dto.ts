import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class StatsQuery {
  @IsOptional() @IsIn(['day', 'week', 'month', 'quarter', 'year']) range: 'day' | 'week' | 'month' | 'quarter' | 'year' = 'month';
}

export class AuditQuery {
  @IsOptional() @IsString() @Matches(/^\d{1,18}$/) cursor?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit: number = 50;
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsString() @MaxLength(64) action?: string;
  @IsOptional() @IsString() @MaxLength(48) targetType?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}

class PermissionGrantDto {
  @IsString() @MaxLength(64) code!: string;
  @IsIn(['ALL', 'DEPARTMENT', 'GROUP', 'OWN']) scope!: 'ALL' | 'DEPARTMENT' | 'GROUP' | 'OWN';
}

export class SetRolePermissionsDto {
  @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => PermissionGrantDto) permissions!: PermissionGrantDto[];
}

export class UpdateSettingDto {
  @IsString() @MaxLength(96) key!: string;
  value!: unknown;
}
