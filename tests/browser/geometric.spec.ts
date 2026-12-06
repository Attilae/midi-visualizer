import { test, expect } from '@playwright/test';

test('creates, edits, randomizes, records and replays a geometric artwork', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Geometric Art', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Geometric Art controls' })).toBeVisible();
  const canvas = page.locator('canvas').first();
  await expect
    .poll(() => canvas.evaluate((el) => (el as HTMLCanvasElement).toDataURL().length))
    .toBeGreaterThan(1000);
  const seed = page.locator('.geometric-seed');
  await expect(seed).toContainText('000024');
  await page.getByRole('button', { name: 'Randomize all', exact: true }).click();
  await expect(seed).not.toContainText('000024');
  await page.getByText('Signal layers', { exact: false }).click();
  await expect(page.getByLabel('Dither print')).toBeVisible();
  await page.getByRole('button', { name: 'Record take', exact: true }).click();
  await page.getByRole('button', { name: 'Randomize all', exact: true }).click();
  await page.getByRole('button', { name: 'Stop recording', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Replay', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Replay', exact: true }).click();
  await page.getByRole('button', { name: 'Replay', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await page.getByRole('button', { name: 'Save project', exact: true }).click();
  await page.getByLabel('Export resolution').selectOption('1280');
  await page.getByRole('button', { name: 'Export video', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ready to take with you.' })).toBeVisible({
    timeout: 45_000,
  });
});
