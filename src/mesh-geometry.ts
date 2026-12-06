import { Create, Pt } from 'pts';
import type { SceneManifest } from '../shared/schema';
import type { Engine } from './engine';
import { materialFor, seededRandom } from './motion';
import { modeAtOwner, modeFor, ownerAt, zoneOrder } from './zone-modes';

/** Same ceiling as living-mode displacement: about 2.2% of the image, in normalized units. */
export const MESH_DISPLACEMENT_CAP = 0.022;
const IMPULSE_LIFE = 3.5;

export type MeshGeometry = {
  /** Rest positions, x,y pairs in normalized image coordinates (origin top left). */
  vertices: Float32Array;
  /** Zone index that owns each vertex, -1 for the scene background. */
  vertexOwners: Int16Array;
  /** Vertex indices, three per triangle. Only triangles inside mesh zones are kept. */
  triangles: Uint32Array;
  triangleOwners: Int16Array;
  /** Rest centroid of each triangle, x,y pairs. */
  centroids: Float32Array;
};

/**
 * Seeded, deterministic Delaunay mesh over every part of the image whose mode is `mesh`.
 * Built once per scene; drawing never adds randomness.
 */
export function buildMeshGeometry(scene: SceneManifest, count = 1600): MeshGeometry {
  const order = zoneOrder(scene);
  const isMesh = (x: number, y: number) => modeAtOwner(scene, ownerAt(order, x, y)) === 'mesh';
  const random = seededRandom((scene.seed ^ 0x6d657368) >>> 0);
  const aspect = scene.width / scene.height;
  const cols = Math.max(2, Math.round(Math.sqrt(count * aspect))),
    rows = Math.max(2, Math.round(count / cols));
  const xs: number[] = [],
    ys: number[] = [];
  const add = (x: number, y: number) => {
    xs.push(Math.min(1, Math.max(0, x)));
    ys.push(Math.min(1, Math.max(0, y)));
  };
  // A jittered grid keeps triangles even in size while still looking hand-cut.
  for (let y = 0; y <= rows; y++)
    for (let x = 0; x <= cols; x++) {
      const edgeX = x === 0 || x === cols,
        edgeY = y === 0 || y === rows;
      const px = (x + (edgeX ? 0 : (random() - 0.5) * 0.7)) / cols,
        py = (y + (edgeY ? 0 : (random() - 0.5) * 0.7)) / rows;
      if (isMesh(px, py)) add(px, py);
    }
  // Zone outlines become mesh edges, so facets follow the subject instead of the grid.
  const spacing = 1 / Math.max(cols, rows);
  scene.regions.forEach((r) => {
    if (modeFor(scene, r) !== 'mesh') return;
    r.polygon.forEach(([x0, y0], j) => {
      const [x1, y1] = r.polygon[(j + 1) % r.polygon.length];
      const steps = Math.max(1, Math.ceil(Math.hypot((x1 - x0) * aspect, y1 - y0) / spacing));
      for (let s = 0; s < steps; s++) add(x0 + ((x1 - x0) * s) / steps, y0 + ((y1 - y0) * s) / steps);
    });
  });
  const empty: MeshGeometry = {
    vertices: new Float32Array(0),
    vertexOwners: new Int16Array(0),
    triangles: new Uint32Array(0),
    triangleOwners: new Int16Array(0),
    centroids: new Float32Array(0),
  };
  if (xs.length < 3) return empty;
  // Triangulate in pixel space so facets are not stretched by the image aspect.
  const delaunay = Create.delaunay(xs.map((x, i) => new Pt(x * scene.width, ys[i] * scene.height)));
  const shapes = delaunay.delaunay(false) as { i: number; j: number; k: number }[];
  const triangles: number[] = [],
    owners: number[] = [],
    centroids: number[] = [];
  for (const { i, j, k } of shapes) {
    const cx = (xs[i] + xs[j] + xs[k]) / 3,
      cy = (ys[i] + ys[j] + ys[k]) / 3;
    const owner = ownerAt(order, cx, cy);
    if (modeAtOwner(scene, owner) !== 'mesh') continue;
    triangles.push(i, j, k);
    owners.push(owner);
    centroids.push(cx, cy);
  }
  const vertices = new Float32Array(xs.length * 2);
  xs.forEach((x, i) => {
    vertices[i * 2] = x;
    vertices[i * 2 + 1] = ys[i];
  });
  return {
    vertices,
    vertexOwners: Int16Array.from(xs, (x, i) => ownerAt(order, x, ys[i])),
    triangles: Uint32Array.from(triangles),
    triangleOwners: Int16Array.from(owners),
    centroids: Float32Array.from(centroids),
  };
}

export type MeshDrive = {
  strength: number;
  value: number;
  springX: number;
  springY: number;
  phase: number;
};

/** Per-zone drive read from the engine. Index `scene.regions.length` is the background. */
export function meshDrives(engine: Engine): MeshDrive[] {
  const { scene, states, macros } = engine;
  const drives = scene.regions.map((r, i) => ({
    strength:
      r.enabled && materialFor(r) !== 'rigid' ? r.strength * macros.energy : 0,
    value: states[i].value,
    springX: states[i].x,
    springY: states[i].y,
    phase: states[i].phase,
  }));
  drives.push({ strength: macros.energy * 0.5, value: 0, springX: 0, springY: 0, phase: 0 });
  return drives;
}

/** Envelope of an impulse at `age` seconds: a fast attack, then a slow settle back to rest. */
export const impulseEnvelope = (age: number) =>
  age < 0 || age >= IMPULSE_LIFE ? 0 : (1 - Math.exp(-age * 14)) * Math.exp(-age * 1.4);

/**
 * Offset of one rest point. A pure function of engine state, so the mesh looks the same at
 * any render cadence and in export. The result never exceeds MESH_DISPLACEMENT_CAP.
 */
export function meshOffset(
  x: number,
  y: number,
  drive: MeshDrive,
  engine: Pick<Engine, 'impulses' | 'time' | 'macros'>,
  reducedMotion: boolean,
  out: [number, number],
): [number, number] {
  out[0] = 0;
  out[1] = 0;
  if (reducedMotion || drive.strength <= 0) return out;
  const wobble = engine.macros.motion * 0.004 * (0.3 + drive.value);
  let dx = drive.springX * drive.strength * 0.6 + wobble * Math.sin(drive.phase * 2 + x * 11 + y * 7),
    dy = drive.springY * drive.strength * 0.6 + wobble * Math.cos(drive.phase * 2 + x * 7 - y * 13);
  for (const impulse of engine.impulses) {
    const env = impulseEnvelope(engine.time - impulse.started);
    if (!env) continue;
    const ox = x - impulse.x,
      oy = y - impulse.y,
      d2 = ox * ox + oy * oy;
    const falloff = Math.exp(-d2 / 0.01);
    if (falloff < 1e-3) continue;
    const d = Math.sqrt(d2) || 1;
    const push = 0.03 * falloff * env * impulse.amplitude * drive.strength;
    dx += (ox / d) * push;
    dy += (oy / d) * push;
  }
  const length = Math.hypot(dx, dy);
  const scale = length > MESH_DISPLACEMENT_CAP ? MESH_DISPLACEMENT_CAP / length : 1;
  out[0] = dx * scale;
  out[1] = dy * scale;
  return out;
}

/** 0..1: how broken a facet at (x, y) is right now. */
export function shatterAt(
  x: number,
  y: number,
  engine: Pick<Engine, 'impulses' | 'time' | 'macros'>,
) {
  let shard = 0;
  for (const impulse of engine.impulses) {
    const env = impulseEnvelope(engine.time - impulse.started);
    if (!env) continue;
    const d2 = (x - impulse.x) ** 2 + (y - impulse.y) ** 2;
    shard += env * impulse.amplitude * engine.macros.energy * Math.exp(-d2 / 0.004);
  }
  return Math.min(1, shard);
}
