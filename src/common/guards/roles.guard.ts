import {
    CanActivate,
    ExecutionContext,
    ForbiddenException,
    Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
    constructor(private readonly reflector: Reflector) { }

    canActivate(context: ExecutionContext): boolean {
        const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);

        if (!requiredRoles || requiredRoles.length === 0) {
            return true;
        }

        const request = context.switchToHttp().getRequest();
        const userRole =
            typeof request.user?.role === 'string'
                ? request.user.role
                : request.user?.role?.name;

        if (!userRole || !requiredRoles.includes(userRole)) {
            throw new ForbiddenException(
                'Akses ditolak: Anda tidak memiliki izin untuk mengakses fitur ini.',
            );
        }

        return true;
    }
}