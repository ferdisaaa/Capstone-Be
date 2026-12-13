import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    ManyToOne,
    OneToMany,
    JoinColumn,
} from 'typeorm';
import { Jilid } from './jilid.entity';
import { ReadingItem } from './reading-item.entity';

@Entity('jilid_pages')
export class JilidPage {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({ name: 'jilid_id' })
    jilidId: number;

    @ManyToOne(() => Jilid, (jilid) => jilid.pages, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'jilid_id' })
    jilid: Jilid;

    @Column({ name: 'page_number', type: 'int' })
    pageNumber: number; // 1 s/d 31

    @Column({ name: 'instruction_text', type: 'text' })
    instructionText: string;

    @Column({ name: 'header_example', nullable: true })
    headerExample: string; // Contoh: "اَ = ا  ـَ"

    @Column({ name: 'full_page_audio_url', nullable: true })
    fullPageAudioUrl: string;

    @OneToMany(() => ReadingItem, (item) => item.page)
    items: ReadingItem[];
}