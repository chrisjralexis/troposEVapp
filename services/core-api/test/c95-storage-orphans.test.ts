// C.9.5 (A19): orphaned-object reconciliation. Dry run by default; referenced, recent and unrecognised objects are
// never deleted; deletion needs an explicit confirmation from a platform admin; every run is audited.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { utimes } from 'node:fs/promises';
import path from 'node:path';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const put = (key: string) => h.deps.objects.put(key, new TextEncoder().encode('x'), 'text/plain');
const age = async (key: string, hours: number) => {
  const dir = h.deps.cfg.OBJECT_STORAGE_DIR;
  const t = new Date(h.deps.now().getTime() - hours * 3_600_000); // relative to the clock the API uses
  await utimes(path.join(dir, key), t, t);
};
const call = (as: string, body: object) => h.req('POST', '/v1/admin/storage/orphans', { as, body });

beforeAll(async () => {
  h = await harness();
  await put('ten_c95/doc_orphan_old'); await put('ten_c95/doc_orphan_new'); await put('ten_c95/doc_referenced'); await put('probe/verify-left-over');
  const [t] = await sys(`SELECT id FROM tenants LIMIT 1`);
  await sys(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, storage_ref, sha256, state) VALUES ('doc_referenced', $1, 'energy_site', 'esite_harbour_cold', 'datasheet', 'local://ten_c95/doc_referenced', repeat('a',64), 'stored')`, [t.id]);
});
afterAll(async () => { await h.close(); });

describe('object storage orphan reconciliation (C.9.5)', () => {
  it('only a platform admin may run it; others are refused (cross-tenant negative)', async () => {
    for (const who of [U.orgAdmin, U.energyMgr, U.operator, U.driver]) expect((await call(who, {})).status).toBe(403);
    expect((await h.req('POST', '/v1/admin/storage/orphans', { body: {} })).status).toBe(401);
  });

  it('a dry run lists old, unreferenced document objects and deletes nothing', async () => {
    if (h.deps.objects.kind !== 'local') return;
    await age('ten_c95/doc_orphan_old', 48); await age('ten_c95/doc_referenced', 48); await age('probe/verify-left-over', 48);
    const r = await call(U.admin, {});
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.dryRun).toBe(true);
    const keys = r.json.candidates.map((x: any) => x.key);
    expect(keys).toContain('ten_c95/doc_orphan_old');
    expect(keys).not.toContain('ten_c95/doc_orphan_new'); // too recent: an upload in flight writes the object first
    expect(keys).not.toContain('ten_c95/doc_referenced');
    expect(keys).not.toContain('probe/verify-left-over');
    expect(r.json.unrecognisedKeys).toContain('probe/verify-left-over');
    expect(await h.deps.objects.get('ten_c95/doc_orphan_old')).not.toBeNull();
  });

  it('deletion needs an explicit confirmation, and protects a key referenced since the scan', async () => {
    if (h.deps.objects.kind !== 'local') return;
    expect((await call(U.admin, { dryRun: false })).status).toBe(400);
    const r = await call(U.admin, { dryRun: false, confirm: 'delete-orphans' });
    expect(r.status).toBe(200);
    expect(r.json.deleted).toContain('ten_c95/doc_orphan_old');
    expect(await h.deps.objects.get('ten_c95/doc_orphan_old')).toBeNull();
    for (const k of ['ten_c95/doc_orphan_new', 'ten_c95/doc_referenced', 'probe/verify-left-over']) expect(await h.deps.objects.get(k), k).not.toBeNull();
    const ev = await sys(`SELECT action, detail FROM audit_events WHERE action LIKE 'storage.orphans.%' ORDER BY occurred_at`);
    expect(ev.map((e) => e.action)).toEqual(['storage.orphans.dry_run', 'storage.orphans.deleted']);
    expect(JSON.stringify(ev[1].detail)).toContain('ten_c95/doc_orphan_old');
  });
});
