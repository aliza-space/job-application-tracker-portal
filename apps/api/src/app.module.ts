import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { ApplicationsModule } from './applications/applications.module';
import { AuthModule } from './auth/auth.module';
import { CalendarModule } from './calendar/calendar.module';
import { CompaniesModule } from './companies/companies.module';
import { ContactsModule } from './contacts/contacts.module';
import { HealthModule } from './health/health.module';
import { MailModule } from './mail/mail.module';
import { NotesModule } from './notes/notes.module';
import { PrismaModule } from './prisma/prisma.module';
import { QueueModule } from './queue/queue.module';
import { TasksModule } from './tasks/tasks.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => [
        {
          ttl: Number(configService.get('AUTH_THROTTLE_TTL_MS') ?? 60000),
          limit: Number(configService.get('AUTH_THROTTLE_LIMIT') ?? 10),
        },
      ],
    }),
    PrismaModule,
    QueueModule,
    MailModule,
    CalendarModule,
    HealthModule,
    AuthModule,
    CompaniesModule,
    ContactsModule,
    ApplicationsModule,
    TasksModule,
    NotesModule,
  ],
})
export class AppModule {}
