import type { SceneManifest } from '../shared/schema';
import type { Engine } from './engine';
import { modeAtOwner, ownerAt, zoneOrder } from './zone-modes';

export const PATTERN_DEFAULTS = { columns: 16, rows: 10, density: 0.36, gap: 0.035, stagger: 0.45 };
export const PATTERN_NAMES = ['circle', 'stripes', 'cross', 'dots', 'capsule', 'arrow', 'square'];
export type GridTile = { id: string; x: number; y: number; w: number; h: number; owner: number; motif: number; delay: number };
export type TilePose = [number, number, number, number, number, number, number, number];
/** Camera position and look-at target: [x, y, z, targetX, targetY, targetZ]. */
export type CameraPose = [number, number, number, number, number, number];
/** Vertical field of view shared by the browser preview and Blender, in degrees. */
export const PATTERN_FOV = 30;
/** Card thickness and how far each motif floats in front of its photograph. */
export const PATTERN_CARD = { thickness: 0.05, motifLift: 0.07 };
/** Distance at which the perspective camera frames a half height of `halfY` at z = 0. */
export const patternCameraDistance = (halfY = 1) => halfY / Math.tan((PATTERN_FOV * Math.PI) / 360);
export function patternTiles(scene: SceneManifest): GridTile[] {
  const config = scene.pattern ?? PATTERN_DEFAULTS;
  const order = zoneOrder(scene);
  let seed = scene.seed >>> 0;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const tiles: GridTile[] = [];
  for (let row = 0; row < config.rows; row++) for (let col = 0; col < config.columns; col++) {
    const x = (col + 0.5) / config.columns, y = (row + 0.5) / config.rows;
    const owner = ownerAt(order, x, y);
    const motif = random() < config.density ? Math.floor(random() * 7) : -1;
    const delay = random();
    if (modeAtOwner(scene, owner) !== 'pattern') continue;
    tiles.push({ id: `tile-${row}-${col}`, x, y, w: 1 / config.columns, h: 1 / config.rows, owner, motif, delay });
  }
  return tiles;
}
export function tilePose(tile: GridTile, engine: Engine, reduced = false): TilePose {
  const s = tile.owner < 0 ? undefined : engine.states[tile.owner];
  const r = tile.owner < 0 ? undefined : engine.scene.regions[tile.owner];
  const active = r?.enabled === false ? 0 : (r?.strength ?? 0.6) * engine.macros.energy;
  const value = (s?.value ?? 0) * active;
  const phase = s?.phase ?? engine.time * 0.4;
  const wave = Math.sin(phase * 3 - tile.delay * (engine.scene.pattern?.stagger ?? 0.45) * 8);
  let hit = 0;
  for (const impulse of engine.impulses) {
    const age = engine.time - impulse.started;
    const distance = Math.hypot(tile.x - impulse.x, tile.y - impulse.y);
    hit += Math.exp(-Math.pow((distance - age * 0.7) * 14, 2)) * Math.exp(-age * 3) * impulse.amplitude * active;
  }
  const pointer = Math.exp(-Math.hypot(tile.x - engine.pointer.x, tile.y - engine.pointer.y) * 8) *
    Math.min(1, Math.hypot(engine.pointer.vx, engine.pointer.vy) * 0.15 + (engine.pointer.pressed ? 0.7 : 0)) * active;
  const drive = reduced ? 0 : Math.min(1, value + hit + pointer);
  const aspect = engine.scene.width / engine.scene.height;
  return [
    (tile.x - 0.5) * aspect * 2,
    (0.5 - tile.y) * 2,
    // Resting cards sit on staggered layers; driven cards travel toward the camera.
    0.03 + tile.delay * 0.09 + drive * (0.3 + engine.macros.depth * 1.5),
    drive * Math.sin(phase * 2 + tile.x * 5) * 0.65,
    drive * Math.cos(phase * 2 + tile.y * 5) * 0.65,
    drive * wave * 0.22,
    1,
    tile.motif < 0 ? 0 : reduced ? 1 : Math.min(1, 0.65 + (wave + 1) * 0.12 + drive * 0.35),
  ];
}
export const PATTERN_CAMERAS = ['still', 'push', 'orbit', 'flyby'] as const;
export type PatternCameraMove = (typeof PATTERN_CAMERAS)[number];
/** Length of one camera move there and back, in seconds of engine time. */
export const CAMERA_CYCLE = 20;
/** Resolved 3D settings; older scenes without them get the defaults. */
export function patternSpace(scene: SceneManifest) {
  const p = scene.pattern;
  return { camera: p?.camera ?? 'push', tilt: p?.tilt ?? 18, blocks: p?.blocks ?? true } as const;
}
/**
 * Rotation of the whole grid in the world, as Euler angles applied X, then Y, then Z
 * (Blender's XYZ order; three.js order 'ZYX'). It turns to one side and leans back a little.
 */
export function patternTilt(scene: SceneManifest): [number, number, number] {
  const t = (patternSpace(scene).tilt * Math.PI) / 180;
  return [-t * 0.35, t, 0];
}
/**
 * Solid block for a motif card: face size relative to the card, block depth, and how far
 * in front of the card it floats. Seeded per tile, so the layout never changes on replay.
 */
export function patternBlock(tile: GridTile, seed: number) {
  const cell = Math.round(tile.x * 4096) * 8192 + Math.round(tile.y * 4096);
  let h = (seed ^ Math.imul(cell + 1, 2654435761)) >>> 0;
  const next = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296; };
  next();
  return { size: 0.45 + next() * 0.35, depth: 0.08 + next() * 0.3, lift: 0.08 + Math.pow(next(), 1.6) * 0.75 };
}
/**
 * Deterministic perspective camera for pattern scenes. `still` looks straight at the grid from
 * the distance that frames it exactly; the other moves travel through the space on a smooth
 * there-and-back cycle. The motion macro adds a slow drift on top. Depends only on engine time,
 * so live play, replay, export and Blender keyframes all see the same camera.
 */
export function patternCamera(engine: Engine, reduced = false, halfY = 1): CameraPose {
  const distance = patternCameraDistance(halfY);
  if (reduced) return [0, 0, distance, 0, 0, 0];
  const t = engine.time, u = (t * Math.PI * 2) / CAMERA_CYCLE, s = (1 - Math.cos(u)) / 2;
  const sway = engine.macros.motion * 0.6;
  const dx = Math.sin(t * 0.23) * sway, dy = Math.sin(t * 0.17 + 1.3) * sway * 0.6;
  switch (patternSpace(engine.scene).camera) {
    case 'push':
      return [dx, dy + s * 0.25, distance * (1 - s * 0.45), 0, 0, 0];
    case 'orbit': {
      const a = Math.sin(u) * 0.6;
      return [Math.sin(a) * distance + dx, 0.2 + dy, Math.cos(a) * distance, 0, 0, 0];
    }
    case 'flyby': {
      const x = -Math.cos(u) * 1.6;
      return [x + dx, 0.3 + dy, distance * 0.72, x * 0.4, 0, 0];
    }
    default:
      return [dx, dy, distance, 0, 0, 0];
  }
}
export function buildPatternScene(image: string, width: number, height: number): SceneManifest {
  return {
    version: 1, id: crypto.randomUUID(), title: 'Image pattern instrument',
    summary: 'Image tiles and procedural motifs. Play A–K, map MIDI CC, or move and click on the grid.',
    source: 'manual', image, width, height, mode: 'pattern', seed: 42, background: '#191c1b', pattern: { ...PATTERN_DEFAULTS },
    regions: Array.from({ length: 6 }, (_, i) => ({
      id: `grid-zone-${i}`, label: `Grid bank ${i + 1}`, description: `Play notes ${60 + i * 2}–${61 + i * 2} or CC${i + 1} to lift and turn these tiles.`,
      color: ['#c4e890', '#e8bd90', '#90c8e8', '#d090e8', '#e890ac', '#e8df90'][i],
      polygon: [[i / 6, 0], [(i + 1) / 6, 0], [(i + 1) / 6, 1], [i / 6, 1]],
      pivot: [(i + 0.5) / 6, 0.5], behavior: 'pulse', depth: 0.6, strength: 0.85,
      enabled: true, cc: i + 1, channel: 0, noteMin: 60 + i * 2, noteMax: i === 5 ? 127 : 61 + i * 2,
      inverted: false, locked: false,
    })),
  };
}
