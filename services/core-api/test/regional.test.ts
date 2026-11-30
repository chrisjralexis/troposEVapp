import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

// Fictional values for a test territory; real territories are entered by REAP from cited sources.
const XX = { code: 'XT', name: 'Test Territory (fictional)', currency: 'XCD', timezone: 'America/St_Lucia', utcOffsetHours: -4, vatRateBps: 1250, reason: 'Integration test of territory onboarding' };

describe('versioned territory configuration', () => {
  it('lists territories with configuration version and source', async () => {
    const r = await h.req('GET', '/v1/territories');
    const gd = r.json.data.find((t: any) => t.code === 'GD');
    expect(gd).toMatchObject({ currency: 'XCD', status: 'active', utcOffsetHours: -4, configVersion: 1 });
    expect(gd.sourceNote).toMatch(/verification/);
  });
  it('platform admins create planned territories; others cannot', async () => {
    expect((await h.req('POST', '/v1/platform/territories', { as: U.energyMgr, body: XX })).status).toBe(403);
    expect((await h.req('POST', '/v1/platform/territories', { as: U.admin, body: { ...XX, currency: 'EUR' } })).status).toBe(422);
    expect((await h.req('POST', '/v1/platform/territories', { as: U.admin, body: { ...XX, timezone: 'Mars/Olympus' } })).status).toBe(422);
    expect((await h.req('POST', '/v1/platform/territories', { as: U.admin, body: { ...XX, emissionFactorId: 'invented-factor' } })).status).toBe(422);
    const r = await h.req('POST', '/v1/platform/territories', { as: U.admin, body: XX });
    expect(r.status).toBe(201);
    expect(r.json.territory).toMatchObject({ status: 'planned', configVersion: 1 });
    expect(r.json.readiness).toEqual(expect.arrayContaining(['VAT rate not marked verified', 'no registered grid emission factor', 'source citation missing']));
  });
  it('organisations cannot be onboarded into a planned territory', async () => {
    const r = await h.req('POST', '/v1/tenants', { as: U.admin, body: { id: 'ten_xt_client', name: 'XT client', kind: 'energy_client', territory: 'XT', planId: 'energy_per_site', products: ['energy'], adminEmail: 'xt.admin@example.invalid' } });
    expect(r.status).toBe(422);
  });
  it('activation needs readiness and a second platform admin; every change is a version', async () => {
    expect((await h.req('POST', '/v1/platform/approvals', { as: U.admin, body: { kind: 'territory_activate', territoryCode: 'XT', reason: 'Ready for pilot clients' } })).status).toBe(422);
    await h.req('POST', '/v1/platform/territories', { as: U.admin, body: { ...XX, vatVerified: true, emissionFactorId: 'gd-grid-cm-2014', sourceNote: 'Fictional test values; no real source', reason: 'Completing test configuration' } });
    const a = await h.req('POST', '/v1/platform/approvals', { as: U.admin, body: { kind: 'territory_activate', territoryCode: 'XT', reason: 'Ready for pilot clients' } });
    expect(a.status).toBe(201);
    expect((await h.req('POST', `/v1/platform/approvals/${a.json.id}/decide`, { as: U.admin, body: { decision: 'approve', note: 'self approval' } })).status).toBe(403);
    expect((await h.req('POST', `/v1/platform/approvals/${a.json.id}/decide`, { as: U.admin2, body: { decision: 'approve', note: 'checked configuration' } })).status).toBe(200);
    const hist = await h.req('GET', '/v1/platform/territories/XT/history', { as: U.admin });
    expect(hist.json.territory.status).toBe('active');
    expect(hist.json.versions.map((v: any) => v.version)).toEqual([3, 2, 1]);
    expect(hist.json.versions[0].reason).toMatch(/activated/);
    // Currency of an active territory is frozen.
    expect((await h.req('POST', '/v1/platform/territories', { as: U.admin, body: { ...XX, currency: 'USD', vatVerified: true, emissionFactorId: 'gd-grid-cm-2014', sourceNote: 'Fictional test values', reason: 'Try to change currency' } })).status).toBe(409);
    // Versions are immutable at the database level.
    await expect(h.deps.db.sys((q) => q.query(`UPDATE territory_versions SET reason='x' WHERE code='XT'`))).rejects.toThrow();
    expect((await h.req('GET', '/v1/platform/territories/XT/history', { as: U.energyMgr })).status).toBe(403);
  });
});
