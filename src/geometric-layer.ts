import * as THREE from 'three';
import { Create, Pt } from 'pts';
import type { SceneManifest } from '../shared/schema';
import type { GeometricLook } from '../shared/geometric';
import type { Engine } from './engine';
import { insidePolygon } from './motion';

type Node = { x: number; y: number; strength: number; angle: number; hue: string; region: number };
type Segment = [number, number, number, number];
type Palette = { paper: string; ink: string; accent: string };
const palettes: Record<GeometricLook['palette'], Palette> = {
  cyan: { paper: '#091b26', ink: '#8ad8e9', accent: '#f5b884' },
  solar: { paper: '#261c16', ink: '#f8d38a', accent: '#f17850' },
  mono: { paper: '#14171b', ink: '#f3f0e9', accent: '#9097a1' },
  violet: { paper: '#1c1530', ink: '#d5baf6', accent: '#70e0dc' },
  forest: { paper: '#101e19', ink: '#b9e5b8', accent: '#e2b969' },
  red: { paper: '#251514', ink: '#f5c7b4', accent: '#f06961' },
};
function hash(n: number) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function rgb(data: Uint8ClampedArray, width: number, x: number, y: number) {
  const p = (y * width + x) * 4;
  return [data[p], data[p + 1], data[p + 2]] as const;
}
function luminance(data: Uint8ClampedArray, width: number, x: number, y: number) {
  const [r, g, b] = rgb(data, width, x, y);
  return (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255;
}

/** The generated field is static for a look. All visible layers are evaluated at engine time. */
export class GeometricLayer {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private image: HTMLImageElement;
  private scene: SceneManifest;
  private pixels: Uint8ClampedArray;
  private analysisWidth: number;
  private analysisHeight: number;
  private field: Node[] = [];
  private links: [number, number][] = [];
  private contours: Segment[] = [];
  private dither: { key: string; width: number; height: number; cells: Uint8Array } | null = null;
  private fieldKey = '';
  constructor(scene: SceneManifest, image: HTMLImageElement) {
    this.scene = scene;
    this.image = image;
    const scale = Math.min(1, 1024 / Math.max(scene.width, scene.height));
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.max(1, Math.round(scene.width * scale));
    this.canvas.height = Math.max(1, Math.round(scene.height * scale));
    this.ctx = this.canvas.getContext('2d', { alpha: false })!;
    const sample = document.createElement('canvas');
    const sampleScale = Math.min(1, 640 / Math.max(scene.width, scene.height));
    this.analysisWidth = Math.max(3, Math.round(scene.width * sampleScale));
    this.analysisHeight = Math.max(3, Math.round(scene.height * sampleScale));
    sample.width = this.analysisWidth;
    sample.height = this.analysisHeight;
    const sampleCtx = sample.getContext('2d', { willReadFrequently: true })!;
    sampleCtx.drawImage(image, 0, 0, sample.width, sample.height);
    this.pixels = sampleCtx.getImageData(0, 0, sample.width, sample.height).data;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry((scene.width / scene.height) * 2, 2),
      new THREE.MeshBasicMaterial({ map: this.texture, depthTest: false, depthWrite: false }),
    );
    this.mesh.position.z = 0.15;
    this.mesh.renderOrder = 12;
    this.mesh.frustumCulled = false;
  }
  private buildField(look: GeometricLook) {
    const key = `${look.seed}:${look.nodeDensity}:${look.edgeThreshold}:${look.subjectMode}:${look.faceProtection}:${look.faceX}:${look.faceY}:${look.faceRadius}:${look.linkSystem}:${look.contourLevels}`;
    if (key === this.fieldKey) return;
    this.fieldKey = key;
    const w = this.analysisWidth,
      h = this.analysisHeight;
    const step = Math.max(3, Math.round(12 - look.nodeDensity * 8));
    const candidates: Node[] = [];
    for (let y = step; y < h - step; y += step)
      for (let x = step; x < w - step; x += step) {
        const gx =
          luminance(this.pixels, w, x + 1, y - 1) +
          2 * luminance(this.pixels, w, x + 1, y) +
          luminance(this.pixels, w, x + 1, y + 1) -
          luminance(this.pixels, w, x - 1, y - 1) -
          2 * luminance(this.pixels, w, x - 1, y) -
          luminance(this.pixels, w, x - 1, y + 1);
        const gy =
          luminance(this.pixels, w, x - 1, y + 1) +
          2 * luminance(this.pixels, w, x, y + 1) +
          luminance(this.pixels, w, x + 1, y + 1) -
          luminance(this.pixels, w, x - 1, y - 1) -
          2 * luminance(this.pixels, w, x, y - 1) -
          luminance(this.pixels, w, x + 1, y - 1);
        const strength = Math.min(1, Math.hypot(gx, gy) / 2);
        if (strength < look.edgeThreshold * 0.7) continue;
        const nx = x / w,
          ny = y / h;
        const region = this.scene.regions.findIndex(
          (r) => r.enabled && insidePolygon(nx, ny, r.polygon),
        );
        if (look.subjectMode === 'only' && region < 0) continue;
        if (
          look.subjectMode === 'protect' &&
          region >= 0 &&
          hash(x * 31 + y * 17 + look.seed) < 0.8
        )
          continue;
        if (
          look.subjectMode === 'emphasize' &&
          region < 0 &&
          hash(x * 37 + y * 13 + look.seed) < 0.6
        )
          continue;
        const dx = (nx - look.faceX) / look.faceRadius,
          dy = (ny - look.faceY) / look.faceRadius;
        if (
          look.faceProtection > 0 &&
          dx * dx + dy * dy < 1 &&
          hash(x * 41 + y * 19 + look.seed) < look.faceProtection
        )
          continue;
        const [r, g, b] = rgb(this.pixels, w, x, y);
        candidates.push({
          x: nx,
          y: ny,
          strength,
          angle: Math.atan2(gy, gx) + Math.PI / 2,
          hue: `rgb(${r} ${g} ${b})`,
          region,
        });
      }
    candidates.sort((a, b) => b.strength - a.strength);
    const limit = Math.min(2400, Math.round(300 + look.nodeDensity * 1700));
    const chosen: Node[] = [];
    const bins = new Set<number>();
    const bw = Math.max(1, Math.round(w / (step * 0.8)));
    for (const node of candidates) {
      const bx = Math.floor((node.x * w) / (step * 0.8)),
        by = Math.floor((node.y * h) / (step * 0.8));
      const bin = by * bw + bx;
      if (bins.has(bin)) continue;
      bins.add(bin);
      chosen.push(node);
      if (chosen.length >= limit) break;
    }
    this.field = chosen;
    this.links = this.buildLinks(look);
    this.contours = this.buildContours(look);
  }
  private buildLinks(look: GeometricLook): [number, number][] {
    const nodes = this.field.slice(0, 450);
    const edges = new Set<string>();
    const add = (a: number, b: number) => {
      if (a !== b) edges.add(`${Math.min(a, b)}:${Math.max(a, b)}`);
    };
    if (look.linkSystem === 'delaunay' || look.linkSystem === 'hybrid') {
      if (nodes.length >= 3) {
        const triangles = Create.delaunay(
          nodes.map((n) => new Pt(n.x * this.scene.width, n.y * this.scene.height)),
        ).delaunay(false) as { i: number; j: number; k: number }[];
        for (const { i, j, k } of triangles) {
          add(i, j);
          add(j, k);
          add(k, i);
        }
      }
    }
    if (look.linkSystem !== 'delaunay') {
      for (let i = 0; i < nodes.length; i++) {
        if (look.linkSystem === 'radial') {
          add(0, i);
          continue;
        }
        if (look.linkSystem === 'chain') {
          if (i + 1 < nodes.length) add(i, i + 1);
          continue;
        }
        const near = nodes.map((n, j) => ({
          j,
          d:
            j === i
              ? Infinity
              : Math.hypot(
                  (n.x - nodes[i].x) * this.scene.width,
                  (n.y - nodes[i].y) * this.scene.height,
                ),
        }));
        near.sort((a, b) => a.d - b.d);
        for (const item of near.slice(0, look.linkSystem === 'hybrid' ? 1 : 2)) add(i, item.j);
      }
    }
    return [...edges].map((s) => s.split(':').map(Number) as [number, number]);
  }
  private buildContours(look: GeometricLook): Segment[] {
    const w = this.analysisWidth,
      h = this.analysisHeight,
      step = 5;
    const segments: Segment[] = [];
    const levels = look.contourLevels;
    for (let y = 0; y < h - step; y += step)
      for (let x = 0; x < w - step; x += step) {
        const v = [
          luminance(this.pixels, w, x, y),
          luminance(this.pixels, w, x + step, y),
          luminance(this.pixels, w, x + step, y + step),
          luminance(this.pixels, w, x, y + step),
        ];
        const low = Math.min(...v),
          high = Math.max(...v);
        for (
          let levelIndex = Math.max(1, Math.ceil(low * levels));
          levelIndex < Math.min(levels, Math.ceil(high * levels));
          levelIndex++
        ) {
          const level = levelIndex / levels;
          const crossing: [number, number][] = [];
          const corners: [number, number][] = [
            [x, y],
            [x + step, y],
            [x + step, y + step],
            [x, y + step],
          ];
          for (let edge = 0; edge < 4; edge++) {
            const next = (edge + 1) % 4;
            if (v[edge] < level === v[next] < level) continue;
            const t = (level - v[edge]) / (v[next] - v[edge]);
            crossing.push([
              (corners[edge][0] + (corners[next][0] - corners[edge][0]) * t) / w,
              (corners[edge][1] + (corners[next][1] - corners[edge][1]) * t) / h,
            ]);
          }
          if (crossing.length >= 2)
            segments.push([crossing[0][0], crossing[0][1], crossing[1][0], crossing[1][1]]);
          if (segments.length >= 8000) return segments;
        }
      }
    return segments;
  }
  private buildDither(look: GeometricLook, scale: number) {
    const pitch = Math.max(2, Math.round(look.ditherPitch * scale));
    const width = Math.ceil(this.canvas.width / pitch),
      height = Math.ceil(this.canvas.height / pitch);
    const key = `${look.ditherAlgorithm}:${look.ditherThreshold}:${look.seed}:${pitch}`;
    if (this.dither?.key === key) return this.dither;
    const cells = new Uint8Array(width * height);
    const error = new Float32Array(width * height);
    const scatter = (x: number, y: number, weight: number, value: number) => {
      if (x >= 0 && x < width && y >= 0 && y < height) error[y * width + x] += weight * value;
    };
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const sx = Math.min(this.analysisWidth - 1, Math.floor((x / width) * this.analysisWidth));
        const sy = Math.min(
          this.analysisHeight - 1,
          Math.floor((y / height) * this.analysisHeight),
        );
        const lum = luminance(this.pixels, this.analysisWidth, sx, sy);
        const p = y * width + x;
        const offset =
          look.ditherAlgorithm === 'bayer'
            ? ((((x & 3) * 5 + (y & 3) * 3) % 16) / 16 - 0.5) * 0.28
            : look.ditherAlgorithm === 'noise'
              ? (hash(x * 131 + y * 57 + look.seed) - 0.5) * 0.38
              : 0;
        const value = lum + error[p] + offset;
        cells[p] = value < look.ditherThreshold ? 1 : 0;
        const diff = value - (cells[p] ? 0 : 1);
        if (look.ditherAlgorithm === 'floyd') {
          scatter(x + 1, y, 7 / 16, diff);
          scatter(x - 1, y + 1, 3 / 16, diff);
          scatter(x, y + 1, 5 / 16, diff);
          scatter(x + 1, y + 1, 1 / 16, diff);
        }
        if (look.ditherAlgorithm === 'atkinson') {
          for (const [dx, dy] of [
            [1, 0],
            [2, 0],
            [-1, 1],
            [0, 1],
            [1, 1],
            [0, 2],
          ])
            scatter(x + dx, y + dy, 1 / 8, diff);
        }
      }
    this.dither = { key, width, height, cells };
    return this.dither;
  }
  private motion(look: GeometricLook, time: number, index: number, drive: number) {
    if (look.frozen) return [0, 0, 1] as const;
    const t = time,
      a = look.motionAmount * (0.3 + drive * 0.7);
    const phase = t + index * 2.399;
    switch (look.motionProgram) {
      case 'pulse':
        return [0, 0, 1 + Math.sin(phase * 2) * a * 0.22] as const;
      case 'sweep':
        return [Math.sin(t * 1.6 + index * 0.01) * a * 5, 0, 1] as const;
      case 'parallax':
        return [Math.sin(phase * 0.5) * a * 9, Math.cos(phase * 0.7) * a * 6, 1] as const;
      case 'assemble':
        return [Math.sin(phase) * a * 7, Math.cos(phase) * a * 7, 1] as const;
      case 'orbit':
        return [Math.cos(phase) * a * 8, Math.sin(phase) * a * 8, 1] as const;
      case 'wave':
        return [0, Math.sin(phase + index * 0.04) * a * 8, 1] as const;
      case 'glitch':
        return [Math.sin(phase * 7) > 0.93 ? a * 14 : 0, 0, 1] as const;
      case 'sequence':
        return [
          Math.sin(phase * 0.8) * a * 5,
          Math.cos(phase * 0.6) * a * 4,
          1 + Math.sin(phase) * a * 0.08,
        ] as const;
      default:
        return [Math.cos(phase * 0.7) * a * 3, Math.sin(phase) * a * 4, 1] as const;
    }
  }
  private drawMark(
    x: number,
    y: number,
    size: number,
    angle: number,
    shape: GeometricLook['shape'],
    index: number,
  ) {
    const c = this.ctx;
    const actual =
      shape === 'mixed'
        ? (['circle', 'square', 'diamond', 'cross', 'bracket'] as const)[index % 5]
        : shape;
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.beginPath();
    if (actual === 'circle') c.arc(0, 0, size / 2, 0, Math.PI * 2);
    if (actual === 'square') c.rect(-size / 2, -size / 2, size, size);
    if (actual === 'diamond') {
      c.moveTo(0, -size / 2);
      c.lineTo(size / 2, 0);
      c.lineTo(0, size / 2);
      c.lineTo(-size / 2, 0);
      c.closePath();
    }
    if (actual === 'cross') {
      c.moveTo(-size / 2, 0);
      c.lineTo(size / 2, 0);
      c.moveTo(0, -size / 2);
      c.lineTo(0, size / 2);
    }
    if (actual === 'bracket') {
      c.moveTo(-size / 2, -size / 2);
      c.lineTo(-size / 2, size / 2);
      c.lineTo(0, size / 2);
      c.moveTo(size / 2, -size / 2);
      c.lineTo(size / 2, size / 2);
    }
    c.stroke();
    c.restore();
  }
  draw(engine: Engine, reduced = false) {
    const look = engine.geometricLook;
    this.buildField(look);
    const c = this.ctx,
      w = this.canvas.width,
      h = this.canvas.height;
    const palette = palettes[look.palette];
    const time = reduced || look.frozen ? 0 : engine.time * (0.25 + look.motionSpeed * 2.8);
    const drive =
      engine.states.reduce((sum, s) => sum + s.value, 0) / Math.max(1, engine.states.length);
    const a = look.motionAmount * (0.3 + drive * 0.7);
    c.save();
    c.fillStyle = palette.paper;
    c.fillRect(0, 0, w, h);
    c.globalAlpha = look.sourceOpacity;
    c.drawImage(this.image, 0, 0, w, h);
    if (look.sourceColor !== 'original') {
      c.globalAlpha = look.sourceColor === 'duotone' ? 0.45 : 0.17;
      c.fillStyle = palette.ink;
      c.fillRect(0, 0, w, h);
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation =
      look.blend === 'normal' ? 'source-over' : look.blend === 'overlay' ? 'overlay' : look.blend;
    c.strokeStyle = palette.ink;
    c.fillStyle = palette.ink;
    const scale = Math.min(w, h) / 1080;
    if (look.scanlines > 0) {
      c.globalAlpha = look.scanlines * (0.65 + Math.sin(time * 3) * 0.25);
      c.lineWidth = 1;
      c.beginPath();
      for (let y = (time * 18) % 5; y < h; y += 5) {
        c.moveTo(0, y);
        c.lineTo(w, y);
      }
      c.stroke();
    }
    if (look.grain > 0) {
      c.globalAlpha = look.grain * 0.5;
      for (let i = 0; i < 1500; i++) {
        const x = hash(i * 37 + look.seed + Math.floor(time * 12) * 101) * w;
        const y = hash(i * 89 + look.seed + Math.floor(time * 12) * 67) * h;
        c.fillRect(x, y, 1, 1);
      }
    }
    const nodes = this.field;
    const loc = (n: Node, i: number) => {
      const [dx, dy, s] = this.motion(
        look,
        time,
        i,
        n.region >= 0 ? (engine.states[n.region]?.value ?? drive) : drive,
      );
      return [n.x * w + dx * scale, n.y * h + dy * scale, s] as const;
    };
    if (look.layers.dither) {
      const dither = this.buildDither(look, scale);
      const pitch = w / dither.width;
      c.globalAlpha = look.ditherOpacity * (0.8 + 0.2 * Math.sin(time * 2));
      for (let y = 0; y < dither.height; y++)
        for (let x = 0; x < dither.width; x++) {
          if (dither.cells[y * dither.width + x]) {
            const px = x * pitch,
              py = y * pitch;
            c.fillRect(px + Math.sin(time * 2 + py * 0.03) * a * 2, py, pitch * 0.55, pitch * 0.55);
          }
        }
    }
    if (look.layers.grid) {
      c.globalAlpha = 0.35 * look.overlayOpacity;
      c.lineWidth = Math.max(0.6, scale);
      const count = look.gridModules;
      for (let i = 1; i < count; i++) {
        const variation =
          look.gridProgram === 'measure'
            ? 0
            : ((hash(i * 67 + look.seed) - 0.5) * look.gridVariation * w) / count;
        const x =
          (i * w) / count + variation + Math.sin(time * 1.8 + i) * look.gridMotion * a * 9 * scale;
        c.beginPath();
        c.moveTo(x, 0);
        if (look.gridProgram === 'fragment') {
          c.lineTo(x, h * (0.25 + hash(i * 17 + look.seed) * 0.5));
        } else c.lineTo(x, h);
        c.stroke();
      }
      for (let i = 1; i < Math.round((count * h) / w); i++) {
        const y = (i * w) / count + Math.cos(time * 1.4 + i) * look.gridMotion * a * 8 * scale;
        c.beginPath();
        c.moveTo(0, y);
        if (look.gridProgram === 'fragment')
          c.lineTo(w * (0.35 + hash(i * 29 + look.seed) * 0.6), y);
        else c.lineTo(w, y);
        c.stroke();
      }
      if (look.gridProgram === 'data') {
        c.font = `${Math.max(8, 10 * scale)}px monospace`;
        for (let i = 1; i < count; i += 2)
          c.fillText(
            `${i.toString().padStart(2, '0')}/${look.seed % 100}`,
            (i * w) / count + 3,
            h * 0.08 + Math.sin(time + i) * a * 5,
          );
      }
    }
    if (look.layers.curtain) {
      c.globalAlpha = 0.45 * look.overlayOpacity;
      c.lineWidth = Math.max(1, 2 * scale);
      for (let i = 0; i < Math.min(nodes.length, 250); i += 2) {
        const n = nodes[i],
          [x, y] = loc(n, i);
        c.strokeStyle = n.hue;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(
          x + Math.sin(time * 2 + i) * a * 8 * scale,
          y + look.curtainLength * h * (0.2 + n.strength * 0.8),
        );
        c.stroke();
      }
      c.strokeStyle = palette.ink;
    }
    if (look.layers.memory) {
      c.globalAlpha = 0.48 * look.overlayOpacity;
      const pitch = Math.max(3, look.memoryPitch * scale);
      for (let y = 0; y < h; y += pitch)
        for (let x = 0; x < w; x += pitch) {
          const sx = Math.min(this.analysisWidth - 1, Math.floor((x / w) * this.analysisWidth));
          const sy = Math.min(this.analysisHeight - 1, Math.floor((y / h) * this.analysisHeight));
          const lum = luminance(this.pixels, this.analysisWidth, sx, sy);
          if (lum < 0.48 + Math.sin(time * 2 + x * 0.025) * a * 0.06) {
            const drift = Math.sin(time * 1.6 + y * 0.03) * a * 5 * scale;
            if (look.memoryProgram === 'glyph') {
              c.font = `${pitch}px monospace`;
              c.fillText(hash(sx * 17 + sy * 13 + look.seed) > 0.5 ? '1' : '0', x + drift, y);
            } else
              c.fillRect(
                x + drift + (look.memoryProgram === 'echo' ? pitch * 0.3 : 0),
                y,
                pitch * 0.7,
                pitch * 0.6,
              );
          }
        }
      for (let i = 0; i < look.memoryWindows && i < nodes.length; i++) {
        const [x, y] = loc(nodes[i], i),
          size = (24 + i * 8) * scale;
        c.strokeRect(x - size / 2, y - size / 2, size, size);
      }
    }
    if (look.layers.contours) {
      c.globalAlpha = look.contourOpacity * look.overlayOpacity;
      c.lineWidth = Math.max(0.5, scale * (0.8 + look.contourDetail));
      if (look.contourMethod === 'topographic') {
        c.beginPath();
        for (let i = 0; i < this.contours.length; i++) {
          const [x1, y1, x2, y2] = this.contours[i];
          const dx = Math.sin(time * 1.5 + x1 * 14 + y1 * 9) * a * 2 * scale;
          const dy = Math.cos(time * 1.4 + x1 * 11 - y1 * 15) * a * 2 * scale;
          c.moveTo(x1 * w + dx, y1 * h + dy);
          c.lineTo(x2 * w + dx, y2 * h + dy);
        }
        c.stroke();
      } else {
        const count = Math.min(nodes.length, 1100);
        for (let i = 0; i < count; i++) {
          const n = nodes[i],
            [x, y] = loc(n, i);
          const len = (4 + n.strength * 23 * look.contourDetail) * scale;
          const flow = time * look.flowSpeed * 10 * scale;
          c.beginPath();
          c.moveTo(
            x - (Math.cos(n.angle) * len) / 2 + flow * Math.cos(n.angle),
            y - (Math.sin(n.angle) * len) / 2 + flow * Math.sin(n.angle),
          );
          c.lineTo(
            x + (Math.cos(n.angle) * len) / 2 + flow * Math.cos(n.angle),
            y + (Math.sin(n.angle) * len) / 2 + flow * Math.sin(n.angle),
          );
          c.stroke();
        }
      }
    }
    if (look.layers.links) {
      c.globalAlpha = 0.5 * look.overlayOpacity;
      c.lineWidth = Math.max(0.5, look.lineWeight * scale);
      const distance = look.linkDistance * scale;
      for (const [i, j] of this.links) {
        if (nodes[i].strength < look.lineConfidence || nodes[j].strength < look.lineConfidence)
          continue;
        const [x1, y1] = loc(nodes[i], i),
          [x2, y2] = loc(nodes[j], j);
        if (Math.hypot(x1 - x2, y1 - y2) > distance) continue;
        c.beginPath();
        c.moveTo(x1, y1);
        if (look.linkSystem === 'orthogonal') c.lineTo(x2, y1);
        c.lineTo(x2, y2);
        c.stroke();
      }
    }
    if (look.layers.nodes) {
      c.globalAlpha = look.overlayOpacity;
      c.lineWidth = Math.max(0.5, look.shapeStroke * scale);
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i],
          [x, y, pulse] = loc(n, i);
        const size =
          (look.minShape +
            (look.maxShape - look.minShape) * Math.pow(n.strength, 1.3) * look.hierarchy) *
          scale *
          pulse;
        this.drawMark(x, y, size, n.angle, look.shape, i);
      }
    }
    if (look.layers.motifs) {
      c.globalAlpha = 0.75 * look.overlayOpacity;
      c.strokeStyle = palette.accent;
      for (let i = 0; i < Math.min(70, nodes.length); i += 3) {
        const [x, y] = loc(nodes[i], i),
          r = (10 + nodes[i].strength * 25) * scale * (1 + Math.sin(time * 2 + i) * a * 0.1);
        c.beginPath();
        c.arc(x, y, r, time * 0.5, time * 0.5 + Math.PI * 1.2);
        c.stroke();
        c.strokeRect(x - r * 0.3, y - r * 0.3, r * 0.6, r * 0.6);
      }
    }
    if (look.layers.chain && nodes.length) {
      c.globalAlpha = 0.7 * look.overlayOpacity;
      c.strokeStyle = palette.accent;
      const [x, y] = loc(nodes[0], 0),
        angle = (look.chainAngle * Math.PI) / 180 + time * a * 0.12;
      for (let i = 0; i < look.chainCount; i++) {
        const radius = look.chainRadius * scale * Math.pow(0.84, i);
        c.beginPath();
        c.arc(
          x + Math.cos(angle) * i * radius * 0.8,
          y + Math.sin(angle) * i * radius * 0.8,
          radius,
          0,
          Math.PI * 2,
        );
        c.stroke();
      }
    }
    if (look.layers.window) {
      const region = this.scene.regions.find((r) => r.enabled);
      const center = region?.pivot ?? [look.faceX, look.faceY];
      const x = (center[0] + Math.sin(time * 1.2) * a * 0.015) * w;
      const y = (center[1] + Math.cos(time * 1.1) * a * 0.015) * h;
      const size = look.windowWidth * Math.min(w, h);
      c.save();
      c.beginPath();
      c.arc(x, y, size / 2, 0, Math.PI * 2);
      c.clip();
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 0.9;
      c.drawImage(this.image, 0, 0, w, h);
      c.restore();
      c.globalAlpha = 0.9;
      c.strokeStyle = palette.accent;
      c.beginPath();
      c.arc(x, y, size / 2, 0, Math.PI * 2);
      c.stroke();
    }
    if (look.layers.labels) {
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 0.7;
      c.fillStyle = palette.accent;
      c.font = `${Math.max(8, 11 * scale)}px monospace`;
      for (let i = 0; i < Math.min(80, nodes.length); i += 2) {
        const [x, y] = loc(nodes[i], i);
        c.fillText(`${i.toString().padStart(3, '0')}`, x + 5 * scale, y - 5 * scale);
      }
    }
    if (look.subjectMode !== 'off' && look.subjectMode !== 'emphasize') {
      c.save();
      c.beginPath();
      if (look.subjectMode === 'only') c.rect(0, 0, w, h);
      for (const region of this.scene.regions) {
        if (!region.enabled) continue;
        region.polygon.forEach(([x, y], index) =>
          index === 0 ? c.moveTo(x * w, y * h) : c.lineTo(x * w, y * h),
        );
        c.closePath();
      }
      c.clip(look.subjectMode === 'only' ? 'evenodd' : 'nonzero');
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = look.subjectMode === 'only' ? 1 : 0.75;
      c.drawImage(this.image, 0, 0, w, h);
      c.restore();
    }
    if (look.faceProtection > 0) {
      c.save();
      c.beginPath();
      c.ellipse(
        look.faceX * w,
        look.faceY * h,
        look.faceRadius * w,
        look.faceRadius * h,
        0,
        0,
        Math.PI * 2,
      );
      c.clip();
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = look.faceProtection;
      c.drawImage(this.image, 0, 0, w, h);
      c.restore();
    }
    c.restore();
    this.texture.needsUpdate = true;
  }
  dispose() {
    this.texture.dispose();
  }
}
