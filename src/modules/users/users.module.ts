import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { User } from './entities/user.entity';
import { UserReadingProgress } from '../reading/entities/user-reading-progress.entity';
import { WritingSubmission } from '../writing/entities/writing-submission.entity';
import { QuizAttempt } from '../quiz/entities/quiz-attempt.entity';
import { JilidPage } from '../reading/entities/jilid-page.entity';
import { Role } from '../roles/entities/role.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      UserReadingProgress,
      WritingSubmission,
      QuizAttempt,
      JilidPage,
      Role, // 
    ]),
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule { }