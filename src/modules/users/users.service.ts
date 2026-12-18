import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from './entities/user.entity';
import { UserReadingProgress } from '../reading/entities/user-reading-progress.entity';
import { WritingSubmission } from '../writing/entities/writing-submission.entity';
import { QuizAttempt } from '../quiz/entities/quiz-attempt.entity';
import { JilidPage } from '../reading/entities/jilid-page.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(UserReadingProgress)
    private readonly readingRepo: Repository<UserReadingProgress>,
    @InjectRepository(WritingSubmission)
    private readonly writingRepo: Repository<WritingSubmission>,
    @InjectRepository(QuizAttempt)
    private readonly quizRepo: Repository<QuizAttempt>,
    @InjectRepository(JilidPage)
    private readonly jilidPageRepo: Repository<JilidPage>,
    private readonly dataSource: DataSource,
  ) { }

  // 1. Data ringkasan untuk halaman Profil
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
      currentJilid: user.currentJilid,
      skillLevel: user.skillLevel,
      stats: {
        stars: totalStars,
        iqroPages,
        quizLevel: Number(quizStat?.maxLevel ?? 0),
      },
      previewBadges: badges.items.slice(0, 3),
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
      console.error('ERROR countIqro1Pages:', error);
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
    const formatDate = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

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

  // 3. Edit Profil (fullName / email)
  async updateProfile(
    userId: string,
    dto: { fullName?: string; email?: string },
  ) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User tidak ditemukan');

    if (dto.fullName) user.fullName = dto.fullName.trim();
    if (dto.email) user.email = dto.email.trim().toLowerCase();

    await this.userRepo.save(user);
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
    };
  }

  // 4. Ganti Kata Sandi
  async changePassword(
    userId: string,
    dto: { oldPassword: string; newPassword: string },
  ) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User tidak ditemukan');

    if (!user.passwordHash) {
      throw new BadRequestException('Akunku tidak menggunakan kata sandi');
    }

    const isMatch = await bcrypt.compare(dto.oldPassword, user.passwordHash);
    if (!isMatch) {
      throw new BadRequestException('Kata sandi lama tidak sesuai');
    }

    user.passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.userRepo.save(user);
    return { message: 'Kata sandi berhasil diperbarui' };
  }
}