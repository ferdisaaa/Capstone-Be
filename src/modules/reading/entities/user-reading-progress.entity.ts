import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    ManyToOne,
    JoinColumn,
    Unique,
    CreateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { JilidPage } from './jilid-page.entity';

@Entity('user_reading_progress')
@Unique(['userId', 'pageId'])
export class UserReadingProgress {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'user_id', type: 'uuid' })
    userId: string;

    @ManyToOne(() => User, (user) => user.readingProgress, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    user: User;

    @Column({ name: 'page_id' })
    pageId: number;

    @ManyToOne(() => JilidPage, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'page_id' })
    page: JilidPage;

    @Column({ name: 'is_completed', default: true })
    isCompleted: boolean;

    @CreateDateColumn({ name: 'completed_at' })
    completedAt: Date;
}