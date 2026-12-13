import { Entity, PrimaryGeneratedColumn, Column, OneToMany } from 'typeorm';
import { JilidPage } from './jilid-page.entity';

@Entity('jilids')
export class Jilid {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({ name: 'level_number', unique: true })
    levelNumber: number; // 1 atau 2

    @Column({ length: 100 })
    title: string; // "Jilid 1", "Jilid 2"

    @Column({ name: 'total_pages', type: 'int', default: 31 })
    totalPages: number;

    @OneToMany(() => JilidPage, (page) => page.jilid)
    pages: JilidPage[];
}