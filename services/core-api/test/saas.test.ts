import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { measureUsage } from '../src/modules/saas';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const site = (id: string) => ({ tenantId: 'ten_harbour', portfolio: 'Harbour Foods', id, name: `Harbour ${id}`, segment: 'industrial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 30 });

describe('SaaS subscriptions, entitlements and usage (no prices, no billing)', () => {
  it('plans carry no prices; organisations see plan, features and usage even before a subscription record', async () => {
    const cat = await h.req('GET', '/v1/plans/catalogue');
    expect(cat.json.data.every((p: any) => p.priced === false && !('price' in p))).toBe(true);
    const r = await h.req('GET', '/v1/subscription', { as: U.harbour });
    expect(r.json).toMatchObject({ tenantId: 'ten_harbour', subscription: null });
    expect(r.json.features).toContain('energy.monitoring');
    expect(r.json.usage.find((u: any) => u.unit === 'site')).toMatchObject({ licensed: null });
  });

  it('platform admins set a trial subscription with a bundle and licensed quantities; limits are enforced', async () => {
    expect((await h.req('POST', '/v1/platform/subscriptions', { as: U.energyMgr, body: {} })).status).toBe(403);
    const used = (await h.req('GET', '/v1/subscription', { as: U.harbour })).json.usage.find((u: any) => u.unit === 'site').used;
    const r = await h.req('POST', '/v1/platform/subscriptions', { as: U.admin, body: { tenantId: 'ten_harbour', planId: 'energy_per_site', bundle: ['fleet_per_vehicle'], billingPeriod: 'annual', trialDays: 30, agreementRef: 'EA-TEST-001 (fictional)', limits: { site: used + 1, charger: null }, reason: 'Pilot trial for the cold-store client' } });
    expect(r.status).toBe(201);
    expect(r.json.status).toBe('trial');
    const v = (await h.req('GET', '/v1/subscription', { as: U.harbour })).json;
    expect(v.subscription).toMatchObject({ status: 'trial', billingPeriod: 'annual', trialDaysLeft: 30, priced: false, agreementRef: 'EA-TEST-001 (fictional)' });
    expect(v.features).toEqual(expect.arrayContaining(['energy.monitoring', 'ops.fleet']));
    expect((await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: site('esite_harbour_lim1') })).status).toBe(201);
    const over = await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: site('esite_harbour_lim2') });
    expect(over.status).toBe(409);
    expect(over.json.error.message).toMatch(/licensed site limit reached/);
    expect((await h.req('POST', '/v1/platform/subscriptions', { as: U.admin, body: { tenantId: 'ten_harbour', planId: 'internal', billingPeriod: 'annual', reason: 'Trying to sell the internal plan' } })).status).toBe(422);
  });

  it('usage is measured daily; over-limit and ended trials alert but never suspend automatically', async () => {
    await h.deps.db.sys((q) => q.query(`UPDATE subscription_limits SET quantity=0 WHERE unit='site'`));
    await h.deps.db.sys((q) => q.query(`UPDATE subscriptions SET trial_ends_on='2026-11-01' WHERE tenant_id='ten_harbour' AND status='trial'`));
    const alerts: string[] = [];
    const orig = h.deps.alerts.alert;
    h.deps.alerts.alert = ((key: string, ...rest: unknown[]) => { alerts.push(key); return (orig as any)(key, ...rest); }) as typeof orig;
    expect(await measureUsage(h.deps)).toBeGreaterThan(3);
    h.deps.alerts.alert = orig;
    expect(alerts).toEqual(expect.arrayContaining(['saas.over_limit.ten_harbour.site', 'saas.trial_ended.ten_harbour']));
    const snap = (await h.deps.db.sys((q) => q.query<any>(`SELECT unit, quantity FROM usage_snapshots WHERE tenant_id='ten_reap'`))).rows;
    expect(snap.map((s: any) => s.unit)).toEqual(expect.arrayContaining(['site', 'charger', 'session', 'energy_kwh']));
    const t = (await h.deps.db.sys((q) => q.query<any>(`SELECT status FROM tenants WHERE id='ten_harbour'`))).rows[0];
    expect(t.status).toBe('active');
  });

  it('status changes are audited; suspension is not possible here; other tenants cannot read subscriptions', async () => {
    const list = await h.req('GET', '/v1/platform/subscriptions', { as: U.admin });
    const sub = list.json.data.find((x: any) => x.tenantId === 'ten_harbour').subscription;
    expect((await h.req('POST', `/v1/platform/subscriptions/${sub.id}/status`, { as: U.admin, body: { status: 'suspended', reason: 'not via this endpoint' } })).status).toBe(400);
    const r = await h.req('POST', `/v1/platform/subscriptions/${sub.id}/status`, { as: U.admin, body: { status: 'active', reason: 'Trial converted under the signed agreement' } });
    expect(r.json.note).toMatch(/two-person/);
    expect((await h.req('GET', '/v1/platform/subscriptions', { as: U.operator })).status).toBe(403);
    expect([403, 404]).toContain((await h.req('GET', '/v1/subscription', { as: U.operator, headers: { 'x-tropos-tenant': 'ten_harbour' } })).status);
    const rows = (await h.deps.db.tx({ tenantIds: ['ten_reap'], userId: 'usr_operator' }, (q) => q.query<any>(`SELECT * FROM subscriptions WHERE tenant_id='ten_harbour'`))).rows;
    expect(rows).toHaveLength(0); // RLS
  });
});
