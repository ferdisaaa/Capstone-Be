import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { ResendOtpDto } from './dto/resend-otp.dto';
import { LoginDto } from './dto/login.dto';
import { GoogleLoginDto } from './dto/google-login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) { }

  private extractUserId(req: any): string {
    const userId = req.user?.userId ?? req.user?.id ?? req.user?.sub;
    if (!userId) {
      throw new UnauthorizedException('User ID tidak ditemukan pada token');
    }
    return userId;
  }

  @Post('register')
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('verify-otp')
  async verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.authService.verifyOtp(dto);
  }

  @Post('resend-otp')
  async resendOtp(@Body() dto: ResendOtpDto) {
    return this.authService.resendOtp(dto);
  }

  @Post('login')
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('admin/login')
  async adminLogin(@Body() dto: LoginDto) {
    const result = await this.authService.login(dto);
    const user: any = (result as any)?.user;

    if (user?.isActive === false) {
      throw new ForbiddenException('Akun Anda sedang dinonaktifkan.');
    }

    const roleName =
      typeof user?.role === 'string' ? user.role : user?.role?.name;

    if (roleName !== 'admin') {
      throw new ForbiddenException(
        'Akses ditolak: hanya akun admin yang dapat masuk ke dashboard.',
      );
    }

    return result;
  }

  @Post('google')
  async googleLogin(@Body() dto: GoogleLoginDto) {
    return this.authService.googleLogin(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  getMe(@Req() req: any) {
    const userId = this.extractUserId(req);
    const roleName =
      typeof req.user?.role === 'string' ? req.user.role : req.user?.role?.name;

    return {
      id: userId,
      fullName: req.user?.fullName,
      email: req.user?.email,
      avatarUrl: req.user?.avatarUrl ?? null,
      role: roleName,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post('change-password')
  async changePassword(@Req() req: any, @Body() dto: ChangePasswordDto) {
    const userId = this.extractUserId(req);
    return this.authService.changePassword(userId, dto);
  }
}