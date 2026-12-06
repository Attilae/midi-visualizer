import * as THREE from 'three';
import type { SceneManifest } from '../shared/schema';
import type { Engine } from './engine';
import { column, projectLineArt, type Column, type Stroke } from './line-art';

const PAPER = '#f7f4eb';
const INK = '#18222b';

export class LineArtLayer {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly canvas = document.createElement('canvas');
  private readonly texture: THREE.CanvasTexture;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly columns: Column[];
  private readonly strokeWidth: number;
  private strokes: Stroke[] = [];
  private lastAngle = NaN;
  private lastElevation = NaN;

  constructor(manifest: SceneManifest, image: HTMLImageElement) {
    const aspect = manifest.width / manifest.height;
    const scale = 1440 / Math.max(manifest.width, manifest.height);
    this.canvas.width = Math.max(1, Math.round(manifest.width * scale));
    this.canvas.height = Math.max(1, Math.round(manifest.height * scale));
    this.strokeWidth = Math.max(0.7, Math.min(this.canvas.width, this.canvas.height) / 750);
    this.camera = new THREE.PerspectiveCamera(36, aspect, 0.1, 25 / Math.min(aspect, 1) + 25);
    const cols = Math.max(3, Math.min(10, Math.round(8 * Math.sqrt(aspect))));
    const rows = Math.max(3, Math.min(10, Math.round(8 / Math.sqrt(aspect))));
    const sample = document.createElement('canvas');
    sample.width = cols;
    sample.height = rows;
    const ctx = sample.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cols, rows);
    ctx.drawImage(image, 0, 0, cols, rows);
    const pixels = ctx.getImageData(0, 0, cols, rows).data;
    this.columns = Array.from({ length: cols * rows }, (_, i) => {
      const r = pixels[i * 4];
      const g = pixels[i * 4 + 1];
      const b = pixels[i * 4 + 2];
      const shade = 1 - (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255;
      return column(
        (i % cols) - (cols - 1) / 2,
        Math.floor(i / cols) - (rows - 1) / 2,
        0.37,
        0.32 + shade ** 1.25 * 3.9,
      );
    });
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(aspect * 2, 2),
      new THREE.MeshBasicMaterial({ map: this.texture, depthTest: false, depthWrite: false }),
    );
    this.mesh.renderOrder = 13;
    this.mesh.frustumCulled = false;
  }

  draw(engine: Engine, reduced: boolean) {
    const drive = engine.states.reduce((peak, state, i) => {
      const region = engine.scene.regions[i];
      return region.enabled ? Math.max(peak, state.value * region.strength) : peak;
    }, 0);
    const angle =
      0.6 +
      (reduced ? 0 : engine.time * engine.macros.motion * 0.16) +
      drive * engine.macros.energy * 0.45;
    const elevation = 0.39 + engine.macros.depth * 0.48;
    if (angle === this.lastAngle && elevation === this.lastElevation) return;
    this.lastAngle = angle;
    this.lastElevation = elevation;
    const { width, height } = this.canvas;
    const radius = 25 / Math.min(this.camera.aspect, 1);
    this.camera.position.set(
      radius * Math.cos(elevation) * Math.sin(angle),
      1.35 + radius * Math.sin(elevation),
      radius * Math.cos(elevation) * Math.cos(angle),
    );
    this.camera.lookAt(0, 1.35, 0);
    this.camera.updateMatrixWorld();
    this.strokes = projectLineArt(this.columns, this.camera, width, height);
    const ctx = this.canvas.getContext('2d')!;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, width, height);
    ctx.lineWidth = this.strokeWidth;
    ctx.strokeStyle = INK;
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of this.strokes) {
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
    this.texture.needsUpdate = true;
  }

  exportSvg() {
    const { width, height } = this.canvas;
    const paths = this.strokes
      .map(
        ([x1, y1, x2, y2]) =>
          `M${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}`,
      )
      .join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${PAPER}"/><path d="${paths}" fill="none" stroke="${INK}" stroke-width="${this.strokeWidth}"/></svg>`;
  }

  dispose() {
    this.texture.dispose();
  }
}
