import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Request,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  ParseUUIDPipe,
  UnauthorizedException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { QueryUsersDto } from './dto/query-users.dto';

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

  // ==================== ENDPOINT MOBILE (USER) ====================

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
    @Body()
    body: { fullName?: string; email?: string; avatarUrl?: string | null },
  ) {
    return this.usersService.updateProfile(this.extractUserId(req), body);
  }

  @Post('me/avatar')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const mime = (file?.mimetype ?? '').toLowerCase();
        const name = (file?.originalname ?? '').toLowerCase();
        const allowedMime = [
          'image/jpeg',
          'image/jpg',
          'image/png',
          'image/webp',
        ];
        const hasAllowedExt = /\.(jpe?g|png|webp)$/.test(name);
        const isAllowed =
          allowedMime.includes(mime) ||
          ((mime === '' || mime === 'application/octet-stream') &&
            hasAllowedExt) ||
          mime === 'application/octet-stream';

        if (!isAllowed) {
          return cb(
            new BadRequestException('Format file harus JPG, PNG, atau WEBP'),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  uploadAvatar(@Request() req: any, @UploadedFile() file: any) {
    return this.usersService.uploadAvatar(this.extractUserId(req), file);
  }

  @Patch('me/password')
  changePassword(
    @Request() req: any,
    @Body() body: { oldPassword?: string; newPassword: string },
  ) {
    return this.usersService.changePassword(this.extractUserId(req), body);
  }

  // ==================== ENDPOINT ADMIN (WEB DASHBOARD) ====================

  @UseGuards(RolesGuard)
  @Roles('admin')
  @Get()
  findAllAdmin(@Query() query: QueryUsersDto) {
    return this.usersService.findAllAdmin(query);
  }

  @UseGuards(RolesGuard)
  @Roles('admin')
  @Post()
  createByAdmin(@Body() dto: CreateUserDto) {
    return this.usersService.createByAdmin(dto);
  }

  @UseGuards(RolesGuard)
  @Roles('admin')
  @Get(':id')
  findOneAdmin(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.findOneAdmin(id);
  }

  @UseGuards(RolesGuard)
  @Roles('admin')
  @Patch(':id')
  updateByAdmin(
    @Request() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.updateByAdmin(id, dto, this.extractUserId(req));
  }

  @UseGuards(RolesGuard)
  @Roles('admin')
  @Delete(':id')
  removeByAdmin(@Request() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.removeByAdmin(id, this.extractUserId(req));
  }
}