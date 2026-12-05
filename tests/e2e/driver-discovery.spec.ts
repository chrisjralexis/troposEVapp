// Phase 5.4 regression tests: finding a charger without the map, filters, freshness and offline behaviour.
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

const API = 'http://127.0.0.1:4000';
const LIVE = 'http://127.0.0.1:8081/';

async function signIn(page: Page, size = { width: 390, height: 844 }) {
  await page.setViewportSize(size);
  await page.goto(LIVE);
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText(/^Continue/).click();
  await expect(page.getByText('SANDBOX', { exact: true })).toBeVisible();
}

async function endOpenSessions(request: APIRequestContext) {
  const { token } = await (await request.post(`${API}/v1/auth/dev-login`, { data: { email: 'driver.demo@example.invalid' } })).json();
  const auth = { authorization: `Bearer ${token}` };
  for (let i = 0; i < 20; i++) {
    const open = (await (await request.get(`${API}/v1/sessions?scope=mine&state=active`, { headers: auth })).json()).data as { id: string }[];
    if (!open.length) return;
    for (const s of open) await request.post(`${API}/v1/sessions/${s.id}/stop`, { headers: auth });
    await new Promise((r) => setTimeout(r, 500));
  }
}

test('without a configured basemap the station list is the default, with prices, ports and honest distances', async ({ page }) => {
  await signIn(page);
  await page.getByText('Map', { exact: true }).last().click();
  await expect(page.getByText(/\d+ CHARGERS · \d+ PUBLIC · \d+ FLEET ONLY · AVAILABILITY AS OF \d\d:\d\d/)).toBeVisible();
  await expect(page.getByText(/\d+\.\d km from Grand Anse/).first()).toBeVisible();
  await expect(page.getByText(/\d+\.\d\d EC\$\/kWh/).first()).toBeVisible();
  await expect(page.getByText(/km away/)).toHaveCount(0);
});

test('search finds stations by parish, and every result is in that parish', async ({ page, request }) => {
  const sites = (await (await request.get(`${API}/v1/sites`)).json()).data as { name: string; parish: string }[];
  const parish = sites.map((s) => s.parish).find((p) => p && p !== 'St. George')!;
  await signIn(page);
  await page.getByText('Map', { exact: true }).last().click();
  await page.getByLabel('Search chargers by name, town or parish').fill(parish);
  const expected = sites.filter((s) => `${s.name} ${s.parish}`.toLowerCase().includes(parish.toLowerCase())).length;
  await expect(page.getByText(new RegExp(`^${expected} CHARGERS`))).toBeVisible();
});

test('"Fits CCS2" keeps only stations the active vehicle can use', async ({ page, request }) => {
  const sites = (await (await request.get(`${API}/v1/sites`)).json()).data as any[];
  const fits = sites.filter((s) => s.chargers.some((c: any) => c.connectors.some((k: any) => k.status !== 'planned' && ['CCS2', 'Type 2'].includes(k.standard))));
  await signIn(page);
  await page.getByText('Map', { exact: true }).last().click();
  await page.getByRole('switch', { name: 'Fits CCS2' }).click();
  await expect(page.getByText(new RegExp(`^${fits.length} CHARGERS`))).toBeVisible();
  // A CHAdeMO-only station disappears from the list.
  const chademoOnly = sites.find((s) => s.chargers.every((c: any) => c.connectors.every((k: any) => k.standard === 'CHAdeMO')));
  if (chademoOnly) await expect(page.getByRole('button', { name: new RegExp(`^${chademoOnly.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')},`) })).toHaveCount(0);
});

test('a connector whose charger stopped reporting is never shown as available', async ({ page }) => {
  await page.route('**/v1/sites', async (r) => {
    const res = await r.fetch();
    const body = await res.json();
    for (const s of body.data) for (const c of s.chargers) for (const k of c.connectors) if (k.status === 'available') k.freshness = 'stale';
    await r.fulfill({ response: res, json: body });
  });
  await signIn(page);
  await page.getByText('Map', { exact: true }).last().click();
  await expect(page.getByText(/\d+ of \d+ free/)).toHaveCount(0);
  await expect(page.getByText('Status unknown').first()).toBeVisible();
});

test.describe('offline during a session', () => {
  test.beforeEach(async ({ request }) => { await endOpenSessions(request); });
  test.afterEach(async ({ page, request }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); await endOpenSessions(request); });   // see driver-charging.spec.ts

  test('the session shows "reconnecting" with the last update, keeps Stop uncovered, and recovers', async ({ page, context }) => {
    await signIn(page);
    await page.getByText('Charge', { exact: true }).last().click();
    await page.getByText('Start charging', { exact: true }).click();
    await expect(page.getByText('CHARGING', { exact: true })).toBeVisible({ timeout: 15_000 });
    await context.setOffline(true);
    await expect(page.getByText('RECONNECTING TO TROPOS')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/SESSION COMPLETE/)).toHaveCount(0);
    // Nothing is drawn over the Stop button.
    const stop = page.getByRole('button', { name: 'Stop charging' });
    await stop.scrollIntoViewIfNeeded();
    const box = (await stop.boundingBox())!;
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role="button"]')?.getAttribute('aria-label') ?? document.elementFromPoint(x, y)?.textContent, [box.x + box.width / 2, box.y + box.height / 2]);
    expect(hit).toMatch(/Stop charging/);
    await context.setOffline(false);
    await page.getByRole('button', { name: 'Retry now' }).click();
    await expect(page.getByText('RECONNECTING TO TROPOS')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByText('CHARGING', { exact: true })).toBeVisible();
  });
});
