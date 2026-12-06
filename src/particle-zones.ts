import { defaultMode, modeFor, zoneOrder } from './zone-modes';
import type { SceneManifest } from '../shared/schema';
import { boundsOf, insidePolygon, particleGridSize } from './motion';

/**
 * Static per-particle data for particles mode, one texel per particle:
 * - home: u, v (0..1, origin top left), luminance, seeded hash
 * - zone: zone index + 1 (0 = background), sweep 0..1 along the zone's flow direction
 * Built once per scene from the image, the regions, the seed and the grid size only,
 * so live playback and export start from identical data.
 */
export function particleFieldData(manifest: SceneManifest, pixels: Uint8ClampedArray) {
  const { cols, rows } = particleGridSize(manifest.width, manifest.height, manifest.particleGrid);
  const count = cols * rows;
  const home = new Float32Array(count * 4);
  const zone = new Float32Array(count * 4);
  let state = manifest.seed || 1;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x,
        p = i * 4;
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      home[p] = (x + 0.5) / cols;
      home[p + 1] = (y + 0.5) / rows;
      home[p + 2] = (0.2126 * pixels[p] + 0.7152 * pixels[p + 1] + 0.0722 * pixels[p + 2]) / 255;
      home[p + 3] = state / 4294967296;
      zone[p + 1] = home[p];
      zone[p + 2] = defaultMode(manifest) === 'particles' ? 1 : 0;
    }
  // Larger zones first so smaller, usually foreground, zones win overlaps.
  const order = zoneOrder(manifest);
  for (const { r, i } of order) {
    const b = boundsOf(r.polygon);
    const angle = ((r.flowAngle ?? 0) * Math.PI) / 180,
      fx = Math.cos(angle),
      fy = Math.sin(angle);
    const projections = r.polygon.map(([px, py]) => px * fx + py * fy);
    const min = Math.min(...projections),
      span = Math.max(1e-4, Math.max(...projections) - min);
    const x0 = Math.max(0, Math.floor(b.minX * cols)),
      x1 = Math.min(cols - 1, Math.ceil(b.maxX * cols));
    const y0 = Math.max(0, Math.floor(b.minY * rows)),
      y1 = Math.min(rows - 1, Math.ceil(b.maxY * rows));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const u = (x + 0.5) / cols,
          v = (y + 0.5) / rows;
        if (!insidePolygon(u, v, r.polygon)) continue;
        const p = (y * cols + x) * 4;
        zone[p] = i + 1;
        zone[p + 2] = modeFor(manifest, r) === 'particles' ? 1 : 0;
        zone[p + 1] = Math.max(0, Math.min(1, (u * fx + v * fy - min) / span));
      }
  }
  return { cols, rows, home, zone, gather: gatherLayout(cols, rows, home, zone, manifest.seed) };
}

/** Grid texel indices in Hilbert-curve order, so neighbours in the list are neighbours in space. */
export function hilbertOrder(cols: number, rows: number) {
  let n = 1;
  while (n < Math.max(cols, rows)) n <<= 1;
  const order = new Uint32Array(cols * rows);
  let k = 0;
  for (let d = 0; d < n * n; d++) {
    let x = 0,
      y = 0,
      t = d;
    for (let s = 1; s < n; s <<= 1) {
      const rx = 1 & (t >> 1),
        ry = 1 & (t ^ rx);
      if (ry === 0) {
        if (rx === 1) {
          x = s - 1 - x;
          y = s - 1 - y;
        }
        const swap = x;
        x = y;
        y = swap;
      }
      x += s * rx;
      y += s * ry;
      t >>= 2;
    }
    if (x < cols && y < rows) order[k++] = y * cols + x;
  }
  return order;
}

/**
 * The gathered layout for the `gather` behaviour, one texel per particle: x, y (image UV),
 * z (relief) and weight (how much detail the spot carries, 0..1). Inside each zone the
 * particles are redistributed by importance: bright and high-contrast texels draw many
 * grains, flat shadow draws few. Both the particles and the importance walk follow the
 * Hilbert curve, so the k-th particle meets the k-th sample and nobody travels far.
 * Depends only on the image grid, the zones and the seed, so it is identical in export.
 */
export function gatherLayout(
  cols: number,
  rows: number,
  home: Float32Array,
  zone: Float32Array,
  seed = 1,
) {
  const count = cols * rows;
  const lum = (i: number) => home[i * 4 + 2];
  const weight = new Float32Array(count),
    edge = new Float32Array(count);
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const dx = lum(y * cols + Math.min(cols - 1, x + 1)) - lum(y * cols + Math.max(0, x - 1));
      const dy = lum(Math.min(rows - 1, y + 1) * cols + x) - lum(Math.max(0, y - 1) * cols + x);
      const e = Math.min(1, 3.5 * Math.hypot(dx, dy)),
        l = lum(i);
      edge[i] = e;
      weight[i] = 0.03 + 0.85 * Math.pow(l, 1.2) + 0.5 * e * (0.25 + l);
    }
  // Group particles by zone (0 = background), each group in Hilbert order.
  const groups = new Map<number, number[]>();
  for (const i of hilbertOrder(cols, rows)) {
    const g = zone[i * 4];
    let list = groups.get(g);
    if (!list) groups.set(g, (list = []));
    list.push(i);
  }
  let state = ((seed || 1) ^ 0x9e3779b9) >>> 0;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const out = new Float32Array(count * 4);
  for (const list of groups.values()) {
    let total = 0;
    for (const i of list) total += weight[i];
    const step = total / list.length;
    let next = random() * step,
      sum = 0,
      k = 0;
    const place = (sample: number) => {
      const o = list[k++] * 4,
        l = lum(sample);
      out[o] = ((sample % cols) + random()) / cols;
      out[o + 1] = (Math.floor(sample / cols) + random()) / rows;
      out[o + 2] = (l - 0.5) * 0.1 + (random() - 0.5) * 0.01;
      out[o + 3] = Math.min(1, 0.15 + 1.2 * edge[sample] + 0.5 * l);
    };
    for (const i of list) {
      sum += weight[i];
      while (sum > next && k < list.length) {
        place(i);
        next += step;
      }
    }
    while (k < list.length) place(list[list.length - 1]);
  }
  return out;
}

/** Downsamples the image to the simulation grid (browser only). */
export function gridPixels(image: CanvasImageSource, cols: number, rows: number) {
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas 2D is unavailable.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, cols, rows);
  return context.getImageData(0, 0, cols, rows).data;
}
