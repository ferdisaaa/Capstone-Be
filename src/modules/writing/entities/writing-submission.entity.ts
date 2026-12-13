import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    ManyToOne,
    JoinColumn,
    CreateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('writing_submissions')
export class WritingSubmission {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'user_id', type: 'uuid' })
    userId: string;

    @ManyToOne(() => User, (user) => user.writingSubmissions, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user: User;

    @Column({ name: 'target_letters', type: 'jsonb' })
    targetLetters: string[]; // Contoh: ["ba", "ta", "tsa"]

    @Column({ name: 'predicted_letters', type: 'jsonb', nullable: true })
    predictedLetters: string[];

    @Column({ name: 'image_url' })
    imageUrl: string;

    @Column({ name: 'confidence_score', type: 'float', default: 0 })
    confidenceScore: number;

    @Column({ name: 'stars_earned', type: 'int', default: 0 })
    starsEarned: number;

    @Column({ name: 'is_passed', default: false })
    isPassed: boolean;

    @Column({ name: 'feedback_text', type: 'text', nullable: true })
    feedbackText: string;

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;
}