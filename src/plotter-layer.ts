import * as THREE from 'three';
import type { SceneManifest } from '../shared/schema';
import { defaultPlotterSettings } from '../shared/plotter';
import type { Engine } from './engine';
import { insidePolygon } from './motion';
import { drawPlotterLines, plotterSvg, plotterTxt } from './plotter-art';
import { preparePlotter, type PlotterModel } from './plotter-model';

export class PlotterLayer {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private owners: Int8Array;
  private settings;
  readonly aspect: number;
  private constructor(
    scene: SceneManifest,
    readonly model: PlotterModel,
  ) {
    this.settings = scene.plotter ?? defaultPlotterSettings;
    this.canvas = document.createElement('canvas');
    this.canvas.width = model.width;
    this.canvas.height = model.height;
    this.ctx = this.canvas.getContext('2d', { alpha: false })!;
    this.aspect = model.width / model.height;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this.aspect * 2, 2),
      new THREE.MeshBasicMaterial({ map: this.texture, depthTest: false, depthWrite: false }),
    );
    this.mesh.position.z = 0.16;
    this.mesh.renderOrder = 13;
    this.mesh.frustumCulled = false;
    const rect = model.sourceRect;
    this.owners = Int8Array.from(model.lines, ([from, to]) => {
      const x = ((from[0] + to[0]) / 2 - rect.x) / rect.width;
      const y = ((from[1] + to[1]) / 2 - rect.y) / rect.height;
      return scene.regions.findIndex((r) => r.enabled && insidePolygon(x, y, r.polygon));
    });
  }
  static async create(
    scene: SceneManifest,
    image: HTMLImageElement,
    signal?: AbortSignal,
    onProgress?: (progress: number) => void,
  ) {
    const model = await preparePlotter(scene, image, signal, onProgress);
    return new PlotterLayer(scene, model);
  }
  draw(engine: Engine, reduced: boolean) {
    const ctx = this.ctx;
    const fraction = engine.plotterRevealCc ?? Math.min(1, engine.time / 6);
    const count = Math.max(
      0,
      Math.min(this.model.lines.length, Math.floor(this.model.lines.length * fraction)),
    );
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    drawPlotterLines(ctx, this.model.lines, { ...this.settings, count });
    if (!reduced)
      for (const pulse of engine.plotterPulses) {
        const age = engine.time - pulse.started;
        const alpha = pulse.strength * Math.exp(-age * 5);
        if (age < 0 || alpha < 0.025) continue;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.lineWidth = this.settings.strokeWidth * 2.5;
        ctx.strokeStyle = '#b4ee9e';
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          if (this.owners[i] !== pulse.region) continue;
          const [from, to] = this.model.lines[i];
          ctx.moveTo(from[0], from[1]);
          ctx.lineTo(to[0], to[1]);
        }
        ctx.stroke();
        ctx.restore();
      }
    this.texture.needsUpdate = true;
  }
  exportSvg() {
    return plotterSvg(this.model.lines, {
      width: this.model.width,
      height: this.model.height,
      singleLine: this.settings.singleLine,
      smoothing: this.settings.smoothing,
      strokeWidth: this.settings.strokeWidth,
      transparent: this.settings.transparentBackground,
    });
  }
  exportTxt() {
    return plotterTxt(this.model.lines);
  }
  async exportPng(): Promise<Blob> {
    const canvas = document.createElement('canvas');
    canvas.width = this.model.width;
    canvas.height = this.model.height;
    const ctx = canvas.getContext('2d')!;
    if (!this.settings.transparentBackground) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    drawPlotterLines(ctx, this.model.lines, this.settings);
    return new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Could not encode PNG.'))),
        'image/png',
      ),
    );
  }
  dispose() {
    this.texture.dispose();
  }
}
