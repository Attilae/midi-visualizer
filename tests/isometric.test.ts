import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import sharp from 'sharp';
import { BOTANICAL_ISOMETRIC } from '../shared/isometric-example';
import { isometricPlanSchema, isometricProposalSchema } from '../shared/isometric-schema';
import { buildIsometric } from '../shared/isometric';
import { compileIsometric, isometricProposal } from '../server/isometric';
import { OpenRouterPlanner } from '../server/planner';
import { createApp } from '../server/app';
import { sceneSchema } from '../shared/schema';
import { scene } from './fixture';
import { Engine } from '../src/engine';

const design = {
  title: 'Botanical assemblage',
  summary:
    'A layered botanical sculpture, inspired by the uploaded flower, on a machined display base.',
  background: '#1e2825',
  isometric: BOTANICAL_ISOMETRIC,
};
afterEach(() => vi.unstubAllGlobals());

describe('isometric illustration', () => {
  it('builds a detailed shaded SVG with stable layers, fitted contours and attachment pivots', async () => {
    const plan = isometricPlanSchema.parse(BOTANICAL_ISOMETRIC);
    expect(plan.assemblies.reduce((n, a) => n + a.parts.length, 0)).toBeGreaterThanOrEqual(50);
    const asset = buildIsometric(plan, '<script>title</script>', design.background);
    expect(asset.svg).toContain('&lt;script&gt;title');
    expect(asset.svg).not.toContain('<script>');
    expect(asset.svg).not.toMatch(/<image|href=|onload=/);
    expect(asset.layers).toHaveLength(5);
    expect(asset.order).toHaveLength(5);
    for (const layer of asset.layers) {
      expect(layer.svg).not.toContain('<rect');
      expect(layer.polygon.length).toBeGreaterThanOrEqual(3);
      expect(layer.polygon.length).toBeLessThanOrEqual(80);
      for (const point of [...layer.polygon, layer.pivot])
        for (const n of point) {
          expect(n).toBeGreaterThan(0);
          expect(n).toBeLessThan(1);
        }
    }
    const png = await sharp(Buffer.from(asset.svg)).png().toBuffer();
    expect((await sharp(png).metadata()).width).toBe(1200);
    const stats = await sharp(png).stats();
    expect(stats.channels[0].stdev).toBeGreaterThan(10);
  });
  it('validates geometry budgets and requires a one-to-one zone plan', () => {
    expect(
      isometricPlanSchema.safeParse({
        ...BOTANICAL_ISOMETRIC,
        assemblies: [{ ...BOTANICAL_ISOMETRIC.assemblies[0], parts: [] }],
      }).success,
    ).toBe(false);
    expect(sceneSchema.safeParse({ ...scene, mode: 'isometric' }).success).toBe(false);
    expect(sceneSchema.safeParse({ ...scene, isometric: BOTANICAL_ISOMETRIC }).success).toBe(false);
    expect(z.toJSONSchema(isometricProposalSchema).properties).toHaveProperty('isometric');
  });
  it('compiles a raster preview and preserves the inspiration and editable vector geometry', async () => {
    const compiled = await compileIsometric(isometricProposal(design), scene.image, 1, 1, 42);
    expect(compiled.mode).toBe('isometric');
    expect(compiled.regions.map((r) => r.label)).toContain('Left leaf');
    expect(compiled.regions[0].material).toBe('rigid');
    expect(compiled.inspiration?.image).toBe(scene.image);
    const engine = new Engine(compiled);
    engine.add({
      time: 0,
      seq: 0,
      kind: 'noteOn',
      source: 'test',
      note: compiled.regions[2].noteMin,
      value: 1,
    });
    engine.advanceTo(0.1);
    expect(engine.states[2].held).toBe(1);
    expect(engine.states[3].held).toBe(0);
    expect(engine.states[4].held).toBe(0);
    expect(compiled.width).toBe(1200);
    expect(sceneSchema.parse(JSON.parse(JSON.stringify(compiled)))).toEqual(compiled);
  });
  it('asks the vision model for bounded image-inspired geometry and compiles its zones', async () => {
    const mock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(design) } }],
          }),
        ),
    );
    vi.stubGlobal('fetch', mock);
    const planned = await new OpenRouterPlanner('test-key', 'test/model').plan(
      scene.image,
      'Sculptural calendula',
      new AbortController().signal,
      'isometric',
    );
    const request = JSON.parse(
      (mock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
    );
    expect(request.max_tokens).toBe(16000);
    expect(request.response_format.json_schema.schema.properties.isometric).toBeDefined();
    expect(request.messages[1].content[1].image_url.url).toBe(scene.image);
    expect(planned.regions).toHaveLength(5);
    expect(planned.isometric).toEqual(BOTANICAL_ISOMETRIC);
  });
  it('runs an uploaded image through the job API into an isometric instrument', async () => {
    const planner = { plan: vi.fn(async () => isometricProposal(design)) };
    const app = createApp({ planner });
    try {
      const png = await sharp({
        create: { width: 16, height: 16, channels: 3, background: '#6e895b' },
      })
        .png()
        .toBuffer();
      const response = await app.inject({
        method: 'POST',
        url: '/api/prepare',
        payload: { image: `data:image/png;base64,${png.toString('base64')}`, mode: 'isometric' },
      });
      expect(response.statusCode).toBe(202);
      const { id } = response.json();
      await vi.waitFor(async () =>
        expect((await app.inject({ method: 'GET', url: `/api/jobs/${id}` })).json().status).toBe(
          'complete',
        ),
      );
      const result = (await app.inject({ method: 'GET', url: `/api/jobs/${id}` })).json();
      expect(sceneSchema.parse(result.scene).mode).toBe('isometric');
      expect(result.scene.regions).toHaveLength(5);
      expect(planner.plan).toHaveBeenCalledWith(
        expect.any(String),
        '',
        expect.any(AbortSignal),
        'isometric',
      );
    } finally {
      await app.close();
    }
  });
});
