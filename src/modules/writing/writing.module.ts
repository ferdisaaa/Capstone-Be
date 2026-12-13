import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WritingController } from './writing.controller';
import { WritingService } from './writing.service';
import { WritingSubmission } from './entities/writing-submission.entity';
import { User } from '../users/entities/user.entity';
import { UserReadingProgress } from '../reading/entities/user-reading-progress.entity';
import { QuizAttempt } from '../quiz/entities/quiz-attempt.entity';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      WritingSubmission,
      User,
      UserReadingProgress,
      QuizAttempt,
    ]),
    AuthModule,
  ],
  controllers: [WritingController],
  providers: [WritingService],
  exports: [WritingService],
})
export class WritingModule {}