import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('draws, downloads, records and exports Plotter Lines', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Plotter Lines', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Plotter Lines controls' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download SVG' })).toBeEnabled({ timeout: 45_000 });
  const svgPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download SVG' }).click();
  const svg = await svgPromise;
  expect(svg.suggestedFilename()).toMatch(/^plotter-\d+x\d+\.svg$/);
  const originalSvg = await readFile(await svg.path(), 'utf8');
  expect(originalSvg.match(/ L /g)?.length).toBeGreaterThan(1000);
  await page.getByLabel('Lines', { exact: true }).evaluate((element) => {
    const input = element as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '10');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('.plotter-count')).toContainText('103 LINES');
  await expect(page.getByRole('button', { name: 'Download SVG' })).toBeEnabled();
  const trimmedPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download SVG' }).click();
  const trimmedSvg = await readFile(await (await trimmedPromise).path(), 'utf8');
  expect(trimmedSvg.match(/ L /g)?.length).toBe(103);
  await page.getByRole('button', { name: 'Record take', exact: true }).click();
  await page.getByRole('button', { name: 'Play note 64 (D)', exact: true }).click();
  await page.getByRole('button', { name: 'Stop recording', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Replay', exact: true })).toBeEnabled();
  await page.getByLabel('Export resolution').selectOption('1280');
  await page.getByRole('button', { name: 'Export video', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ready to take with you.' })).toBeVisible({
    timeout: 45_000,
  });
});

test('prepares a new plotter image locally without an AI key', async ({ page }) => {
  await page.goto('/');
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 80; canvas.height = 80;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 80, 80);
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(40, 40, 25, 0, Math.PI * 2); ctx.fill();
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.getByLabel('Image file').setInputFiles({ name: 'ink.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') });
  await page.getByLabel('Artwork mode').selectOption('plotter');
  await expect(page.getByRole('button', { name: 'Create plotter drawing' })).toBeEnabled();
  await page.getByRole('button', { name: 'Create plotter drawing' }).click();
  await expect(page.getByRole('heading', { name: 'Plotter drawing' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download PNG' })).toBeEnabled({ timeout: 45_000 });
});
