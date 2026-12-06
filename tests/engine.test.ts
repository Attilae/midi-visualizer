import { describe, it, expect } from 'vitest';
import { Engine, DEFAULT_MACROS, replay } from '../src/engine';
import { scene } from './fixture';
import { sceneSchema, takeSchema, proposalSchema } from '../shared/schema';
describe('performance engine', () => {
  it('releases one voice without stopping the same note on another channel', () => {
    const e = new Engine(scene);
    e.add({ time: 0, seq: 0, kind: 'noteOn', source: 'midi:1', channel: 1, note: 60, value: 0.9 });
    e.add({
      time: 0.1,
      seq: 1,
      kind: 'noteOn',
      source: 'midi:1',
      channel: 2,
      note: 60,
      value: 0.6,
    });
    e.add({ time: 0.2, seq: 2, kind: 'noteOff', source: 'midi:1', channel: 1, note: 60 });
    e.advanceTo(0.5);
    expect(e.states[0].held).toBe(0.6);
    e.add({ time: 0.6, seq: 3, kind: 'noteOff', source: 'midi:1', channel: 2, note: 60 });
    e.advanceTo(2);
    expect(e.states[0].held).toBe(0);
    expect(e.states[0].value).toBeLessThan(0.01);
  });
  it('tracks repeated note-ons until corresponding releases arrive', () => {
    const e = new Engine(scene);
    for (let i = 0; i < 2; i++)
      e.add({ time: 0, seq: i, kind: 'noteOn', source: 'midi', channel: 1, note: 60, value: 0.8 });
    e.add({ time: 0.1, seq: 2, kind: 'noteOff', source: 'midi', channel: 1, note: 60 });
    e.advanceTo(0.2);
    expect(e.states[0].held).toBe(0.8);
  });
  it('replays the same state regardless of render cadence', () => {
    const take = {
      version: 1 as const,
      scene,
      initial: DEFAULT_MACROS,
      duration: 2,
      events: [
        { time: 0.05, seq: 0, kind: 'noteOn' as const, source: 'keyboard', note: 60, value: 0.8 },
        { time: 0.2, seq: 1, kind: 'pointer' as const, source: 'mouse', x: 0.25, y: 0.7 },
        { time: 0.4, seq: 2, kind: 'noteOff' as const, source: 'keyboard', note: 60 },
        { time: 0.6, seq: 3, kind: 'burst' as const, source: 'mouse', x: 0.3, y: 0.5, value: 0.9 },
      ],
    };
    const a = replay(take),
      b = replay(take);
    a.advanceTo(1.5);
    for (let i = 0; i <= 90; i++) b.advanceTo(i / 60);
    expect(a.states).toEqual(b.states);
    expect(a.particles).toEqual(b.particles);
    expect(a.pointer).toEqual(b.pointer);
  });
  it('filters CC by channel, applies smoothing, and panic clears sustained values', () => {
    const s = structuredClone(scene);
    s.regions[0].channel = 2;
    const e = new Engine(s);
    e.add({ time: 0, seq: 0, kind: 'cc', source: 'midi', channel: 1, cc: 1, value: 1 });
    e.advanceTo(0.2);
    expect(e.states[0].cc).toBeNull();
    e.add({ time: 0.3, seq: 1, kind: 'cc', source: 'midi', channel: 2, cc: 1, value: 0.7 });
    e.advanceTo(0.6);
    expect(e.states[0].value).toBeCloseTo(0.7, 2);
    e.add({ time: 0.7, seq: 2, kind: 'panic', source: 'screen' });
    e.advanceTo(0.8);
    expect(e.states[0].cc).toBeNull();
    expect(e.particles).toHaveLength(0);
  });
});
describe('untrusted scene and project contracts', () => {
  it('rejects invalid coordinates, unsafe image URLs and duplicate region IDs', () => {
    expect(
      sceneSchema.safeParse({ ...scene, image: 'https://example.com/image.png' }).success,
    ).toBe(false);
    const invalid = structuredClone(scene);
    invalid.regions[0].polygon[0][0] = 4;
    expect(sceneSchema.safeParse(invalid).success).toBe(false);
    expect(
      sceneSchema.safeParse({ ...scene, regions: [scene.regions[0], scene.regions[0]] }).success,
    ).toBe(false);
  });
  it('rejects reversed note ranges and events beyond the take', () => {
    expect(
      proposalSchema.safeParse({
        title: 'x',
        summary: 'x',
        background: '#000000',
        regions: [{ ...scene.regions[0], noteMin: 90, noteMax: 20 }],
      }).success,
    ).toBe(false);
    expect(
      takeSchema.safeParse({
        version: 1,
        scene,
        initial: DEFAULT_MACROS,
        duration: 1,
        events: [{ time: 2, seq: 0, kind: 'panic', source: 'screen' }],
      }).success,
    ).toBe(false);
  });
});
