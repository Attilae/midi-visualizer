import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('prepares 3D Line Art locally and exports the current camera view', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 80;
    canvas.height = 80;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 80, 80);
    ctx.fillStyle = '#122134';
    ctx.fillRect(5, 18, 48, 53);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.getByLabel('Image file').setInputFiles({
    name: 'relief.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data, 'base64'),
  });
  await page.getByLabel('Artwork mode').selectOption('line-art');
  await page.getByRole('button', { name: 'Create 3D line drawing' }).click();
  await expect(page.getByRole('heading', { name: '3D line drawing' })).toBeVisible();
  const svgButton = page.getByRole('button', { name: 'Download SVG' });
  const download = async () => {
    const pending = page.waitForEvent('download');
    await svgButton.click();
    const file = await pending;
    expect(file.suggestedFilename()).toBe('3d-line-art.svg');
    return readFile(await file.path(), 'utf8');
  };
  const original = await download();
  expect(original.match(/M-?\d/g)?.length).toBeGreaterThan(100);
  await page.keyboard.down('d');
  await expect.poll(download).not.toBe(original);
  await page.keyboard.up('d');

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
