import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    ManyToOne,
    JoinColumn,
} from 'typeorm';
import { JilidPage } from './jilid-page.entity';

@Entity('reading_items')
export class ReadingItem {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({ name: 'page_id' })
    pageId: number;

    @ManyToOne(() => JilidPage, (page) => page.items, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'page_id' })
    page: JilidPage;

    @Column({ name: 'arabic_text', length: 50 })
    arabicText: string;

    @Column({ name: 'latin_reading', length: 50 })
    latinReading: string;

    @Column({ name: 'audio_url', nullable: true })
    audioUrl: string;

    @Column({ name: 'order_index', type: 'int' })
    orderIndex: number;
}