import { describe, it, expect } from 'vitest';
import { scene } from './fixture';
import { sceneSchema, takeSchema } from '../shared/schema';
import { patternTiles, tilePose, buildPatternScene, patternCamera, patternCameraDistance, patternSpace, patternTilt, patternBlock, CAMERA_CYCLE } from '../src/pattern-grid';
import { Engine, replay, DEFAULT_MACROS } from '../src/engine';
import { createApp } from '../server/app';

describe('pattern grid workflow', () => {
  const pattern = () => sceneSchema.parse(buildPatternScene(scene.image, 640, 400));
  it('tiles the image deterministically with six independent playable banks', () => {
    const s = pattern(), tiles = patternTiles(s);
    expect(tiles).toHaveLength(160);
    expect(new Set(tiles.map(t => t.owner)).size).toBe(6);
    expect(tiles).toEqual(patternTiles(s));
    expect(patternTiles({ ...s, seed: 43 })).not.toEqual(tiles);
    expect(tiles.some(t => t.motif < 0)).toBe(true);
    expect(tiles.some(t => t.motif >= 0)).toBe(true);
    expect(() => sceneSchema.parse({ ...s, pattern: { ...s.pattern, columns: 1000 } })).toThrow();
  });
  it('replays CC, keyboard notes and mouse waves identically regardless of render cadence', () => {
    const s = pattern();
    const take = takeSchema.parse({ version: 1, scene: s, initial: DEFAULT_MACROS, duration: 1, events: [
      { time: 0, seq: 0, kind: 'cc', source: 'midi', cc: 1, channel: 1, value: 1 },
      { time: 0.1, seq: 1, kind: 'noteOn', source: 'keyboard', note: 64, value: 1 },
      { time: 0.2, seq: 2, kind: 'pointer', source: 'mouse', x: 0.5, y: 0.5 },
      { time: 0.3, seq: 3, kind: 'burst', source: 'mouse', x: 0.5, y: 0.5, value: 1 },
    ] });
    const a = replay(take), b = replay(take), still = new Engine(s);
    a.advanceTo(1); for (let i = 0; i <= 60; i++) b.advanceTo(i / 60);
    const tiles = patternTiles(s);
    expect(tiles.map(t => tilePose(t, a))).toEqual(tiles.map(t => tilePose(t, b)));
    expect(tiles.map(t => tilePose(t, a))).not.toEqual(tiles.map(t => tilePose(t, still)));
    expect(tilePose(tiles[0], a, true).slice(3, 7).map(Math.abs)).toEqual([0, 0, 0, 1]);
    const disabled = { ...s, regions: s.regions.map(r => ({ ...r, enabled: false })) };
    const off = new Engine(disabled); off.add({ time: 0, seq: 0, kind: 'cc', source: 'm', cc: 1, value: 1 }); off.advanceTo(1);
    expect(tilePose(tiles[0], off).slice(3, 7).map(Math.abs)).toEqual([0, 0, 0, 1]);
  });
  it('lifts played cards toward a perspective camera that frames the grid at rest', () => {
    const s = pattern(), tiles = patternTiles(s), still = new Engine(s), played = new Engine(s);
    played.add({ time: 0, seq: 0, kind: 'cc', source: 'midi', cc: 1, channel: 1, value: 1 });
    played.advanceTo(0.5); still.advanceTo(0.5);
    const bank = tiles.filter(t => t.owner === 0);
    const lift = Math.max(...bank.map(t => tilePose(t, played)[2] - tilePose(t, still)[2]));
    expect(lift).toBeGreaterThan(0.3);
    // Resting cards stay on shallow staggered layers in front of the image plane.
    for (const t of tiles) expect(tilePose(t, still, true)[2]).toBeGreaterThan(0);
    expect(new Set(tiles.map(t => tilePose(t, still, true)[2].toFixed(3))).size).toBeGreaterThan(10);
    // At rest the camera looks straight at the grid from the distance that frames it exactly.
    expect(patternCamera(still, true)).toEqual([0, 0, patternCameraDistance(), 0, 0, 0]);
    expect(Math.tan((30 * Math.PI) / 360) * patternCameraDistance()).toBeCloseTo(1);
    // The drift is a function of engine time only, so replay and export see the same camera.
    const again = new Engine(s); again.advanceTo(0.5);
    expect(patternCamera(still)).toEqual(patternCamera(again));
    still.advanceTo(3);
    expect(patternCamera(still)).not.toEqual(patternCamera(again));
  });
  it('moves the camera through the space and defaults older scenes to push, tilt and blocks', () => {
    const s = pattern();
    // A project saved before these settings existed has only the five grid fields.
    const { columns, rows, density, gap, stagger } = s.pattern!;
    const old = sceneSchema.parse({ ...s, pattern: { columns, rows, density, gap, stagger } });
    expect(patternSpace(old)).toEqual({ camera: 'push', tilt: 18, blocks: true });
    expect(patternTilt({ ...s, pattern: { ...s.pattern!, tilt: 0 } })).toEqual([-0, 0, 0]);
    expect(patternTilt(old)[1]).toBeCloseTo((18 * Math.PI) / 180);
    const at = (camera: 'still' | 'push' | 'orbit' | 'flyby', time: number) => {
      const e = new Engine({ ...s, pattern: { ...s.pattern!, camera } });
      e.macros = { ...e.macros, motion: 0 };
      e.advanceTo(time);
      return patternCamera(e);
    };
    const d = patternCameraDistance(), half = CAMERA_CYCLE / 2;
    expect(at('still', half)).toEqual([0, 0, d, 0, 0, 0]);
    expect(at('push', half)[2]).toBeCloseTo(d * 0.55);
    expect(at('push', 0)[2]).toBeCloseTo(d);
    expect(Math.abs(at('orbit', CAMERA_CYCLE / 4)[0])).toBeGreaterThan(1);
    expect(at('flyby', 0)[0]).toBeCloseTo(-1.6);
    expect(at('flyby', half)[0]).toBeCloseTo(1.6);
    // A full cycle returns to the start, so long takes keep moving smoothly.
    expect(at('orbit', CAMERA_CYCLE)[0]).toBeCloseTo(at('orbit', 0)[0]);
  });
  it('gives motif cards solid blocks at seeded depths', () => {
    const s = pattern(), tiles = patternTiles(s);
    const blocks = tiles.map(t => patternBlock(t, s.seed));
    expect(blocks).toEqual(tiles.map(t => patternBlock(t, s.seed)));
    expect(tiles.map(t => patternBlock(t, s.seed + 1))).not.toEqual(blocks);
    for (const b of blocks) {
      expect(b.size).toBeGreaterThanOrEqual(0.45); expect(b.size).toBeLessThan(0.8);
      expect(b.depth).toBeGreaterThanOrEqual(0.08); expect(b.depth).toBeLessThan(0.38);
      expect(b.lift).toBeGreaterThanOrEqual(0.08); expect(b.lift).toBeLessThan(0.83);
    }
    expect(new Set(blocks.map(b => b.lift.toFixed(2))).size).toBeGreaterThan(20);
  });
  it('streams camera poses alongside card transforms to Blender', async () => {
    const app = createApp();
    try {
      const s = pattern(), tiles = patternTiles(s), engine = new Engine(s);
      const poses = tiles.map(t => tilePose(t, engine)), camera = patternCamera(engine);
      expect((await app.inject({ method: 'PUT', url: '/api/pattern/state/missing', payload: { poses, camera } })).statusCode).toBe(404);
      const { blenderPatternScript } = await import('../shared/blender-pattern');
      const script = blenderPatternScript({ scene: s, tiles, poses, camera, frames: [poses], cameraFrames: [camera] });
      expect(script).toContain("camera_data.type = 'PERSP'");
      expect(script).toContain('math.radians(30)');
      expect(script).not.toContain('ORTHO');
      expect(script).toContain("bpy.data.objects.new('Pattern Grid', None)");
      const flat = blenderPatternScript({ scene: { ...s, pattern: { ...s.pattern!, blocks: false } }, tiles, poses });
      expect(script).toContain('\\"blocks\\":[{');
      expect(flat).toContain('\\"blocks\\":null');
    } finally { await app.close(); }
  });
  it('rejects malformed bridge data, foreign browser origins and missing sessions', async () => {
    const app = createApp();
    try {
      expect((await app.inject({ method: 'POST', url: '/api/pattern/connect', payload: {} })).statusCode).toBe(400);
      expect((await app.inject({ method: 'POST', url: '/api/pattern/connect', headers: { origin: 'https://example.com' }, payload: {} })).statusCode).toBe(403);
      expect((await app.inject({ method: 'PUT', url: '/api/pattern/state/missing', payload: [] })).statusCode).toBe(404);
      expect((await app.inject({ method: 'GET', url: '/api/pattern/state/missing' })).json()).toEqual({ closed: true });
    } finally { await app.close(); }
  });
});
