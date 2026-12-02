import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const signIn = async (page: import('@playwright/test').Page, label: string) => {
  await page.goto('http://127.0.0.1:5174/');
  await page.getByRole('button', { name: new RegExp(label) }).click();
  await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
};

test('asset manager sees the portfolio with provenance and opens a site', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  // Four operating sites plus the planned 200 kWac facility.
  await expect(page.locator('tbody tr')).toHaveCount(5);
  await expect(page.getByText('SYNTHETIC DATA · MONITOR ONLY')).toBeVisible();
  await expect(page.getByText('PLANNED · NO TELEMETRY')).toBeVisible();
  await page.getByRole('button', { name: /Coral Cove/ }).click();
  await expect(page.getByText('Daily generation and consumption')).toBeVisible();
  await expect(page.getByText(/Decision support only/)).toBeVisible();
  await page.getByRole('button', { name: 'Show table' }).click();
  await expect(page.locator('table').first()).toContainText('kWh');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
});

test('planned facility shows no data rather than invented figures', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('button', { name: /200 kWac/ }).click();
  await expect(page.getByText(/target commissioning 2027-06-30/)).toBeVisible();
  await expect(page.getByText('Planned facility — no telemetry until commissioning')).toBeVisible();
  await expect(page.getByText('Add equipment')).toHaveCount(0);
});

test('asset manager registers equipment, runs a work order to closure and ingests a vendor payload once', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('button', { name: /Harbour Foods/ }).click();
  await page.getByRole('button', { name: 'Add equipment' }).click();
  await page.getByRole('textbox', { name: 'Manufacturer' }).fill('GoodWe');
  await page.getByRole('textbox', { name: 'Model', exact: true }).fill('GW50K-SMT');
  await page.getByRole('textbox', { name: 'Serial number' }).fill('GW-E2E-0001');
  await page.getByRole('button', { name: 'Save to register' }).click();
  await expect(page.getByText('Equipment added to the asset register.')).toBeVisible();
  await expect(page.getByText('GW50K-SMT').first()).toBeVisible();

  await page.getByRole('button', { name: 'New work order' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('E2E thermal drone inspection');
  await page.getByRole('button', { name: 'Raise work order' }).last().click();
  await expect(page.getByText('Work order raised.')).toBeVisible();
  const wo = page.locator('div', { hasText: /^E2E thermal drone inspection/ }).first();
  await expect(wo).toBeVisible();
  for (const step of ['Schedule', 'Start work']) {
    await page.getByRole('button', { name: step }).first().click();
    await expect(page.getByText(/Work order moved to/)).toBeVisible();
  }
  await page.getByRole('button', { name: 'Close with findings' }).first().click();
  await page.getByLabel(/Findings for/).fill('Thermal scan clean; no hotspots above 10 K.');
  await page.getByRole('button', { name: 'Close work order' }).click();
  await expect(page.getByText(/Findings: Thermal scan clean/)).toBeVisible();

  await page.getByRole('button', { name: 'Simulate payload' }).click();
  await expect(page.getByText(/stored raw and normalised/)).toBeVisible();
  await expect(page.getByText('NORMALISED').first()).toBeVisible();
  await page.getByRole('button', { name: 'Simulate payload' }).click();
  await expect(page.getByText(/already received \(duplicate, ignored\)/)).toBeVisible();
});

test('client report opens with provenance and methodology', async ({ page, context }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('button', { name: /Coral Cove/ }).click();
  const [report] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: /Open report/ }).click()]);
  await report.waitForLoadState();
  await expect(report.locator('body')).toContainText(/Methodology/i);
  await expect(report.locator('body')).toContainText(/synthetic/i);
});

test('technician only sees the granted site and no financial figures', async ({ page }) => {
  await signIn(page, 'REAP O&M technician');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Harbour Foods');
  await expect(page.getByText('Financial figures are not shared with your role')).toBeVisible();
  await page.getByRole('button', { name: /Harbour Foods/ }).click();
  await expect(page.getByText('Add equipment')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New work order' })).toBeVisible();
});

test('energy portfolio has no serious accessibility violations', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await expect(page.locator('tbody tr')).toHaveCount(5);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const serious = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
});

test('asset manager switches resolution, uploads a document and downloads it, and creates a maintenance plan', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('button', { name: /Harbour Foods/ }).click();
  await page.getByRole('button', { name: '12 months' }).click();
  await expect(page.getByRole('heading', { name: 'Monthly generation and consumption' })).toBeVisible();
  await expect(page.getByText('GENERATION (12 M)')).toBeVisible();
  await page.getByTestId('document-file').setInputFiles({ name: 'e2e-sld.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 e2e single-line diagram') });
  await expect(page.getByText('e2e-sld.pdf').first()).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download', exact: true }).first().click()]);
  expect(dl.suggestedFilename()).toMatch(/\.pdf$/);
  // A file whose bytes are not a PDF is refused.
  await page.getByTestId('document-file').setInputFiles({ name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') });
  await expect(page.getByText(/does not match its declared type/)).toBeVisible();
  await page.getByRole('button', { name: 'New maintenance plan' }).click();
  await page.getByRole('textbox', { name: 'Title' }).last().fill('E2E quarterly inspection');
  await page.getByRole('button', { name: 'Create plan' }).click();
  await expect(page.getByText('E2E quarterly inspection')).toBeVisible();
});

test('the planned facility can hold documents but shows no telemetry', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('button', { name: /200 kWac/ }).click();
  await expect(page.getByText(/telemetry not available/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Documents' })).toBeVisible();
});

test('asset manager records an inspection with a finding and accepts a minor risk; low irradiance is flagged', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('button', { name: /Harbour Foods/ }).click();
  await page.getByRole('button', { name: 'Record inspection' }).click();
  const ins = page.locator('form', { has: page.getByRole('button', { name: 'Save inspection' }) });
  await ins.getByLabel('Type').selectOption('thermal_drone');
  await ins.getByLabel('Title').fill('E2E thermography (fictional)');
  await ins.getByLabel('Irradiance (W/m²)').fill('520');
  await page.getByRole('button', { name: 'Save inspection' }).click();
  await expect(page.getByText(/below the 600 W\/m² minimum/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Findings' }).first().click();
  await page.getByRole('button', { name: 'Add finding' }).click();
  const fnd = page.locator('form', { has: page.getByRole('button', { name: 'Save finding' }) });
  await fnd.getByLabel('Severity').selectOption('minor');
  await fnd.getByLabel('Defect class').selectOption('soiling');
  await fnd.getByRole('textbox', { name: 'Observation' }).fill('Bird soiling on the lower module edge');
  await page.getByRole('button', { name: 'Save finding' }).click();
  await expect(page.getByText('Bird soiling on the lower module edge')).toBeVisible();
  page.once('dialog', (d) => d.accept('Included in the quarterly wash schedule'));
  await page.getByRole('button', { name: 'Accept risk' }).first().click();
  await expect(page.getByText('RISK ACCEPTED', { exact: true })).toBeVisible();
  await expect(page.getByText(/Risk accepted: Included in the quarterly wash/)).toBeVisible();
});

test('workflow 6: the customer confirms completed maintenance raised from an alarm', async ({ page }) => {
  await signIn(page, 'Harbour Foods facilities');
  await page.getByRole('button', { name: /Harbour Foods/ }).click();
  await expect(page.getByText('Investigate SG50CX over-voltage trips; check utility voltage logs')).toBeVisible();
  await expect(page.getByText('Awaiting customer confirmation').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close with findings' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirm work done' }).first().click();
  await expect(page.getByText('Thank you. The work is confirmed.')).toBeVisible();
  await expect(page.getByText(/^Customer accepted \d{4}-\d{2}-\d{2}$/).first()).toBeVisible();
});

test('asset manager checks and imports a CSV energy file; the client signs off a monthly report', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('button', { name: /Harbour Foods/ }).click();
  const csv = 'timestamp,generation_kwh,consumption_kwh\n2026-10-03 08:00,2.5,1.1\n2026-10-03 08:15,,1.2\n2026-10-03 08:30,3.1,1.0\n';
  await page.getByLabel('CSV file').setInputFiles({ name: 'portal-export.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Check file' }).click();
  await expect(page.getByText(/File is valid: 3 rows → 3 intervals.*1 empty cells kept as missing/)).toBeVisible();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText(/Imported 3 intervals/)).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: /Harbour Foods facilities/ }).click();
  await page.getByRole('button', { name: /Harbour Foods/ }).click();
  await expect(page.getByRole('button', { name: 'Accept' })).toBeDisabled();
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: /^Review .* report$/ }).click()]);
  await popup.close();
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByText(/report accepted\./)).toBeVisible();
});
