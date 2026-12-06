import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker/worker.module';

async function bootstrapWorker(): Promise<void> {
  const logger = new Logger('ReminderWorker');
  const app = await NestFactory.createApplicationContext(WorkerModule, {
    bufferLogs: true,
  });

  app.enableShutdownHooks();
  logger.log('Reminder worker context started and listening on BullMQ reminders queue.');
}

void bootstrapWorker();
