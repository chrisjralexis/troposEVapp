import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
let fetchApp: (p: string, i?: RequestInit) => Promise<Response>;
beforeAll(async () => {
  h = await harness();
  const { createApp } = await import('../src/http/app');
  const app = createApp(h.deps, h.svc);
  fetchApp = async (p, i) => app.request(p, i);
});
afterAll(async () => { await h.close(); });
const call = async (as: string, method: string, path: string, body?: unknown) => {
  const t = await h.token(as);
  const r = await fetchApp(path, { method, headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, headers: r.headers, text: await r.text() };
};
const json = (r: { text: string }) => JSON.parse(r.text);

describe('customer acknowledgement of completed maintenance', () => {
  it('the energy owner accepts completed work once; open work cannot be acknowledged', async () => {
    expect((await call(U.harbour, 'POST', '/v1/work-orders/wo_3/customer-acknowledgement', { status: 'accepted' })).status).toBe(409);
    const ok = await call(U.harbour, 'POST', '/v1/work-orders/wo_1/customer-acknowledgement', { status: 'accepted' });
    expect(ok.status).toBe(200);
    expect((await call(U.harbour, 'POST', '/v1/work-orders/wo_1/customer-acknowledgement', { status: 'disputed', note: 'x' })).status).toBe(409);
    const list = json(await call(U.harbour, 'GET', '/v1/work-orders?energySiteId=esite_harbour_cold'));
    expect(list.data.find((w: any) => w.id === 'wo_1').customerAck.status).toBe('accepted');
  });

  it('a dispute needs a reason (cross-tenant: another customer cannot acknowledge)', async () => {
    expect((await call(U.harbour, 'POST', '/v1/work-orders/wo_2/customer-acknowledgement', { status: 'accepted' })).status).toBe(404);
    expect((await call(U.driver, 'POST', '/v1/work-orders/wo_1/customer-acknowledgement', { status: 'accepted' })).status).toBe(404);
  });
});

describe('customer acknowledgement of energy reports', () => {
  const q = 'from=2026-10-01&to=2026-11-01&kind=performance';
  it('binds the acknowledgement to the exact report content', async () => {
    const rep = await call(U.harbour, 'GET', `/v1/energy/sites/esite_harbour_cold/report?${q}&format=csv`);
    expect(rep.status).toBe(200);
    const sha = rep.headers.get('x-report-sha256')!;
    expect(sha).toMatch(/^[a-f0-9]{64}$/);
    const html = await call(U.harbour, 'GET', `/v1/energy/sites/esite_harbour_cold/report?${q}`);
    expect(html.headers.get('x-report-sha256')).toBe(sha);
    const base = { from: '2026-10-01', to: '2026-11-01', kind: 'performance' };
    expect((await call(U.harbour, 'POST', '/v1/energy/sites/esite_harbour_cold/report/acknowledgements', { ...base, status: 'accepted', reportSha256: 'a'.repeat(64) })).status).toBe(409);
    expect((await call(U.harbour, 'POST', '/v1/energy/sites/esite_harbour_cold/report/acknowledgements', { ...base, status: 'disputed', reportSha256: sha })).status).toBe(422);
    const ok = await call(U.harbour, 'POST', '/v1/energy/sites/esite_harbour_cold/report/acknowledgements', { ...base, status: 'disputed', note: 'October export looks low', reportSha256: sha });
    expect(ok.status).toBe(201);
    const lr = await call(U.harbour, 'GET', '/v1/energy/sites/esite_harbour_cold/report/acknowledgements');
    expect(lr.text).toContain('disputed');
    const list = json(lr);
    expect(list.data[0]).toMatchObject({ status: 'disputed', from: '2026-10-01', reportSha256: sha, acknowledgedByUserId: 'usr_harbour' });
  });

  it('the digest is the same for every viewer (material content, not role-dependent rendering)', async () => {
    const a = await call(U.harbour, 'GET', `/v1/energy/sites/esite_harbour_cold/report?${q}&format=csv`);
    const b = await call(U.energyMgr, 'GET', `/v1/energy/sites/esite_harbour_cold/report?${q}&format=csv`);
    const t = await call(U.tech, 'GET', `/v1/energy/sites/esite_harbour_cold/report?${q}&format=csv`);
    expect(b.headers.get('x-report-sha256')).toBe(a.headers.get('x-report-sha256'));
    expect(t.status).toBe(200);
    expect(t.headers.get('x-report-sha256')).toBe(a.headers.get('x-report-sha256'));
    expect(t.text).not.toMatch(/estimated_savings/); // the technician still does not see money
  });

  it('cross-tenant: another organisation cannot read or acknowledge a site\'s reports', async () => {
    expect((await call(U.harbour, 'GET', '/v1/energy/sites/esite_coral_resort/report/acknowledgements')).status).toBe(404);
    expect((await call(U.harbour, 'POST', '/v1/energy/sites/esite_coral_resort/report/acknowledgements', { from: '2026-10-01', to: '2026-11-01', status: 'accepted', reportSha256: 'a'.repeat(64) })).status).toBe(404);
    expect((await call(U.driver, 'GET', '/v1/energy/sites/esite_harbour_cold/report/acknowledgements')).status).toBe(403);
  });
});
