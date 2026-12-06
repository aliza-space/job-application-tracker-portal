import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { REMINDERS_QUEUE } from './queue.constants';
import { RemindersQueueService } from './reminders-queue.service';

@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const host = configService.get<string>('REDIS_HOST') ?? 'localhost';
        const port = Number(configService.get('REDIS_PORT') ?? 6379);
        const password = configService.get<string>('REDIS_PASSWORD');

        return {
          connection: {
            host,
            port,
            ...(password ? { password } : {}),
            maxRetriesPerRequest: null,
            enableReadyCheck: false,
            lazyConnect: true,
            retryStrategy: (times: number) => Math.min(times * 500, 10000),
          },
          defaultJobOptions: {
            attempts: 5,
            backoff: {
              type: 'exponential',
              delay: 5000,
            },
            removeOnComplete: {
              count: 1000,
            },
            removeOnFail: false,
          },
        };
      },
    }),
    BullModule.registerQueue({
      name: REMINDERS_QUEUE,
    }),
  ],
  providers: [RemindersQueueService],
  exports: [BullModule, RemindersQueueService],
})
export class QueueModule {}
