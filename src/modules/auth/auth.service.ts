import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';
import { randomInt } from 'crypto';
import * as bcrypt from 'bcrypt';
import * as nodemailer from 'nodemailer';

import { User } from '../users/entities/user.entity';
import { Role } from '../roles/entities/role.entity';
import { EmailVerification } from './entities/email-verification.entity';
import { RegisterDto } from './dto/register.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { ResendOtpDto } from './dto/resend-otp.dto';
import { LoginDto } from './dto/login.dto';
import { GoogleLoginDto } from './dto/google-login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly googleClient = new OAuth2Client();
  private mailTransporter: nodemailer.Transporter | null = null;

  private readonly otpExpiryMinutes = 10;
  private readonly otpResendCooldownMs = 60_000;

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
    @InjectRepository(EmailVerification)
    private readonly otpRepository: Repository<EmailVerification>,
    private readonly jwtService: JwtService,
  ) {}

  private normalizeEmail(email: string): string {
    return email.toLowerCase().trim();
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private getRoleName(user: User): string {
    return user.role?.name ?? 'user';
  }

  private async getDefaultUserRole(): Promise<Role | null> {
    return this.roleRepository.findOne({ where: { name: 'user' } });
  }

  private getMailTransporter(): {
    transporter: nodemailer.Transporter;
    from: string;
  } {
    const host = process.env.SMTP_HOST?.trim();
    const port = Number(process.env.SMTP_PORT) || 587;
    const secure =
      process.env.SMTP_SECURE !== undefined
        ? process.env.SMTP_SECURE.trim().toLowerCase() === 'true'
        : port === 465;
    const user = process.env.SMTP_USER?.trim();
    const pass = process.env.SMTP_PASS?.trim();
    const from = process.env.SMTP_FROM?.trim() || `"Qalamku" <${user ?? ''}>`;

    if (!host || !user || !pass) {
      this.logger.error(
        'Konfigurasi SMTP belum lengkap. Pastikan SMTP_HOST, SMTP_USER, dan SMTP_PASS sudah diisi di .env',
      );
      throw new InternalServerErrorException(
        'Layanan email verifikasi di server belum dikonfigurasi.',
      );
    }

    if (!this.mailTransporter) {
      this.mailTransporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
    }

    return { transporter: this.mailTransporter, from };
  }

  private async sendOtpEmail(
    email: string,
    fullName: string,
    otpCode: string,
  ): Promise<void> {
    const { transporter, from } = this.getMailTransporter();
    const safeName = this.escapeHtml(fullName);

    try {
      await transporter.sendMail({
        from,
        to: email,
        subject: 'Kode Verifikasi Akun Qalamku',
        text: `Halo ${fullName},\n\nKode verifikasi akun Qalamku kamu adalah: ${otpCode}\nKode ini berlaku selama ${this.otpExpiryMinutes} menit.\n\nJika kamu tidak merasa mendaftar di Qalamku, abaikan email ini.`,
        html: `
          <div style="font-family: Arial, sans-serif; color: #231A4A; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #EDEAF8; border-radius: 16px;">
            <h2 style="margin: 0 0 12px;">Halo, ${safeName}!</h2>
            <p style="margin: 0 0 16px; line-height: 1.5;">Masukkan 4 digit kode berikut untuk mengonfirmasi akun Qalamku kamu:</p>
            <div style="font-size: 32px; font-weight: bold; letter-spacing: 10px; text-align: center; background: #FFF3D6; color: #231A4A; padding: 16px; border-radius: 12px; margin-bottom: 16px;">
              ${otpCode}
            </div>
            <p style="margin: 0 0 8px; font-size: 13px; color: #7A7595;">Kode berlaku selama ${this.otpExpiryMinutes} menit. Jangan bagikan kode ini kepada siapa pun.</p>
            <p style="margin: 0; font-size: 12px; color: #7A7595;">Jika kamu tidak merasa mendaftar di Qalamku, abaikan email ini.</p>
          </div>
        `,
      });
      this.logger.log(`Kode OTP berhasil dikirim ke ${email}`);
    } catch (err) {
      this.logger.error(
        `Gagal mengirim email OTP ke ${email}: ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new InternalServerErrorException(
        'Gagal mengirim kode verifikasi ke email. Coba lagi beberapa saat.',
      );
    }
  }

  private async ensureOtpCooldownPassed(email: string): Promise<void> {
    const latestOtp = await this.otpRepository.findOne({
      where: { email, isUsed: false },
      order: { createdAt: 'DESC' },
    });

    if (latestOtp?.createdAt) {
      const elapsedMs = Date.now() - new Date(latestOtp.createdAt).getTime();
      if (elapsedMs < this.otpResendCooldownMs) {
        const waitSec = Math.ceil((this.otpResendCooldownMs - elapsedMs) / 1000);
        throw new BadRequestException(
          `Tunggu ${waitSec} detik sebelum mengirim ulang kode.`,
        );
      }
    }
  }

  private async issueAndSendOtp(
    email: string,
    fullName: string,
  ): Promise<string> {
    // Nonaktifkan kode lama yang belum dipakai
    await this.otpRepository.update({ email, isUsed: false }, { isUsed: true });

    const otpCode = randomInt(1000, 10_000).toString();
    const expiresAt = new Date(
      Date.now() + this.otpExpiryMinutes * 60 * 1000,
    );

    const otpRecord = await this.otpRepository.save(
      this.otpRepository.create({
        email,
        otpCode,
        expiresAt,
      }),
    );

    try {
      await this.sendOtpEmail(email, fullName, otpCode);
    } catch (err) {
      // Tandai nonaktif jika email gagal terkirim agar user bisa langsung coba ulang
      otpRecord.isUsed = true;
      await this.otpRepository.save(otpRecord);
      throw err;
    }

    return otpCode;
  }

  private buildOtpResponse(message: string, email: string, otpCode: string) {
    const exposeDebugOtp = process.env.OTP_DEBUG_RESPONSE === 'true';
    return {
      message,
      email,
      ...(exposeDebugOtp ? { debugOtp: otpCode } : {}),
    };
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
        avatarUrl: user.avatarUrl ?? null,
        role: roleName,
        isActive: user.isActive,
        hasPassword: Boolean(user.passwordHash),
      },
    };
  }

  // 1. REGISTER
  async register(dto: RegisterDto) {
    const fullName = dto.fullName?.trim() ?? '';
    if (!fullName) {
      throw new BadRequestException('Nama lengkap tidak boleh kosong');
    }

    const email = this.normalizeEmail(dto.email);
    const existingUser = await this.userRepository.findOne({
      where: { email },
    });

    if (existingUser) {
      if (existingUser.isEmailVerified || existingUser.googleId) {
        throw new BadRequestException('Email sudah terdaftar');
      }
      if (!existingUser.isActive) {
        throw new ForbiddenException('Akun Anda sedang dinonaktifkan.');
      }

      // Akun sudah tersimpan tapi belum terverifikasi -> perbarui data & kirim ulang OTP
      await this.ensureOtpCooldownPassed(email);

      const salt = await bcrypt.genSalt(10);
      existingUser.fullName = fullName;
      existingUser.passwordHash = await bcrypt.hash(dto.password, salt);
      await this.userRepository.save(existingUser);

      const otpCode = await this.issueAndSendOtp(email, fullName);
      return this.buildOtpResponse(
        'Kode verifikasi baru telah dikirim ke email kamu.',
        email,
        otpCode,
      );
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(dto.password, salt);
    const defaultRole = await this.getDefaultUserRole();

    const newUser = this.userRepository.create({
      fullName,
      email,
      passwordHash,
      isEmailVerified: false,
      isActive: true,
      role: defaultRole ?? null,
      roleId: defaultRole?.id ?? null,
    });

    await this.userRepository.save(newUser);

    const otpCode = await this.issueAndSendOtp(email, fullName);
    return this.buildOtpResponse(
      'Registrasi berhasil. Kode verifikasi telah dikirim ke email kamu.',
      email,
      otpCode,
    );
  }

  // 1b. KIRIM ULANG OTP
  async resendOtp(dto: ResendOtpDto) {
    const email = this.normalizeEmail(dto.email);

    const user = await this.userRepository.findOne({ where: { email } });
    if (!user) {
      throw new NotFoundException('Email belum terdaftar');
    }

    if (user.isEmailVerified) {
      throw new BadRequestException(
        'Akun sudah terverifikasi. Silakan langsung masuk.',
      );
    }

    if (!user.isActive) {
      throw new ForbiddenException('Akun Anda sedang dinonaktifkan.');
    }

    await this.ensureOtpCooldownPassed(email);

    const otpCode = await this.issueAndSendOtp(email, user.fullName);
    return this.buildOtpResponse(
      'Kode verifikasi baru telah dikirim ke email kamu.',
      email,
      otpCode,
    );
  }

  // 2. VERIFIKASI OTP
  async verifyOtp(dto: VerifyOtpDto) {
    const email = this.normalizeEmail(dto.email);

    const otpRecord = await this.otpRepository.findOne({
      where: {
        email,
        otpCode: dto.otpCode.trim(),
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
      where: { email },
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
    const email = this.normalizeEmail(dto.email);

    const user = await this.userRepository.findOne({
      where: { email },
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
    const allowedAudiences = (process.env.GOOGLE_CLIENT_ID ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);

    if (allowedAudiences.length === 0) {
      this.logger.error('GOOGLE_CLIENT_ID belum di-set di environment (.env)');
      throw new InternalServerErrorException(
        'Konfigurasi Google Login di server belum lengkap',
      );
    }

    let payload: any;
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: dto.idToken,
        audience: allowedAudiences,
      });
      payload = ticket.getPayload();
    } catch (err) {
      this.logger.error(
        `Verifikasi token Google gagal: ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new UnauthorizedException(
        'Token Google tidak valid atau kedaluwarsa',
      );
    }

    if (!payload || !payload.email || !payload.sub) {
      throw new UnauthorizedException('Data akun Google tidak lengkap');
    }

    if (payload.email_verified === false) {
      throw new UnauthorizedException('Email Google belum terverifikasi');
    }

    const email = this.normalizeEmail(payload.email);
    const googleId = payload.sub;

    let user = await this.userRepository.findOne({
      where: { email },
      relations: { role: true },
    });

    if (user) {
      if (user.googleId && user.googleId !== googleId) {
        throw new UnauthorizedException(
          'Akun Google tidak cocok dengan email ini',
        );
      }
      if (!user.isActive) {
        throw new ForbiddenException('Akun Anda sedang dinonaktifkan.');
      }

      user.googleId = googleId;
      user.isEmailVerified = true;

      // Isi foto dari Google hanya jika user belum punya foto profil tersimpan
      if (!user.avatarUrl && payload.picture) {
        user.avatarUrl = payload.picture;
      }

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
        fullName: (payload.name || email.split('@')[0]).trim(),
        email,
        passwordHash: null,
        googleId,
        avatarUrl: payload.picture ?? null,
        isEmailVerified: true,
        isActive: true,
        role: defaultRole ?? null,
        roleId: defaultRole?.id ?? null,
      });
      await this.userRepository.save(user);
    }

    return this.buildAuthResponse('Login Google berhasil', user);
  }

  // 5. GANTI / BUAT KATA SANDI
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Pengguna tidak ditemukan');
    }

    if (!dto.newPassword || dto.newPassword.length < 8) {
      throw new BadRequestException('Kata sandi baru minimal 8 karakter');
    }

    const hadPassword = Boolean(user.passwordHash);

    if (user.passwordHash) {
      if (!dto.oldPassword) {
        throw new BadRequestException('Kata sandi lama wajib diisi');
      }

      const isOldMatch = await bcrypt.compare(dto.oldPassword, user.passwordHash);
      if (!isOldMatch) {
        throw new BadRequestException('Kata sandi lama tidak sesuai');
      }

      const isSameAsOld = await bcrypt.compare(
        dto.newPassword,
        user.passwordHash,
      );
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
      message: hadPassword
        ? 'Kata sandi berhasil diperbarui'
        : 'Kata sandi berhasil dibuat',
      hasPassword: true,
    };
  }
}