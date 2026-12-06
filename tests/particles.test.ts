import { describe, it, expect } from 'vitest';
import { Engine, DEFAULT_MACROS, PARTICLE_FRAME, replay } from '../src/engine';
import {
  particleBehaviorFor,
  particleGridSize,
  particleLifespanFor,
  particleReleaseFor,
} from '../src/motion';
import { particleFieldData } from '../src/particle-zones';
import { projectSchema, sceneSchema, type SceneManifest } from '../shared/schema';
import { scene } from './fixture';

const particles: SceneManifest = { ...scene, mode: 'particles' };
const take = {
  version: 1 as const,
  scene: particles,
  initial: DEFAULT_MACROS,
  duration: 2,
  events: [
    { time: 0.1, seq: 0, kind: 'noteOn' as const, source: 'k', note: 64, value: 0.9 },
    { time: 0.4, seq: 1, kind: 'burst' as const, source: 'p', x: 0.4, y: 0.6, value: 1 },
    { time: 0.7, seq: 2, kind: 'cc' as const, source: 'm', cc: 1, value: 0.5 },
    { time: 1.2, seq: 3, kind: 'noteOff' as const, source: 'k', note: 64 },
  ],
};
const drain = (e: Engine) => {
  const frames = e.particleFrames;
  e.particleFrames = [];
  return frames;
};

describe('particles mode contracts', () => {
  it('keeps older scenes and projects valid without particle fields', () => {
    const legacy = { version: 1, scene: { ...scene, mode: 'matter' }, take: null };
    expect(projectSchema.safeParse(legacy).success).toBe(true);
    expect(sceneSchema.safeParse(particles).success).toBe(true);
  });
  it('rejects out-of-range particle settings', () => {
    const bad = (patch: object) =>
      sceneSchema.safeParse({ ...particles, regions: [{ ...scene.regions[0], ...patch }] }).success;
    expect(bad({ lifespan: 0.1 })).toBe(false);
    expect(bad({ lifespan: 9 })).toBe(false);
    expect(bad({ release: 1.5 })).toBe(false);
    expect(bad({ particleBehavior: 'melt' })).toBe(false);
    expect(sceneSchema.safeParse({ ...particles, particleGrid: 1024 }).success).toBe(false);
  });
  it('infers a behaviour from the material when none is stored', () => {
    const r = scene.regions[0];
    expect(particleBehaviorFor({ ...r, material: 'rigid' })).toBe('depth');
    expect(particleBehaviorFor({ ...r, material: 'foliage' })).toBe('gravity');
    expect(particleBehaviorFor({ ...r, material: 'water', particleBehavior: 'vortex' })).toBe(
      'vortex',
    );
    expect(particleReleaseFor({ ...r, particleBehavior: 'hold', release: 0.9 })).toBe(0);
    expect(particleReleaseFor({ ...r, material: 'rigid' })).toBe(0.3);
    expect(particleLifespanFor(r)).toBe(2.5);
  });
  it('sizes the grid by the long edge and the aspect ratio', () => {
    expect(particleGridSize(1920, 1080)).toEqual({ cols: 512, rows: 288 });
    expect(particleGridSize(900, 1200, 256)).toEqual({ cols: 192, rows: 256 });
    expect(particleGridSize(10, 10, 9999)).toEqual({ cols: 512, rows: 512 });
  });
});

describe('particles engine control frames', () => {
  it('produces one frame per tick, identical at any render cadence', () => {
    const a = replay(take),
      b = replay(take);
    const fa: Float32Array[] = [],
      fb: Float32Array[] = [];
    for (let t = 0; t <= 2; t += 1 / 30) {
      a.advanceTo(t);
      fa.push(...drain(a));
    }
    for (let t = 0; t <= 2; t += 1 / 60) {
      b.advanceTo(t);
      fb.push(...drain(b));
    }
    a.advanceTo(2);
    b.advanceTo(2);
    fa.push(...drain(a));
    fb.push(...drain(b));
    expect(fa.length).toBe(240);
    expect(fb.length).toBe(240);
    expect(fa.every((f) => f.length === PARTICLE_FRAME)).toBe(true);
    expect(fa.map((f) => Array.from(f))).toEqual(fb.map((f) => Array.from(f)));
  });
  it('records drive, pitch front and fresh impulses', () => {
    const e = replay(take);
    e.advanceTo(0.5);
    const frames = drain(e);
    const last = frames[frames.length - 1];
    expect(last[2]).toBeGreaterThan(0.5); // zone 0 drive follows the held note
    expect(last[8]).toBeCloseTo((64 % 12) / 11); // pitch moves the dissolve front
    // The click starts at tick 48 (t = 0.4) and is present with age 0 exactly once.
    const fresh = frames.filter((f) =>
      Array.from({ length: 12 }, (_, i) => f[24 + i * 4 + 3]).some(
        (age, i) => age === 0 && f[24 + i * 4] === Math.fround(0.4),
      ),
    );
    expect(fresh.length).toBe(1);
  });
  it('does not spawn CPU dust particles in particles mode', () => {
    const e = replay(take);
    e.advanceTo(1);
    expect(e.particles.length).toBe(0);
  });
  it('restarts the GPU epoch on panic and on a new engine', () => {
    const e = new Engine(particles);
    e.advanceTo(0.2);
    const epoch = e.particleEpoch;
    e.add({ time: 0.25, seq: 0, kind: 'panic', source: 'screen' });
    e.advanceTo(0.3);
    expect(e.particleEpoch).not.toBe(epoch);
    expect(e.particleFrames.length).toBe(7); // ticks 30..36: the panic tick restarts the queue
    expect(new Engine(particles).particleEpoch).not.toBe(e.particleEpoch);
  });
  it('queues no frames in the other modes', () => {
    const e = new Engine({ ...scene, mode: 'living' });
    e.advanceTo(1);
    expect(e.particleFrames.length).toBe(0);
  });
  it('bounds the queue when no renderer drains it', () => {
    const e = new Engine(particles);
    e.advanceTo(61);
    expect(e.particleFrames.length).toBe(7200);
    expect(e.particleDesync).toBe(true);
  });
});

describe('particle zone field', () => {
  it('rasterises zones so smaller zones win overlaps, with a seeded hash', () => {
    const big = scene.regions[0];
    const small = {
      ...big,
      id: 'small',
      polygon: [
        [0.4, 0.4],
        [0.6, 0.4],
        [0.6, 0.6],
        [0.4, 0.6],
      ] as [number, number][],
    };
    const manifest = { ...particles, width: 400, height: 200, regions: [small, big] };
    const pixels = new Uint8ClampedArray(512 * 256 * 4).fill(255);
    const field = particleFieldData(manifest, pixels);
    expect(field.cols).toBe(512);
    expect(field.rows).toBe(256);
    const at = (u: number, v: number) =>
      field.zone[(Math.floor(v * field.rows) * field.cols + Math.floor(u * field.cols)) * 4];
    expect(at(0.5, 0.5)).toBe(1); // small zone (index 0) inside the big one
    expect(at(0.25, 0.3)).toBe(2); // big zone only
    expect(at(0.05, 0.05)).toBe(0); // background
    expect(field.home[2]).toBeCloseTo(1); // white pixel luminance
    const again = particleFieldData(manifest, pixels);
    expect(Array.from(again.home.subarray(0, 400))).toEqual(
      Array.from(field.home.subarray(0, 400)),
    );
  });
});

describe('gather behaviour', () => {
  const gatherScene: SceneManifest = {
    ...particles,
    regions: [{ ...scene.regions[0], particleBehavior: 'gather' }],
  };
  const flight = (f: Float32Array, j: 0 | 1) => Array.from(f.subarray(72 + j * 4, 76 + j * 4));

  it('accepts gather and keeps it out of the impulse path', () => {
    expect(sceneSchema.safeParse(gatherScene).success).toBe(true);
    const e = new Engine(gatherScene);
    e.add({ time: 0.1, seq: 0, kind: 'noteOn', source: 'k', note: 64, value: 0.5 });
    e.advanceTo(0.2);
    expect(e.impulses.length).toBe(0);
  });

  it('flies to the gathered layout and back on alternate notes, carrying the previous flight', () => {
    const e = new Engine(gatherScene);
    e.add({ time: 0.1, seq: 0, kind: 'noteOn', source: 'k', note: 64, value: 0.5 });
    e.add({ time: 0.5, seq: 1, kind: 'noteOn', source: 'k', note: 64, value: 0.9 });
    e.advanceTo(0.05);
    expect(flight(drain(e).at(-1)!, 1)[0]).toBe(-1); // nothing yet
    e.advanceTo(0.3);
    const first = flight(drain(e).at(-1)!, 1);
    expect(first[0]).toBeCloseTo(0.2, 5); // age since t = 0.1
    expect(first[1]).toBe(1); // toward the gathered layout
    expect(first[3] % 2).toBe(0); // soft hit: melt
    e.advanceTo(0.6);
    const f = drain(e).at(-1)!;
    expect(flight(f, 0)[1]).toBe(1); // the earlier flight is kept as the starting point
    expect(flight(f, 1)[1]).toBe(0); // and the new one heads back to the photo
    expect(flight(f, 1)[3] % 2).toBe(1); // hard hit: swarm
  });

  it('replays flights identically and clears them on panic', () => {
    const t = {
      ...take,
      scene: gatherScene,
      events: [...take.events, { time: 1.5, seq: 4, kind: 'panic' as const, source: 'screen' }],
    };
    const a = replay(t),
      b = replay(t);
    a.advanceTo(1);
    b.advanceTo(1);
    expect(drain(a).map((f) => Array.from(f))).toEqual(drain(b).map((f) => Array.from(f)));
    a.advanceTo(1.6);
    expect(flight(drain(a).at(-1)!, 1)[0]).toBe(-1);
  });
});

describe('gathered layout', () => {
  const two = {
    ...particles,
    width: 256,
    height: 128,
    particleGrid: 128,
    regions: [
      {
        ...scene.regions[0],
        polygon: [
          [0, 0],
          [0.5, 0],
          [0.5, 1],
          [0, 1],
        ] as [number, number][],
      },
    ],
  };
  // Left half: bright right column of the zone only; everything else black.
  const pixels = new Uint8ClampedArray(128 * 64 * 4);
  for (let y = 0; y < 64; y++)
    for (let x = 48; x < 64; x++) pixels.fill(255, (y * 128 + x) * 4, (y * 128 + x) * 4 + 4);

  it('keeps every grain inside its own zone and is deterministic', () => {
    const field = particleFieldData(two, pixels);
    for (let i = 0; i < field.cols * field.rows; i++) {
      const zone = field.zone[i * 4],
        x = field.gather[i * 4];
      if (zone === 1) expect(x).toBeLessThanOrEqual(0.5 + 1e-6);
      else expect(x).toBeGreaterThanOrEqual(0.5 - 1e-6);
    }
    expect(Array.from(particleFieldData(two, pixels).gather)).toEqual(Array.from(field.gather));
  });

  it('crowds grains onto bright detail', () => {
    const field = particleFieldData(two, pixels);
    let inZone = 0,
      onBright = 0;
    for (let i = 0; i < field.cols * field.rows; i++) {
      if (field.zone[i * 4] !== 1) continue;
      inZone++;
      if (field.gather[i * 4] >= 48 / 128) onBright++;
    }
    // The bright strip is a quarter of the zone but holds most of its grains.
    expect(onBright / inZone).toBeGreaterThan(0.7);
  });
});
