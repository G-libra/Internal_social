import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { OffsetQueryDto } from '../../common/pagination';

export class CreateReportDto {
  @IsIn(['POST', 'COMMENT', 'USER']) targetType!: 'POST' | 'COMMENT' | 'USER';
  @IsUUID() targetId!: string;
  @IsIn(['SPAM', 'INAPPROPRIATE', 'HARASSMENT', 'MISINFORMATION', 'POLICY_VIOLATION', 'OTHER']) reason!: 'SPAM' | 'INAPPROPRIATE' | 'HARASSMENT' | 'MISINFORMATION' | 'POLICY_VIOLATION' | 'OTHER';
  @IsOptional() @IsString() @MaxLength(2000) details?: string;
}

export class ReportQuery extends OffsetQueryDto {
  @IsOptional() @IsIn(['OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED']) status?: 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED';
  @IsOptional() @IsIn(['POST', 'COMMENT', 'USER']) targetType?: 'POST' | 'COMMENT' | 'USER';
}

export class ResolveReportDto {
  @IsIn(['APPROVE', 'HIDE', 'DELETE', 'WARN', 'SUSPEND']) action!: 'APPROVE' | 'HIDE' | 'DELETE' | 'WARN' | 'SUSPEND';
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}
