import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { DataSource } from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly dataSource: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: any }>();
    const authHeader = request.headers.authorization;

    if (!authHeader) {
      throw new UnauthorizedException('Token autentikasi tidak ditemukan');
    }

    const [type, token] = authHeader.split(' ');
    if (type?.toLowerCase() !== 'bearer' || !token) {
      throw new UnauthorizedException('Format token tidak valid');
    }

    let payload: any;
    try {
      payload = await this.jwtService.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Token tidak valid atau kedaluwarsa');
    }

    const userId = payload?.sub ?? payload?.id ?? payload?.userId;
    if (!userId) {
      throw new UnauthorizedException('Payload token tidak valid');
    }

    const user = await this.dataSource.getRepository(User).findOne({
      where: { id: userId },
      relations: { role: true },
      select: {
        id: true,
        fullName: true,
        email: true,
        avatarUrl: true,
        isActive: true,
        roleId: true,
        role: {
          id: true,
          name: true,
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('Akun tidak ditemukan');
    }

    if (!user.isActive) {
      throw new ForbiddenException('Akun Anda sedang dinonaktifkan.');
    }

    const roleName = user.role?.name ?? null;
    if (!roleName) {
      throw new ForbiddenException('Role akun tidak valid.');
    }

    request.user = {
      ...payload,
      id: user.id,
      userId: user.id,
      sub: user.id,
      fullName: user.fullName,
      email: user.email,
      avatarUrl: user.avatarUrl ?? null,
      role: roleName,
      roleId: user.roleId,
      isActive: user.isActive,
    };

    return true;
  }
}