import { NestFactory } from '@nestjs/core';
import * as bcrypt from 'bcrypt'; // Ganti ke 'bcryptjs' jika auth.service memakai bcryptjs
import { DataSource } from 'typeorm';
import { AppModule } from '../app.module';
import { Role } from '../modules/roles/entities/role.entity';
import { User } from '../modules/users/entities/user.entity';

async function seed() {
    const app = await NestFactory.createApplicationContext(AppModule);

    try {
        const dataSource = app.get(DataSource);
        const roleRepo = dataSource.getRepository(Role);
        const userRepo = dataSource.getRepository(User);

        // 1. Seed 2 role utama (aman dijalankan berulang)
        const roleSeeds = [
            {
                name: 'admin',
                description: 'Pengelola Dashboard Admin Qalamku (user, role, analitik, ulasan)',
            },
            {
                name: 'user',
                description: 'Pengguna aplikasi mobile Qalamku',
            },
        ];

        const roleMap = new Map<string, Role>();

        for (const item of roleSeeds) {
            let role = await roleRepo.findOne({ where: { name: item.name } });
            if (!role) {
                role = roleRepo.create(item);
                role = await roleRepo.save(role);
                console.log(`[SEED] Role dibuat: ${role.name}`);
            } else {
                console.log(`[SEED] Role sudah ada: ${role.name}`);
            }
            roleMap.set(item.name, role);
        }

        // 2. Seed 2 akun demo (override kredensial lewat .env)
        const accountSeeds = [
            {
                fullName: 'Admin Qalamku',
                email: process.env.SEED_ADMIN_EMAIL || 'admin@qalamku.local',
                password: process.env.SEED_ADMIN_PASSWORD || 'Admin123!',
                roleName: 'admin',
            },
            {
                fullName: 'User Demo',
                email: process.env.SEED_USER_EMAIL || 'user@qalamku.local',
                password: process.env.SEED_USER_PASSWORD || 'User123!',
                roleName: 'user',
            },
        ];

        for (const acc of accountSeeds) {
            const role = roleMap.get(acc.roleName);
            if (!role) continue;

            const existing = await userRepo.findOne({ where: { email: acc.email } });
            if (existing) {
                let changed = false;
                if (!existing.roleId) {
                    existing.role = role;
                    existing.roleId = role.id;
                    changed = true;
                }
                if (!existing.isEmailVerified) {
                    existing.isEmailVerified = true;
                    changed = true;
                }
                if (changed) {
                    await userRepo.save(existing);
                    console.log(`[SEED] Akun lama diperbarui (${role.name}): ${acc.email}`);
                } else {
                    console.log(`[SEED] Akun sudah ada: ${acc.email}`);
                }
                continue;
            }

            const passwordHash = await bcrypt.hash(acc.password, 10);

            const newUser = userRepo.create({
                fullName: acc.fullName,
                email: acc.email,
                passwordHash,
                isEmailVerified: true,
                isActive: true,
                role,
                roleId: role.id,
            });

            await userRepo.save(newUser);
            console.log(`[SEED] Akun dibuat: ${acc.email} (${acc.roleName})`);
        }

        // 3. Backfill akun lama yang role_id-nya masih NULL menjadi 'user'
        const userRole = roleMap.get('user');
        if (userRole) {
            const result = await userRepo
                .createQueryBuilder()
                .update(User)
                .set({ roleId: userRole.id })
                .where('role_id IS NULL')
                .execute();

            if (result.affected && result.affected > 0) {
                console.log(`[SEED] Backfill ${result.affected} akun lama ke role 'user'`);
            }
        }
    } finally {
        await app.close();
    }
}

seed()
    .then(() => {
        console.log('[SEED] Selesai.');
        process.exit(0);
    })
    .catch((err) => {
        console.error('[SEED] Gagal:', err);
        process.exit(1);
    });