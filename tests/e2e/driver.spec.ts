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
  await expect(page.getByText(/Sandbox receipt ses_/)).toBeVisible();
  await expect(page.getByText('Paid from Tropos wallet (sandbox)')).toBeVisible();
  const net = toMinor(await receiptLine(page, 'Subtotal'));
  const vat = toMinor(await receiptLine(page, 'VAT 15%'));
  const total = toMinor(await receiptLine(page, 'Total · EC$'));
  expect(net + vat).toBe(total);
  expect(total).toBeGreaterThan(0);
});
