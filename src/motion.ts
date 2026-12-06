import type { ParticleBehavior, Region } from '../shared/schema';
export const MATERIALS = ['rigid', 'water', 'cloud', 'cloth', 'foliage', 'elastic'] as const;
export type Material = (typeof MATERIALS)[number];
export function materialFor(region: Pick<Region, 'label' | 'behavior' | 'material'>): Material {
  if (region.material) return region.material;
  const label = region.label.toLowerCase();
  if (
    /person|human|face|head|hand|trumpet|instrument|rock|mountain|ridge|building|core|moon|satellite/.test(
      label,
    ) &&
    !/flower|petal/.test(label)
  )
    return 'rigid';
  if (/water|ocean|sea\b|wave|foam|river|lake/.test(label)) return 'water';
  if (/cloud|mist|smoke|sky/.test(label)) return 'cloud';
  if (/cloth|jacket|fabric|dress|flag|curtain/.test(label)) return 'cloth';
  if (/flower|petal|leaf|leaves|tree|grass|plant/.test(label)) return 'foliage';
  return region.behavior === 'ripple' ? 'water' : 'elastic';
}
export function boundsOf(polygon: [number, number][]) {
  return {
    minX: Math.min(...polygon.map((p) => p[0])),
    maxX: Math.max(...polygon.map((p) => p[0])),
    minY: Math.min(...polygon.map((p) => p[1])),
    maxY: Math.max(...polygon.map((p) => p[1])),
  };
}
export function insidePolygon(x: number, y: number, polygon: [number, number][]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i],
      [xj, yj] = polygon[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// The shared LCG: deterministic in [0, 1), identical across preview and export.
export function seededRandom(seed: number) {
  let state = seed || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
export function particleLayout(width: number, height: number, seed: number, count = 9000) {
  const cols = Math.max(1, Math.round(Math.sqrt((count * width) / height)));
  const rows = Math.max(1, Math.round(count / cols));
  const result = new Float32Array(cols * rows * 3);
  const random = seededRandom(seed);
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 3;
      result[i] = (x + 0.5 + (random() - 0.5) * 0.35) / cols;
      result[i + 1] = (y + 0.5 + (random() - 0.5) * 0.35) / rows;
    }
  return result;
}
export const PARTICLE_BEHAVIORS = [
  'hold',
  'curl',
  'explode',
  'vortex',
  'gravity',
  'depth',
  'attract',
  'gather',
] as const satisfies readonly ParticleBehavior[];
type ParticleRegion = Pick<
  Region,
  'label' | 'behavior' | 'material' | 'particleBehavior' | 'release' | 'lifespan'
>;
// Older scenes have no particle fields; infer them from the material, as materialFor does.
export function particleBehaviorFor(region: ParticleRegion): ParticleBehavior {
  if (region.particleBehavior) return region.particleBehavior;
  const byMaterial = {
    rigid: 'depth',
    water: 'curl',
    cloud: 'curl',
    cloth: 'vortex',
    foliage: 'gravity',
    elastic: 'explode',
  } as const;
  return byMaterial[materialFor(region)];
}
export function particleReleaseFor(region: ParticleRegion) {
  if (particleBehaviorFor(region) === 'hold') return 0;
  if (region.release !== undefined) return region.release;
  return materialFor(region) === 'rigid' ? 0.3 : 0.8;
}
export function particleLifespanFor(region: ParticleRegion) {
  return region.lifespan ?? 2.5;
}
// Simulation grid: `grid` cells on the long edge, aspect preserved.
export function particleGridSize(width: number, height: number, grid = 512) {
  const long = Math.max(128, Math.min(512, Math.round(grid)));
  return width >= height
    ? { cols: long, rows: Math.max(1, Math.round((long * height) / width)) }
    : { cols: Math.max(1, Math.round((long * width) / height)), rows: long };
}
