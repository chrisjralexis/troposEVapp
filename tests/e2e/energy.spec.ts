import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const signIn = async (page: import('@playwright/test').Page, label: string) => {
  await page.goto('http://127.0.0.1:5174/');
  await page.getByRole('button', { name: new RegExp(label) }).click();
};

test('asset manager sees the portfolio with provenance and opens a site', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(4);
  await expect(page.getByText('SYNTHETIC DATA · MONITOR ONLY')).toBeVisible();
  await page.getByRole('link', { name: /Coral Cove/ }).click();
  await expect(page.getByText('Daily generation and consumption')).toBeVisible();
  await expect(page.getByText(/Decision support only/)).toBeVisible();
  await page.getByRole('button', { name: 'Show table' }).click();
  await expect(page.locator('table').first()).toContainText('kWh');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
});

test('technician only sees the granted site', async ({ page }) => {
  await signIn(page, 'REAP O&M technician');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Harbour Foods');
});

test('energy portfolio has no serious accessibility violations', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await expect(page.locator('tbody tr')).toHaveCount(4);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const serious = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
});
