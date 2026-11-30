import { readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from './db';

// Source (src/db/) and bundled (dist/) layouts differ; MIGRATIONS_DIR overrides both.
const candidates = [process.env.MIGRATIONS_DIR, fileURLToPath(new URL('../../../../database/migrations/', import.meta.url)), fileURLToPath(new URL('../../../database/migrations/', import.meta.url))].filter((x): x is string => !!x);
export const MIGRATIONS_DIR = candidates.find((d) => existsSync(d)) ?? candidates[0]!;

export async function migrate(db: Db, dir = MIGRATIONS_DIR): Promise<string[]> {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const done = new Set((await db.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
  const applied: string[] = [];
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = await readFile(path.join(dir, f), 'utf8');
    // File names are validated by the regex above, so inlining is safe.
    await db.script(`${sql}\n;INSERT INTO schema_migrations(name) VALUES ('${f}');`);
    applied.push(f);
  }
  // The login role must be able to SET ROLE tropos_app (no-op for superusers).
  try { await db.exec('GRANT tropos_app TO CURRENT_USER'); } catch { /* already a member or not permitted — documented in database/README.md */ }
  return applied;
}
