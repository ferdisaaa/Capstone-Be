import { IsOptional, IsString, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @IsOptional()
  @IsString({ message: 'Kata sandi lama harus berupa teks' })
  oldPassword?: string;

  @IsString({ message: 'Kata sandi baru harus berupa teks' })
  @MinLength(8, { message: 'Kata sandi baru minimal 8 karakter' })
  newPassword: string;
}