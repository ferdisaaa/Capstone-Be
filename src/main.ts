import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // 1. Aktifkan CORS (baca dari .env jika diisi; default izinkan semua origin)
  const rawCorsOrigin = process.env.CORS_ORIGIN?.trim();
  const corsOrigins =
    !rawCorsOrigin || rawCorsOrigin === '*'
      ? true
      : rawCorsOrigin
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean);

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  // 2. Pastikan folder uploads tersedia & sajikan file statis (mis. avatar)
  const uploadsDir = join(process.cwd(), 'uploads');
  mkdirSync(uploadsDir, { recursive: true });
  app.useStaticAssets(uploadsDir, { prefix: '/uploads/' });

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  // Set global prefix untuk endpoint API
  app.setGlobalPrefix('api');

  // 3. Baca PORT dan HOST dari .env (default 0.0.0.0:3000 untuk lokal / VM)
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0';
  await app.listen(port, host);

  console.log(`qalamku-backend running on http://${host}:${port}/api`);
}
bootstrap().catch((err: unknown) => {
  console.error('Gagal menjalankan qalamku-backend:', err);
  process.exit(1);
});