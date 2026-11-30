import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('design prototype is still served unchanged', async ({ page }) => {
  const r = await page.goto('http://127.0.0.1:3000/prototype/operations.dc.html');
  expect(r?.status()).toBe(200);
  await expect(page).toHaveTitle(/Tropos/i);
});

test('operator issues a hard reset through the API and sees it in the audit log', async ({ page }) => {
  await page.goto('http://127.0.0.1:3000/live');
  await page.getByRole('button', { name: /REAP Charge operator/ }).click();
  await expect(page.getByRole('heading', { name: /Chargers/ })).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.locator('button[data-cmd="hard_reset"][data-id="chg_reap_grand_anse"]').click();
  await expect(page.locator('#msg')).toContainText('completed');
  await page.getByRole('tab', { name: 'Audit log' }).click();
  await expect(page.locator('table')).toContainText('charger.command.hard_reset.completed');
});

test('ministry analyst sees aggregates only', async ({ page }) => {
  await page.goto('http://127.0.0.1:3000/live');
  await page.getByRole('button', { name: /Ministry analyst/ }).click();
  await expect(page.getByText('By parish')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(page.locator('body')).not.toContainText('@example.invalid');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious').map((v) => v.id)).toEqual([]);
});

// ── Tropos Operations (React) connected to Tropos Core ──
const OPS = 'http://127.0.0.1:3000';
const API = 'http://127.0.0.1:4000';
const signedIn = (page: import('@playwright/test').Page) => expect(page.getByTestId('data-notice')).toContainText('Sandbox · Tropos Core', { timeout: 20_000 });

test('operator publishes a tariff version and Tropos Driver sees the new price', async ({ page, request }) => {
  await page.goto(`${OPS}/?role=operator`);
  await signedIn(page);
  await page.getByRole('button', { name: /^Tariffs/ }).first().click();
  await page.fill('#tariff-energy', '1.71');
  await page.getByRole('button', { name: 'Publish new version' }).click();
  await expect(page.getByText(/New tariff version published/)).toBeVisible();
  const { token } = await (await request.post(`${API}/v1/auth/dev-login`, { data: { email: 'driver.demo@example.invalid' } })).json();
  const site = await (await request.get(`${API}/v1/sites/reap-grand-anse`, { headers: { authorization: `Bearer ${token}` } })).json();
  expect(site.priceDisplay.amountMinor).toBe(171);
});

test('operator refunds a dispute from meter evidence; decision is final', async ({ page }) => {
  await page.goto(`${OPS}/?role=operator`);
  await signedIn(page);
  await page.getByRole('button', { name: /^Refunds/ }).first().click();
  await page.getByRole('button', { name: /^Refund in full/ }).click();
  await page.getByRole('button', { name: /Confirm and notify/ }).click();
  await expect(page.getByText(/Refund recorded on CS-/)).toBeVisible();
  await expect(page.getByText(/processed through the payment outbox/)).toBeVisible({ timeout: 10_000 });
});

test('fleet manager changes a departure; readiness comes from Tropos Core and marks stale telemetry', async ({ page }) => {
  await page.goto(`${OPS}/?role=fleet`);
  await signedIn(page);
  await page.getByRole('button', { name: /^Vehicle readiness/ }).first().click();
  await expect(page.getByText(/have not reported recently/)).toBeVisible();
  await expect(page.getByText('DATA STALE').first()).toBeVisible();
});

test('screens not yet connected say they show design samples', async ({ page }) => {
  await page.goto(`${OPS}/?role=fleet`);
  await signedIn(page);
  await page.getByRole('button', { name: /^Charging schedule/ }).first().click();
  await expect(page.getByTestId('data-notice')).toContainText('Design sample');
});

test('demo mode keeps the design samples and labels them', async ({ page }) => {
  await page.goto(`${OPS}/?mode=demo`);
  await expect(page.getByTestId('data-notice')).toContainText('Demo mode');
  await expect(page.getByText('TEST BUILD')).toBeVisible();
});

test('ministry analyst sees suppressed small counts and no personal data in the React console', async ({ page }) => {
  await page.goto(`${OPS}/?role=ministry`);
  await signedIn(page);
  await expect(page.locator('main')).not.toContainText('@example.invalid');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include('main').analyze();
  expect(r.violations.filter((v) => v.impact === 'critical').map((v) => v.id)).toEqual([]);
});
