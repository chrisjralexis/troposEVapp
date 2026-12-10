// C.9.5 (A19): safe reconciliation of orphaned objects in document storage.
//
// An orphan is a stored object that no document row refers to — for example a quarantined upload whose database
// insert failed and whose clean-up also failed (alert `documents.orphan`). This endpoint finds them and, only when
// asked explicitly, removes them. Safety rules:
//   • dry run is the default; deletion needs { dryRun: false, confirm: "delete-orphans" } from a platform admin;
//   • only keys shaped like Tropos document keys (`<tenant>/doc_<id>`) are considered; anything else is reported as
//     "not recognised" and never touched;
//   • any key referenced by ANY document row (including soft-deleted rows kept for audit) is protected;
//   • objects younger than minAgeHours (default 24, minimum 1) are skipped: an upload writes the object before its row;
//   • immediately before each deletion the reference is checked again, so a row created meanwhile protects its object;
//   • every run is audited with counts; deletions list their keys in the audit detail (no file contents, no names).
import type { Hono } from 'hono';
import { z } from 'zod';
import type { Deps, Env } from './common';
import { audit, body, requireAuth } from './common';
import { ApiError } from '../http/errors';

type Row = Record<string, unknown>;
const DOC_KEY = /^[a-z0-9_]+\/doc_[A-Za-z0-9_-]+$/;
const Req = z.object({ dryRun: z.boolean().default(true), minAgeHours: z.number().int().min(1).max(24 * 365).default(24), confirm: z.literal('delete-orphans').optional(), limit: z.number().int().min(1).max(5000).default(1000) }).strict();
const keyOf = (ref: string) => ref.replace(/^(local|s3):\/\//, '');

export function registerStorageReconcile(app: Hono<Env>, deps: Deps) {
  app.post('/v1/admin/storage/orphans', async (c) => {
    const p = requireAuth(c);
    if (!p.memberships.some((m) => m.role === 'platform_admin')) throw new ApiError('forbidden', 'platform admin only');
    const req = await body(c, Req);
    if (!req.dryRun && req.confirm !== 'delete-orphans') throw new ApiError('bad_request', 'to delete, send dryRun: false with confirm: "delete-orphans" after reviewing a dry run');
    const now = deps.now().getTime();
    const objects = await deps.objects.list();
    // Reviewed privileged read (inventory): object keys of every document, all tenants, deleted ones included.
    const refs = new Set((await deps.db.sys((q) => q.query<Row>('SELECT storage_ref FROM documents'))).rows.map((r) => keyOf(String(r.storage_ref))));
    const unrecognised: string[] = []; const referenced: string[] = []; const tooRecent: string[] = []; const orphans: { key: string; lastModified: string; ageHours: number }[] = [];
    for (const o of objects) {
      if (!DOC_KEY.test(o.key)) { unrecognised.push(o.key); continue; }
      if (refs.has(o.key)) { referenced.push(o.key); continue; }
      const ageHours = Math.floor((now - o.lastModified.getTime()) / 3_600_000);
      if (ageHours < req.minAgeHours) { tooRecent.push(o.key); continue; }
      orphans.push({ key: o.key, lastModified: o.lastModified.toISOString(), ageHours });
    }
    orphans.sort((a, b) => a.key.localeCompare(b.key));
    const selected = orphans.slice(0, req.limit);
    const deleted: string[] = []; const kept: { key: string; reason: string }[] = [];
    if (!req.dryRun) {
      for (const o of selected) {
        // Re-check just before deleting: a document row created since the scan protects its object.
        const still = (await deps.db.sys((q) => q.query<Row>('SELECT 1 FROM documents WHERE storage_ref = ANY($1) LIMIT 1', [[`local://${o.key}`, `s3://${o.key}`]]))).rows[0];
        if (still) { kept.push({ key: o.key, reason: 'a document now refers to it' }); continue; }
        try { await deps.objects.delete(o.key); deleted.push(o.key); } catch (e) { kept.push({ key: o.key, reason: `delete failed: ${(e as Error).message}` }); }
      }
    }
    const summary = { scanned: objects.length, referenced: referenced.length, unrecognised: unrecognised.length, tooRecent: tooRecent.length, orphans: orphans.length };
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: req.dryRun ? 'storage.orphans.dry_run' : 'storage.orphans.deleted', category: 'config', targetType: 'object_storage', targetId: deps.objects.kind,
      detail: { ...summary, minAgeHours: req.minAgeHours, deleted: deleted.length, deletedKeys: deleted.slice(0, 200), kept: kept.length } }));
    return c.json({
      dryRun: req.dryRun, store: deps.objects.kind, minAgeHours: req.minAgeHours, ...summary,
      candidates: selected, truncated: orphans.length > selected.length, unrecognisedKeys: unrecognised.slice(0, 50), deleted, kept,
      note: req.dryRun
        ? 'Dry run: nothing was deleted. Review the candidates; referenced, recent and unrecognised objects are never deleted.'
        : `${deleted.length} orphaned object(s) deleted; ${kept.length} kept. Referenced, recent and unrecognised objects were not touched.`,
    });
  });
}
