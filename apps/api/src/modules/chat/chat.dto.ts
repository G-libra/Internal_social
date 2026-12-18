import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateConversationDto {
  @IsIn(['DIRECT', 'GROUP']) type!: 'DIRECT' | 'GROUP';
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(99) @IsUUID('all', { each: true }) memberIds!: string[];
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) name?: string;
}

export class UpdateConversationDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) name?: string;
  @IsOptional() @IsString() @MaxLength(512) avatarKey?: string;
}

export class AddMembersDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsUUID('all', { each: true }) userIds!: string[];
}

export class SendMessageDto {
  @IsOptional() @IsString() @MaxLength(5000) content?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsString({ each: true }) @MaxLength(512, { each: true }) attachmentKeys?: string[];
  @IsOptional() @IsUUID() replyToId?: string;
}
