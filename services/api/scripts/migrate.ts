/**
 * Minimal forward-only migration runner. Applies migrations/*.sql in name order, each in its own
 * transaction, recording them in schema_migrations. Refuses to run when NODE_ENV=production unless
 * JOD_ALLOW_PROD_MIGRATION=yes (production migrations require explicit approval — CLAUDE.md rule 7).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

export async function migrate(url: string, log = console.log) {
  if (process.env.NODE_ENV === 'production' && process.env.JOD_ALLOW_PROD_MIGRATION !== 'yes') {
    throw new Error('Refusing to migrate production without JOD_ALLOW_PROD_MIGRATION=yes');
  }
  const dir = join(__dirname, '..', 'migrations');
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    await c.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Set((await c.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) {
      if (done.has(f)) continue;
      await c.query('BEGIN');
      try {
        await c.query(readFileSync(join(dir, f), 'utf8'));
        await c.query('INSERT INTO schema_migrations(name) VALUES ($1)', [f]);
        await c.query('COMMIT');
        log(`applied ${f}`);
      } catch (e) {
        await c.query('ROLLBACK');
        throw new Error(`${f}: ${(e as Error).message}`);
      }
    }
  } finally {
    await c.end();
  }
}

if (require.main === module) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  migrate(url).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
