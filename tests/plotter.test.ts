import { describe, expect, it } from 'vitest';
import { defaultPlotterSettings, plotterLineCount, plotterSchema } from '../shared/plotter';
import { sceneSchema, takeSchema } from '../shared/schema';
import { DEFAULT_MACROS, replay } from '../src/engine';
import { plotterSvg, plotterTxt } from '../src/plotter-art';
import { createPintr, type PintrLine } from '../src/vendor/pintr-core';
import { scene } from './fixture';

describe('Plotter Lines', () => {
  it('generates the same coordinates regardless of batch size', () => {
    const width = 16,
      height = 16;
    const gray = new Uint8Array(width * height);
    for (let x = 0; x < width; x++)
      for (let y = 0; y < height; y++) gray[x * height + y] = (x * 12 + y * 3) % 256;
    const input = {
      image: { width, height, gray },
      config: { contrast: 50, definition: 55, singleLine: true, strokeWidth: 1.5 },
      seed: 42,
    };
    const one = createPintr(input),
      many = createPintr(input);
    const a = one.next(40).lines;
    const b = [...many.next(7).lines, ...many.next(13).lines, ...many.next(20).lines];
    expect(a).toEqual(b);
    expect(a).toHaveLength(40);
  });
  it('exports the final endpoint and separates pen-up paths', () => {
    const lines: PintrLine[] = [
      [
        [0, 0],
        [5, 5],
      ],
      [
        [5, 5],
        [10, 10],
      ],
      [
        [2, 3],
        [4, 6],
      ],
    ];
    expect(plotterTxt(lines)).toBe('0,0\n5,5\n10,10\n\n2,3\n4,6\n');
    const svg = plotterSvg(lines, {
      width: 20,
      height: 20,
      singleLine: false,
      smoothing: 0,
      strokeWidth: 1,
      transparent: false,
    });
    expect(svg).toContain('L 10,10');
    expect(svg).toContain('L 4,6');
    expect(svg).toContain('<rect');
  });
  it('saves settings and replays the global reveal CC independently of region CC', () => {
    expect(sceneSchema.safeParse(scene).success).toBe(true);
    const plotter = sceneSchema.parse({
      ...scene,
      mode: 'plotter',
      plotter: { ...defaultPlotterSettings, revealCc: { cc: 7, channel: 2 } },
    });
    expect(plotterSchema.parse(plotter.plotter)).toEqual(plotter.plotter);
    const take = takeSchema.parse({
      version: 1,
      scene: plotter,
      initial: DEFAULT_MACROS,
      duration: 1,
      events: [
        { time: 0.2, seq: 0, kind: 'cc', source: 'midi', channel: 1, cc: 7, value: 0.8 },
        { time: 0.4, seq: 1, kind: 'cc', source: 'midi', channel: 2, cc: 7, value: 0.6 },
        { time: 0.5, seq: 2, kind: 'noteOn', source: 'midi', channel: 2, note: 60, value: 0.9 },
      ],
    });
    const engine = replay(take);
    engine.advanceTo(0.3);
    expect(engine.plotterRevealCc).toBeNull();
    engine.advanceTo(0.6);
    expect(engine.plotterRevealCc).toBe(0.6);
    expect(engine.plotterPulses).toHaveLength(1);
    expect(plotterLineCount(0)).toBe(3);
    expect(plotterLineCount(100)).toBe(10000);
  });
});
