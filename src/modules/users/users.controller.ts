import {
  Controller,
  Get,
  Patch,
  Body,
  UseGuards,
  Request,
  UnauthorizedException,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  private extractUserId(req: any): string {
    const id = req.user?.id ?? req.user?.userId ?? req.user?.sub;
    if (!id) {
      throw new UnauthorizedException('User ID tidak ditemukan pada token');
    }
    return id;
  }

  @Get('me')
  getMyProfile(@Request() req: any) {
    return this.usersService.getMyProfile(this.extractUserId(req));
  }

  @Get('me/badges')
  getMyBadges(@Request() req: any) {
    return this.usersService.getMyBadges(this.extractUserId(req));
  }

  @Patch('me')
  updateProfile(
    @Request() req: any,
    @Body() body: { fullName?: string; email?: string },
  ) {
    return this.usersService.updateProfile(this.extractUserId(req), body);
  }

  @Patch('me/password')
  changePassword(
    @Request() req: any,
    @Body() body: { oldPassword: string; newPassword: string },
  ) {
    return this.usersService.changePassword(this.extractUserId(req), body);
  }
}