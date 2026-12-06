import { test, expect } from '@playwright/test';

test('adds and removes a mesh region', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  const count = page.locator('.mapping-panel .section-heading .count');
  const before = Number(await count.textContent());

  await page.getByLabel('Zone mode').selectOption('mesh');
  await page.getByRole('button', { name: 'Add region', exact: true }).click();
  await expect(count).toHaveText(String(before + 1));
  await expect(page.getByText(`Region ${before + 1}`, { exact: true }).first()).toBeVisible();
  // The new zone inherits the selected zone's mode.
  await expect(page.getByLabel('Zone mode')).toHaveValue('mesh');
  await page.getByRole('button', { name: 'Play note 64 (D)', exact: true }).click();

  await page.getByRole('button', { name: 'Remove selected region', exact: true }).click();
  await expect(count).toHaveText(String(before));
  expect(errors).toEqual([]);
});
