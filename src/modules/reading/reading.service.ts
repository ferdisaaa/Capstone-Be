import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Jilid } from './entities/jilid.entity';
import { JilidPage } from './entities/jilid-page.entity';
import { ReadingItem } from './entities/reading-item.entity';
import { UserReadingProgress } from './entities/user-reading-progress.entity';
import { User } from '../users/entities/user.entity';

@Injectable()
export class ReadingService implements OnModuleInit {
    constructor(
        @InjectRepository(Jilid)
        private readonly jilidRepo: Repository<Jilid>,
        @InjectRepository(JilidPage)
        private readonly pageRepo: Repository<JilidPage>,
        @InjectRepository(ReadingItem)
        private readonly itemRepo: Repository<ReadingItem>,
        @InjectRepository(UserReadingProgress)
        private readonly progressRepo: Repository<UserReadingProgress>,
        @InjectRepository(User)
        private readonly userRepo: Repository<User>,
    ) { }

    async onModuleInit() {
        const existingCount = await this.jilidRepo.count();
        if (existingCount > 0) return;

        const jilid1 = await this.jilidRepo.save(
            this.jilidRepo.create({
                levelNumber: 1,
                title: 'Jilid 1',
                totalPages: 31,
            }),
        );

        const jilid2 = await this.jilidRepo.save(
            this.jilidRepo.create({
                levelNumber: 2,
                title: 'Jilid 2',
                totalPages: 31,
            }),
        );

        // Seed Jilid 1 Halaman 1 (sesuai layar UI Qalamku)
        const j1Page1 = await this.pageRepo.save(
            this.pageRepo.create({
                jilidId: jilid1.id,
                pageNumber: 1,
                instructionText:
                    'Bacaan langsung A - Ba dst. Tidak perlu diurai/dieja. Bacalah dengan suara pendek.',
                headerExample: 'اَ = ا  ـَ',
                fullPageAudioUrl: '/assets/audio/jilid1/page_1_full.mp3',
            }),
        );

        const page1Letters = [
            { ar: 'اَ', lat: 'a' }, { ar: 'بَ', lat: 'ba' }, { ar: 'اَ', lat: 'a' },
            { ar: 'بَ', lat: 'ba' }, { ar: 'اَ', lat: 'a' }, { ar: 'بَ', lat: 'ba' },
            { ar: 'بَ', lat: 'ba' }, { ar: 'اَ', lat: 'a' }, { ar: 'بَ', lat: 'ba' },
            { ar: 'بَ', lat: 'ba' }, { ar: 'اَ', lat: 'a' }, { ar: 'اَ', lat: 'a' },
            { ar: 'اَ', lat: 'a' }, { ar: 'بَ', lat: 'ba' }, { ar: 'اَ', lat: 'a' },
            { ar: 'اَ', lat: 'a' }, { ar: 'بَ', lat: 'ba' }, { ar: 'بَ', lat: 'ba' },
            { ar: 'بَ', lat: 'ba' }, { ar: 'اَ', lat: 'a' }, { ar: 'اَ', lat: 'a' },
            { ar: 'بَ', lat: 'ba' }, { ar: 'بَ', lat: 'ba' }, { ar: 'اَ', lat: 'a' },
        ];

        await this.itemRepo.save(
            page1Letters.map((item, idx) =>
                this.itemRepo.create({
                    pageId: j1Page1.id,
                    arabicText: item.ar,
                    latinReading: item.lat,
                    audioUrl: `/assets/audio/huruf/${item.lat}.mp3`,
                    orderIndex: idx + 1,
                }),
            ),
        );

        // Seed halaman 2 s/d 31 untuk Jilid 1 & halaman 1 s/d 31 untuk Jilid 2
        const hijaiyahPool = [
            { ar: 'تَ', lat: 'ta' }, { ar: 'ثَ', lat: 'tsa' }, { ar: 'جَ', lat: 'ja' },
            { ar: 'حَ', lat: 'ha' }, { ar: 'خَ', lat: 'kha' }, { ar: 'دَ', lat: 'da' },
            { ar: 'ذَ', lat: 'dza' }, { ar: 'رَ', lat: 'ra' }, { ar: 'زَ', lat: 'za' },
            { ar: 'سَ', lat: 'sa' }, { ar: 'شَ', lat: 'sya' }, { ar: 'صَ', lat: 'sha' },
        ];

        for (let p = 2; p <= 31; p++) {
            const sampleA = hijaiyahPool[(p - 2) % hijaiyahPool.length];
            const sampleB = hijaiyahPool[(p - 1) % hijaiyahPool.length];
            const page = await this.pageRepo.save(
                this.pageRepo.create({
                    jilidId: jilid1.id,
                    pageNumber: p,
                    instructionText:
                        'Bacalah langsung dengan suara pendek dan jelas tanpa dieja.',
                    headerExample: `${sampleA.ar}   ${sampleB.ar}`,
                    fullPageAudioUrl: `/assets/audio/jilid1/page_${p}_full.mp3`,
                }),
            );

            const items = Array.from({ length: 12 }, (_, idx) => {
                const chosen = idx % 2 === 0 ? sampleA : sampleB;
                return this.itemRepo.create({
                    pageId: page.id,
                    arabicText: chosen.ar,
                    latinReading: chosen.lat,
                    audioUrl: `/assets/audio/huruf/${chosen.lat}.mp3`,
                    orderIndex: idx + 1,
                });
            });
            await this.itemRepo.save(items);
        }

        const sambungPool = [
            { ar: 'بَتَ', lat: 'bata' }, { ar: 'ثَجَ', lat: 'tsaja' },
            { ar: 'حَخَ', lat: 'hakha' }, { ar: 'سَشَ', lat: 'sasya' },
            { ar: 'نَبَ', lat: 'naba' }, { ar: 'يَتَ', lat: 'yata' },
        ];

        for (let p = 1; p <= 31; p++) {
            const s1 = sambungPool[(p - 1) % sambungPool.length];
            const s2 = sambungPool[p % sambungPool.length];
            const page = await this.pageRepo.save(
                this.pageRepo.create({
                    jilidId: jilid2.id,
                    pageNumber: p,
                    instructionText:
                        'Perhatikan perubahan bentuk huruf sambung di awal, tengah, dan akhir.',
                    headerExample: `${s1.ar} = ${s1.lat}`,
                    fullPageAudioUrl: `/assets/audio/jilid2/page_${p}_full.mp3`,
                }),
            );

            const items = Array.from({ length: 12 }, (_, idx) => {
                const chosen = idx % 2 === 0 ? s1 : s2;
                return this.itemRepo.create({
                    pageId: page.id,
                    arabicText: chosen.ar,
                    latinReading: chosen.lat,
                    audioUrl: `/assets/audio/jilid2/${chosen.lat}.mp3`,
                    orderIndex: idx + 1,
                });
            });
            await this.itemRepo.save(items);
        }
    }

    async getJilidsWithProgress(userId: string) {
        const jilids = await this.jilidRepo.find({ order: { levelNumber: 'ASC' } });
        const completed = await this.progressRepo.find({
            where: { userId, isCompleted: true },
            relations: { page: true },
        });
        return jilids.map((jilid) => {
            const completedCount = completed.filter(
                (c) => c.page?.jilidId === jilid.id,
            ).length;
            return {
                id: jilid.id,
                levelNumber: jilid.levelNumber,
                title: jilid.title,
                totalPages: jilid.totalPages,
                completedPages: completedCount,
                progressPercentage: Math.round((completedCount / jilid.totalPages) * 100),
            };
        });
    }

    async getPagesByJilid(levelNumber: number, userId: string) {
        const jilid = await this.jilidRepo.findOne({ where: { levelNumber } });
        if (!jilid) throw new NotFoundException(`Jilid ${levelNumber} tidak ditemukan`);

        const pages = await this.pageRepo.find({
            where: { jilidId: jilid.id },
            order: { pageNumber: 'ASC' },
        });

        const completed = await this.progressRepo.find({
            where: { userId, isCompleted: true },
        });
        const completedSet = new Set(completed.map((c) => c.pageId));

        return {
            jilid: {
                id: jilid.id,
                levelNumber: jilid.levelNumber,
                title: jilid.title,
                totalPages: jilid.totalPages,
            },
            pages: pages.map((p) => ({
                id: p.id,
                pageNumber: p.pageNumber,
                headerExample: p.headerExample,
                isCompleted: completedSet.has(p.id),
            })),
        };
    }

    async getPageDetail(levelNumber: number, pageNumber: number, userId: string) {
        const jilid = await this.jilidRepo.findOne({ where: { levelNumber } });
        if (!jilid) throw new NotFoundException(`Jilid ${levelNumber} tidak ditemukan`);

        const page = await this.pageRepo.findOne({
            where: { jilidId: jilid.id, pageNumber },
            relations: { items: true },
        });
        if (!page) {
            throw new NotFoundException(
                `Halaman ${pageNumber} pada Jilid ${levelNumber} tidak ditemukan`,
            );
        }

        page.items.sort((a, b) => a.orderIndex - b.orderIndex);

        const progress = await this.progressRepo.findOne({
            where: { userId, pageId: page.id },
        });

        return {
            id: page.id,
            jilidLevel: jilid.levelNumber,
            jilidTitle: jilid.title,
            pageNumber: page.pageNumber,
            totalPages: jilid.totalPages,
            instructionText: page.instructionText,
            headerExample: page.headerExample,
            fullPageAudioUrl: page.fullPageAudioUrl,
            isCompleted: Boolean(progress?.isCompleted),
            items: page.items,
        };
    }

    async completePage(pageId: number, userId: string) {
        const page = await this.pageRepo.findOne({
            where: { id: pageId },
            relations: { jilid: true },
        });
        if (!page) throw new NotFoundException('Halaman tidak ditemukan');

        const existing = await this.progressRepo.findOne({
            where: { userId, pageId },
        });

        let starsAdded = 0;
        if (!existing) {
            await this.progressRepo.save(
                this.progressRepo.create({
                    userId,
                    pageId,
                    isCompleted: true,
                }),
            );
            starsAdded = 1;
            await this.userRepo.increment({ id: userId }, 'totalStars', starsAdded);

            // Naikkan currentJilid otomatis jika Jilid 1 sudah selesai 31 halaman
            if (page.jilid.levelNumber === 1 && page.pageNumber === 31) {
                await this.userRepo.update({ id: userId }, { currentJilid: 2 });
            }
        }

        return {
            message: 'Halaman berhasil ditandai selesai',
            pageId,
            starsAdded,
            isCompleted: true,
        };
    }
}