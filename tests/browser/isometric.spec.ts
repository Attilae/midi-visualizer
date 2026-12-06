import { test, expect } from '@playwright/test';
import { isometricProposal, compileIsometric } from '../../server/isometric';
import { BOTANICAL_ISOMETRIC } from '../../shared/isometric-example';
import { scene as source } from '../fixture';

test('creates an image-inspired isometric instrument through preparation and keeps its zones editable', async ({
  page,
}) => {
  const prepared = await compileIsometric(
    isometricProposal({
      title: 'Botanical assemblage',
      summary: 'A sculptural flower with layered petals and veined leaves.',
      background: '#1e2825',
      isometric: BOTANICAL_ISOMETRIC,
    }),
    source.image,
    1,
    1,
    42,
  );
  let requested: { mode?: string; image?: string } = {};
  await page.route('**/api/health', (route) =>
    route.fulfill({ json: { ready: true, model: 'test/vision' } }),
  );
  await page.route('**/api/prepare', (route) => {
    requested = route.request().postDataJSON();
    return route.fulfill({ status: 202, json: { id: 'isometric-test' } });
  });
  await page.route('**/api/jobs/isometric-test', (route) =>
    route.fulfill({ json: { status: 'complete', scene: prepared } }),
  );
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Isometric illustration', exact: true }).click();
  await expect(page.getByLabel('Artwork mode')).toHaveValue('isometric');
  await page.getByRole('button', { name: 'Create isometric illustration', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Download SVG', exact: true })).toBeVisible();
  expect(requested.mode).toBe('isometric');
  expect(requested.image).toMatch(/^data:image\/png/);
  await page.getByRole('button', { name: /Left leaf/ }).click();
  await expect(page.getByLabel('Assembly motion')).toHaveValue('rotate');
  await page.getByLabel('Assembly motion').selectOption('float');
  await expect(page.getByLabel('Assembly motion')).toHaveValue('float');
  await page.getByLabel('Zone mode', { exact: true }).selectOption('matter');
  await expect(page.getByRole('button', { name: /Left leaf/ })).toContainText('Image as matter');
  await page.getByLabel('Zone mode', { exact: true }).selectOption('isometric');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download SVG', exact: true }).click();
  expect((await downloadPromise).suggestedFilename()).toMatch(/isometric\.svg$/);
  await page.screenshot({ path: '/tmp/isometric-studio.png', fullPage: true });
});

test('animates actual assembly layers deterministically and exports verified video', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { exampleScene } = (await import(
      '/src/fixtures.ts' as string
    )) as typeof import('../../src/fixtures');
    const { SceneRenderer } = (await import(
      '/src/renderer.ts' as string
    )) as typeof import('../../src/renderer');
    const { replay } = (await import(
      '/src/engine.ts' as string
    )) as typeof import('../../src/engine');
    const { exportTake } = (await import(
      '/src/export.ts' as string
    )) as typeof import('../../src/export');
    const scene = await exampleScene('isometric');
    const take = {
      version: 1 as const,
      scene,
      initial: { energy: 0.8, motion: 0, depth: 0 },
      duration: 0.3,
      events: [{ time: 0, seq: 0, kind: 'cc' as const, source: 'test', cc: 3, value: 1 }],
    };
    const canvas = document.createElement('canvas');
    const renderer = await SceneRenderer.create(canvas, scene);
    renderer.resize(640, 480);
    const engine = replay(take);
    engine.advanceTo(0.3);
    renderer.render(engine);
    const rotations = scene.regions.map(
      (r) => renderer.scene.getObjectByName(`assembly:${r.id}`)!.rotation.z,
    );
    const a = canvas.toDataURL();
    const replayed = replay(take);
    for (let i = 0; i <= 18; i++) replayed.advanceTo(i / 60);
    renderer.render(replayed);
    const same = a === canvas.toDataURL();
    renderer.render(replayed, true);
    const differentOriginal = a !== canvas.toDataURL();
    renderer.dispose();
    const video = await exportTake(take, {
      width: 640,
      height: 360,
      signal: new AbortController().signal,
      onProgress: () => {},
    });
    return {
      rotations,
      same,
      differentOriginal,
      frames: video.frames,
      bytes: video.blob.size,
      width: video.width,
      height: video.height,
    };
  });
  expect(result.rotations[0]).toBe(0);
  expect(result.rotations[2]).toBeGreaterThan(0.01);
  expect(result.rotations[3]).toBe(0);
  expect(result.rotations[4]).toBe(0);
  expect(result.same).toBe(true);
  expect(result.differentOriginal).toBe(true);
  expect(result.frames).toBe(9);
  expect(result.bytes).toBeGreaterThan(1000);
  expect([result.width, result.height]).toEqual([640, 360]);
  expect(errors.filter((m) => /shader|WebGL|GL_/i.test(m))).toEqual([]);
});

test('isometric preview remains legible on mobile and under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/artifacts/isometric/preview.html');
  await expect(page.getByRole('img')).toBeVisible();
  await page.screenshot({ path: '/tmp/isometric-mobile.png', fullPage: true });
});
