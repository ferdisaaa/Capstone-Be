import {
    BadRequestException,
    Injectable,
    NotFoundException,
    OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { QuizQuestion } from './entities/quiz-question.entity';
import { QuizAttempt } from './entities/quiz-attempt.entity';
import { User } from '../users/entities/user.entity';
import { SubmitQuizDto } from './dto/submit-quiz.dto';

@Injectable()
export class QuizService implements OnModuleInit {
    constructor(
        @InjectRepository(QuizQuestion)
        private readonly questionRepo: Repository<QuizQuestion>,
        @InjectRepository(QuizAttempt)
        private readonly attemptRepo: Repository<QuizAttempt>,
        @InjectRepository(User)
        private readonly userRepo: Repository<User>,
        private readonly dataSource: DataSource,
    ) { }

    async onModuleInit() {
        const count = await this.questionRepo.count();
        if (count > 0) return;

        const sampleQuestions: Partial<QuizQuestion>[] = [
            // Level 1 - Bentuk awal (sesuai layar UI Qalamku)
            {
                level: 1,
                positionCategory: 'Bentuk awal',
                questionMode: 'Suara -> Teks',
                promptText: 'Dengarkan, lalu pilih huruf yang kamu dengar di awal kata',
                audioUrl: '/assets/audio/quiz/l1_q1_ba.mp3',
                options: [
                    { id: 'A', arabicText: 'سَـ', latinText: 'sa' },
                    { id: 'B', arabicText: 'نِـ', latinText: 'ni' },
                    { id: 'C', arabicText: 'بَـ', latinText: 'ba' },
                    { id: 'D', arabicText: 'تَـ', latinText: 'ta' },
                ],
                correctOptionId: 'C',
            },
            {
                level: 1,
                positionCategory: 'Bentuk awal',
                questionMode: 'Suara -> Teks',
                promptText: 'Dengarkan, lalu pilih huruf yang kamu dengar di awal kata',
                audioUrl: '/assets/audio/quiz/l1_q2_sa.mp3',
                options: [
                    { id: 'A', arabicText: 'تَـ', latinText: 'ta' },
                    { id: 'B', arabicText: 'سَـ', latinText: 'sa' },
                    { id: 'C', arabicText: 'نَـ', latinText: 'na' },
                    { id: 'D', arabicText: 'يَـ', latinText: 'ya' },
                ],
                correctOptionId: 'B',
            },
            {
                level: 1,
                positionCategory: 'Bentuk awal',
                questionMode: 'Suara -> Teks',
                promptText: 'Dengarkan, lalu pilih huruf yang kamu dengar di awal kata',
                audioUrl: '/assets/audio/quiz/l1_q3_ni.mp3',
                options: [
                    { id: 'A', arabicText: 'نِـ', latinText: 'ni' },
                    { id: 'B', arabicText: 'بِـ', latinText: 'bi' },
                    { id: 'C', arabicText: 'تِـ', latinText: 'ti' },
                    { id: 'D', arabicText: 'ثِـ', latinText: 'tsi' },
                ],
                correctOptionId: 'A',
            },
        ];

        // Generate soal untuk Level 2 s/d 10 (Bentuk awal, tengah, akhir)
        const levelsData = [
            { level: 2, cat: 'Bentuk awal', target: { ar: 'جَـ', lat: 'ja' }, dist: ['حَـ', 'خَـ', 'عَـ'] },
            { level: 3, cat: 'Bentuk awal', target: { ar: 'كَـ', lat: 'ka' }, dist: ['لَـ', 'مَـ', 'فَـ'] },
            { level: 4, cat: 'Bentuk tengah', target: { ar: 'ـبَـ', lat: 'ba' }, dist: ['ـتَـ', 'ـنَـ', 'ـيَـ'] },
            { level: 5, cat: 'Bentuk tengah', target: { ar: 'ـسَـ', lat: 'sa' }, dist: ['ـشَـ', 'ـصَـ', 'ـضَـ'] },
            { level: 6, cat: 'Bentuk tengah', target: { ar: 'ـعَـ', lat: 'a' }, dist: ['ـغَـ', 'ـفَـ', 'ـقَـ'] },
            { level: 7, cat: 'Bentuk tengah', target: { ar: 'ـمَـ', lat: 'ma' }, dist: ['ـهَـ', 'ـلَـ', 'ـكَـ'] },
            { level: 8, cat: 'Bentuk akhir', target: { ar: 'ـبَ', lat: 'ba' }, dist: ['ـتَ', 'ـثَ', 'ـنَ'] },
            { level: 9, cat: 'Bentuk akhir', target: { ar: 'ـجَ', lat: 'ja' }, dist: ['ـحَ', 'ـخَ', 'ـعَ'] },
            { level: 10, cat: 'Bentuk akhir', target: { ar: 'ـقَ', lat: 'qa' }, dist: ['ـفَ', 'ـنَ', 'ـلَ'] },
        ];

        for (const item of levelsData) {
            for (let q = 1; q <= 3; q++) {
                sampleQuestions.push({
                    level: item.level,
                    positionCategory: item.cat,
                    questionMode: 'Suara -> Teks',
                    promptText: `Dengarkan, lalu pilih huruf (${item.cat.toLowerCase()}) yang tepat`,
                    audioUrl: `/assets/audio/quiz/l${item.level}_q${q}_${item.target.lat}.mp3`,
                    options: [
                        { id: 'A', arabicText: item.dist[0] },
                        { id: 'B', arabicText: item.target.ar, latinText: item.target.lat },
                        { id: 'C', arabicText: item.dist[1] },
                        { id: 'D', arabicText: item.dist[2] },
                    ],
                    correctOptionId: 'B',
                });
            }
        }

        await this.questionRepo.save(
            sampleQuestions.map((q) => this.questionRepo.create(q)),
        );
    }

    async getLevelsStatus(userId: string) {
        const attempts = await this.attemptRepo.find({ where: { userId } });

        const levels = [];
        for (let lvl = 1; lvl <= 10; lvl++) {
            const levelAttempts = attempts.filter((a) => a.level === lvl);
            const bestScore =
                levelAttempts.length > 0
                    ? Math.max(...levelAttempts.map((a) => a.score))
                    : 0;
            const bestStars =
                levelAttempts.length > 0
                    ? Math.max(...levelAttempts.map((a) => a.starsEarned))
                    : 0;
            const isPassed = levelAttempts.some((a) => a.isPassed);

            const prevPassed =
                lvl === 1
                    ? true
                    : attempts.some((a) => a.level === lvl - 1 && a.isPassed);

            levels.push({
                level: lvl,
                title: `Level ${lvl}`,
                isUnlocked: prevPassed,
                isPassed,
                bestScore,
                bestStars,
            });
        }

        return levels;
    }

    async getQuestionsByLevel(level: number) {
        if (level < 1 || level > 10) {
            throw new BadRequestException('Level kuis harus antara 1 sampai 10');
        }

        const questions = await this.questionRepo.find({
            where: { level },
            order: { id: 'ASC' },
        });

        if (questions.length === 0) {
            throw new NotFoundException(`Soal untuk Level ${level} belum tersedia`);
        }

        // Hapus kunci jawaban sebelum dikirim ke Flutter
        return questions.map(
            ({ correctOptionId: _correctOptionId, ...safeQuestion }) => safeQuestion,
        );
    }

    async submitQuiz(level: number, userId: string, dto: SubmitQuizDto) {
        const questions = await this.questionRepo.find({ where: { level } });
        if (questions.length === 0) {
            throw new NotFoundException(`Soal untuk Level ${level} tidak ditemukan`);
        }

        const answerMap = new Map(
            dto.answers.map((a) => [a.questionId, a.selectedOptionId]),
        );

        let correctCount = 0;
        const details = questions.map((q) => {
            const selected = answerMap.get(q.id) || null;
            const isCorrect = selected === q.correctOptionId;
            if (isCorrect) correctCount++;

            return {
                questionId: q.id,
                selectedOptionId: selected,
                correctOptionId: q.correctOptionId,
                isCorrect,
            };
        });

        const score = Math.round((correctCount / questions.length) * 100);
        const isPassed = score >= 70;
        const starsEarned =
            score === 100 ? 3 : score >= 70 ? 2 : score >= 40 ? 1 : 0;

        // Cek bintang tertinggi sebelumnya agar user tidak farming bintang berulang
        const prevAttempts = await this.attemptRepo.find({
            where: { userId, level },
        });
        const prevMaxStars =
            prevAttempts.length > 0
                ? Math.max(...prevAttempts.map((a) => a.starsEarned))
                : 0;

        const attempt = await this.attemptRepo.save(
            this.attemptRepo.create({
                userId,
                level,
                score,
                starsEarned,
                durationSeconds: dto.durationSeconds,
                isPassed,
            }),
        );

        const netNewStars = Math.max(0, starsEarned - prevMaxStars);
        if (netNewStars > 0) {
            await this.userRepo.increment({ id: userId }, 'totalStars', netNewStars);
        }

        return {
            attemptId: attempt.id,
            level,
            score,
            correctCount,
            totalQuestions: questions.length,
            isPassed,
            starsEarned,
            netNewStarsAdded: netNewStars,
            durationSeconds: dto.durationSeconds,
            details,
        };
    }

    async getLeaderboard(
        currentUserId: string,
        period: 'weekly' | 'all' = 'weekly',
    ) {
        const dateFilter =
            period === 'weekly'
                ? `AND qa.completed_at >= date_trunc('week', NOW() AT TIME ZONE 'Asia/Jakarta')`
                : '';

        const rows: Array<{
            userId: string;
            fullName: string;
            totalScore: number;
            currentLevel: number;
        }> = await this.dataSource.query(
            `
    SELECT
      u.id AS "userId",
      u.full_name AS "fullName",
      COALESCE(SUM(qa.score), 0)::int AS "totalScore",
      COALESCE(MAX(CASE WHEN qa.is_passed = true THEN qa.level END), 1)::int AS "currentLevel"
    FROM users u
    LEFT JOIN roles r
      ON r.id = u.role_id
    LEFT JOIN quiz_attempts qa
      ON qa.user_id = u.id
      ${dateFilter}
    WHERE COALESCE(LOWER(r.name), '') <> 'admin'
    GROUP BY u.id, u.full_name, u.created_at
    -- Opsional: hapus tanda -- di bawah jika user 0 poin juga ingin disembunyikan
    -- HAVING COALESCE(SUM(qa.score), 0) > 0
    ORDER BY "totalScore" DESC, u.created_at ASC
    `,
        );

        const ranked = rows.map((row, index) => ({
            rank: index + 1,
            userId: row.userId,
            fullName: row.fullName,
            totalScore: Number(row.totalScore),
            currentLevel: Number(row.currentLevel),
            isCurrentUser: row.userId === currentUserId,
        }));

        const currentUser =
            ranked.find((item) => item.userId === currentUserId) ?? null;

        // Tampilkan maksimal 20 besar di daftar peringkat
        const leaderboard = ranked.slice(0, 20);

        return {
            period,
            leaderboard,
            currentUser,
        };
    }
}