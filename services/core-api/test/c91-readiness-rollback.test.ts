// C.9.1 rehearsal finding RB-01: the documented rollback ("redeploy the previous image; migrations are forward-only
// and additive", docs/42-deployment.md) failed in the deployment rehearsal because /readyz required the applied
// schema to EQUAL the build's latest migration, so the previous image reported 503 against the newer schema and a
// health-routed proxy would have kept it out of service. Readiness now accepts a schema at or ahead of the build,
// and still refuses one that is behind (the build would need tables that do not exist yet).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const latest = async () => (await h.deps.db.query<{ name: string }>('SELECT max(name) AS name FROM schema_migrations')).rows[0]!.name;

describe('readiness and rollback across an additive migration (RB-01)', () => {
  it('is ready when the schema is exactly at the build version', async () => {
    const r = await h.req('GET', '/readyz');
    expect(r.status).toBe(200);
    expect(r.json.status).toBe('ready');
    expect(r.json.schemaAhead).toBeUndefined();
  });

  it('is ready, and says so, when the schema is ahead of the build (previous image after a migration)', async () => {
    await h.deps.db.query(`INSERT INTO schema_migrations (name) VALUES ('9999_future_additive.sql')`);
    try {
      const r = await h.req('GET', '/readyz');
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({ status: 'ready', schema: '9999_future_additive.sql', schemaAhead: true });
      expect(r.json.expected).toMatch(/^\d{4}_.+\.sql$/);
    } finally {
      await h.deps.db.query(`DELETE FROM schema_migrations WHERE name='9999_future_additive.sql'`);
    }
  });

  it('is NOT ready when the schema is behind the build (deploy order: migrate first)', async () => {
    const name = await latest();
    const row = (await h.deps.db.query<{ applied_at: string; checksum: string | null }>('SELECT applied_at, checksum FROM schema_migrations WHERE name=$1', [name])).rows[0]!;
    await h.deps.db.query('DELETE FROM schema_migrations WHERE name=$1', [name]);
    try {
      const r = await h.req('GET', '/readyz');
      expect(r.status).toBe(503);
      expect(r.json).toMatchObject({ status: 'not_ready', reason: 'database not migrated', expected: name });
      expect(r.json.applied < name).toBe(true);
    } finally {
      await h.deps.db.query('INSERT INTO schema_migrations (name, applied_at, checksum) VALUES ($1,$2,$3)', [name, row.applied_at, row.checksum]);
    }
    expect((await h.req('GET', '/readyz')).status).toBe(200);
  });
});
