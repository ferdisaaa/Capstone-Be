import {
    BadRequestException,
    Injectable,
    ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import { WritingSubmission } from './entities/writing-submission.entity';
import { User } from '../users/entities/user.entity';
import { UserReadingProgress } from '../reading/entities/user-reading-progress.entity';
import { QuizAttempt } from '../quiz/entities/quiz-attempt.entity';

export interface UploadedCanvasFile {
    originalname: string;
    mimetype: string;
    buffer: Buffer;
    size: number;
}

@Injectable()
export class WritingService {
    constructor(
        @InjectRepository(WritingSubmission)
        private readonly submissionRepo: Repository<WritingSubmission>,
        @InjectRepository(User)
        private readonly userRepo: Repository<User>,
        @InjectRepository(UserReadingProgress)
        private readonly readingProgressRepo: Repository<UserReadingProgress>,
        @InjectRepository(QuizAttempt)
        private readonly quizAttemptRepo: Repository<QuizAttempt>,
        private readonly configService: ConfigService,
    ) { }

    async checkWriting(
        userId: string,
        file: UploadedCanvasFile,
        targetLetters: string[],
    ) {
        if (!file) {
            throw new BadRequestException('Gambar tulisan kanvas wajib diunggah');
        }
        if (!targetLetters || targetLetters.length === 0 || targetLetters.length > 3) {
            throw new BadRequestException(
                'Pilih minimal 1 dan maksimal 3 huruf target',
            );
        }

        // 1. Simpan gambar kanvas asli ke disk lokal
        const uploadDir = path.join(process.cwd(), 'uploads', 'writing');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        const fileName = `${userId}_${Date.now()}.png`;
        const filePath = path.join(uploadDir, fileName);
        fs.writeFileSync(filePath, file.buffer);
        const relativeImageUrl = `/uploads/writing/${fileName}`;

        // 2. Kirim citra ke layanan Python FastAPI (PCD OpenCV + CNN)
        const mlBaseUrl = this.configService.get<string>(
            'ML_SERVICE_URL',
            'http://127.0.0.1:8000',
        );

        const formData = new FormData();
        const blob = new Blob([new Uint8Array(file.buffer)], {
            type: file.mimetype || 'image/png',
        });
        formData.append('image', blob, file.originalname || fileName);
        formData.append('target_letters', JSON.stringify(targetLetters));

        let mlResult: {
            predicted_letters: string[];
            confidence_score: number;
            is_passed: boolean;
            stars_earned: number;
            feedback_text: string;
        };

        try {
            const response = await fetch(`${mlBaseUrl}/predict/writing`, {
                method: 'POST',
                body: formData,
            });

            if (!response.ok) {
                const errDetail = await response.text();
                throw new Error(`ML Service HTTP ${response.status}: ${errDetail}`);
            }

            mlResult = await response.json();
        } catch (error) {
            const errMessage = error instanceof Error ? error.message : String(error);
            throw new ServiceUnavailableException(
                `Layanan Python ML (${mlBaseUrl}) belum aktif untuk klasifikasi profil: ${errMessage}`,
            );
        }

        // 3. Simpan riwayat evaluasi ke PostgreSQL & tambah bintang user
        const submission = await this.submissionRepo.save(
            this.submissionRepo.create({
                userId,
                targetLetters,
                predictedLetters: mlResult.predicted_letters,
                imageUrl: relativeImageUrl,
                confidenceScore: mlResult.confidence_score,
                starsEarned: mlResult.stars_earned,
                isPassed: mlResult.is_passed,
                feedbackText: mlResult.feedback_text,
            }),
        );

        if (mlResult.stars_earned > 0) {
            await this.userRepo.increment(
                { id: userId },
                'totalStars',
                mlResult.stars_earned,
            );
        }

        return submission;
    }

    async getHistory(userId: string) {
        return this.submissionRepo.find({
            where: { userId },
            order: { createdAt: 'DESC' },
            take: 20,
        });
    }

    async evaluateSkillLevel(userId: string) {
        // Kumpulkan metrik nyata dari 3 fitur: Membaca, Menulis, dan Kuis
        const completedPages = await this.readingProgressRepo.count({
            where: { userId, isCompleted: true },
        });

        const writings = await this.submissionRepo.find({ where: { userId } });
        const avgWritingScore =
            writings.length > 0
                ? writings.reduce((sum, item) => sum + item.confidenceScore, 0) /
                writings.length
                : 0;

        const attempts = await this.quizAttemptRepo.find({ where: { userId } });
        const avgQuizScore =
            attempts.length > 0
                ? attempts.reduce((sum, item) => sum + item.score, 0) / attempts.length
                : 0;
        const avgQuizDuration =
            attempts.length > 0
                ? attempts.reduce((sum, item) => sum + item.durationSeconds, 0) /
                attempts.length
                : 60;

        const mlBaseUrl = this.configService.get<string>(
            'ML_SERVICE_URL',
            'http://127.0.0.1:8000',
        );

        try {
            const response = await fetch(`${mlBaseUrl}/predict/skill-level`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    completed_pages: completedPages,
                    avg_writing_score: Number(avgWritingScore.toFixed(2)),
                    avg_quiz_score: Number(avgQuizScore.toFixed(2)),
                    avg_quiz_duration: Number(avgQuizDuration.toFixed(2)),
                }),
            });

            if (!response.ok) {
                throw new Error(`ML Service HTTP ${response.status}`);
            }

            const data: { skill_level: string; confidence?: number } =
                await response.json();

            await this.userRepo.update(
                { id: userId },
                { skillLevel: data.skill_level },
            );

            return {
                skillLevel: data.skill_level,
                metrics: {
                    completedPages,
                    avgWritingScore: Number(avgWritingScore.toFixed(2)),
                    avgQuizScore: Number(avgQuizScore.toFixed(2)),
                    avgQuizDuration: Number(avgQuizDuration.toFixed(2)),
                },
            };
        } catch (error) {
            const errMessage = error instanceof Error ? error.message : String(error);
            throw new ServiceUnavailableException(
                `Layanan Python ML (${mlBaseUrl}) belum aktif atau gagal memproses citra: ${errMessage}`,
            );
        }
    }
}