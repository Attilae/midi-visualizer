import { describe, expect, it } from 'vitest';
import { Engine, replay, DEFAULT_MACROS } from '../src/engine';
import { materialFor, particleLayout } from '../src/motion';
import { scene } from './fixture';
import { sceneSchema, takeSchema } from '../shared/schema';
const displacement = (e: Engine) =>
  e.matterPositions.reduce((sum, p, i) => sum + (p - e.matterRest[i]) ** 2, 0);
describe('expressive motion', () => {
  it('infers conservative materials for legacy projects, with explicit overrides', () => {
    expect(materialFor({ ...scene.regions[0], label: 'Trumpet player' })).toBe('rigid');
    expect(materialFor({ ...scene.regions[0], label: 'Ocean waves' })).toBe('water');
    expect(materialFor({ ...scene.regions[0], label: 'Clouds' })).toBe('cloud');
    expect(materialFor({ ...scene.regions[0], material: 'cloth' })).toBe('cloth');
    expect(particleLayout(1600, 900, 42)).toEqual(particleLayout(1600, 900, 42));
    expect(particleLayout(1600, 900, 42)).not.toEqual(particleLayout(1600, 900, 43));
  });
  it('protects rigid subjects while retaining overlapping localized note impulses', () => {
    const s = structuredClone(scene);
    s.regions[0].material = 'rigid';
    const e = new Engine(s);
    e.add({ time: 0, seq: 0, kind: 'noteOn', source: 'midi', note: 60, value: 0.9 });
    e.add({ time: 0.1, seq: 1, kind: 'noteOn', source: 'midi', note: 64, value: 0.5 });
    e.advanceTo(0.3);
    expect(e.states[0].x).toBe(0);
    expect(e.states[0].vx).toBe(0);
    expect(e.impulses).toHaveLength(2);
    expect(e.impulses[0].amplitude).toBeGreaterThan(e.impulses[1].amplitude);
  });
  it('scatters and returns image particles after a released impulse', () => {
    const e = new Engine({ ...scene, mode: 'matter' }, { ...DEFAULT_MACROS, motion: 0 });
    e.add({ time: 0, seq: 0, kind: 'burst', source: 'mouse', x: 0.5, y: 0.5, value: 1 });
    e.advanceTo(0.25);
    const scattered = displacement(e);
    expect(scattered).toBeGreaterThan(0.1);
    e.advanceTo(5);
    expect(displacement(e)).toBeLessThan(scattered * 0.001);
    expect(e.matterPositions.every(Number.isFinite)).toBe(true);
  });
  it('pins disabled particle regions and reset clears drag state', () => {
    const s = structuredClone(scene);
    s.mode = 'matter';
    s.regions[0].enabled = false;
    const e = new Engine(s);
    e.add({ time: 0, seq: 0, kind: 'burst', source: 'mouse', x: 0.5, y: 0.5, value: 1 });
    e.add({ time: 0, seq: 1, kind: 'grab', source: 'mouse', value: 1 });
    e.advanceTo(0.2);
    let pinned = 0;
    e.matterOwners.forEach((owner, i) => {
      if (owner === 0) {
        pinned++;
        expect(e.matterPositions[i * 3]).toBe(e.matterRest[i * 3]);
      }
    });
    expect(pinned).toBeGreaterThan(100);
    e.add({ time: 0.21, seq: 2, kind: 'panic', source: 'screen' });
    e.advanceTo(0.22);
    expect(e.pointer.pressed).toBe(false);
    expect(e.impulses).toHaveLength(0);
  });
  it('replays drag forces, trails mode and particle positions across render cadences', () => {
    const take = takeSchema.parse({
      version: 1,
      scene: { ...scene, mode: 'matter', matterStyle: 'trails' },
      initial: DEFAULT_MACROS,
      duration: 1,
      events: [
        { time: 0.01, seq: 0, kind: 'pointer', source: 'mouse', x: 0.4, y: 0.5 },
        { time: 0.02, seq: 1, kind: 'grab', source: 'mouse', value: 1 },
        { time: 0.1, seq: 2, kind: 'pointer', source: 'mouse', x: 0.6, y: 0.4 },
        { time: 0.2, seq: 3, kind: 'grab', source: 'mouse', value: 0 },
        { time: 0.3, seq: 4, kind: 'noteOn', source: 'midi', note: 72, value: 0.8 },
        { time: 0.4, seq: 5, kind: 'noteOff', source: 'midi', note: 72 },
      ],
    });
    const a = replay(take),
      b = replay(take);
    a.advanceTo(1);
    for (let i = 1; i <= 60; i++) b.advanceTo(i / 60);
    expect(a.matterPositions).toEqual(b.matterPositions);
    expect(a.matterVelocities).toEqual(b.matterVelocities);
    expect(a.pointer.pressed).toBe(false);
    expect(displacement(a)).toBeGreaterThan(0);
    expect(sceneSchema.parse({ ...scene, mode: undefined }).mode).toBeUndefined();
  });
});
