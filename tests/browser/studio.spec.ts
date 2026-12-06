import { test, expect } from '@playwright/test';
test('plays an example, records inputs and exports a verified video', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Image as matter', exact: true }).click();
  await page.getByLabel('Particle style').selectOption('trails');
  await page.getByRole('button', { name: 'Record take', exact: true }).click();
  // Focus remains on Record: physical letter keys must still play the scene.
  await page.keyboard.down('a');
  await page.getByLabel('energy', { exact: true }).fill('0.8');
  await page.keyboard.up('a');
  await page.getByRole('button', { name: 'Play note 64 (D)', exact: true }).click();
  await page.getByRole('button', { name: 'Stop recording', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Replay', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Export video', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ready to take with you.' })).toBeVisible({
    timeout: 45_000,
  });
  await expect(page.getByText(/1920 × 1080.*verified frames/)).toBeVisible();
  const video = page.getByLabel('Exported performance preview');
  await expect(video).toHaveJSProperty('videoWidth', 1920);
  await expect(video).toHaveJSProperty('videoHeight', 1080);
});
test('switches to a different visual vocabulary and edits mappings', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: /Orbital Elastic/ }).click();
  await expect(page.getByRole('heading', { name: 'Orbital study' })).toBeVisible();
  await page.getByLabel('Material response', { exact: true }).selectOption('cloth');
  await expect(page.getByLabel('Material response', { exact: true })).toHaveValue('cloth');
  await page.getByRole('button', { name: 'Lock mapping', exact: true }).click();
  await expect(page.getByLabel('Material response', { exact: true })).toBeDisabled();
});
