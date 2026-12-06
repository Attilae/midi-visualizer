import { describe, expect, it } from 'vitest';
import {
  defaultGeometricLook,
  geometricCcEdge,
  geometricLookSchema,
  randomGeometricLook,
} from '../shared/geometric';
import { sceneSchema, takeSchema } from '../shared/schema';
import { Engine, DEFAULT_MACROS, replay } from '../src/engine';
import { scene } from './fixture';

describe('Geometric Art look and recording', () => {
  it('triggers once above 64 and rearms at 48', () => {
    let armed = true;
    const triggers: number[] = [];
    for (const value of [0, 63, 64, 80, 49, 48, 50, 127]) {
      const edge = geometricCcEdge(armed, value);
      armed = edge.armed;
      if (edge.trigger) triggers.push(value);
    }
    expect(triggers).toEqual([64, 127]);
  });
  it('generates a valid, repeatable look while preserving freeze and subject controls', () => {
    const source = {
      ...defaultGeometricLook,
      frozen: true as const,
      subjectMode: 'protect' as const,
    };
    const a = randomGeometricLook(source, 123456);
    expect(geometricLookSchema.parse(a)).toEqual(a);
    expect(randomGeometricLook(source, 123456)).toEqual(a);
    expect(a).not.toEqual(source);
    expect(a.frozen).toBe(true);
    expect(a.subjectMode).toBe('protect');
  });

  it('keeps old scenes valid and records a look change that replays on the same tick', () => {
    expect(sceneSchema.safeParse(scene).success).toBe(true);
    const geometric = sceneSchema.parse({
      ...scene,
      mode: 'geometric',
      geometric: defaultGeometricLook,
      geometricRandomizeCc: { cc: 7, channel: 1 },
    });
    const next = randomGeometricLook(defaultGeometricLook, 98765);
    const take = takeSchema.parse({
      version: 1,
      scene: geometric,
      initial: DEFAULT_MACROS,
      duration: 1,
      events: [
        { time: 0.5, seq: 0, kind: 'geometricRandomize', source: 'midi:device', geometric: next },
      ],
    });
    const live = new Engine(geometric);
    live.events = [...take.events];
    const exported = replay(take);
    live.advanceTo(0.49);
    expect(live.geometricLook.seed).toBe(defaultGeometricLook.seed);
    live.advanceTo(0.5);
    for (let frame = 0; frame <= 15; frame++) exported.advanceTo(frame / 30);
    expect(live.geometricLook).toEqual(next);
    expect(exported.geometricLook).toEqual(live.geometricLook);
    expect(exported.geometricRevision).toBe(1);
  });
});
