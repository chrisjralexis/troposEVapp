// C.9.5 (A19), revised C.9.6 §15.5: safe reconciliation of orphaned objects in document storage.
//
// An orphan is a stored object that no document row refers to — for example a quarantined upload whose database insert
// failed and whose clean-up also failed (alert `documents.orphan`). Deletion is now a reviewed, two-person, one-time
// operation bound to the exact candidate set an administrator saw:
//   1. Dry run (POST /v1/admin/storage/orphans) — the default and the only way to discover candidates. It stores the
//      candidate set as a review (valid two hours) and deletes nothing. Excluded from candidates, always:
//        • keys not shaped like Tropos document keys (`<tenant>/doc_<id>`): "not recognised", never touched;
//        • keys referenced by ANY document row, including soft-deleted rows kept for audit;
//        • keys claimed by an upload in progress (storage_upload_intents) — an old claim with no document is reported
//          as an interrupted upload for a person to resolve, never deleted automatically;
//        • objects younger than minAgeHours (default 24): an upload writes the object before its row.
//   2. Approval by a DIFFERENT platform administrator, who may exclude keys. Only reviews discovered with an age
//      threshold of at least 24 hours can be approved, and only before they expire.
//   3. Execution once ({ confirm: "delete-orphans" }). Each key is re-validated under an advisory lock immediately
//      before deletion: still unreferenced, still unclaimed, and the object's last-modified time unchanged since the
//      review (a changed or re-written object is kept). After deletion the object is checked again. An error or an
//      unexpected answer from the store is recorded as ambiguous and never retried as a deletion.
// Every step is audited; per-key outcomes are stored with the review. Nothing runs on a schedule.
import type { Hono } from 'hono';
import { z } from 'zod';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, requireAuth } from './common';
import { ApiError, notFound } from '../http/errors';
import type { Principal } from '../auth/principal';

type Row = Record<string, unknown>;
const DOC_KEY = /^[a-z0-9_]+\/doc_[A-Za-z0-9_-]+$/;
const REVIEW_TTL_MS = 2 * 3_600_000;
const APPROVABLE_MIN_AGE = 24;
const Req = z.object({ dryRun: z.boolean().default(true), minAgeHours: z.number().int().min(1).max(24 * 365).default(24), confirm: z.string().optional(), limit: z.number().int().min(1).max(5000).default(1000) }).strict();
const keyOf = (ref: string) => ref.replace(/^(local|s3):\/\//, '');
const sec = (d: Date | string) => Math.floor(new Date(d).getTime() / 1000);
type Candidate = { key: string; lastModified: string; ageHours: number };
type Outcome = { key: string; outcome: 'deleted' | 'excluded' | 'kept' | 'already_absent' | 'ambiguous'; reason?: string };
const countBy = (xs: string[]) => xs.reduce<Record<string, number>>((a, x) => ({ ...a, [x]: (a[x] ?? 0) + 1 }), {});

const reviewDto = (r: Row, full: boolean, now: Date) => {
  const candidates = r.candidates as Candidate[];
  const expired = ['open', 'approved'].includes(r.status as string) && new Date(r.expires_at as string).getTime() <= now.getTime();
  const interrupted = r.status === 'executing' && now.getTime() - new Date(r.approved_at as string).getTime() > 3_600_000;
  return {
    id: r.id as string, store: r.store as string, minAgeHours: Number(r.min_age_hours), status: expired ? 'expired' : interrupted ? 'interrupted' : r.status as string,
    candidateCount: candidates.length, excludedKeys: r.excluded_keys as string[], summary: r.summary,
    createdBy: r.created_by as string, createdAt: iso(r.created_at), expiresAt: iso(r.expires_at), approvedBy: (r.approved_by as string | null) ?? null, approvedAt: iso(r.approved_at),
    executedBy: (r.executed_by as string | null) ?? null, executedAt: iso(r.executed_at), approvable: Number(r.min_age_hours) >= APPROVABLE_MIN_AGE,
    resultSummary: r.result ? countBy((r.result as Outcome[]).map((o) => o.outcome)) : null,
    ...(full ? { candidates, result: (r.result as Outcome[] | null) ?? null } : {}),
  };
};

export function registerStorageReconcile(app: Hono<Env>, deps: Deps) {
  const admin = (p: Principal) => { if (!p.memberships.some((m) => m.role === 'platform_admin')) throw new ApiError('forbidden', 'platform admin only'); };
  // Reviewed privileged access (inventory): platform-wide object references, upload claims and reviews, always after
  // the platform-admin check. Only object keys (tenant id prefix + document id) are returned, never contents or names.
  const load = async (id: string) => (await deps.db.sys((q) => q.query<Row>('SELECT * FROM storage_orphan_reviews WHERE id=$1', [id]))).rows[0];

  app.post('/v1/admin/storage/orphans', async (c) => {
    const p = requireAuth(c);
    admin(p);
    const req = await body(c, Req);
    if (!req.dryRun) throw new ApiError('bad_request', 'deletion is not done in one step: review this dry run, have a second platform administrator approve it (POST /v1/admin/storage/orphan-reviews/{id}/approve), then execute it');
    const now = deps.now();
    const objects = await deps.objects.list();
    const { refs, claims } = await deps.db.sys(async (q) => ({
      refs: new Set((await q.query<Row>('SELECT storage_ref FROM documents')).rows.map((r) => keyOf(String(r.storage_ref)))),
      claims: new Map((await q.query<Row>('SELECT object_key, created_at FROM storage_upload_intents')).rows.map((r) => [r.object_key as string, new Date(r.created_at as string)])),
    }));
    const unrecognised: string[] = []; const referenced: string[] = []; const tooRecent: string[] = []; const inProgress: string[] = []; const interrupted: string[] = [];
    const orphans: Candidate[] = [];
    for (const o of objects) {
      if (!DOC_KEY.test(o.key)) { unrecognised.push(o.key); continue; }
      if (refs.has(o.key)) { referenced.push(o.key); continue; }
      const claim = claims.get(o.key);
      if (claim) { (Date.now() - claim.getTime() > 3_600_000 ? interrupted : inProgress).push(o.key); continue; }
      const ageHours = Math.floor((now.getTime() - o.lastModified.getTime()) / 3_600_000);
      if (ageHours < req.minAgeHours) { tooRecent.push(o.key); continue; }
      orphans.push({ key: o.key, lastModified: o.lastModified.toISOString(), ageHours });
    }
    orphans.sort((a, b) => a.key.localeCompare(b.key));
    const selected = orphans.slice(0, req.limit);
    const summary = { scanned: objects.length, referenced: referenced.length, unrecognised: unrecognised.length, tooRecent: tooRecent.length, uploadInProgress: inProgress.length, interruptedUploads: interrupted.length, orphans: orphans.length, truncated: orphans.length > selected.length };
    const id = newId('sor');
    const expiresAt = new Date(now.getTime() + REVIEW_TTL_MS).toISOString();
    await deps.db.sys(async (q) => {
      await q.query(`INSERT INTO storage_orphan_reviews (id, store, min_age_hours, status, candidates, summary, created_by, created_at, expires_at) VALUES ($1,$2,$3,'open',$4,$5,$6,$7,$8)`,
        [id, deps.objects.kind, req.minAgeHours, JSON.stringify(selected), JSON.stringify(summary), p.userId, now.toISOString(), expiresAt]);
      await audit(q, c, { tenantId: null, action: 'storage.orphans.dry_run', category: 'config', targetType: 'object_storage', targetId: deps.objects.kind, detail: { reviewId: id, ...summary, minAgeHours: req.minAgeHours } });
    });
    return c.json({
      dryRun: true, reviewId: id, store: deps.objects.kind, minAgeHours: req.minAgeHours, ...summary, expiresAt, approvable: req.minAgeHours >= APPROVABLE_MIN_AGE,
      candidates: selected, unrecognisedKeys: unrecognised.slice(0, 50), interruptedUploadKeys: interrupted.slice(0, 50),
      note: 'Dry run: nothing was deleted. The candidate set is saved as a review for two hours; a second platform administrator approves it before it can be executed. Referenced, recent, claimed and unrecognised objects are never candidates.',
    });
  });

  app.get('/v1/admin/storage/orphan-reviews', async (c) => {
    admin(requireAuth(c));
    const rows = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM storage_orphan_reviews ORDER BY created_at DESC LIMIT 20'))).rows;
    return c.json({ data: rows.map((r) => reviewDto(r, false, deps.now())) });
  });

  app.get('/v1/admin/storage/orphan-reviews/:id', async (c) => {
    admin(requireAuth(c));
    const r = await load(c.req.param('id'));
    if (!r) throw notFound('orphan review');
    return c.json(reviewDto(r, true, deps.now()));
  });

  const Approve = z.object({ excludeKeys: z.array(z.string().max(300)).max(5000).default([]) }).strict();
  app.post('/v1/admin/storage/orphan-reviews/:id/approve', async (c) => {
    const p = requireAuth(c);
    admin(p);
    const req = await body(c, Approve);
    const out = await deps.db.sys(async (q) => {
      const r = (await q.query<Row>('SELECT * FROM storage_orphan_reviews WHERE id=$1 FOR UPDATE', [c.req.param('id')])).rows[0];
      if (!r) throw notFound('orphan review');
      if (r.status !== 'open') throw new ApiError('conflict', `this review is ${r.status}`);
      if (new Date(r.expires_at as string).getTime() <= deps.now().getTime()) throw new ApiError('conflict', 'this review has expired; run a new dry run');
      if (r.created_by === p.userId) throw new ApiError('forbidden', 'a second platform administrator approves a reviewed candidate set');
      if (Number(r.min_age_hours) < APPROVABLE_MIN_AGE) throw new ApiError('unprocessable', `only a dry run with minAgeHours of at least ${APPROVABLE_MIN_AGE} can be approved`);
      const keys = new Set((r.candidates as Candidate[]).map((x) => x.key));
      const unknown = req.excludeKeys.filter((k) => !keys.has(k));
      if (unknown.length) throw new ApiError('unprocessable', `excluded keys must be candidates of this review: ${unknown.slice(0, 5).join(', ')}`);
      await q.query(`UPDATE storage_orphan_reviews SET status='approved', approved_by=$2, approved_at=$3, excluded_keys=$4 WHERE id=$1`, [r.id, p.userId, deps.now().toISOString(), JSON.stringify(req.excludeKeys)]);
      await audit(q, c, { tenantId: null, action: 'storage.orphans.approved', category: 'config', targetType: 'object_storage', targetId: r.id as string, detail: { candidates: keys.size, excluded: req.excludeKeys.length } });
      return (await q.query<Row>('SELECT * FROM storage_orphan_reviews WHERE id=$1', [r.id])).rows[0]!;
    });
    return c.json(reviewDto(out, false, deps.now()));
  });

  app.post('/v1/admin/storage/orphan-reviews/:id/cancel', async (c) => {
    const p = requireAuth(c);
    admin(p);
    const out = await deps.db.sys(async (q) => {
      const r = (await q.query<Row>('SELECT * FROM storage_orphan_reviews WHERE id=$1 FOR UPDATE', [c.req.param('id')])).rows[0];
      if (!r) throw notFound('orphan review');
      if (!['open', 'approved'].includes(r.status as string)) throw new ApiError('conflict', `this review is ${r.status}`);
      await q.query(`UPDATE storage_orphan_reviews SET status='cancelled' WHERE id=$1`, [r.id]);
      await audit(q, c, { tenantId: null, action: 'storage.orphans.cancelled', category: 'config', targetType: 'object_storage', targetId: r.id as string, detail: {} });
      return (await q.query<Row>('SELECT * FROM storage_orphan_reviews WHERE id=$1', [r.id])).rows[0]!;
    });
    return c.json(reviewDto(out, false, deps.now()));
  });

  const Execute = z.object({ confirm: z.literal('delete-orphans') }).strict();
  app.post('/v1/admin/storage/orphan-reviews/:id/execute', async (c) => {
    const p = requireAuth(c);
    admin(p);
    const ok = Execute.safeParse(await c.req.json().catch(() => null));
    if (!ok.success) throw new ApiError('bad_request', 'send { "confirm": "delete-orphans" } to execute an approved review');
    // Claim the review exactly once: approved → executing, under a row lock. A concurrent or repeated request gets 409.
    const r = await deps.db.sys(async (q) => {
      const r = (await q.query<Row>('SELECT * FROM storage_orphan_reviews WHERE id=$1 FOR UPDATE', [c.req.param('id')])).rows[0];
      if (!r) throw notFound('orphan review');
      if (r.status !== 'approved') throw new ApiError('conflict', r.status === 'open' ? 'this review has not been approved by a second platform administrator' : `this review is ${r.status}; a review runs once`);
      if (new Date(r.expires_at as string).getTime() <= deps.now().getTime()) throw new ApiError('conflict', 'this review has expired; run a new dry run');
      if (r.store !== deps.objects.kind) throw new ApiError('conflict', 'this review was made against a different object store');
      await q.query(`UPDATE storage_orphan_reviews SET status='executing', executed_by=$2 WHERE id=$1`, [r.id, p.userId]);
      return r;
    });
    const excluded = new Set(r.excluded_keys as string[]);
    const results: Outcome[] = [];
    for (const cand of r.candidates as Candidate[]) {
      if (excluded.has(cand.key)) { results.push({ key: cand.key, outcome: 'excluded' }); continue; }
      try {
        results.push(await deps.db.sys(async (q): Promise<Outcome> => {
          // Serialise with any other reconciliation of the same key (advisory lock released at commit).
          await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`storage-orphan:${cand.key}`]);
          if ((await q.query<Row>('SELECT 1 FROM documents WHERE storage_ref = ANY($1) LIMIT 1', [[`local://${cand.key}`, `s3://${cand.key}`]])).rows[0]) return { key: cand.key, outcome: 'kept', reason: 'a document now refers to it' };
          if ((await q.query<Row>('SELECT 1 FROM storage_upload_intents WHERE object_key=$1', [cand.key])).rows[0]) return { key: cand.key, outcome: 'kept', reason: 'an upload has claimed this key' };
          let head: { lastModified: Date } | null;
          try { head = await deps.objects.head(cand.key); } catch (e) { return { key: cand.key, outcome: 'ambiguous', reason: `store did not confirm the object: ${(e as Error).message}` }; }
          if (!head) return { key: cand.key, outcome: 'already_absent' };
          if (sec(head.lastModified) !== sec(cand.lastModified)) return { key: cand.key, outcome: 'kept', reason: 'the object changed after the review' };
          try { await deps.objects.delete(cand.key); } catch (e) { return { key: cand.key, outcome: 'ambiguous', reason: `delete failed: ${(e as Error).message}` }; }
          try { if (await deps.objects.head(cand.key)) return { key: cand.key, outcome: 'ambiguous', reason: 'the object is still present after deletion' }; }
          catch (e) { return { key: cand.key, outcome: 'ambiguous', reason: `deletion not confirmed: ${(e as Error).message}` }; }
          return { key: cand.key, outcome: 'deleted' };
        }));
      } catch (e) { results.push({ key: cand.key, outcome: 'ambiguous', reason: `re-validation failed: ${(e as Error).message}` }); }
    }
    const counts = countBy(results.map((o) => o.outcome));
    const done = await deps.db.sys(async (q) => {
      await q.query(`UPDATE storage_orphan_reviews SET status='executed', executed_at=$2, result=$3 WHERE id=$1`, [r.id, deps.now().toISOString(), JSON.stringify(results)]);
      await audit(q, c, { tenantId: null, action: 'storage.orphans.deleted', category: 'config', targetType: 'object_storage', targetId: r.id as string,
        detail: { ...counts, deletedKeys: results.filter((o) => o.outcome === 'deleted').map((o) => o.key).slice(0, 200), ambiguousKeys: results.filter((o) => o.outcome === 'ambiguous').map((o) => o.key).slice(0, 50) } });
      return (await q.query<Row>('SELECT * FROM storage_orphan_reviews WHERE id=$1', [r.id])).rows[0]!;
    });
    return c.json({ ...reviewDto(done, true, deps.now()),
      note: `${counts.deleted ?? 0} deleted, ${counts.kept ?? 0} kept after re-validation, ${counts.excluded ?? 0} excluded, ${counts.already_absent ?? 0} already absent, ${counts.ambiguous ?? 0} ambiguous (not retried; check the store).` });
  });
}
