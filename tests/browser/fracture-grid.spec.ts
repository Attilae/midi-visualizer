import { expect, test } from '@playwright/test';

test('renders an animated fracture grid from an uploaded photograph', async ({ page }) => {
  const shaderErrors: string[] = [];
  page.on('console', (msg) => {
    if (/shader error/i.test(msg.text())) shaderErrors.push(msg.text());
  });
  await page.goto('/');
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const ramp = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    ramp.addColorStop(0, 'blue');
    ramp.addColorStop(1, 'orange');
    ctx.fillStyle = ramp;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL().split(',')[1];
  });
  await page.getByLabel('Image file').setInputFiles({
    name: 'gradient.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data, 'base64'),
  });
  await page.getByLabel('Artwork mode').selectOption('fracture-grid');
  await page.getByRole('button', { name: 'Create fracture grid' }).click();
  await expect(page.getByRole('heading', { name: 'Fracture Grid' })).toBeVisible();
  const frame = () =>
    page
      .locator('canvas')
      .first()
      .evaluate((c) => c.toDataURL());
  const initial = await frame();
  await expect.poll(frame).not.toBe(initial);
  expect(shaderErrors).toEqual([]);
});
