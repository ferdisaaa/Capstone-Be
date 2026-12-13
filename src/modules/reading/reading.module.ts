import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ReadingController } from './reading.controller';
import { ReadingService } from './reading.service';
import { Jilid } from './entities/jilid.entity';
import { JilidPage } from './entities/jilid-page.entity';
import { ReadingItem } from './entities/reading-item.entity';
import { UserReadingProgress } from './entities/user-reading-progress.entity';
import { User } from '../users/entities/user.entity';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Jilid,
      JilidPage,
      ReadingItem,
      UserReadingProgress,
      User,
    ]),
    AuthModule,
  ],
  controllers: [ReadingController],
  providers: [ReadingService],
  exports: [ReadingService],
})
export class ReadingModule {}