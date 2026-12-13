import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

export interface QuizOptionItem {
    id: string;         // "A" | "B" | "C" | "D"
    arabicText: string; // "سَـ", "نِـ", "بَـ"
    latinText?: string;
}

@Entity('quiz_questions')
export class QuizQuestion {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({ type: 'int' })
    level: number; // 1 s/d 10

    @Column({ name: 'position_category', length: 50 })
    positionCategory: string; // "Bentuk awal" | "Bentuk tengah" | "Bentuk akhir"

    @Column({ name: 'question_mode', length: 50, default: 'Suara -> Teks' })
    questionMode: string;

    @Column({ name: 'prompt_text', type: 'text' })
    promptText: string;

    @Column({ name: 'audio_url' })
    audioUrl: string;

    @Column({ type: 'jsonb' })
    options: QuizOptionItem[];

    @Column({ name: 'correct_option_id', length: 10 })
    correctOptionId: string;
}