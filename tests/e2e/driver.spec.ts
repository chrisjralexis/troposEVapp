import { test, expect, type Page } from '@playwright/test';

const toMinor = (s: string) => Math.round(parseFloat(s.replace(/[^0-9.]/g, '')) * 100);

async function signIn(page: Page, url: string) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText('Continue', { exact: true }).click();
}

async function receiptLine(page: Page, label: string) {
  const row = page.getByText(label, { exact: true }).locator('xpath=..');
  return (await row.innerText()).replace(label, '').trim();
}

test('demo build is labelled and never shows a battery % for a manual vehicle', async ({ page }) => {
  await signIn(page, 'http://127.0.0.1:19006/');
  await expect(page.getByText('DEMO DATA')).toBeVisible();
  await page.getByText('Account', { exact: true }).click();
  await page.getByText(/My vehicles|Garage|Vehicles/).first().click();
  await expect(page.getByText('Leaf ZE1')).toBeVisible();
  await expect(page.getByText('ADDED MANUALLY · NO LIVE DATA')).toBeVisible();
});

test('demo charging receipt reconciles net + VAT = total', async ({ page }) => {
  await signIn(page, 'http://127.0.0.1:19006/');
  await page.getByText('Charge', { exact: true }).last().click();
  await page.getByText('Start charging').click();
  await page.waitForTimeout(3000);
  await page.getByText('Stop charging').click();
  const net = toMinor(await receiptLine(page, 'Subtotal'));
  const vat = toMinor(await receiptLine(page, 'VAT 15%'));
  const total = toMinor(await receiptLine(page, 'Total · EC$'));
  expect(net + vat).toBe(total);
});

test('live build charges through the Core API: authorising → charging → priced receipt', async ({ page }) => {
  await signIn(page, 'http://127.0.0.1:8081/');
  await expect(page.getByText('SANDBOX')).toBeVisible();
  await page.getByText('Charge', { exact: true }).last().click();
  await page.getByText('Start charging').click();
  await expect(page.getByText(/AUTHORISING|CONNECTING TO VEHICLE|CHARGING/).first()).toBeVisible();
  await expect(page.getByText('BATTERY LEVEL NOT REPORTED')).toBeVisible();
  await expect(page.getByText('CHARGING', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(2000);
  await page.getByText('Stop charging').click();
  await expect(page.getByText(/Sandbox receipt (R-[A-Z]+-\d{4}-\d{6}|ses_)/)).toBeVisible();
  await expect(page.getByText('Paid from Tropos wallet (sandbox)')).toBeVisible();
  const net = toMinor(await receiptLine(page, 'Subtotal'));
  const vat = toMinor(await receiptLine(page, 'VAT 15%'));
  const total = toMinor(await receiptLine(page, 'Total · EC$'));
  expect(net + vat).toBe(total);
  expect(total).toBeGreaterThan(0);
});

test('live build: a billing complaint on the receipt opens a refund case routed to the operator', async ({ page, request }) => {
  await signIn(page, 'http://127.0.0.1:8081/');
  await page.getByText('Charge', { exact: true }).last().click();
  await page.getByText('Start charging').click();
  await expect(page.getByText('CHARGING', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(2000);
  await page.getByText('Stop charging').click();
  await expect(page.getByText(/Sandbox receipt/)).toBeVisible();
  await page.getByText('Report issue').click();
  await page.getByText('The amount looks wrong').click();
  await page.getByText('Send to REAP operations').click();
  await expect(page.getByText(/CASE CS-[A-Z0-9_]+ OPENED/)).toBeVisible();
  // The operator sees it in the disputes queue with the session's meter evidence.
  const { token } = await (await request.post('http://127.0.0.1:4000/v1/auth/dev-login', { data: { email: 'operator@example.invalid' } })).json();
  const cases = await (await request.get('http://127.0.0.1:4000/v1/support/cases?kind=disputes', { headers: { authorization: `Bearer ${token}` } })).json();
  expect(cases.data.some((c: any) => /amount looks wrong/.test(c.description) && c.evidence)).toBe(true);
});

test('live build: wallet top-up goes through the sandbox payment provider', async ({ page, request }) => {
  const { token } = await (await request.post('http://127.0.0.1:4000/v1/auth/dev-login', { data: { email: 'driver.demo@example.invalid' } })).json();
  const balance = async () => (await (await request.get('http://127.0.0.1:4000/v1/wallet', { headers: { authorization: `Bearer ${token}` } })).json()).balance.amountMinor as number;
  const before = await balance();
  await signIn(page, 'http://127.0.0.1:8081/');
  await page.getByText('Account', { exact: true }).click();
  await page.getByText('Wallet & payment').click();
  await page.getByText(/^Top up/).first().click();
  await page.getByText(/^Add 100\.00/).click();
  await expect(page.getByText(/Top-up successful/)).toBeVisible();
  expect(await balance()).toBe(before + 10_000);
});
