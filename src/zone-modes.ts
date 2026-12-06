import type { Region, SceneManifest, VisualMode } from '../shared/schema';
import { insidePolygon } from './motion';

export const MODE_LABELS: Record<VisualMode, string> = {
  living: 'Living photograph',
  matter: 'Image as matter',
  particles: 'Image as particles',
  isometric: 'Isometric illustration',
  mesh: 'Triangle mesh',
  pattern: 'Pattern grid',
  geometric: 'Geometric Art',
  plotter: 'Plotter Lines',
  'fracture-grid': 'Fracture Grid',
  'line-art': '3D Line Art',
};
export const defaultMode = (scene: SceneManifest): VisualMode => scene.mode ?? 'living';
export const modeFor = (scene: SceneManifest, region: Region): VisualMode => {
  const mode = defaultMode(scene);
  if (mode === 'geometric' || mode === 'plotter' || mode === 'fracture-grid' || mode === 'line-art')
    return mode;
  return region.mode === 'fracture-grid' || region.mode === 'line-art'
    ? mode
    : (region.mode ?? mode);
};
export const hasMode = (scene: SceneManifest, mode: VisualMode) =>
  defaultMode(scene) === mode || scene.regions.some((r) => modeFor(scene, r) === mode);
export function zoneOrder(scene: SceneManifest) {
  return scene.regions
    .map((r, i) => {
      const area = Math.abs(
        r.polygon.reduce((sum, [x, y], j, points) => {
          const next = points[(j + 1) % points.length];
          return sum + x * next[1] - next[0] * y;
        }, 0),
      );
      return { r, i, area };
    })
    .sort((a, b) => b.area - a.area);
}
// Smaller foreground zones win overlaps, consistently in every rendering layer.
export function ownerAt(order: ReturnType<typeof zoneOrder>, x: number, y: number) {
  for (let j = order.length - 1; j >= 0; j--)
    if (insidePolygon(x, y, order[j].r.polygon)) return order[j].i;
  return -1;
}
export const modeAtOwner = (scene: SceneManifest, owner: number) =>
  owner < 0 ? defaultMode(scene) : modeFor(scene, scene.regions[owner]);
