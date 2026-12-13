import {
    BadRequestException,
    Body,
    Controller,
    Get,
    Post,
    Req,
    UploadedFile,
    UseGuards,
    UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { WritingService } from './writing.service';
import type { UploadedCanvasFile } from './writing.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('writing')
export class WritingController {
    constructor(private readonly writingService: WritingService) { }

    @Post('check')
    @UseInterceptors(FileInterceptor('image'))
    checkWriting(
        @Req() req: any,
        @UploadedFile() file: UploadedCanvasFile,
        @Body('targetLetters') rawTargetLetters: string | string[],
    ) {
        let targetLetters: string[] = [];

        if (Array.isArray(rawTargetLetters)) {
            targetLetters = rawTargetLetters;
        } else if (typeof rawTargetLetters === 'string') {
            try {
                const parsed = JSON.parse(rawTargetLetters);
                targetLetters = Array.isArray(parsed)
                    ? parsed
                    : rawTargetLetters.split(',').map((s) => s.trim()).filter(Boolean);
            } catch {
                targetLetters = rawTargetLetters
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
            }
        } else {
            throw new BadRequestException('Field targetLetters wajib diisi');
        }

        return this.writingService.checkWriting(
            req.user.userId,
            file,
            targetLetters,
        );
    }

    @Get('history')
    getHistory(@Req() req: any) {
        return this.writingService.getHistory(req.user.userId);
    }

    @Post('evaluate-skill')
    evaluateSkill(@Req() req: any) {
        return this.writingService.evaluateSkillLevel(req.user.userId);
    }
}