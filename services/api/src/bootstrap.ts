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
  app.enableShutdownHooks();
}
