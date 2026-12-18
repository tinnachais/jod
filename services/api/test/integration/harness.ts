import 'reflect-metadata';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../../src/app.module';
import { configure } from '../../src/bootstrap';
import { Clock } from '../../src/common/clock';
import { migrate } from '../../scripts/migrate';
import { seed } from '../../scripts/seed';

export const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgres://jod:jod@localhost:5432/jod_test';
export const DEV_SECRET = 'test-only-secret-0123456789';
export const DEV_AUTH_SECRET = 'test-only-auth-secret-0123456789';

export class FakeClock extends Clock {
  t = new Date('2026-12-16T03:00:00Z'); // 10:00 Bangkok, Wednesday
  now() {
    return new Date(this.t);
  }
  advance(ms: number) {
    this.t = new Date(this.t.getTime() + ms);
  }
}

export async function setup(override: (b: TestingModuleBuilder) => TestingModuleBuilder = (b) => b) {
  if (!/jod_test|_test\b/.test(TEST_DB)) throw new Error('Integration tests only run against a *_test database');
  process.env.DATABASE_URL = TEST_DB;
  process.env.JOD_DEV_CONNECT_SECRET = DEV_SECRET;
  process.env.DEV_AUTH_SECRET = DEV_AUTH_SECRET;
  await migrate(TEST_DB, () => undefined);
  const clock = new FakeClock();
  const mappings = await seed(TEST_DB, clock.now());
  const mod = await override(Test.createTestingModule({ imports: [AppModule] }).overrideProvider(Clock).useValue(clock)).compile();
  const app = mod.createNestApplication<NestExpressApplication>({ rawBody: true, logger: false });
  configure(app);
  await app.init();
  return { app, clock, mappings };
}
