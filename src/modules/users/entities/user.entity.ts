import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    OneToMany,
    ManyToOne,
    JoinColumn,
} from 'typeorm';
import { UserReadingProgress } from '../../reading/entities/user-reading-progress.entity';
import { WritingSubmission } from '../../writing/entities/writing-submission.entity';
import { QuizAttempt } from '../../quiz/entities/quiz-attempt.entity';
import { Role } from '../../roles/entities/role.entity';

@Entity('users')
export class User {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'full_name' })
    fullName: string;

    @Column({ unique: true })
    email: string;

    @Column({ name: 'password_hash', type: 'varchar', nullable: true })
    passwordHash: string | null;

    @Column({ name: 'google_id', type: 'varchar', nullable: true, unique: true })
    googleId: string | null;

    @Column({ name: 'avatar_url', type: 'varchar', nullable: true })
    avatarUrl: string | null;

    @Column({ name: 'is_email_verified', default: false })
    isEmailVerified: boolean;

    @Column({ name: 'role_id', type: 'int', nullable: true })
    roleId: number | null; // Sementara nullable agar baris user lama di DB tidak gagal sinkronisasi

    @ManyToOne(() => Role, (role) => role.users, { eager: true, nullable: true })
    @JoinColumn({ name: 'role_id' })
    role: Role | null;

    @Column({ name: 'is_active', type: 'boolean', default: true })
    isActive: boolean;

    @Column({ name: 'current_jilid', type: 'int', default: 1 })
    currentJilid: number;

    @Column({ name: 'total_stars', type: 'int', default: 0 })
    totalStars: number;

    @Column({ name: 'skill_level', type: 'varchar', length: 20, default: 'Pemula' })
    skillLevel: string;

    @OneToMany(() => UserReadingProgress, (progress) => progress.user)
    readingProgress: UserReadingProgress[];

    @OneToMany(() => WritingSubmission, (submission) => submission.user)
    writingSubmissions: WritingSubmission[];

    @OneToMany(() => QuizAttempt, (attempt) => attempt.user)
    quizAttempts: QuizAttempt[];

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt: Date;
}