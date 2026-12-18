import {
  BadRequestException,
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
    @InjectRepository(EmailVerification)
    private readonly otpRepository: Repository<EmailVerification>,
    private readonly jwtService: JwtService,
  ) {}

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

    const newUser = this.userRepository.create({
      fullName: dto.fullName,
      email: dto.email,
      passwordHash,
      isEmailVerified: false,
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
    });

    if (!user) {
      throw new NotFoundException('Pengguna tidak ditemukan');
    }

    user.isEmailVerified = true;
    await this.userRepository.save(user);

    const token = this.jwtService.sign({ sub: user.id, email: user.email });

    return {
      message: 'Verifikasi akun berhasil!',
      accessToken: token,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
      },
    };
  }

  // 3. LOGIN EMAIL & PASSWORD
  async login(dto: LoginDto) {
    const user = await this.userRepository.findOne({
      where: { email: dto.email },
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

    const token = this.jwtService.sign({ sub: user.id, email: user.email });

    return {
      message: 'Login berhasil',
      accessToken: token,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
      },
    };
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

    let user = await this.userRepository.findOne({ where: { email } });

    if (user) {
      if (user.googleId && user.googleId !== googleId) {
        throw new UnauthorizedException('Akun Google tidak cocok dengan email ini');
      }
      user.googleId = googleId;
      user.isEmailVerified = true;
      await this.userRepository.save(user);
    } else {
      user = this.userRepository.create({
        fullName: payload.name || email.split('@')[0],
        email,
        passwordHash: null,
        googleId,
        isEmailVerified: true,
      });
      await this.userRepository.save(user);
    }

    const token = this.jwtService.sign({ sub: user.id, email: user.email });

    return {
      message: 'Login Google berhasil',
      accessToken: token,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
      },
    };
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