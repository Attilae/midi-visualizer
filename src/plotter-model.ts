import type { SceneManifest } from '../shared/schema';
import { defaultPlotterSettings, plotterAspectRatio, plotterLineCount } from '../shared/plotter';
import { createPintr, type PintrLine, type PintrSession } from './vendor/pintr-core';
import {
  applyVignette,
  frameRgbaImage,
  preparePintrImage,
  type RgbaImage,
} from './vendor/pintr-core/utils';

export type PlotterModel = {
  width: number;
  height: number;
  lines: PintrLine[];
  target: number;
  sourceRect: { x: number; y: number; width: number; height: number };
};

class CachedPlotter {
  lines: PintrLine[] = [];
  private generating: Promise<void> | null = null;
  constructor(
    readonly imageKey: string,
    readonly configKey: string,
    readonly width: number,
    readonly height: number,
    readonly session: PintrSession,
    readonly sourceRect: PlotterModel['sourceRect'],
  ) {}
  async ensure(target: number, signal?: AbortSignal, onProgress?: (progress: number) => void) {
    if (this.generating) {
      try {
        await this.generating;
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
      }
    }
    if (signal?.aborted) throw new DOMException('Plotter generation cancelled', 'AbortError');
    if (this.lines.length >= target) {
      onProgress?.(1);
      return;
    }
    const generate = async () => {
      while (this.lines.length < target) {
        if (signal?.aborted) throw new DOMException('Plotter generation cancelled', 'AbortError');
        this.lines.push(...this.session.next(Math.min(32, target - this.lines.length)).lines);
        onProgress?.(this.lines.length / target);
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    };
    this.generating = generate();
    try {
      await this.generating;
    } finally {
      this.generating = null;
    }
  }
}

let cache: CachedPlotter | null = null;

export async function preparePlotter(
  scene: SceneManifest,
  image: HTMLImageElement,
  signal?: AbortSignal,
  onProgress?: (progress: number) => void,
): Promise<PlotterModel> {
  const settings = scene.plotter ?? defaultPlotterSettings;
  const configKey = JSON.stringify({
    seed: settings.seed,
    aspectRatio: settings.aspectRatio,
    padding: settings.padding,
    extend: settings.extend,
    vignette: settings.vignette,
    vignetteDistance: settings.vignetteDistance,
    vignetteHardness: settings.vignetteHardness,
    vignetteSquare: settings.vignetteSquare,
    contrast: settings.contrast,
    definition: settings.definition,
    singleLine: settings.singleLine,
    strokeWidth: settings.strokeWidth,
  });
  if (!cache || cache.imageKey !== scene.image || cache.configKey !== configKey) {
    const ratio = Math.min(1, 1080 / Math.max(scene.width, scene.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(scene.width * ratio));
    canvas.height = Math.max(1, Math.round(scene.height * ratio));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Could not prepare the plotter source.');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let framed: RgbaImage = { width: canvas.width, height: canvas.height, rgba: pixels.data };
    const vignette = (input: RgbaImage) =>
      settings.vignette ? applyVignette(input, settings) : input;
    const frame = (input: RgbaImage) =>
      frameRgbaImage(input, {
        aspectRatio: plotterAspectRatio(settings.aspectRatio),
        padding: settings.padding,
        extend: settings.extend,
      });
    framed = settings.extend ? vignette(frame(framed)) : frame(vignette(framed));
    const pad = Math.round((settings.padding / 100) * Math.min(framed.width, framed.height));
    const fit = Math.min(
      (framed.width - 2 * pad) / canvas.width,
      (framed.height - 2 * pad) / canvas.height,
    );
    const sourceWidth = Math.max(1, Math.round(canvas.width * fit));
    const sourceHeight = Math.max(1, Math.round(canvas.height * fit));
    const sourceRect = {
      x: Math.round((framed.width - sourceWidth) / 2),
      y: Math.round((framed.height - sourceHeight) / 2),
      width: sourceWidth,
      height: sourceHeight,
    };
    if (signal?.aborted) throw new DOMException('Plotter generation cancelled', 'AbortError');
    const prepared = preparePintrImage(framed);
    const session = createPintr({
      image: prepared,
      config: {
        contrast: settings.contrast,
        definition: settings.definition,
        singleLine: settings.singleLine,
        strokeWidth: settings.strokeWidth,
      },
      seed: settings.seed,
    });
    cache = new CachedPlotter(
      scene.image,
      configKey,
      framed.width,
      framed.height,
      session,
      sourceRect,
    );
  }
  const model = cache;
  const target = plotterLineCount(settings.lines);
  await model.ensure(target, signal, onProgress);
  return {
    width: model.width,
    height: model.height,
    sourceRect: model.sourceRect,
    lines: model.lines.slice(0, target),
    target,
  };
}
