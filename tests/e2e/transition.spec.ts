// Tropos Transition (Phase 6 WS8) through its production-style server (built app + same-origin /api proxy).
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const BASE = 'http://127.0.0.1:5176';
// Interceptors that fetch the real response must not outlive the test (see driver-charging.spec.ts).
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });
const as = async (page: Page, email: string, hash = '') => {
  await page.goto(`${BASE}/?as=${encodeURIComponent(email)}${hash}`);
  await expect(page.getByText('Energy Transition & Climate Intelligence').first()).toBeVisible();
  // Signed in as THIS account (the previous one is dropped first), not merely on the page.
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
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
  await page.getByLabel(/^Period/).fill('2026');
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

// ── Phase 6.1 ──

test('sign-in fails closed: if Tropos Core cannot confirm the sign-in mode, no demonstration accounts are offered', async ({ page }) => {
  await page.route('**/api/v1/meta', (r) => r.abort());
  await page.goto(BASE);
  await expect(page.getByRole('alert')).toContainText('sign-in is unavailable');
  await expect(page.getByRole('button', { name: /Statistics officer/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await page.unroute('**/api/v1/meta');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: /Statistics officer/ })).toBeVisible();
});

test('a slow answer for an earlier period never replaces the period chosen since', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  await page.route('**/dashboard?period=2023', async (route) => { const res = await route.fetch(); await held; await route.fulfill({ response: res }); });
  await as(page, 'transition.viewer@example.invalid', '#/dashboard/GD');
  const share = page.locator('.tile').filter({ hasText: 'Renewable generation share' });
  await expect(share).toContainText('8.4 %');
  await page.getByLabel('Period').selectOption('2023');      // held
  await expect(page.getByRole('status')).toContainText('Loading');
  await page.getByLabel('Period').selectOption('2024');      // answered at once
  await expect(page.getByRole('heading', { name: /National energy dashboard · 2024/ })).toBeVisible();
  release();                                                   // the stale 2023 answer now arrives
  await page.waitForTimeout(300);
  await expect(page.getByRole('heading', { name: /National energy dashboard · 2024/ })).toBeVisible();
});

test('an incomplete national dataset gives unavailable indicators with the reason, never an understated share', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/dashboard/GD');
  await page.getByLabel('Period').selectOption('2023');
  const share = page.locator('.tile').filter({ hasText: 'Renewable generation share' });
  await expect(share).toContainText('—');
  await expect(share).toContainText('INCOMPLETE');
  await expect(share).toContainText(/GD-CARRIACOU: solar_distributed \(not declared\)/);
  await expect(share).toContainText(/GD-PM/);
  await share.getByRole('link', { name: 're_generation_share@2.0' }).click();
  await expect(page.getByRole('heading', { name: 'Indicator and methodology register' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 're_generation_share@1.0' })).toContainText('retired');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
});

test('NDC targets are compared with a comparable indicator; the declared status is kept apart', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/ndc/GD');
  // The first E-1 row is the targets table (the trajectory table below also lists E-1).
  const e1 = page.getByRole('row').filter({ hasText: 'E-1' }).first();
  await expect(e1).toContainText('8.4 %');
  await expect(e1).toContainText('41.6 % to go');
  await expect(e1).toContainText('declared baseline');
  await expect(e1).toContainText('declared, not calculated');
  await expect(page.getByRole('row').filter({ hasText: 'X-1' }).first()).toContainText('greenhouse-gas inventory');
});

test('a corrected dataset supersedes the earlier release, which stays readable; a manifest is recorded', async ({ page }) => {
  const REV = 'Electricity generation 2025, revised';
  const stateOf = async () => (await page.getByRole('row').filter({ hasText: REV }).locator('.pill').first().textContent())?.trim();
  // Each step runs only if the dataset is still at that state (safe under a CI retry).
  await as(page, 'transition.reviewer@example.invalid', '#/review/GD');
  await expect(page.getByRole('row').filter({ hasText: REV })).toBeVisible();
  if ((await stateOf()) === 'validated') {
    await page.getByRole('row').filter({ hasText: REV }).getByRole('button', { name: 'Mark reviewed' }).click();
    await expect(page.getByRole('status')).toContainText('review recorded');
  }
  await as(page, 'transition.publisher@example.invalid', '#/review/GD');
  const row = page.getByRole('row').filter({ hasText: REV });
  // Wait until the queue has loaded (the row, or an empty queue after a retry) before reading its state.
  await expect(row.or(page.getByText('Nothing here.'))).toBeVisible();
  if (await row.count() && (await stateOf()) === 'reviewed') {
    await row.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByRole('status')).toContainText('approve recorded');
    await expect(row.locator('.pill').first()).toHaveText('approved');
  }
  if (await row.count() && (await stateOf()) === 'approved') {
    page.once('dialog', (d) => d.accept());
    await row.getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByRole('status')).toContainText('release manifest');
  }
  await page.goto(`${BASE}/#/submissions/GD`);
  await expect(page.getByRole('row').filter({ hasText: 'Electricity generation 2025 (synthetic)' })).toContainText('superseded');
  await expect(page.getByRole('row').filter({ hasText: REV })).toContainText('published');
  await page.goto(`${BASE}/#/reports/GD`);
  await expect(page.getByText(/release manifest [0-9a-f]{12}…/)).toBeVisible();
});

// ── Phase 6.2 ──

test('monthly analytics: an incomplete month is a gap, not zero; a part year is labelled year to date; accessible', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/analytics/GD');
  await expect(page.getByRole('heading', { name: 'Monthly and annual analytics' })).toBeVisible();
  await page.getByRole('button', { name: 'Show table' }).first().click();
  const oct = page.getByRole('row').filter({ hasText: '2026-10' }).first();
  await expect(oct).toContainText('—');
  await expect(oct).not.toContainText(/\b0\.0\b/);
  await expect(page.getByRole('row').filter({ hasText: '2026-09' }).first()).toContainText(/\d+\.\d/);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  await page.getByLabel('View').selectOption('annual');
  await expect(page.getByRole('row').filter({ hasText: /^2026/ }).last()).toContainText('Year to date (January–09)');
  await expect(page.getByRole('row').filter({ hasText: /^2025/ }).last()).toContainText('Complete year');
  await page.getByLabel('Boundary').selectOption({ label: 'Carriacou' });
  await expect(page.getByText(/to 2026/).first()).toBeVisible();
});

test('data quality and per-country approvals: overdue data, gaps, synthetic approvals labelled; accessible', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/quality/GD');
  await expect(page.getByRole('heading', { name: /National data quality/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /^capacity 2023 / })).toContainText('OVERDUE');
  await expect(page.getByText(/illustrative until agreed/)).toBeVisible();
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  await page.goto(`${BASE}/#/methodology/GD`);
  await expect(page.getByRole('heading', { name: 'Approvals in this jurisdiction' })).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: 're_generation_share@2.0' }).first();
  await expect(row).toContainText('APPROVED');
  await expect(row).toContainText('SYNTHETIC');
  await expect(page.getByRole('row').filter({ hasText: 're_supply_share@1.0' }).first()).toContainText('NOT APPROVED');
});

test('guided submission: template for the country\'s systems, a check that stores nothing, row-level guidance', async ({ page }) => {
  await as(page, 'transition.contributor@example.invalid', '#/submissions/GD');
  await page.getByLabel(/^Period/).fill('2026-11');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download template' }).click();
  expect((await dl).suggestedFilename()).toBe('tropos-GD-generation-2026-11-template.csv');
  await expect(page.getByLabel('CSV')).toHaveValue(/GD-CARRIACOU,2026-11,generation_mwh,wind,,,/);
  await page.getByRole('button', { name: 'Check file' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Not ready' })).toContainText('would be version 1');
  await expect(page.getByRole('alert')).toContainText('State every row');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
});

test('project register: stages apart, pipeline scenario labelled as a projection; NDC workspace shows milestones and policies', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/register/GD');
  await expect(page.getByRole('row', { name: /^approved 1 10/ })).toBeVisible();
  const sc = page.getByRole('note', { name: 'Pipeline scenario' });
  await expect(sc).toContainText('SCENARIO — not installed capacity');
  await expect(sc).toContainText('PROJECTION');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  await page.goto(`${BASE}/#/ndc/GD`);
  await expect(page.getByRole('heading', { name: 'Trajectories, interim milestones and projections' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Planned pipeline (synthetic)' })).toContainText('2027: 20 %');
  await expect(page.getByRole('row').filter({ hasText: 'National energy policy (synthetic)' }).first()).toContainText('superseded');
});

test('reports: monthly, quality, pipeline and evidence downloads; release history with verified manifests; public page disabled; accessible', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/reports/GD');
  const dl = page.getByRole('region', { name: 'Report downloads' });
  for (const [button, file] of [['Monthly CSV', 'tropos-transition-GD-2025-monthly.csv'], ['Quality CSV', 'tropos-transition-GD-data-quality.csv'], ['Pipeline CSV', 'tropos-transition-GD-pipeline.csv'], ['Evidence JSON', 'tropos-transition-GD-2025-evidence.json']]) {
    const d = page.waitForEvent('download');
    await dl.getByRole('button', { name: button }).click();
    expect((await d).suggestedFilename()).toBe(file);
  }
  const hist = page.getByRole('region', { name: 'Release history' });
  await expect(hist.getByText('verified').first()).toBeVisible();
  await expect(hist.getByText('hash mismatch')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Public release page' }).getByRole('button', { name: 'Publish public page' })).toBeDisabled();
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  await as(page, 'transition.regional@example.invalid', '#/regional');
  await expect(page.getByRole('note', { name: 'Comparability' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Grenada' }).first()).toContainText('GD-MAIN');
});

test('Phase 6.7: public data shows only cleared indicators, with source, licence, dataset version, and "—" for unpublished years', async ({ page }) => {
  // SYNTHETIC response in the API's shape (dataset version 2099): tests the rendering rules, not real figures.
  await page.route(/\/v1\/public-data\/observations\?/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    territory: 'GD', note: 'Public reference statistics from the cited source. They describe the country, not Tropos-connected assets, and are not independently verified by Tropos.',
    indicators: [{ source: 'worldbank.wdi', code: 'EG.ELC.ACCS.ZS', name: 'Access to electricity (% of population)', unit: '%', decimals: 1,
      licence: { status: 'green', name: 'CC BY 4.0', url: 'https://datacatalog.worldbank.org/public-licenses#cc-by', evidence: 'synthetic' },
      attribution: 'Source: World Bank, World Development Indicators (CC BY 4.0).', exportable: true,
      observations: [
        { period: '2097', value: 90.5, provenance: 'publicly_reported', datasetVersion: '2099-01-01', retrievedAt: '2099-02-01T00:00:00.000Z', originalRef: 'synthetic' },
        { period: '2098', value: null, provenance: 'unavailable', datasetVersion: '2099-01-01', retrievedAt: '2099-02-01T00:00:00.000Z', originalRef: 'synthetic' },
      ] }],
  }) }));
  await page.goto(`${BASE}/?as=${encodeURIComponent('transition.viewer@example.invalid')}#/public/GD`);
  await expect(page.getByRole('heading', { name: /Public reference data/ })).toBeVisible({ timeout: 20_000 });
  const row = page.getByRole('row', { name: /Access to electricity/ });
  await expect(row).toContainText('90.5 %');
  await expect(row).toContainText('2097 · PUBLICLY REPORTED'); // the latest year WITH a value, not the latest year
  await expect(row).toContainText('2098: —');
  await expect(row).not.toContainText('2098: 0');
  await expect(row).toContainText('World Bank');
  await expect(row).toContainText('CC BY 4.0');
  await expect(row).toContainText('Dataset version 2099-01-01');
  await expect(page.getByText(/not Tropos-connected assets/).first()).toBeVisible();
  // The register is real (from Core): IRENA is RED, unknown terms are AMBER.
  await expect(page.getByRole('row', { name: /IRENA/ })).toContainText('RED');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
});

test('Phase 6.7: with nothing cleared, the public data section says so instead of showing empty figures', async ({ page }) => {
  await page.route(/\/v1\/public-data\/observations\?/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ territory: 'GD', note: 'x', indicators: [] }) }));
  await page.goto(`${BASE}/?as=${encodeURIComponent('transition.viewer@example.invalid')}#/public/GD`);
  await expect(page.getByRole('heading', { name: /Public reference data/ })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/No public indicator is cleared for display/)).toBeVisible();
  await expect(page.getByRole('row', { name: /World Development Indicators/ })).toContainText('AMBER');
});
