import { test, expect } from '@playwright/test';

// Runs the GPU particle simulation directly through the Vite module graph, so the
// determinism contract is checked on the real WebGL implementation.
test('particles simulation is deterministic across batching and WebGL contexts', async ({
  page,
}) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { exampleScene } = (await import(
      '/src/fixtures.ts' as string
    )) as typeof import('../../src/fixtures');
    const { SceneRenderer } = (await import(
      '/src/renderer.ts' as string
    )) as typeof import('../../src/renderer');
    const { replay, DEFAULT_MACROS } = (await import(
      '/src/engine.ts' as string
    )) as typeof import('../../src/engine');
    const scene = { ...(await exampleScene('flower')), mode: 'particles' as const };
    const take = {
      version: 1 as const,
      scene,
      initial: DEFAULT_MACROS,
      duration: 5,
      events: [
        { time: 0.2, seq: 0, kind: 'noteOn' as const, source: 'k', note: 60, value: 1 },
        { time: 0.5, seq: 1, kind: 'pointer' as const, source: 'p', x: 0.3, y: 0.4 },
        { time: 0.6, seq: 2, kind: 'burst' as const, source: 'p', x: 0.5, y: 0.5, value: 1 },
        { time: 0.9, seq: 3, kind: 'noteOn' as const, source: 'k', note: 66, value: 0.8 },
        { time: 2.5, seq: 4, kind: 'noteOff' as const, source: 'k', note: 60 },
        { time: 3.0, seq: 5, kind: 'noteOff' as const, source: 'k', note: 66 },
      ],
    };
    const run = async (fps: number, until: number) => {
      const canvas = document.createElement('canvas');
      const renderer = await SceneRenderer.create(canvas, scene);
      renderer.resize(640, 480);
      const engine = replay(take);
      let peak = 0;
      for (let i = 0; i <= Math.round(until * fps); i++) {
        engine.advanceTo(i / fps);
        renderer.render(engine);
        if (i % Math.max(1, Math.round(fps / 4)) === 0)
          peak = Math.max(peak, renderer.particles!.freeCount());
      }
      const out = {
        checksum: renderer.particles!.checksum(),
        free: renderer.particles!.freeCount(),
        peak,
        count: renderer.particles!.count,
      };
      renderer.dispose();
      return out;
    };
    return {
      at30: await run(30, 2),
      at60: await run(60, 2),
      again: await run(30, 2),
      settled: await run(30, 5),
    };
  });
  expect(result.at30.count).toBeGreaterThan(100_000);
  expect(result.at30.peak).toBeGreaterThan(1_000); // the held notes really dissolve zones
  expect(result.at30.checksum).toBe(result.at60.checksum); // cadence independent
  expect(result.at30.checksum).toBe(result.again.checksum); // separate context, same result
  expect(result.settled.free).toBeLessThan(result.at30.peak); // the image reforms after release
});

test('switches to particles mode, records and exports a verified video', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Image as particles', exact: true }).click();
  await expect(page.getByLabel('Particle trails')).toBeVisible();
  await expect(page.getByLabel('Particle behavior', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Record take', exact: true }).click();
  await page.keyboard.down('a');
  await page.waitForTimeout(900);
  await page.keyboard.up('a');
  await page.getByRole('button', { name: 'Play note 64 (D)', exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Stop recording', exact: true }).click();
  await page.getByRole('button', { name: 'Export video', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ready to take with you.' })).toBeVisible({
    timeout: 45_000,
  });
  await expect(page.getByText(/1920 × 1080.*verified frames/)).toBeVisible();
  expect(errors.filter((e) => /shader|WebGL|GL_/i.test(e))).toEqual([]);
});

test('combines three zone modes and restores the original for comparison', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Record take', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: /Left leaf/ }).click();
  await page.getByLabel('Zone mode', { exact: true }).selectOption('matter');
  await expect(page.getByRole('button', { name: /Left leaf/ })).toContainText('Image as matter');
  await expect(page.getByLabel('Particle style', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Right leaf/ }).click();
  await page.getByLabel('Zone mode', { exact: true }).selectOption('particles');
  await expect(page.getByLabel('Particle behavior', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Particle trails', { exact: true })).toBeVisible();
  const result = await page.evaluate(async () => {
    const { exampleScene } = (await import(
      '/src/fixtures.ts' as string
    )) as typeof import('../../src/fixtures');
    const { SceneRenderer } = (await import(
      '/src/renderer.ts' as string
    )) as typeof import('../../src/renderer');
    const { Engine } = (await import(
      '/src/engine.ts' as string
    )) as typeof import('../../src/engine');
    const scene = await exampleScene('flower');
    scene.mode = 'living';
    scene.particleGrid = 128;
    scene.regions[0].mode = 'living';
    scene.regions[1].mode = 'matter';
    scene.regions[2].mode = 'particles';
    const renderer = await SceneRenderer.create(document.createElement('canvas'), scene);
    renderer.resize(640, 480);
    const engine = new Engine(scene);
    engine.add({ time: 0, seq: 0, kind: 'noteOn', source: 'test', note: 66, value: 1 });
    engine.advanceTo(0.5);
    renderer.render(engine);
    const active = {
      photo: renderer.photo.visible,
      matter: renderer.grains.visible,
      particles: renderer.particles?.group.visible,
      activeMatter: Array.from(renderer.grains.geometry.getAttribute('alpha').array).filter(
        (a) => a > 0,
      ).length,
      free: renderer.particles!.freeCount(),
    };
    const gl = renderer.renderer.getContext();
    const pixels = new Uint8Array(640 * 480 * 4);
    gl.readPixels(0, 0, 640, 480, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    renderer.render(engine, true);
    const original = new Uint8Array(pixels.length);
    gl.readPixels(0, 0, 640, 480, gl.RGBA, gl.UNSIGNED_BYTE, original);
    const difference = pixels.reduce((sum, n, i) => sum + Math.abs(n - original[i]), 0);
    const compare = {
      photo: renderer.photo.visible,
      matter: renderer.grains.visible,
      particles: renderer.particles?.group.visible,
    };
    renderer.dispose();
    return { active, compare, difference };
  });
  expect(result.active.photo).toBe(true);
  expect(result.active.matter).toBe(true);
  expect(result.active.particles).toBe(true);
  expect(result.active.activeMatter).toBeGreaterThan(0);
  expect(result.active.activeMatter).toBeLessThan(9000);
  expect(result.active.free).toBeGreaterThan(0);
  expect(result.difference).toBeGreaterThan(10000);
  expect(result.compare).toEqual({ photo: true, matter: false, particles: false });
  expect(errors.filter((e) => /shader|WebGL|GL_/i.test(e))).toEqual([]);
});

test('gather flights are deterministic and move grains to the gathered layout', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { exampleScene } = (await import(
      '/src/fixtures.ts' as string
    )) as typeof import('../../src/fixtures');
    const { SceneRenderer } = (await import(
      '/src/renderer.ts' as string
    )) as typeof import('../../src/renderer');
    const { replay, DEFAULT_MACROS } = (await import(
      '/src/engine.ts' as string
    )) as typeof import('../../src/engine');
    const base = await exampleScene('flower');
    const sceneWith = (particleBehavior: 'gather' | 'hold') => ({
      ...base,
      mode: 'particles' as const,
      particleField: 'hold' as const, // isolate the zones: held notes also drive the background
      regions: base.regions.map((r) => ({ ...r, particleBehavior })),
    });
    const scene = sceneWith('gather');
    const take = (events: { time: number; value: number }[], s = scene) => ({
      version: 1 as const,
      scene: s,
      initial: DEFAULT_MACROS,
      duration: 4,
      events: events.map((e, seq) => ({
        ...e,
        seq,
        kind: 'noteOn' as const,
        source: 'k',
        note: 64,
      })),
    });
    const run = async (t: ReturnType<typeof take>, fps: number, until: number) => {
      const canvas = document.createElement('canvas');
      const renderer = await SceneRenderer.create(canvas, t.scene);
      renderer.resize(640, 480);
      const engine = replay(t);
      for (let i = 0; i <= Math.round(until * fps); i++) {
        engine.advanceTo(i / fps);
        renderer.render(engine);
      }
      const checksum = renderer.particles!.checksum();
      renderer.dispose();
      return checksum;
    };
    const there = take([{ time: 0.2, value: 0.6 }]);
    // The second, hard note lands mid-flight, so the nested flight path is exercised too.
    const twoNotes = [
      { time: 0.2, value: 0.6 },
      { time: 0.9, value: 1 },
    ];
    const back = take(twoNotes);
    return {
      still: await run(take([]), 30, 3),
      there30: await run(there, 30, 3),
      there60: await run(there, 60, 3),
      mid30: await run(back, 30, 1.3),
      mid60: await run(back, 60, 1.3),
      back: await run(back, 30, 4),
      // The same notes on a zone that holds: same breathing, same held-note relief.
      held: await run(take(twoNotes, sceneWith('hold')), 30, 4),
    };
  });
  expect(result.there30).toBe(result.there60);
  expect(result.mid30).toBe(result.mid60);
  expect(result.there30).not.toBe(result.still); // grains really moved
  expect(result.back).toBe(result.held); // and the second note lands them exactly home
  expect(errors.filter((e) => /shader|WebGL|GL_/i.test(e))).toEqual([]);
});
