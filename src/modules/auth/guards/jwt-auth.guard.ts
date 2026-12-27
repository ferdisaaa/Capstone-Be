import {
    CanActivate,
    ExecutionContext,
    Injectable,
    UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';

@Injectable()
export class JwtAuthGuard implements CanActivate {
    constructor(private readonly jwtService: JwtService) { }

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

        try {
            const payload = await this.jwtService.verifyAsync(token);

            request.user = {
                ...payload,
                id: payload.sub,
                userId: payload.sub,
                sub: payload.sub,
                email: payload.email,
                role: payload.role,
            };

            return true;
        } catch {
            throw new UnauthorizedException('Token tidak valid atau kedaluwarsa');
        }
    }
}