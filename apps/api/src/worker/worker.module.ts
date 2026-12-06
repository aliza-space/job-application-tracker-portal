import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CalendarModule } from '../calendar/calendar.module';
import { MailModule } from '../mail/mail.module';
import { PrismaModule } from '../prisma/prisma.module';
import { QueueModule } from '../queue/queue.module';
import { ReminderProcessor } from './reminder.processor';
import { RemindersReconciliationService } from './reminders-reconciliation.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    PrismaModule,
    QueueModule,
    MailModule,
    CalendarModule,
  ],
  providers: [ReminderProcessor, RemindersReconciliationService],
})
export class WorkerModule {}
