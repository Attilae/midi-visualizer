import { z } from 'zod';

export const plotterRatioSchema = z.enum([
  'original',
  '1:1',
  '4:5',
  '5:4',
  '2:3',
  '3:2',
  '3:4',
  '4:3',
  '9:16',
  '16:9',
  '210:297',
  '297:210',
  '8.5:11',
  '11:8.5',
  '8.5:14',
  '14:8.5',
]);

export const plotterSchema = z.object({
  seed: z.number().int().min(0).max(4294967295),
  lines: z.number().int().min(0).max(100),
  contrast: z.number().int().min(0).max(100),
  definition: z.number().int().min(0).max(100),
  singleLine: z.boolean(),
  strokeWidth: z.number().min(0.5).max(20),
  aspectRatio: plotterRatioSchema,
  padding: z.number().int().min(0).max(25),
  extend: z.boolean(),
  vignette: z.boolean(),
  vignetteDistance: z.number().int().min(0).max(100),
  vignetteHardness: z.number().int().min(0).max(100),
  vignetteSquare: z.boolean(),
  smoothing: z.number().int().min(0).max(100),
  transparentBackground: z.boolean(),
  revealCc: z
    .object({ cc: z.number().int().min(0).max(119), channel: z.number().int().min(0).max(16) })
    .optional(),
});
export type PlotterSettings = z.infer<typeof plotterSchema>;

export const defaultPlotterSettings: PlotterSettings = {
  seed: 1234,
  lines: 42,
  contrast: 50,
  definition: 55,
  singleLine: true,
  strokeWidth: 2.89,
  aspectRatio: 'original',
  padding: 0,
  extend: false,
  vignette: false,
  vignetteDistance: 50,
  vignetteHardness: 50,
  vignetteSquare: false,
  smoothing: 0,
  transparentBackground: true,
};

export const plotterLineCount = (slider: number) =>
  Math.round(3 + (10000 - 3) * (slider / 100) ** 2);
export const plotterStrokeWidth = (slider: number) =>
  Math.round((0.5 + 19.5 * (slider / 100) ** 2) * 100) / 100;
export const plotterStrokeSlider = (width: number) => Math.sqrt((width - 0.5) / 19.5) * 100;
export function plotterAspectRatio(value: PlotterSettings['aspectRatio']): number | null {
  if (value === 'original') return null;
  const [w, h] = value.split(':').map(Number);
  return w / h;
}
