import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('design prototype is still served unchanged', async ({ page }) => {
  const r = await page.goto('http://127.0.0.1:3000/operations.dc.html');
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
