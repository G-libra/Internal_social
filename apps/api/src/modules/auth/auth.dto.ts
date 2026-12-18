import { IsBoolean, IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/;
const PASSWORD_MSG = 'Mật khẩu phải có chữ hoa, chữ thường và chữ số';

export class LoginDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(1) @MaxLength(200) password!: string;
  @IsOptional() @IsBoolean() remember?: boolean;
  @IsOptional() @IsString() @MaxLength(4096) captchaToken?: string;
}

export class ForgotPasswordDto {
  @IsEmail() @MaxLength(254) email!: string;
}

export class ResetPasswordDto {
  @IsString() @MinLength(20) @MaxLength(200) token!: string;
  @IsString() @MinLength(10) @MaxLength(128) @Matches(PASSWORD_RULE, { message: PASSWORD_MSG }) newPassword!: string;
}

export class ChangePasswordDto {
  @IsString() @MaxLength(200) currentPassword!: string;
  @IsString() @MinLength(10) @MaxLength(128) @Matches(PASSWORD_RULE, { message: PASSWORD_MSG }) newPassword!: string;
}
