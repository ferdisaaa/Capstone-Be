import {
    Body,
    Controller,
    Get,
    Param,
    ParseIntPipe,
    Post,
    Query,
    Request,
    Req,
    UseGuards,
} from '@nestjs/common';
import { QuizService } from './quiz.service';
import { SubmitQuizDto } from './dto/submit-quiz.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('quiz')
export class QuizController {
    constructor(private readonly quizService: QuizService) { }

    @Get('levels')
    getLevels(@Req() req: any) {
        return this.quizService.getLevelsStatus(req.user.userId);
    }

    @Get('levels/:level/questions')
    getQuestions(@Param('level', ParseIntPipe) level: number) {
        return this.quizService.getQuestionsByLevel(level);
    }

    @Post('levels/:level/submit')
    submitQuiz(
        @Param('level', ParseIntPipe) level: number,
        @Req() req: any,
        @Body() dto: SubmitQuizDto,
    ) {
        return this.quizService.submitQuiz(level, req.user.userId, dto);
    }

    @UseGuards(JwtAuthGuard)
    @Get('leaderboard')
    getLeaderboard(
        @Request() req: any,
        @Query('period') period?: 'weekly' | 'all',
    ) {
        const userId = req.user?.id ?? req.user?.userId ?? req.user?.sub;
        const validPeriod = period === 'all' ? 'all' : 'weekly';
        return this.quizService.getLeaderboard(userId, validPeriod);
    }
}