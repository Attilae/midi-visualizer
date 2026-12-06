import { hasMode, modeFor, modeAtOwner, ownerAt, zoneOrder } from './zone-modes';
import type { InputEvent, PerformanceTake, SceneManifest } from '../shared/schema';
import { defaultGeometricLook, type GeometricLook } from '../shared/geometric';
import { boundsOf, materialFor, particleBehaviorFor, particleLayout } from './motion';
export const STEP = 1 / 120;
export const DEFAULT_MACROS = { energy: 0.55, motion: 0.4, depth: 0.3 };
export type Macros = typeof DEFAULT_MACROS;
export type RegionState = {
  value: number;
  held: number;
  cc: number | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
};
export type Particle = {
  x: number;
  y: number;
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
};
export type Impulse = { x: number; y: number; amplitude: number; started: number; region: number };
// One GPU particle step consumes exactly one control frame. Layout (floats):
// 0 tick · 1 time · 2..7 zone drives · 8..13 zone front origins · 14..17 pointer x,y,vx,vy
// 18 pointer pressed · 19..21 energy, motion, depth · 22 mean drive · 23 unused
// 24..71 twelve impulses as x, y, amplitude, age (age < 0 = empty slot)
// 72..119 gather flights: per zone, the previous then the current flight, each as
// age (< 0 = none), target layout (0 photo, 1 gathered), splash, seed * 2 + swarm
export const PARTICLE_FRAME = 120;
export type GatherFlight = {
  start: number;
  target: 0 | 1;
  splash: number;
  seed: number;
  swarm: boolean;
};
export const PARTICLE_QUEUE_LIMIT = 7200;
let particleEpochs = 0;
export class Engine {
  scene: SceneManifest;
  geometricLook: GeometricLook;
  geometricRevision = 0;
  plotterRevealCc: number | null = null;
  plotterPulses: { region: number; started: number; strength: number }[] = [];
  time = 0;
  tick = 0;
  cursor = 0;
  events: InputEvent[] = [];
  macros: Macros;
  pointer = { x: 0.5, y: 0.5, vx: 0, vy: 0, pressed: false };
  states: RegionState[];
  particles: Particle[] = [];
  impulses: Impulse[] = [];
  matterRest: Float32Array;
  matterPositions: Float32Array;
  matterVelocities: Float32Array;
  matterOwners: Int8Array;
  /** Pending control frames for the GPU particle simulation, drained by the renderer. */
  particleFrames: Float32Array[] = [];
  /** Changes whenever the GPU particle state must restart from the image. */
  particleEpoch = ++particleEpochs;
  /** Set when frames were dropped; the renderer then restarts the simulation. */
  particleDesync = false;
  private particleFronts = [0, 0, 0, 0, 0, 0];
  /** Per zone: the previous and the current gather flight. */
  gatherFlights: [GatherFlight | null, GatherFlight | null][] = Array.from({ length: 6 }, () => [
    null,
    null,
  ]);
  private notes = new Map<string, { note: number; channel: number; velocity: number }[]>();
  private randomState: number;
  private lastPointerTime = -1;
  private bounds;
  private materials;
  private flows;
  constructor(scene: SceneManifest, initial = DEFAULT_MACROS) {
    this.scene = scene;
    this.geometricLook = structuredClone(scene.geometric ?? defaultGeometricLook);
    this.macros = { ...initial };
    this.states = scene.regions.map(() => ({
      value: 0,
      held: 0,
      cc: null,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      phase: 0,
    }));
    this.randomState = scene.seed || 1;
    this.bounds = scene.regions.map((r) => boundsOf(r.polygon));
    this.materials = scene.regions.map(materialFor);
    this.flows = scene.regions.map((r) => {
      const angle = ((r.flowAngle ?? 0) * Math.PI) / 180;
      return [Math.cos(angle), Math.sin(angle)];
    });
    this.matterRest = particleLayout(scene.width, scene.height, scene.seed);
    this.matterPositions = this.matterRest.slice();
    this.matterVelocities = new Float32Array(this.matterRest.length);
    this.matterOwners = new Int8Array(this.matterRest.length / 3).fill(-1);
    const order = zoneOrder(scene);
    if (hasMode(scene, 'matter'))
      for (let i = 0; i < this.matterOwners.length; i++) {
        this.matterOwners[i] = ownerAt(order, this.matterRest[i * 3], this.matterRest[i * 3 + 1]);
      }
  }
  private random() {
    this.randomState = (Math.imul(1664525, this.randomState) + 1013904223) >>> 0;
    return this.randomState / 4294967296;
  }
  add(event: InputEvent) {
    this.events.push(event);
  }
  advanceTo(time: number) {
    const target = Math.floor((time + 1e-9) / STEP);
    while (this.tick < target) {
      this.time = ++this.tick * STEP;
      while (this.cursor < this.events.length && this.events[this.cursor].time <= this.time + 1e-9)
        this.apply(this.events[this.cursor++]);
      this.step();
    }
  }
  private excite(x: number, y: number, strength: number, region = -1) {
    this.impulses.push({ x, y, amplitude: strength, started: this.time, region });
    if (this.impulses.length > 12) this.impulses.shift();
    if (hasMode(this.scene, 'matter')) {
      const radius = 0.1 + this.macros.energy * 0.22;
      for (let i = 0; i < this.matterOwners.length; i++) {
        const owner = this.matterOwners[i];
        if (modeAtOwner(this.scene, owner) !== 'matter') continue;
        if (owner >= 0 && !this.scene.regions[owner].enabled) continue;
        const p = i * 3,
          dx = this.matterPositions[p] - x,
          dy = this.matterPositions[p + 1] - y;
        const d2 = dx * dx + dy * dy,
          falloff = Math.exp(-d2 / (radius * radius));
        const angle = Math.atan2(dy, dx) + 0.25;
        const amount = owner < 0 ? 1 : this.scene.regions[owner].strength;
        const force = strength * amount * (0.1 + this.macros.energy * 0.7) * falloff;
        this.matterVelocities[p] += Math.cos(angle) * force;
        this.matterVelocities[p + 1] += Math.sin(angle) * force;
        this.matterVelocities[p + 2] += Math.sin(i * 2.399) * force * 0.8;
      }
    }
  }
  private apply(e: InputEvent) {
    if (e.kind === 'geometricRandomize' && e.geometric) {
      this.geometricLook = structuredClone(e.geometric);
      this.geometricRevision++;
    }
    const key = `${e.source}:${e.channel ?? 0}:${e.note ?? 0}`;
    if (e.kind === 'noteOn') {
      const note = e.note ?? 60,
        velocity = e.value ?? 1;
      const voices = this.notes.get(key) ?? [];
      voices.push({ note, channel: e.channel ?? 0, velocity });
      this.notes.set(key, voices);
      const matching = this.scene.regions
        .map((r, i) => ({ r, i }))
        .filter(
          ({ r }) =>
            r.enabled &&
            note >= r.noteMin &&
            note <= r.noteMax &&
            (!r.channel || r.channel === e.channel),
        );
      if (this.scene.mode === 'plotter') {
        for (const { i } of matching)
          this.plotterPulses.push({ region: i, started: this.time, strength: velocity });
        if (this.plotterPulses.length > 24)
          this.plotterPulses.splice(0, this.plotterPulses.length - 24);
      }
      // One spatial impulse per voice, rather than three identical whole-image pulses.
      const eligible = matching.filter(({ r, i }) => {
        const mode = modeFor(this.scene, r);
        return (
          mode === 'matter' ||
          (mode === 'particles'
            ? !['hold', 'gather'].includes(particleBehaviorFor(r))
            : this.materials[i] !== 'rigid')
        );
      });
      // Gather zones answer every note by flying to the other layout: photo <-> gathered.
      const gathering = matching.filter(
        ({ r }) => modeFor(this.scene, r) === 'particles' && particleBehaviorFor(r) === 'gather',
      );
      gathering.forEach(({ i }) => this.startGather(i, velocity));
      const selected = eligible[note % Math.max(1, eligible.length)];
      const b = selected ? this.bounds[selected.i] : { minX: 0.2, maxX: 0.8, minY: 0.2, maxY: 0.8 };
      const x = b.minX + (b.maxX - b.minX) * (0.2 + ((note % 12) / 12) * 0.6),
        y = (b.minY + b.maxY) * 0.5;
      if (selected || !gathering.length)
        this.excite(x, y, Math.pow(velocity, 1.5), selected?.i ?? -1);
      // The pitch moves where the dissolve front starts inside each zone.
      matching.forEach(({ i }) => (this.particleFronts[i] = (note % 12) / 11));
      matching.forEach(({ r, i }) => {
        if (this.materials[i] === 'rigid') return;
        const angle = ((r.flowAngle ?? 0) * Math.PI) / 180;
        this.states[i].vx += Math.cos(angle) * velocity * 0.28;
        this.states[i].vy -= velocity * 0.18;
      });
      if (selected && modeFor(this.scene, selected.r) === 'particles') return;
      if (
        (selected && modeFor(this.scene, selected.r) === 'matter') ||
        (selected && ['water', 'foliage'].includes(this.materials[selected.i]))
      )
        this.burst(x, y, velocity);
    }
    if (e.kind === 'noteOff') {
      const v = this.notes.get(key);
      v?.shift();
      if (!v?.length) this.notes.delete(key);
    }
    if (e.kind === 'cc') {
      const mapping = this.scene.plotter?.revealCc;
      if (
        this.scene.mode === 'plotter' &&
        mapping &&
        mapping.cc === e.cc &&
        (!mapping.channel || mapping.channel === e.channel)
      )
        this.plotterRevealCc = e.value ?? 0;
      this.scene.regions.forEach((r, i) => {
        if (r.cc === e.cc && (!r.channel || r.channel === e.channel))
          this.states[i].cc = e.value ?? 0;
      });
    }
    if (e.kind === 'pointer') {
      const x = e.x ?? 0.5,
        y = e.y ?? 0.5,
        dt = Math.max(1 / 120, e.time - this.lastPointerTime);
      if (this.lastPointerTime >= 0) {
        this.pointer.vx = Math.max(-3, Math.min(3, (x - this.pointer.x) / dt));
        this.pointer.vy = Math.max(-3, Math.min(3, (y - this.pointer.y) / dt));
      }
      this.pointer.x = x;
      this.pointer.y = y;
      this.lastPointerTime = e.time;
    }
    if (e.kind === 'grab') this.pointer.pressed = (e.value ?? 0) > 0.5;
    if (e.kind === 'burst') {
      this.excite(e.x ?? 0.5, e.y ?? 0.35, e.value ?? 1);
      if (hasMode(this.scene, 'living') || hasMode(this.scene, 'matter'))
        this.burst(e.x ?? 0.5, e.y ?? 0.35, e.value ?? 1);
    }
    if (e.kind === 'macro' && e.target) this.macros[e.target] = e.value ?? 0;
    if (e.kind === 'panic') {
      this.notes.clear();
      this.particles = [];
      this.impulses = [];
      this.plotterRevealCc = null;
      this.plotterPulses = [];
      this.states.forEach((s) => {
        s.value = 0;
        s.held = 0;
        s.cc = null;
        s.x = 0;
        s.y = 0;
        s.vx = 0;
        s.vy = 0;
      });
      this.pointer = { x: 0.5, y: 0.5, vx: 0, vy: 0, pressed: false };
      this.lastPointerTime = -1;
      this.matterPositions.set(this.matterRest);
      this.matterVelocities.fill(0);
      this.particleFronts.fill(0);
      this.gatherFlights = this.gatherFlights.map(() => [null, null]);
      this.particleFrames = [];
      this.particleDesync = false;
      this.particleEpoch = ++particleEpochs;
    }
  }
  private startGather(zone: number, velocity: number) {
    if (zone > 5) return;
    const current = this.gatherFlights[zone][1];
    this.gatherFlights[zone] = [
      current,
      {
        start: this.time,
        target: current?.target === 1 ? 0 : 1,
        splash: Math.max(0, Math.min(1, velocity)),
        seed: 1 + Math.floor(this.random() * 60000),
        // Hard hits scatter every grain at once; softer ones melt, the brightest first.
        swarm: velocity > 0.75,
      },
    ];
  }
  private burst(x: number, y: number, velocity: number) {
    for (let i = 0; i < Math.round(30 * velocity); i++) {
      const a = this.random() * Math.PI * 2,
        s = 0.02 + this.random() * 0.12,
        life = 0.6 + this.random() * 1.8;
      this.particles.push({
        x,
        y,
        ox: x,
        oy: y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 0.05,
        life,
        maxLife: life,
      });
    }
    if (this.particles.length > 350) this.particles.splice(0, this.particles.length - 350);
  }
  private step() {
    const voices = [...this.notes.values()].flat();
    this.scene.regions.forEach((r, i) => {
      const s = this.states[i];
      s.held = Math.max(
        0,
        ...voices
          .filter(
            (n) =>
              n.note >= r.noteMin && n.note <= r.noteMax && (!r.channel || r.channel === n.channel),
          )
          .map((n) => n.velocity),
      );
      let target = s.cc ?? s.held;
      if (r.inverted) target = 1 - target;
      if (!r.enabled) target = 0;
      s.value += (target - s.value) * (1 - Math.exp(-STEP * (target > s.value ? 18 : 4)));
      s.phase += STEP * (0.18 + this.macros.motion * 0.5 + s.value * 0.6);
      if (this.materials[i] === 'rigid' || !r.enabled) {
        s.x = 0;
        s.y = 0;
        s.vx = 0;
        s.vy = 0;
        return;
      }
      const omega = 7 + i * 0.35,
        damping = 0.5 + (r.damping ?? 0.65) * 0.55;
      const wind =
        (0.03 + this.macros.motion * 0.09) * Math.sin(this.time * (0.8 + i * 0.13) + i * 1.9);
      const force = wind + s.held * Math.sin(this.time * omega) * 0.4 + this.pointer.vx * 0.035;
      s.vx += (force - omega * omega * s.x - 2 * damping * omega * s.vx) * STEP;
      s.vy += (-s.held * 0.08 - omega * omega * s.y - 2 * damping * omega * s.vy) * STEP;
      s.x += s.vx * STEP;
      s.y += s.vy * STEP;
    });
    this.impulses = this.impulses.filter((p) => this.time - p.started < 3.5);
    this.plotterPulses = this.plotterPulses.filter((p) => this.time - p.started < 2);
    this.pointer.vx *= Math.exp(-STEP * 6);
    this.pointer.vy *= Math.exp(-STEP * 6);
    this.particles.forEach((p) => {
      p.life -= STEP;
      p.x += p.vx * STEP;
      p.y += p.vy * STEP;
      p.vy -= STEP * 0.012;
    });
    this.particles = this.particles.filter((p) => p.life > 0);
    if (hasMode(this.scene, 'matter')) this.stepMatter();
    if (hasMode(this.scene, 'particles')) this.pushParticleFrame();
  }
  private pushParticleFrame() {
    const f = new Float32Array(PARTICLE_FRAME);
    f[0] = this.tick;
    f[1] = this.time;
    let sum = 0;
    this.scene.regions.forEach((r, i) => {
      const drive = r.enabled ? this.states[i].value : 0;
      f[2 + i] = drive;
      f[8 + i] = this.particleFronts[i];
      sum += drive;
    });
    f[14] = this.pointer.x;
    f[15] = this.pointer.y;
    f[16] = this.pointer.vx;
    f[17] = this.pointer.vy;
    f[18] = this.pointer.pressed ? 1 : 0;
    f[19] = this.macros.energy;
    f[20] = this.macros.motion;
    f[21] = this.macros.depth;
    f[22] = sum / Math.max(1, this.scene.regions.length);
    for (let i = 0; i < 12; i++) {
      const impulse = this.impulses[i],
        o = 24 + i * 4;
      f[o] = impulse?.x ?? 0;
      f[o + 1] = impulse?.y ?? 0;
      f[o + 2] = impulse?.amplitude ?? 0;
      f[o + 3] = impulse ? this.time - impulse.started : -1;
    }
    for (let i = 0; i < 6; i++)
      this.gatherFlights[i].forEach((flight, j) => {
        const o = 72 + i * 8 + j * 4;
        f[o] = flight ? this.time - flight.start : -1;
        f[o + 1] = flight?.target ?? 0;
        f[o + 2] = flight?.splash ?? 0;
        f[o + 3] = flight ? flight.seed * 2 + (flight.swarm ? 1 : 0) : 0;
      });
    this.particleFrames.push(f);
    if (this.particleFrames.length > PARTICLE_QUEUE_LIMIT) {
      this.particleFrames.shift();
      this.particleDesync = true;
    }
  }
  private stepMatter() {
    const stiffness = 3 + this.macros.depth * 32,
      damping = 2 + this.macros.depth * 5;
    const global = this.states.reduce((a, s) => a + s.value, 0) / this.states.length;
    const p = this.matterPositions,
      v = this.matterVelocities,
      rest = this.matterRest;
    for (let i = 0; i < this.matterOwners.length; i++) {
      const j = i * 3,
        owner = this.matterOwners[i];
      if (
        modeAtOwner(this.scene, owner) !== 'matter' ||
        (owner >= 0 && !this.scene.regions[owner].enabled)
      ) {
        for (let k = 0; k < 3; k++) {
          p[j + k] = rest[j + k];
          v[j + k] = 0;
        }
        continue;
      }
      const drive =
        owner < 0 ? global : this.states[owner].value * this.scene.regions[owner].strength;
      const dx = this.pointer.x - p[j],
        dy = this.pointer.y - p[j + 1],
        influence = Math.exp(-(dx * dx + dy * dy) / 0.018);
      const activity = this.macros.motion * (0.02 + drive) * (0.2 + this.macros.energy);
      const t = this.time * 0.6;
      const curlX = Math.sin(p[j + 1] * 13 + t) + 0.5 * Math.cos(p[j] * 8 - t * 0.7);
      const curlY = Math.cos(p[j] * 11 - t) - 0.5 * Math.sin(p[j + 1] * 7 + t * 0.8);
      const flowX = owner < 0 ? 1 : this.flows[owner][0],
        flowY = owner < 0 ? 0 : this.flows[owner][1];
      const settle = owner < 0 ? 1 : 0.6 + (this.scene.regions[owner].damping ?? 0.65) * 0.8;
      const grab = this.pointer.pressed ? 25 : 0;
      const fx =
        activity * (curlX * flowX - curlY * flowY) +
        influence * (this.pointer.vx * 0.9 + dx * grab);
      const fy =
        activity * (curlX * flowY + curlY * flowX) +
        influence * (this.pointer.vy * 0.9 + dy * grab);
      const fz = activity * Math.sin(p[j] * 9 + p[j + 1] * 7 + t) * 0.8;
      for (let k = 0; k < 3; k++) {
        v[j + k] +=
          ((k === 0 ? fx : k === 1 ? fy : fz) +
            (rest[j + k] - p[j + k]) * stiffness -
            v[j + k] * damping * settle) *
          STEP;
        v[j + k] = Math.max(-1.5, Math.min(1.5, v[j + k]));
        p[j + k] += v[j + k] * STEP;
      }
    }
  }
}
export function replay(take: PerformanceTake) {
  const e = new Engine(take.scene, take.initial);
  e.events = [...take.events].sort((a, b) => a.time - b.time || a.seq - b.seq);
  return e;
}
