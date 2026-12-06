import { describe, expect, it } from 'vitest';
import { scene } from './fixture';
import { sceneSchema, takeSchema } from '../shared/schema';
import { Engine, DEFAULT_MACROS, replay } from '../src/engine';
import { modeAtOwner, ownerAt, zoneOrder } from '../src/zone-modes';
import { particleFieldData } from '../src/particle-zones';

function mixedScene() {
  return sceneSchema.parse({
    ...scene,
    mode: 'living',
    particleGrid: 128,
    regions: ['living', 'matter', 'particles'].map((mode, i) => ({
      ...scene.regions[0],
      id: `zone-${i}`,
      mode,
      polygon: [
        [i / 3, 0],
        [(i + 1) / 3, 0],
        [(i + 1) / 3, 1],
        [i / 3, 1],
      ],
    })),
  });
}

describe('combined zone modes', () => {
  it('preserves independent modes through take serialization and deterministic replay', () => {
    const take = takeSchema.parse(
      JSON.parse(
        JSON.stringify({
          version: 1,
          scene: mixedScene(),
          initial: DEFAULT_MACROS,
          duration: 1,
          events: [{ time: 0, seq: 0, kind: 'burst', source: 'test', x: 0.5, y: 0.5, value: 1 }],
        }),
      ),
    );
    expect(take.scene.regions.map((r) => r.mode)).toEqual(['living', 'matter', 'particles']);
    const a = replay(take),
      b = replay(take);
    a.advanceTo(1);
    for (let i = 0; i <= 60; i++) b.advanceTo(i / 60);
    expect(a.matterPositions).toEqual(b.matterPositions);
    expect(a.particleFrames).toEqual(b.particleFrames);
    let moved = 0;
    for (let i = 0; i < a.matterOwners.length; i++) {
      const active = modeAtOwner(a.scene, a.matterOwners[i]) === 'matter';
      const p = i * 3;
      if (active && a.matterPositions[p] !== a.matterRest[p]) moved++;
      if (!active) expect(a.matterPositions.slice(p, p + 3)).toEqual(a.matterRest.slice(p, p + 3));
    }
    expect(moved).toBeGreaterThan(100);
    expect(a.particleFrames.length).toBe(120);
  });

  it('shows GPU particles only in their assigned zone', () => {
    const s = mixedScene();
    const field = particleFieldData(s, new Uint8ClampedArray(128 * 128 * 4));
    let visible = 0;
    for (let p = 0; p < field.zone.length; p += 4) {
      expect(field.zone[p + 2]).toBe(field.zone[p] === 3 ? 1 : 0);
      visible += field.zone[p + 2];
    }
    expect(visible).toBeGreaterThan(1000);
    expect(visible).toBeLessThan(field.cols * field.rows);
  });

  it('lets smaller foreground zones override larger zones consistently', () => {
    const s = mixedScene();
    s.regions[0].polygon = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    expect(ownerAt(zoneOrder(s), 0.5, 0.5)).toBe(1);
    expect(ownerAt(zoneOrder(s), 0.9, 0.5)).toBe(2);
    const legacy = structuredClone(scene);
    delete legacy.mode;
    const engine = new Engine(legacy);
    engine.advanceTo(0.1);
    expect(engine.particleFrames).toHaveLength(0);
  });
});
