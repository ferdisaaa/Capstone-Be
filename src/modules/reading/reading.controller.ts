import {
    Controller,
    Get,
    Post,
    Param,
    ParseIntPipe,
    Req,
    UseGuards,
} from '@nestjs/common';
import { ReadingService } from './reading.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('reading')
export class ReadingController {
    constructor(private readonly readingService: ReadingService) { }

    @Get('jilids')
    getJilids(@Req() req: any) {
        return this.readingService.getJilidsWithProgress(req.user.userId);
    }

    @Get('jilids/:levelNumber/pages')
    getJilidPages(
        @Param('levelNumber', ParseIntPipe) levelNumber: number,
        @Req() req: any,
    ) {
        return this.readingService.getPagesByJilid(levelNumber, req.user.userId);
    }

    @Get('jilids/:levelNumber/pages/:pageNumber')
    getPageDetail(
        @Param('levelNumber', ParseIntPipe) levelNumber: number,
        @Param('pageNumber', ParseIntPipe) pageNumber: number,
        @Req() req: any,
    ) {
        return this.readingService.getPageDetail(
            levelNumber,
            pageNumber,
            req.user.userId,
        );
    }

    @Post('pages/:pageId/complete')
    completePage(
        @Param('pageId', ParseIntPipe) pageId: number,
        @Req() req: any,
    ) {
        return this.readingService.completePage(pageId, req.user.userId);
    }
}