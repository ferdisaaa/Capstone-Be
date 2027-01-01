import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'fs';
import { basename, join, resolve, sep } from 'path';
import { randomUUID } from 'crypto';
import * as bcrypt from 'bcrypt';
import { User } from './entities/user.entity';
import { Role } from '../roles/entities/role.entity';
import { UserReadingProgress } from '../reading/entities/user-reading-progress.entity';
import { WritingSubmission } from '../writing/entities/writing-submission.entity';
import { QuizAttempt } from '../quiz/entities/quiz-attempt.entity';
import { JilidPage } from '../reading/entities/jilid-page.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { QueryUsersDto } from './dto/query-users.dto';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  private readonly avatarsDir = resolve(process.cwd(), 'uploads', 'avatars');

  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Role)
    private readonly roleRepo: Repository<Role>,
    @InjectRepository(UserReadingProgress)
    private readonly readingRepo: Repository<UserReadingProgress>,
    @InjectRepository(WritingSubmission)
    private readonly writingRepo: Repository<WritingSubmission>,
    @InjectRepository(QuizAttempt)
    private readonly quizRepo: Repository<QuizAttempt>,
    @InjectRepository(JilidPage)
    private readonly jilidPageRepo: Repository<JilidPage>,
    private readonly dataSource: DataSource,
  ) {}

  private detectImageExtension(buffer: Buffer): string | null {
    if (
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    ) {
      return '.jpg';
    }
    if (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return '.png';
    }
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return '.webp';
    }
    return null;
  }

  private safeUnlink(filePath: string) {
    if (!existsSync(filePath)) return;
    try {
      unlinkSync(filePath);
    } catch (err) {
      this.logger.warn(`Gagal menghapus file avatar (${filePath}): ${err}`);
    }
  }

  private deleteLocalAvatarIfExists(avatarUrl: string | null | undefined) {
    if (!avatarUrl || !avatarUrl.startsWith('/uploads/avatars/')) return;
    const filename = basename(avatarUrl);
    if (!filename || filename === '.' || filename === '..') return;

    const targetPath = resolve(this.avatarsDir, filename);
    // Pastikan path tetap berada di dalam folder uploads/avatars
    if (!targetPath.startsWith(this.avatarsDir + sep)) {
      this.logger.warn(
        `Akses hapus di luar folder avatar ditolak: ${targetPath}`,
      );
      return;
    }

    this.safeUnlink(targetPath);
  }

  // ==================== ENDPOINT MOBILE (USER) ====================

  // 1. Data ringkasan untuk halaman Profil & Informasi Akun
  async getMyProfile(userId: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User tidak ditemukan');

    const [iqroPages, writingStat, quizStat, badges] = await Promise.all([
      this.readingRepo.count({
        where: { userId, isCompleted: true },
      }),
      this.writingRepo
        .createQueryBuilder('ws')
        .select('COALESCE(SUM(ws.stars_earned), 0)', 'stars')
        .where('ws.user_id = :userId', { userId })
        .getRawOne(),
      this.quizRepo
        .createQueryBuilder('qa')
        .select('COALESCE(SUM(qa.stars_earned), 0)', 'stars')
        .addSelect(
          'COALESCE(MAX(CASE WHEN qa.is_passed = true THEN qa.level ELSE 0 END), 0)',
          'maxLevel',
        )
        .where('qa.user_id = :userId', { userId })
        .getRawOne(),
      this.getMyBadges(userId),
    ]);

    const calculatedStars =
      Number(writingStat?.stars ?? 0) + Number(quizStat?.stars ?? 0);
    const totalStars = Math.max(user.totalStars, calculatedStars);

    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      avatarUrl: user.avatarUrl ?? null,
      isEmailVerified: user.isEmailVerified,
      hasGoogle: Boolean(user.googleId),
      hasPassword: Boolean(user.passwordHash),
      createdAt: user.createdAt,
      currentJilid: user.currentJilid,
      skillLevel: user.skillLevel,
      stats: {
        stars: totalStars,
        iqroPages,
        quizLevel: Number(quizStat?.maxLevel ?? 0),
      },
      previewBadges: badges.items.slice(0, 3),
      unlockedBadgeCount: badges.unlockedCount,
      totalBadgeCount: badges.totalCount,
    };
  }

  // 2. Perhitungan 6 Lencana otomatis dari progres belajar
  async getMyBadges(userId: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User tidak ditemukan');

    const [totalPages, iqro1Pages, writingStat, quizStat, streakDays] =
      await Promise.all([
        this.readingRepo.count({ where: { userId, isCompleted: true } }),
        this.countIqro1Pages(userId),
        this.writingRepo
          .createQueryBuilder('ws')
          .select('COALESCE(SUM(ws.stars_earned), 0)', 'stars')
          .where('ws.user_id = :userId', { userId })
          .getRawOne(),
        this.quizRepo
          .createQueryBuilder('qa')
          .select('COALESCE(SUM(qa.stars_earned), 0)', 'stars')
          .addSelect(
            'COUNT(DISTINCT CASE WHEN qa.is_passed = true THEN qa.level END)',
            'passedLevels',
          )
          .where('qa.user_id = :userId', { userId })
          .getRawOne(),
        this.calculateLearningStreak(userId),
      ]);

    const writingStars = Number(writingStat?.stars ?? 0);
    const totalStars = Math.max(
      user.totalStars,
      writingStars + Number(quizStat?.stars ?? 0),
    );
    const passedLevels = Number(quizStat?.passedLevels ?? 0);

    const items = [
      {
        code: 'PEMBACA_PEMULA',
        title: 'Pembaca Pemula',
        description: 'Selesai 1 halaman Iqro',
        current: Math.min(totalPages, 1),
        target: 1,
        unlocked: totalPages >= 1,
      },
      {
        code: 'TULISAN_RAPI',
        title: 'Tulisan Rapi',
        description: 'Dapat 3 bintang menulis',
        current: Math.min(writingStars, 3),
        target: 3,
        unlocked: writingStars >= 3,
      },
      {
        code: 'BINTANG_10',
        title: 'Bintang 10',
        description: 'Kumpulkan 10 bintang',
        current: Math.min(totalStars, 10),
        target: 10,
        unlocked: totalStars >= 10,
      },
      {
        code: 'JUARA_KUIS',
        title: 'Juara Kuis',
        description: 'Selesaikan 10 level Kuis',
        current: Math.min(passedLevels, 10),
        target: 10,
        unlocked: passedLevels >= 10,
      },
      {
        code: 'IQRO_1_TAMAT',
        title: 'Iqro 1 Tamat',
        description: 'Baca 32 halaman Jilid 1',
        current: Math.min(iqro1Pages, 32),
        target: 32,
        unlocked: iqro1Pages >= 32,
      },
      {
        code: 'RAJIN_BELAJAR',
        title: 'Rajin Belajar',
        description: 'Belajar 7 hari berturut-turut',
        current: Math.min(streakDays, 7),
        target: 7,
        unlocked: streakDays >= 7,
      },
    ];

    return {
      unlockedCount: items.filter((b) => b.unlocked).length,
      totalCount: items.length,
      items,
    };
  }

  private async countIqro1Pages(userId: string): Promise<number> {
    try {
      const pageMeta = this.dataSource.getMetadata(JilidPage);
      const jilidCol = pageMeta.columns.find(
        (c) =>
          c.propertyName.toLowerCase().includes('jilid') ||
          c.databaseName.toLowerCase().includes('jilid'),
      );

      if (!jilidCol) return 0;

      return await this.readingRepo
        .createQueryBuilder('urp')
        .innerJoin('urp.page', 'jp')
        .where('urp.user_id = :userId', { userId })
        .andWhere('urp.is_completed = true')
        .andWhere(`jp."${jilidCol.databaseName}" = :jilidVal`, { jilidVal: 1 })
        .getCount();
    } catch (error) {
      this.logger.error('ERROR countIqro1Pages:', error);
      return 0;
    }
  }

  // Menghitung hari belajar berturut-turut dari reading, writing, dan quiz
  private async calculateLearningStreak(userId: string): Promise<number> {
    const rows: { active_date: string }[] = await this.dataSource.query(
      `
      SELECT DISTINCT TO_CHAR(activity_date AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS active_date
      FROM (
        SELECT completed_at AS activity_date FROM user_reading_progress WHERE user_id = $1
        UNION ALL
        SELECT created_at AS activity_date FROM writing_submissions WHERE user_id = $1
        UNION ALL
        SELECT completed_at AS activity_date FROM quiz_attempts WHERE user_id = $1
      ) all_activities
      ORDER BY active_date DESC
      `,
      [userId],
    );

    if (rows.length === 0) return 0;

    const dateSet = new Set(rows.map((r) => r.active_date));
    const cursor = new Date();
    const formatDate = (d: Date) =>
      d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

    // Mulai dari hari ini, atau kemarin jika hari ini belum belajar
    if (!dateSet.has(formatDate(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
      if (!dateSet.has(formatDate(cursor))) return 0;
    }

    let streak = 0;
    while (dateSet.has(formatDate(cursor))) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  // 3. Edit Profil (fullName / email / avatarUrl preset SVG atau URL)
  async updateProfile(
    userId: string,
    dto: { fullName?: string; email?: string; avatarUrl?: string | null },
  ) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User tidak ditemukan');

    const previousAvatar = user.avatarUrl;
    let avatarChanged = false;

    if (dto.fullName !== undefined) {
      const trimmed = dto.fullName.trim();
      if (!trimmed) {
        throw new BadRequestException('Nama lengkap tidak boleh kosong');
      }
      user.fullName = trimmed;
    }

    if (dto.email !== undefined) {
      const email = dto.email.trim().toLowerCase();
      if (!email) {
        throw new BadRequestException('Email tidak boleh kosong');
      }
      const exists = await this.userRepo.findOne({ where: { email } });
      if (exists && exists.id !== userId) {
        throw new ConflictException('Email sudah digunakan akun lain');
      }
      user.email = email;
    }

    if (dto.avatarUrl !== undefined) {
      if (dto.avatarUrl === null || dto.avatarUrl.trim() === '') {
        user.avatarUrl = null;
        avatarChanged = true;
      } else {
        const trimmed = dto.avatarUrl.trim();
        const isPresetAsset =
          (trimmed.startsWith('assets/images/avatars/') ||
            trimmed.startsWith('assets/avatars/')) &&
          !trimmed.includes('..');
        const isLocalUpload =
          trimmed.startsWith('/uploads/avatars/') && !trimmed.includes('..');
        const isRemoteUrl =
          trimmed.startsWith('https://') || trimmed.startsWith('http://');

        if (!isPresetAsset && !isLocalUpload && !isRemoteUrl) {
          throw new BadRequestException('Format avatar tidak valid');
        }

        user.avatarUrl = trimmed;
        avatarChanged = trimmed !== previousAvatar;
      }
    }

    await this.userRepo.save(user);

    // Hapus file foto lama HANYA setelah penyimpanan ke DB berhasil
    if (avatarChanged && previousAvatar !== user.avatarUrl) {
      this.deleteLocalAvatarIfExists(previousAvatar);
    }

    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      avatarUrl: user.avatarUrl ?? null,
      isEmailVerified: user.isEmailVerified,
      hasGoogle: Boolean(user.googleId),
      hasPassword: Boolean(user.passwordHash),
      createdAt: user.createdAt,
      currentJilid: user.currentJilid,
      skillLevel: user.skillLevel,
    };
  }

  // 3b. Upload Foto Profil ke /uploads/avatars (otomatis hapus file lama)
  async uploadAvatar(userId: string, file: any) {
    if (!file || !file.buffer) {
      throw new BadRequestException('File foto wajib diunggah');
    }

    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User tidak ditemukan');

    const ext = this.detectImageExtension(file.buffer as Buffer);
    if (!ext) {
      throw new BadRequestException(
        'File gambar tidak valid. Gunakan format JPG, PNG, atau WEBP',
      );
    }

    mkdirSync(this.avatarsDir, { recursive: true });

    const filename = `${userId}-${randomUUID()}${ext}`;
    const newFilePath = join(this.avatarsDir, filename);
    writeFileSync(newFilePath, file.buffer as Buffer);

    const previousAvatar = user.avatarUrl;
    user.avatarUrl = `/uploads/avatars/${filename}`;

    try {
      await this.userRepo.save(user);
    } catch (err) {
      // Bersihkan file baru jika DB gagal menyimpan agar tidak jadi sampah
      this.safeUnlink(newFilePath);
      throw err;
    }

    // Hapus file foto lama setelah DB berhasil terbarui
    if (previousAvatar !== user.avatarUrl) {
      this.deleteLocalAvatarIfExists(previousAvatar);
    }

    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      avatarUrl: user.avatarUrl,
      isEmailVerified: user.isEmailVerified,
      hasGoogle: Boolean(user.googleId),
      hasPassword: Boolean(user.passwordHash),
      createdAt: user.createdAt,
      currentJilid: user.currentJilid,
      skillLevel: user.skillLevel,
    };
  }

  // 4. Ganti / Buat Kata Sandi
  async changePassword(
    userId: string,
    dto: { oldPassword?: string; newPassword: string },
  ) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User tidak ditemukan');

    if (!dto.newPassword || dto.newPassword.length < 8) {
      throw new BadRequestException('Kata sandi baru minimal 8 karakter');
    }

    const hadPassword = Boolean(user.passwordHash);

    if (hadPassword) {
      if (!dto.oldPassword) {
        throw new BadRequestException('Kata sandi lama wajib diisi');
      }
      const isMatch = await bcrypt.compare(
        dto.oldPassword,
        user.passwordHash as string,
      );
      if (!isMatch) {
        throw new BadRequestException('Kata sandi lama tidak sesuai');
      }
      const isSameAsOld = await bcrypt.compare(
        dto.newPassword,
        user.passwordHash as string,
      );
      if (isSameAsOld) {
        throw new BadRequestException(
          'Kata sandi baru tidak boleh sama dengan kata sandi lama',
        );
      }
    }

    user.passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.userRepo.save(user);
    return {
      message: hadPassword
        ? 'Kata sandi berhasil diperbarui'
        : 'Kata sandi berhasil dibuat',
      hasPassword: true,
    };
  }

  // ==================== ENDPOINT ADMIN (WEB DASHBOARD) ====================

  private sanitizeUser(user: User) {
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      avatarUrl: user.avatarUrl ?? null,
      isEmailVerified: user.isEmailVerified,
      isActive: user.isActive,
      roleId: user.roleId,
      role: user.role ? { id: user.role.id, name: user.role.name } : null,
      currentJilid: user.currentJilid,
      totalStars: user.totalStars,
      skillLevel: user.skillLevel,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  async findAllAdmin(query: QueryUsersDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const qb = this.userRepo
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.role', 'role')
      .orderBy('user.createdAt', 'DESC')
      .skip(skip)
      .take(limit);

    if (query.search?.trim()) {
      const keyword = `%${query.search.trim()}%`;
      qb.andWhere(
        '(user.fullName ILIKE :keyword OR user.email ILIKE :keyword)',
        { keyword },
      );
    }

    if (query.roleId !== undefined) {
      qb.andWhere('user.roleId = :roleId', { roleId: query.roleId });
    }

    const [users, total] = await qb.getManyAndCount();

    return {
      data: users.map((u) => this.sanitizeUser(u)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async findOneAdmin(id: string) {
    const user = await this.userRepo.findOne({
      where: { id },
      relations: { role: true },
    });
    if (!user) throw new NotFoundException('User tidak ditemukan');
    return this.sanitizeUser(user);
  }

  async createByAdmin(dto: CreateUserDto) {
    const fullName = dto.fullName.trim();
    if (!fullName) {
      throw new BadRequestException('Nama lengkap tidak boleh kosong');
    }

    const email = dto.email.trim().toLowerCase();
    const exists = await this.userRepo.findOne({ where: { email } });
    if (exists) {
      throw new ConflictException('Email sudah terdaftar');
    }

    const role = await this.roleRepo.findOne({
      where: { id: dto.roleId },
    });
    if (!role) {
      throw new NotFoundException('Role tidak ditemukan');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const newUser = this.userRepo.create({
      fullName,
      email,
      passwordHash,
      isEmailVerified: true, // Langsung terverifikasi karena dibuat admin
      isActive: dto.isActive ?? true,
      skillLevel: dto.skillLevel ?? 'Pemula',
      role,
      roleId: role.id,
    });

    const saved = await this.userRepo.save(newUser);
    return {
      message: 'User berhasil dibuat',
      data: this.sanitizeUser(saved),
    };
  }

  async updateByAdmin(id: string, dto: UpdateUserDto, currentUserId: string) {
    const user = await this.userRepo.findOne({
      where: { id },
      relations: { role: true },
    });
    if (!user) throw new NotFoundException('User tidak ditemukan');

    if (id === currentUserId) {
      if (dto.isActive === false) {
        throw new BadRequestException('Tidak dapat menonaktifkan akun sendiri');
      }
      if (dto.roleId !== undefined && dto.roleId !== user.roleId) {
        throw new BadRequestException('Tidak dapat mengubah role akun sendiri');
      }
    }

    if (dto.fullName !== undefined) {
      const trimmed = dto.fullName.trim();
      if (!trimmed) {
        throw new BadRequestException('Nama lengkap tidak boleh kosong');
      }
      user.fullName = trimmed;
    }

    if (dto.email !== undefined) {
      const email = dto.email.trim().toLowerCase();
      const exists = await this.userRepo.findOne({ where: { email } });
      if (exists && exists.id !== id) {
        throw new ConflictException('Email sudah digunakan akun lain');
      }
      user.email = email;
    }

    if (dto.password) {
      user.passwordHash = await bcrypt.hash(dto.password, 10);
    }

    if (dto.roleId !== undefined) {
      const role = await this.roleRepo.findOne({
        where: { id: dto.roleId },
      });
      if (!role) throw new NotFoundException('Role tidak ditemukan');
      user.role = role;
      user.roleId = role.id;
    }

    if (dto.isActive !== undefined) {
      user.isActive = dto.isActive;
    }

    if (dto.skillLevel !== undefined) {
      user.skillLevel = dto.skillLevel;
    }

    const saved = await this.userRepo.save(user);
    return {
      message: 'User berhasil diperbarui',
      data: this.sanitizeUser(saved),
    };
  }

  async removeByAdmin(id: string, currentUserId: string) {
    if (id === currentUserId) {
      throw new BadRequestException('Tidak dapat menonaktifkan akun sendiri');
    }

    const user = await this.userRepo.findOne({
      where: { id },
      relations: { role: true },
    });
    if (!user) throw new NotFoundException('User tidak ditemukan');

    // Nonaktifkan (soft deactivate) agar tidak terbentur foreign key riwayat belajar
    user.isActive = false;
    const saved = await this.userRepo.save(user);

    return {
      message: 'Akun user berhasil dinonaktifkan',
      data: this.sanitizeUser(saved),
    };
  }
}