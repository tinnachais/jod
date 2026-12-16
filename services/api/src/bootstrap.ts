import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

export async function createApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  configure(app);
  return app;
}

/** Shared by main.ts and tests so both run the exact same HTTP configuration. */
export function configure(app: NestExpressApplication) {
  app.setGlobalPrefix('v1');
  app.useBodyParser('json', { limit: '16kb' });
  app.disable('x-powered-by');
  // Browser origins allowed to call the API with a bearer token (operator portal). No cookies are used.
  const origins = (process.env.CORS_ORIGINS ?? (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3001'))
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (origins.length) app.enableCors({ origin: origins, credentials: false, allowedHeaders: ['authorization', 'content-type', 'idempotency-key', 'x-request-id'] });
  app.enableShutdownHooks();
}
