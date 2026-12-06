import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
  });

  const configService = app.get(ConfigService);
  const port = Number(configService.get('PORT') ?? 3001);
  const frontendUrl = configService.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';
  const nodeEnv = configService.get<string>('NODE_ENV') ?? 'development';
  const allowedOrigins = new Set(
    frontendUrl
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
  if (nodeEnv !== 'production' && allowedOrigins.has('http://localhost:3000')) {
    allowedOrigins.add('http://127.0.0.1:3000');
  }

  app.setGlobalPrefix('api/v1');
  app.use(helmet());
  app.enableCors({
    origin: Array.from(allowedOrigins),
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: false,
      },
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new LoggingInterceptor());
  app.enableShutdownHooks();

  await app.listen(port);
  logger.log(`API server listening on http://localhost:${port}/api/v1`);
}

void bootstrap();
