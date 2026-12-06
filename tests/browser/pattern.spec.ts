import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

test('pattern grid hands tiles to PatternGen and returns edited artwork', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Pattern grid', exact: true }).click();
  await expect(page.getByLabel('Grid columns')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  await mkdir('artifacts/pattern', { recursive: true });
  await page.screenshot({ path: 'artifacts/pattern/grid-desktop.png', fullPage: true });
  await page.getByRole('button', { name: 'Edit in PatternGen', exact: true }).click();
  const frame = page.frameLocator('iframe[title="PatternGen editor"]');
  await expect(frame.getByRole('button', { name: 'GENERATE', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Send image tiles to PatternGen', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('image tiles sent');
  await page.screenshot({ path: 'artifacts/pattern/editor-desktop.png', fullPage: true });
  await frame.getByRole('button', { name: 'Return artwork', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit in PatternGen', exact: true })).toBeVisible();
  await expect(page.getByLabel('Pattern density')).toHaveValue('0');
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Record take', exact: true }).click();
  await page.keyboard.down('a'); await page.waitForTimeout(500); await page.keyboard.up('a');
  await page.getByRole('button', { name: 'Stop recording', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Blender scene + take', exact: true }).click();
  await (await download).saveAs('artifacts/pattern/recorded-scene.py');
  expect(errors).toEqual([]);
  await page.setViewportSize({ width: 640, height: 1000 });
  await page.screenshot({ path: 'artifacts/pattern/grid-small.png', fullPage: true });
});

test('builds and streams a live Blender scene when Blender MCP is connected', async ({ page }) => {
  test.skip(!process.env.TEST_BLENDER, 'Requires an open Blender MCP server');
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Pattern grid', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Send to Blender', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Disconnect Blender', exact: true })).toBeVisible({ timeout: 30000 });
  await page.keyboard.down('a'); await page.waitForTimeout(1000); await page.keyboard.up('a');
  await page.getByRole('button', { name: 'Disconnect Blender', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Send to Blender', exact: true })).toBeVisible();
});

test('uploads into a local six-bank grid and exports a verified video', async ({ page }) => {
  const { default: sharp } = await import('sharp');
  const png = await sharp({ create: { width: 640, height: 400, channels: 4, background: '#3b6350' } }).png().toBuffer();
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  await page.locator('input[type=file][accept="image/png,image/jpeg,image/webp"]').setInputFiles({ name: 'grid-test.png', mimeType: 'image/png', buffer: png });
  await page.getByLabel('Artwork mode', { exact: true }).selectOption('pattern');
  await page.getByRole('button', { name: 'Create pattern grid', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  await expect(page.getByText('Grid bank 6', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Record take', exact: true }).click();
  await page.keyboard.down('a'); await page.waitForTimeout(400); await page.keyboard.up('a');
  await page.getByRole('button', { name: 'Stop recording', exact: true }).click();
  await page.getByRole('button', { name: 'Export video', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ready to take with you.' })).toBeVisible({ timeout: 45000 });
  await expect(page.getByText(/1920 × 1080.*verified frames/)).toBeVisible();
});
