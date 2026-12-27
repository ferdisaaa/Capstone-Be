import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';
import * as bcrypt from 'bcrypt';

import { User } from '../users/entities/user.entity';
import { Role } from '../roles/entities/role.entity';
import { EmailVerification } from './entities/email-verification.entity';
import { RegisterDto } from './dto/register.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { LoginDto } from './dto/login.dto';
import { GoogleLoginDto } from './dto/google-login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

@Injectable()
export class AuthService {
  private readonly googleClient = new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID,
  );

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
    @InjectRepository(EmailVerification)
    private readonly otpRepository: Repository<EmailVerification>,
    private readonly jwtService: JwtService,
  ) {}

  private getRoleName(user: User): string {
    return user.role?.name ?? 'user';
  }

  private async getDefaultUserRole(): Promise<Role | null> {
    return this.roleRepository.findOne({ where: { name: 'user' } });
  }

  private buildAuthResponse(message: string, user: User) {
    const roleName = this.getRoleName(user);
    const token = this.jwtService.sign({
      sub: user.id,
      email: user.email,
      role: roleName,
    });

    return {
      message,
      accessToken: token,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: roleName,
        isActive: user.isActive,
      },
    };
  }

  // 1. REGISTER
  async register(dto: RegisterDto) {
    const existingUser = await this.userRepository.findOne({
      where: { email: dto.email },
    });

    if (existingUser) {
      throw new BadRequestException('Email sudah terdaftar');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(dto.password, salt);
    const defaultRole = await this.getDefaultUserRole();

    const newUser = this.userRepository.create({
      fullName: dto.fullName,
      email: dto.email,
      passwordHash,
      isEmailVerified: false,
      isActive: true,
      role: defaultRole ?? null,
      roleId: defaultRole?.id ?? null,
    });

    await this.userRepository.save(newUser);

    const otpCode = Math.floor(1000 + Math.random() * 9000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await this.otpRepository.save(
      this.otpRepository.create({
        email: dto.email,
        otpCode,
        expiresAt,
      }),
    );

    return {
      message: 'Registrasi berhasil. Silakan cek kode OTP verifikasi',
      email: dto.email,
      debugOtp: otpCode,
    };
  }

  // 2. VERIFIKASI OTP
  async verifyOtp(dto: VerifyOtpDto) {
    const otpRecord = await this.otpRepository.findOne({
      where: {
        email: dto.email,
        otpCode: dto.otpCode,
        isUsed: false,
      },
      order: { createdAt: 'DESC' },
    });

    if (!otpRecord) {
      throw new BadRequestException('Kode OTP salah atau sudah digunakan');
    }

    if (new Date() > otpRecord.expiresAt) {
      throw new BadRequestException('Kode OTP sudah kadaluwarsa');
    }

    otpRecord.isUsed = true;
    await this.otpRepository.save(otpRecord);

    const user = await this.userRepository.findOne({
      where: { email: dto.email },
      relations: { role: true },
    });

    if (!user) {
      throw new NotFoundException('Pengguna tidak ditemukan');
    }

    if (!user.isActive) {
      throw new ForbiddenException('Akun Anda sedang dinonaktifkan.');
    }

    user.isEmailVerified = true;
    await this.userRepository.save(user);

    return this.buildAuthResponse('Verifikasi akun berhasil!', user);
  }

  // 3. LOGIN EMAIL & PASSWORD
  async login(dto: LoginDto) {
    const user = await this.userRepository.findOne({
      where: { email: dto.email },
      relations: { role: true },
    });

    if (!user) {
      throw new UnauthorizedException('Email atau password salah');
    }

    if (!user.passwordHash) {
      throw new UnauthorizedException(
        'Akun ini terdaftar via Google. Silakan masuk dengan Google atau atur kata sandi terlebih dahulu.',
      );
    }

    const isPasswordMatch = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordMatch) {
      throw new UnauthorizedException('Email atau password salah');
    }

    if (!user.isEmailVerified) {
      throw new BadRequestException(
        'Email belum diverifikasi. Silakan verifikasi OTP terlebih dahulu.',
      );
    }

    if (!user.isActive) {
      throw new ForbiddenException('Akun Anda sedang dinonaktifkan.');
    }

    return this.buildAuthResponse('Login berhasil', user);
  }

  // 4. LOGIN GOOGLE (TERTAUT OTOMATIS KE AKUN EMAIL YANG SAMA)
  async googleLogin(dto: GoogleLoginDto) {
    let payload: any;
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: dto.idToken,
        audience: process.env.GOOGLE_CLIENT_ID || undefined,
      });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Token Google tidak valid atau kedaluwarsa');
    }

    if (!payload || !payload.email) {
      throw new UnauthorizedException('Email tidak ditemukan pada akun Google');
    }

    const email = payload.email.toLowerCase().trim();
    const googleId = payload.sub;

    let user = await this.userRepository.findOne({
      where: { email },
      relations: { role: true },
    });

    if (user) {
      if (user.googleId && user.googleId !== googleId) {
        throw new UnauthorizedException('Akun Google tidak cocok dengan email ini');
      }
      if (!user.isActive) {
        throw new ForbiddenException('Akun Anda sedang dinonaktifkan.');
      }

      user.googleId = googleId;
      user.isEmailVerified = true;

      if (!user.roleId) {
        const defaultRole = await this.getDefaultUserRole();
        if (defaultRole) {
          user.role = defaultRole;
          user.roleId = defaultRole.id;
        }
      }

      await this.userRepository.save(user);
    } else {
      const defaultRole = await this.getDefaultUserRole();
      user = this.userRepository.create({
        fullName: payload.name || email.split('@')[0],
        email,
        passwordHash: null,
        googleId,
        isEmailVerified: true,
        isActive: true,
        role: defaultRole ?? null,
        roleId: defaultRole?.id ?? null,
      });
      await this.userRepository.save(user);
    }

    return this.buildAuthResponse('Login Google berhasil', user);
  }

  // 5. GANTI KATA SANDI
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Pengguna tidak ditemukan');
    }

    if (user.passwordHash) {
      const isOldMatch = await bcrypt.compare(dto.oldPassword, user.passwordHash);
      if (!isOldMatch) {
        throw new BadRequestException('Kata sandi lama tidak sesuai');
      }

      const isSameAsOld = await bcrypt.compare(dto.newPassword, user.passwordHash);
      if (isSameAsOld) {
        throw new BadRequestException(
          'Kata sandi baru tidak boleh sama dengan kata sandi lama',
        );
      }
    }

    const salt = await bcrypt.genSalt(10);
    user.passwordHash = await bcrypt.hash(dto.newPassword, salt);
    await this.userRepository.save(user);

    return {
      message: 'Kata sandi berhasil diperbarui',
    };
  }
}