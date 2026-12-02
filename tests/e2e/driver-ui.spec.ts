// Phase 5.4 regression tests: navigation, fleet billing, persona links and accessibility of the Driver.
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const API = 'http://127.0.0.1:4000';
const LIVE = 'http://127.0.0.1:8081/';

async function signIn(page: Page, url = LIVE, size = { width: 390, height: 844 }) {
  await page.setViewportSize(size);
  await page.goto(url);
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText(/^Continue/).click();
  await expect(page.getByText('SANDBOX', { exact: true })).toBeVisible();
}

async function endOpenSessions(request: APIRequestContext, email: string) {
  const { token } = await (await request.post(`${API}/v1/auth/dev-login`, { data: { email } })).json();
  const auth = { authorization: `Bearer ${token}` };
  for (let i = 0; i < 20; i++) {
    const open = (await (await request.get(`${API}/v1/sessions?scope=mine&state=active`, { headers: auth })).json()).data as { id: string }[];
    if (!open.length) return;
    for (const s of open) await request.post(`${API}/v1/sessions/${s.id}/stop`, { headers: auth });
    await new Promise((r) => setTimeout(r, 500));
  }
}

const serious = async (page: Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations
  .filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id);

test('tabs have recognisable names and announce the current screen', async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole('button', { name: 'Home, current screen' })).toBeVisible();
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Map, current screen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Charge: scan a charger' })).toBeVisible();
});

test('Back returns to where the driver came from', async ({ page }) => {
  await signIn(page);
  await page.getByText('Account', { exact: true }).click();
  await page.getByText('Garage', { exact: true }).click();
  await page.getByText('Connect a vehicle', { exact: true }).click();
  await page.getByRole('button', { name: 'Back' }).first().click();
  await expect(page.getByText('Garage', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('+ Add a vehicle')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).first().click();
  await expect(page.getByText('Log out', { exact: true })).toBeVisible();
});

test.describe('fleet driver', () => {
  const FLEET = 'fleet.driver@example.invalid';
  test.beforeEach(async ({ request }) => { await endOpenSessions(request, FLEET); });
  test.afterEach(async ({ request }) => { await endOpenSessions(request, FLEET); });

  test('a persona link signs in as the fleet driver; the assigned vehicle charges on the fleet account', async ({ page }) => {
    await signIn(page, `${LIVE}?as=${FLEET}`);
    await page.getByText('Account', { exact: true }).click();
    await expect(page.getByText(FLEET)).toBeVisible();
    await page.getByText('Garage', { exact: true }).click();
    await expect(page.getByText(/FLEET/).first()).toBeVisible();
    await page.getByText('Charge', { exact: true }).last().click();
    await expect(page.getByText('Fleet account', { exact: true })).toBeVisible();
    await page.getByText('Start charging', { exact: true }).click();
    await expect(page.getByText('CHARGING', { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Stop charging' }).click();
    await expect(page.getByText('SESSION COMPLETE · BILLED TO FLEET ACCOUNT')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/wallet/i)).toHaveCount(0);
  });
});

test('no serious accessibility violations on the main Driver screens at 320 × 568', async ({ page }) => {
  await signIn(page, LIVE, { width: 320, height: 568 });
  const found: string[] = [];
  found.push(...(await serious(page)).map((v) => `home:${v}`));
  await page.getByText('Map', { exact: true }).last().click();
  found.push(...(await serious(page)).map((v) => `map:${v}`));
  await page.getByText('Account', { exact: true }).click();
  found.push(...(await serious(page)).map((v) => `account:${v}`));
  await page.getByText('Garage', { exact: true }).click();
  found.push(...(await serious(page)).map((v) => `garage:${v}`));
  await page.getByText('+ Add a vehicle').click();
  found.push(...(await serious(page)).map((v) => `vehicle:${v}`));
  expect(found).toEqual([]);
});
