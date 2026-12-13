import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    ManyToOne,
    JoinColumn,
    CreateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('quiz_attempts')
export class QuizAttempt {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'user_id', type: 'uuid' })
    userId: string;

    @ManyToOne(() => User, (user) => user.quizAttempts, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user: User;

    @Column({ type: 'int' })
    level: number; // 1 s/d 10

    @Column({ type: 'int' })
    score: number;

    @Column({ name: 'stars_earned', type: 'int', default: 0 })
    starsEarned: number;

    @Column({ name: 'duration_seconds', type: 'int', default: 0 })
    durationSeconds: number;

    @Column({ name: 'is_passed', default: false })
    isPassed: boolean;

    @CreateDateColumn({ name: 'completed_at' })
    completedAt: Date;
}