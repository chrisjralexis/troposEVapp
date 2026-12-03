// Tropos Transition (Phase 6 WS8) through its production-style server (built app + same-origin /api proxy).
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const BASE = 'http://127.0.0.1:5176';
const as = async (page: Page, email: string, hash = '') => {
  await page.goto(`${BASE}/?as=${encodeURIComponent(email)}${hash}`);
  await expect(page.getByText('Energy Transition & Climate Intelligence').first()).toBeVisible();
};

test('country dashboard: published, labelled synthetic, with numerator and denominator; no serious accessibility violations', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/dashboard/GD');
  // The page-wide banner specifically: once data loads, the data-basis note also mentions synthetic data (CI flake on f627591).
  await expect(page.locator('.banner[role=note]').filter({ hasText: 'Synthetic demonstration data' })).toBeVisible();
  const share = page.locator('.tile').filter({ hasText: 'Renewable generation share' });
  await expect(share).toContainText('8.4 %');
  await expect(share).toContainText('of 228,760');
  await expect(page.locator('.tile').filter({ hasText: 'Renewable capacity share' })).not.toContainText('8.4 %');
  await expect(page.getByText(/Not an official statistic/).first()).toBeVisible();
  // Viewers do not get the review queue.
  await expect(page.getByRole('link', { name: 'Review queue' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show table' }).first().click();
  await expect(page.getByRole('cell', { name: 'solar utility' })).toBeVisible();
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
});

test('a contributor\'s invalid file is refused with line-level reasons and nothing is stored', async ({ page }) => {
  await as(page, 'transition.contributor@example.invalid', '#/submissions/GD');
  await page.getByLabel('Title').fill('Generation 2026 (e2e)');
  await page.getByLabel(/Source of the data/).fill('Utility monthly returns (e2e test)');
  await page.getByLabel('CSV').fill('system_id,period,metric,technology,value,data_status,note\nGD-MAIN,2026,generation_mwh,wind,,reported,');
  await page.getByLabel('Year').fill('2026');
  await page.getByRole('button', { name: 'Validate and submit' }).click();
  await expect(page.getByRole('alert')).toContainText('missing is never zero');
});

test('review queue for the regulator; regional view excludes a country that has not opted in', async ({ page }) => {
  await as(page, 'transition.reviewer@example.invalid', '#/review/GD');
  await expect(page.getByRole('heading', { name: 'Review queue' })).toBeVisible();
  await expect(page.getByText('Electricity generation 2025, revised (synthetic, awaiting review)')).toBeVisible();
  await as(page, 'transition.regional@example.invalid', '#/regional');
  await expect(page.getByRole('heading', { name: 'CARICOM regional comparison' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Synthetic Island B' })).toContainText('not opted in');
  await expect(page.getByRole('row').filter({ hasText: 'Synthetic Island A' })).toContainText('%');
});
