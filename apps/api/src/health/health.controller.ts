import { Controller, Get } from '@nestjs/common';
import { okResponse } from '../common/utils/api-response';
import { PrismaService } from '../prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check() {
    let database: 'connected' | 'unavailable' = 'unavailable';

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      database = 'connected';
    } catch {
      database = 'unavailable';
    }

    return okResponse({
      status: 'ok',
      service: 'job-tracker-api',
      database,
      timestamp: new Date().toISOString(),
    });
  }
}
