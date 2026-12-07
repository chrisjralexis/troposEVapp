// Tropos Transition onboarding (Phase C.5.2, ONB-01): platform administrators configure jurisdictions, agencies,
// electricity systems and institutional roles through the API instead of developer SQL.
//
// Security boundaries
//  - Platform administrators only (REAP staff, MFA-gated sessions in OIDC deployments). Commercial organisation
//    administrators and Transition members themselves are refused: nobody can create a jurisdiction or grant an
//    institutional role from a customer account.
//  - No self-escalation: an administrator cannot grant or revoke a Transition role for their own account.
//  - Routes live under /v1/transition, so the transition_mrv capability gates them: where Transition is off,
//    onboarding is off too.
//
// Integrity rules (also enforced by triggers in 0044, so the privileged write path cannot bypass them)
//  - Creation is keyed by natural identifiers (code, agency id, system id): an identical repeat is "unchanged"
//    (safe retry); a conflicting one is 409. Every write accepts dryRun and returns the same validation result
//    without writing.
//  - The demonstration/real status of a jurisdiction is chosen explicitly and fixed once it holds datasets.
//  - A system's boundary is fixed once data refers to it (a new boundary is a new system); unused systems may be removed.
//  - In real jurisdictions one person holds at most one of contributor, reviewer and publisher.
//  - Nothing here writes datasets, approvals or publications; no institutional agreement or approval is implied.
import type { Hono } from 'hono';
import { z } from 'zod';
import { territoryByIso2 } from '@tropos/shared';
import { ApiError, notFound } from '../http/errors';
import type { Queryable } from '../db/db';
import { audit, body, requireAuth, type Deps, type Env } from './common';

type Row = Record<string, unknown>;
const CODE = z.string().regex(/^[A-Z]{2}$/);
const ROLE = z.enum(['viewer', 'contributor', 'reviewer', 'publisher']);
const WORKFLOW_ROLES = new Set(['contributor', 'reviewer', 'publisher']);
const AGENCY_KINDS = ['ministry', 'utility', 'regulator', 'statistics', 'developer', 'regional'] as const;

function requirePlatformAdmin(c: Parameters<typeof requireAuth>[0]) {
  const p = requireAuth(c);
  if (!p.memberships.some((m) => m.role === 'platform_admin')) throw new ApiError('forbidden', 'Transition onboarding is for platform administrators only');
  return p;
}

/** Result of every write: what it would do or did, and why not when refused. */
type Outcome = { dryRun: boolean; action: 'created' | 'updated' | 'unchanged' | 'removed' | 'granted' | 'revoked'; [k: string]: unknown };

/** Map a database rule (0044 triggers, foreign keys, unique keys) to a clear API refusal. */
function dbRefusal(e: unknown): never {
  if (e instanceof ApiError) throw e; // the route's own refusals pass through unchanged
  const m = (e as Error).message ?? '';
  const code = (e as { code?: string }).code;
  if (code === '23514' || /separation of duties|cannot change|never changes/.test(m)) throw new ApiError('conflict', m.replace(/^error: /, ''));
  if (code === '23503' || /foreign key/.test(m)) throw new ApiError('conflict', 'still referenced by other records; nothing was changed');
  if (code === '23505' || /duplicate key/.test(m)) throw new ApiError('conflict', 'already exists');
  throw e;
}

export function registerTransitionAdmin(app: Hono<Env>, deps: Deps) {
  /** Run a write in one transaction; on dryRun, validate inside the same transaction and roll it back. */
  const write = async <T extends Outcome>(dryRun: boolean, fn: (q: Queryable) => Promise<T>): Promise<T> => {
    const ROLLBACK = Symbol('dry-run');
    let out: T | null = null;
    try {
      await deps.db.sys(async (q) => { out = await fn(q); if (dryRun) throw ROLLBACK; });
    } catch (e) {
      if (e !== ROLLBACK) dbRefusal(e);
    }
    return { ...(out as unknown as T), dryRun };
  };
  const jurisdictionOf = async (q: Queryable, code: string) => (await q.query<Row>('SELECT * FROM transition_jurisdictions WHERE code=$1', [code])).rows[0];

  // ── read: configuration summary with what is in use (what can and cannot change) ──
  app.get('/v1/transition/admin/jurisdictions', async (c) => {
    requirePlatformAdmin(c);
    const rows = await deps.db.sys(async (q) => (await q.query<Row>(`
      SELECT j.code, j.name, j.region, j.demonstration, j.regional_opt_in, j.retention_years, j.created_at,
        (SELECT count(*)::int FROM transition_agencies a WHERE a.jurisdiction=j.code) AS agencies,
        (SELECT count(*)::int FROM transition_systems s WHERE s.jurisdiction=j.code) AS systems,
        (SELECT count(DISTINCT m.user_id)::int FROM transition_members m WHERE m.jurisdiction=j.code) AS people,
        (SELECT count(*)::int FROM transition_datasets d WHERE d.jurisdiction=j.code) AS datasets,
        (SELECT count(*)::int FROM transition_datasets d WHERE d.jurisdiction=j.code AND d.state IN ('published','superseded')) AS published
      FROM transition_jurisdictions j ORDER BY j.code`)).rows);
    return c.json({ data: rows.map((r) => ({ code: r.code, name: r.name, region: r.region, demonstration: r.demonstration, regionalOptIn: r.regional_opt_in, retentionYears: r.retention_years,
      createdAt: r.created_at ?? null, counts: { agencies: r.agencies, systems: r.systems, people: r.people, datasets: r.datasets, published: r.published },
      locked: { demonstration: Number(r.datasets) > 0 } })) });
  });

  app.get('/v1/transition/admin/jurisdictions/:code', async (c) => {
    requirePlatformAdmin(c);
    const code = CODE.parse(c.req.param('code'));
    const r = await deps.db.sys(async (q) => {
      const j = await jurisdictionOf(q, code);
      if (!j) throw notFound('jurisdiction');
      return {
        j,
        agencies: (await q.query<Row>('SELECT id, name, kind FROM transition_agencies WHERE jurisdiction=$1 ORDER BY id', [code])).rows,
        systems: (await q.query<Row>(`SELECT s.id, s.name, s.boundary_note, EXISTS (SELECT 1 FROM transition_observations o WHERE o.system_id=s.id) AS in_use FROM transition_systems s WHERE s.jurisdiction=$1 ORDER BY s.id`, [code])).rows,
        members: (await q.query<Row>(`SELECT m.user_id, u.email, u.display_name, m.agency_id, m.role, m.granted_by FROM transition_members m JOIN users u ON u.id=m.user_id WHERE m.jurisdiction=$1 ORDER BY u.email, m.role`, [code])).rows,
      };
    });
    // Readiness: what the software can check. Institutional requirements (mandate, agreements, approvals) are not here.
    const roles = new Set(r.members.map((m) => m.role as string));
    const checks = [
      { item: 'At least one participating agency', ok: r.agencies.length > 0 },
      { item: 'At least one electricity system with a boundary note', ok: r.systems.length > 0 },
      { item: 'A contributor, a reviewer and a publisher', ok: ['contributor', 'reviewer', 'publisher'].every((x) => roles.has(x)) },
      { item: 'Reviewer and publisher are different people', ok: (() => { const rv = new Set(r.members.filter((m) => m.role === 'reviewer').map((m) => m.user_id)); return r.members.some((m) => m.role === 'publisher' && !rv.has(m.user_id)); })() },
    ];
    return c.json({ code, name: r.j.name, region: r.j.region, demonstration: r.j.demonstration, regionalOptIn: r.j.regional_opt_in, retentionYears: r.j.retention_years, hostingNote: r.j.hosting_note ?? null,
      agencies: r.agencies, systems: r.systems.map((s) => ({ id: s.id, name: s.name, boundaryNote: s.boundary_note, inUse: s.in_use })),
      members: r.members.map((m) => ({ userId: m.user_id, email: m.email, displayName: m.display_name, agencyId: m.agency_id, role: m.role, grantedBy: m.granted_by ?? null })),
      readiness: { softwareChecks: checks, ready: checks.every((x) => x.ok),
        note: 'Software configuration only. A mandate, data agreements, methodology approval and confirmed reporting boundaries are institutional requirements outside Tropos (docs/qa/c4-jurisdiction-onboarding-checklist.md).' } });
  });

  // ── jurisdictions ──
  const JurIn = z.object({ code: CODE, name: z.string().trim().min(2).max(120), region: z.string().trim().min(2).max(40).default('CARICOM'),
    /** Must be stated: a real jurisdiction never holds synthetic data, a demonstration one only synthetic data. */
    demonstration: z.boolean(), retentionYears: z.number().int().min(1).max(100).default(10), hostingNote: z.string().max(500).optional(), dryRun: z.boolean().default(false) });
  app.post('/v1/transition/admin/jurisdictions', async (c) => {
    const p = requirePlatformAdmin(c);
    const req = await body(c, JurIn);
    // Real jurisdictions must be in the territory registry (ISO code and name); fictional demonstration codes are not.
    if (!req.demonstration && !territoryByIso2(req.code)) throw new ApiError('unprocessable', `${req.code} is not in the territory registry; real jurisdictions are added to the registry first`);
    const out = await write(req.dryRun, async (q) => {
      const cur = await jurisdictionOf(q, req.code);
      if (cur) {
        const same = cur.name === req.name && cur.region === req.region && cur.demonstration === req.demonstration;
        if (!same) throw new ApiError('conflict', `jurisdiction ${req.code} already exists with a different configuration; use the update route`);
        return { action: 'unchanged' as const, code: req.code, dryRun: req.dryRun };
      }
      await q.query(`INSERT INTO transition_jurisdictions (code,name,region,demonstration,retention_years,hosting_note,created_at,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [req.code, req.name, req.region, req.demonstration, req.retentionYears, req.hostingNote ?? null, deps.now().toISOString(), p.userId]);
      await audit(q, c, { tenantId: null, action: 'transition.admin.jurisdiction.created', category: 'config', targetType: 'jurisdiction', targetId: req.code, detail: { demonstration: req.demonstration, dryRun: req.dryRun } });
      return { action: 'created' as const, code: req.code, dryRun: req.dryRun };
    });
    return c.json(out, out.action === 'created' && !out.dryRun ? 201 : 200);
  });

  const JurUpd = z.object({ name: z.string().trim().min(2).max(120).optional(), retentionYears: z.number().int().min(1).max(100).optional(), hostingNote: z.string().max(500).nullable().optional(),
    demonstration: z.boolean().optional(), dryRun: z.boolean().default(false) });
  app.post('/v1/transition/admin/jurisdictions/:code/update', async (c) => {
    requirePlatformAdmin(c);
    const code = CODE.parse(c.req.param('code'));
    const req = await body(c, JurUpd);
    const out = await write(req.dryRun, async (q) => {
      const cur = await jurisdictionOf(q, code);
      if (!cur) throw notFound('jurisdiction');
      await q.query(`UPDATE transition_jurisdictions SET name=coalesce($2,name), retention_years=coalesce($3,retention_years), hosting_note=CASE WHEN $4::boolean THEN $5 ELSE hosting_note END,
        demonstration=coalesce($6,demonstration) WHERE code=$1`, [code, req.name ?? null, req.retentionYears ?? null, req.hostingNote !== undefined, req.hostingNote ?? null, req.demonstration ?? null]);
      await audit(q, c, { tenantId: null, action: 'transition.admin.jurisdiction.updated', category: 'config', targetType: 'jurisdiction', targetId: code, detail: { ...req } });
      return { action: 'updated' as const, code, dryRun: req.dryRun };
    });
    return c.json(out);
  });

  // ── agencies ──
  const AgencyIn = z.object({ id: z.string().regex(/^tag_[a-z0-9_]{2,60}$/), name: z.string().trim().min(2).max(160), kind: z.enum(AGENCY_KINDS), dryRun: z.boolean().default(false) });
  app.post('/v1/transition/admin/jurisdictions/:code/agencies', async (c) => {
    requirePlatformAdmin(c);
    const code = CODE.parse(c.req.param('code'));
    const req = await body(c, AgencyIn);
    if (req.kind === 'regional') throw new ApiError('unprocessable', 'a regional institution belongs to no jurisdiction; use the regional agency route');
    const out = await write(req.dryRun, async (q) => {
      if (!(await jurisdictionOf(q, code))) throw notFound('jurisdiction');
      const cur = (await q.query<Row>('SELECT * FROM transition_agencies WHERE id=$1', [req.id])).rows[0];
      if (cur) {
        if (cur.jurisdiction !== code || cur.name !== req.name || cur.kind !== req.kind) throw new ApiError('conflict', `agency ${req.id} already exists with a different configuration`);
        return { action: 'unchanged' as const, id: req.id, dryRun: req.dryRun };
      }
      await q.query('INSERT INTO transition_agencies (id,jurisdiction,name,kind,created_at,created_by) VALUES ($1,$2,$3,$4,$5,$6)', [req.id, code, req.name, req.kind, deps.now().toISOString(), requireAuth(c).userId]);
      await audit(q, c, { tenantId: null, action: 'transition.admin.agency.created', category: 'config', targetType: 'transition_agency', targetId: req.id, detail: { jurisdiction: code, kind: req.kind } });
      return { action: 'created' as const, id: req.id, dryRun: req.dryRun };
    });
    return c.json(out, out.action === 'created' && !out.dryRun ? 201 : 200);
  });

  // ── electricity systems (reporting boundaries) ──
  const SystemIn = z.object({ id: z.string().regex(/^[A-Z]{2}-[A-Z0-9_]{2,30}$/), name: z.string().trim().min(2).max(120),
    /** What the boundary covers, as confirmed by the utility or regulator. Fixed once data refers to the system. */
    boundaryNote: z.string().trim().min(10).max(500), dryRun: z.boolean().default(false) });
  app.post('/v1/transition/admin/jurisdictions/:code/systems', async (c) => {
    requirePlatformAdmin(c);
    const code = CODE.parse(c.req.param('code'));
    const req = await body(c, SystemIn);
    if (!req.id.startsWith(`${code}-`)) throw new ApiError('unprocessable', `a ${code} system id starts with "${code}-"`);
    const out = await write(req.dryRun, async (q) => {
      if (!(await jurisdictionOf(q, code))) throw notFound('jurisdiction');
      const cur = (await q.query<Row>('SELECT * FROM transition_systems WHERE id=$1', [req.id])).rows[0];
      if (cur) {
        if (cur.name !== req.name || cur.boundary_note !== req.boundaryNote) throw new ApiError('conflict', `system ${req.id} already exists with a different configuration; use the update route`);
        return { action: 'unchanged' as const, id: req.id, dryRun: req.dryRun };
      }
      await q.query('INSERT INTO transition_systems (id,jurisdiction,name,boundary_note,created_at,created_by) VALUES ($1,$2,$3,$4,$5,$6)', [req.id, code, req.name, req.boundaryNote, deps.now().toISOString(), requireAuth(c).userId]);
      await audit(q, c, { tenantId: null, action: 'transition.admin.system.created', category: 'config', targetType: 'transition_system', targetId: req.id, detail: { jurisdiction: code } });
      // A new system changes what "national" means for future periods: indicators over all systems now need it too.
      return { action: 'created' as const, id: req.id, dryRun: req.dryRun,
        note: 'National indicators for new periods now require data for this system as well; published releases keep the systems they were computed with.' };
    });
    return c.json(out, out.action === 'created' && !out.dryRun ? 201 : 200);
  });

  const SystemUpd = z.object({ name: z.string().trim().min(2).max(120).optional(), boundaryNote: z.string().trim().min(10).max(500).optional(), dryRun: z.boolean().default(false) });
  app.post('/v1/transition/admin/systems/:id/update', async (c) => {
    requirePlatformAdmin(c);
    const id = c.req.param('id');
    const req = await body(c, SystemUpd);
    const out = await write(req.dryRun, async (q) => {
      if (!(await q.query<Row>('SELECT 1 FROM transition_systems WHERE id=$1', [id])).rows[0]) throw notFound('system');
      await q.query('UPDATE transition_systems SET name=coalesce($2,name), boundary_note=coalesce($3,boundary_note) WHERE id=$1', [id, req.name ?? null, req.boundaryNote ?? null]);
      await audit(q, c, { tenantId: null, action: 'transition.admin.system.updated', category: 'config', targetType: 'transition_system', targetId: id, detail: { ...req } });
      return { action: 'updated' as const, id, dryRun: req.dryRun };
    });
    return c.json(out);
  });

  app.post('/v1/transition/admin/systems/:id/remove', async (c) => {
    requirePlatformAdmin(c);
    const id = c.req.param('id');
    const dryRun = c.req.query('dryRun') === '1';
    const out = await write(dryRun, async (q) => {
      if (!(await q.query<Row>('SELECT 1 FROM transition_systems WHERE id=$1', [id])).rows[0]) throw notFound('system');
      if ((await q.query<Row>('SELECT 1 FROM transition_observations WHERE system_id=$1 LIMIT 1', [id])).rows[0])
        throw new ApiError('conflict', 'data has been submitted for this system; it stays part of the record and cannot be removed');
      await q.query('DELETE FROM transition_systems WHERE id=$1', [id]);
      await audit(q, c, { tenantId: null, action: 'transition.admin.system.removed', category: 'config', targetType: 'transition_system', targetId: id });
      return { action: 'removed' as const, id, dryRun };
    });
    return c.json(out);
  });

  // ── people and roles ──
  const MemberIn = z.object({ email: z.string().email().max(200), agencyId: z.string().max(80), role: ROLE, dryRun: z.boolean().default(false) });
  app.post('/v1/transition/admin/jurisdictions/:code/members', async (c) => {
    const p = requirePlatformAdmin(c);
    const code = CODE.parse(c.req.param('code'));
    const req = await body(c, MemberIn);
    const out = await write(req.dryRun, async (q) => {
      const j = await jurisdictionOf(q, code);
      if (!j) throw notFound('jurisdiction');
      // An existing Tropos account is required: there is no institutional invitation flow yet (remaining work), and
      // this route never creates accounts.
      const u = (await q.query<Row>('SELECT id, disabled_at FROM users WHERE lower(email)=lower($1)', [req.email])).rows[0];
      if (!u) throw new ApiError('unprocessable', 'no Tropos account with this e-mail; the person needs an account before a Transition role can be granted');
      if (u.disabled_at) throw new ApiError('unprocessable', 'this account is deactivated');
      if (u.id === p.userId) throw new ApiError('forbidden', 'you cannot grant yourself a Transition role');
      // Platform staff hold platform roles only; an institutional role is for the institution's own people.
      if ((await q.query<Row>(`SELECT 1 FROM memberships WHERE user_id=$1 AND role='platform_admin'`, [u.id])).rows[0])
        throw new ApiError('forbidden', 'platform administrators cannot hold institutional Transition roles');
      const a = (await q.query<Row>('SELECT jurisdiction, kind FROM transition_agencies WHERE id=$1', [req.agencyId])).rows[0];
      if (!a || a.jurisdiction !== code) throw new ApiError('unprocessable', `agency ${req.agencyId} is not a participating agency of ${code}`);
      if ((await q.query<Row>('SELECT 1 FROM transition_members WHERE user_id=$1 AND jurisdiction=$2 AND role=$3', [u.id, code, req.role])).rows[0])
        return { action: 'unchanged' as const, userId: u.id, role: req.role, dryRun: req.dryRun };
      if (!j.demonstration && WORKFLOW_ROLES.has(req.role)) {
        const other = (await q.query<Row>(`SELECT role FROM transition_members WHERE user_id=$1 AND jurisdiction=$2 AND role <> 'viewer' AND role <> $3`, [u.id, code, req.role])).rows[0];
        if (other) throw new ApiError('conflict', `separation of duties: this person is already a ${other.role} in ${code}`);
      }
      await q.query('INSERT INTO transition_members (user_id,jurisdiction,agency_id,role,granted_by) VALUES ($1,$2,$3,$4,$5)', [u.id, code, req.agencyId, req.role, p.userId]);
      await audit(q, c, { tenantId: null, action: 'transition.admin.role.granted', category: 'auth', targetType: 'user', targetId: u.id as string, detail: { jurisdiction: code, agencyId: req.agencyId, role: req.role } });
      return { action: 'granted' as const, userId: u.id, role: req.role, dryRun: req.dryRun };
    });
    return c.json(out, out.action === 'granted' && !out.dryRun ? 201 : 200);
  });

  const RevokeIn = z.object({ userId: z.string().max(80), role: ROLE, dryRun: z.boolean().default(false) });
  app.post('/v1/transition/admin/jurisdictions/:code/members/revoke', async (c) => {
    const p = requirePlatformAdmin(c);
    const code = CODE.parse(c.req.param('code'));
    const req = await body(c, RevokeIn);
    if (req.userId === p.userId) throw new ApiError('forbidden', 'you cannot change your own Transition roles');
    const out = await write(req.dryRun, async (q) => {
      const r = await q.query<Row>('DELETE FROM transition_members WHERE user_id=$1 AND jurisdiction=$2 AND role=$3 RETURNING agency_id', [req.userId, code, req.role]);
      if (!r.rows[0]) throw notFound('role assignment');
      // Revocation removes future access only: submissions and decisions keep their recorded actor.
      await audit(q, c, { tenantId: null, action: 'transition.admin.role.revoked', category: 'auth', targetType: 'user', targetId: req.userId, detail: { jurisdiction: code, role: req.role } });
      return { action: 'revoked' as const, userId: req.userId, role: req.role, dryRun: req.dryRun };
    });
    return c.json(out);
  });

  // ── regional analysts (cross-country, published and opted-in data only) ──
  const RegionalIn = z.object({ email: z.string().email().max(200), agencyId: z.string().regex(/^tag_[a-z0-9_]{2,60}$/), agencyName: z.string().trim().min(2).max(160).optional(), dryRun: z.boolean().default(false) });
  app.post('/v1/transition/admin/regional-analysts', async (c) => {
    const p = requirePlatformAdmin(c);
    const req = await body(c, RegionalIn);
    const out = await write(req.dryRun, async (q) => {
      const u = (await q.query<Row>('SELECT id FROM users WHERE lower(email)=lower($1) AND disabled_at IS NULL', [req.email])).rows[0];
      if (!u) throw new ApiError('unprocessable', 'no active Tropos account with this e-mail');
      if (u.id === p.userId) throw new ApiError('forbidden', 'you cannot grant yourself regional access');
      let a = (await q.query<Row>('SELECT jurisdiction, kind FROM transition_agencies WHERE id=$1', [req.agencyId])).rows[0];
      if (a && (a.kind !== 'regional' || a.jurisdiction != null)) throw new ApiError('unprocessable', `${req.agencyId} is a national agency, not a regional institution`);
      if (!a) {
        if (!req.agencyName) throw new ApiError('unprocessable', 'agencyName is required to register a new regional institution');
        await q.query(`INSERT INTO transition_agencies (id,jurisdiction,name,kind,created_at,created_by) VALUES ($1,NULL,$2,'regional',$3,$4)`, [req.agencyId, req.agencyName, deps.now().toISOString(), p.userId]);
      }
      const cur = (await q.query<Row>('SELECT agency_id FROM transition_regional_members WHERE user_id=$1', [u.id])).rows[0];
      if (cur?.agency_id === req.agencyId) return { action: 'unchanged' as const, userId: u.id, dryRun: req.dryRun };
      if (cur) throw new ApiError('conflict', 'this person is already a regional analyst for another institution; revoke that first');
      await q.query('INSERT INTO transition_regional_members (user_id, agency_id) VALUES ($1,$2)', [u.id, req.agencyId]);
      await audit(q, c, { tenantId: null, action: 'transition.admin.regional.granted', category: 'auth', targetType: 'user', targetId: u.id as string, detail: { agencyId: req.agencyId } });
      return { action: 'granted' as const, userId: u.id, dryRun: req.dryRun };
    });
    return c.json(out, out.action === 'granted' && !out.dryRun ? 201 : 200);
  });

  app.post('/v1/transition/admin/regional-analysts/revoke', async (c) => {
    const p = requirePlatformAdmin(c);
    const req = await body(c, z.object({ userId: z.string().max(80), dryRun: z.boolean().default(false) }));
    if (req.userId === p.userId) throw new ApiError('forbidden', 'you cannot change your own regional access');
    const out = await write(req.dryRun, async (q) => {
      if (!(await q.query<Row>('DELETE FROM transition_regional_members WHERE user_id=$1 RETURNING 1', [req.userId])).rows[0]) throw notFound('regional analyst');
      await audit(q, c, { tenantId: null, action: 'transition.admin.regional.revoked', category: 'auth', targetType: 'user', targetId: req.userId });
      return { action: 'revoked' as const, userId: req.userId, dryRun: req.dryRun };
    });
    return c.json(out);
  });
}
