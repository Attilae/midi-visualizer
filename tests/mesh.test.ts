import { afterEach, describe, expect, it, vi } from 'vitest';
import { proposal, scene } from './fixture';
import { projectSchema, sceneSchema } from '../shared/schema';
import { Engine } from '../src/engine';
import { insidePolygon } from '../src/motion';
import { modeAtOwner, ownerAt, zoneOrder } from '../src/zone-modes';
import {
  buildMeshGeometry,
  MESH_DISPLACEMENT_CAP,
  meshDrives,
  meshOffset,
  shatterAt,
} from '../src/mesh-geometry';
import { OpenRouterPlanner } from '../server/planner';

const meshScene = (patch: Record<string, unknown> = {}) =>
  sceneSchema.parse({ ...scene, width: 300, height: 200, mode: 'mesh', ...patch });

afterEach(() => vi.unstubAllGlobals());

describe('mesh mode contracts', () => {
  it('accepts mesh as a scene and zone mode and keeps older projects valid', () => {
    expect(sceneSchema.safeParse(meshScene()).success).toBe(true);
    const zoned = { ...scene, regions: [{ ...scene.regions[0], mode: 'mesh' }] };
    expect(sceneSchema.safeParse(zoned).success).toBe(true);
    expect(projectSchema.safeParse({ version: 1, scene, take: null }).success).toBe(true);
  });

  it('builds the same mesh for the same seed and a different one for another seed', () => {
    const a = buildMeshGeometry(meshScene());
    const b = buildMeshGeometry(meshScene());
    const c = buildMeshGeometry(meshScene({ seed: 7 }));
    expect(a.triangles.length).toBeGreaterThan(300);
    expect(Array.from(a.vertices)).toEqual(Array.from(b.vertices));
    expect(Array.from(a.triangles)).toEqual(Array.from(b.triangles));
    expect(Array.from(c.vertices)).not.toEqual(Array.from(a.vertices));
  });

  it('only meshes zones whose mode is mesh, and every facet belongs to one', () => {
    const region = { ...scene.regions[0], mode: 'mesh' as const };
    const s = meshScene({ mode: 'living', regions: [region] });
    const g = buildMeshGeometry(s);
    const order = zoneOrder(s);
    expect(g.triangles.length).toBeGreaterThan(0);
    for (let t = 0; t < g.triangleOwners.length; t++) {
      const cx = g.centroids[t * 2],
        cy = g.centroids[t * 2 + 1];
      expect(g.triangleOwners[t]).toBe(0);
      expect(insidePolygon(cx, cy, region.polygon)).toBe(true);
      expect(modeAtOwner(s, ownerAt(order, cx, cy))).toBe('mesh');
    }
    expect(buildMeshGeometry(meshScene({ mode: 'living' })).triangles.length).toBe(0);
  });

  it('caps displacement and keeps rigid zones still', () => {
    const e = new Engine(meshScene());
    e.macros.energy = 1;
    e.macros.motion = 1;
    for (let i = 0; i < 8; i++)
      e.add({ time: 0, seq: i, kind: 'burst', source: 'test', x: 0.5, y: 0.5, value: 1 });
    e.advanceTo(0.15);
    const drives = meshDrives(e);
    const out: [number, number] = [0, 0];
    let largest = 0;
    for (let x = 0.3; x <= 0.7; x += 0.01) {
      meshOffset(x, 0.52, drives[0], e, false, out);
      largest = Math.max(largest, Math.hypot(out[0], out[1]));
    }
    expect(largest).toBeGreaterThan(0);
    expect(largest).toBeLessThanOrEqual(MESH_DISPLACEMENT_CAP + 1e-9);
    expect(shatterAt(0.5, 0.5, e)).toBeGreaterThan(0);
    expect(meshOffset(0.52, 0.52, drives[0], e, true, out)).toEqual([0, 0]);

    const rigid = new Engine(
      meshScene({ regions: [{ ...scene.regions[0], material: 'rigid' }] }),
    );
    rigid.add({ time: 0, seq: 0, kind: 'burst', source: 'test', x: 0.5, y: 0.5, value: 1 });
    rigid.advanceTo(0.15);
    expect(meshOffset(0.52, 0.52, meshDrives(rigid)[0], rigid, false, out)).toEqual([0, 0]);
  });

  it('settles back to rest after the impulse life', () => {
    const e = new Engine(meshScene());
    e.add({ time: 0, seq: 0, kind: 'burst', source: 'test', x: 0.5, y: 0.5, value: 1 });
    e.advanceTo(4);
    expect(shatterAt(0.5, 0.5, e)).toBe(0);
  });

  it('queues no particle frames in mesh mode', () => {
    const e = new Engine(meshScene());
    e.advanceTo(1);
    expect(e.particleFrames.length).toBe(0);
  });

  it('describes mesh mode to the vision model', async () => {
    const mock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(proposal) } }],
          }),
        ),
    );
    vi.stubGlobal('fetch', mock);
    await new OpenRouterPlanner('test-key', 'test/model').plan(
      scene.image,
      'Mesh test',
      new AbortController().signal,
      'mesh',
    );
    const request = JSON.parse(
      (mock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
    );
    expect(request.messages[0].content).toContain('The requested mode is mesh');
    expect(request.messages[0].content).toContain('Delaunay');
  });
});
