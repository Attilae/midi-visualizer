import { z } from 'zod';

const coordinate = z.number().min(-120).max(120);
const dimension = z.number().min(0.3).max(120);
export const isometricPartSchema = z.object({
  kind: z.enum(['box', 'cylinder', 'leaf']),
  x: coordinate,
  y: coordinate,
  z: z.number().min(0).max(220),
  w: dimension,
  d: dimension,
  h: dimension,
  angle: z.number().min(-180).max(180),
  tone: z.enum(['hi', 'mid', 'lo', 'lit']),
});
export const isometricPlanSchema = z
  .object({
    azimuth: z.number().min(25).max(65),
    assemblies: z
      .array(
        z.object({
          label: z.string().min(1).max(80),
          description: z.string().min(1).max(500),
          color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
          behavior: z.enum(['bend', 'rotate', 'pulse', 'ripple', 'float']),
          strength: z.number().min(0).max(1),
          parts: z.array(isometricPartSchema).min(1).max(60),
        }),
      )
      .min(1)
      .max(6),
  })
  .refine((p) => {
    const count = p.assemblies.reduce((n, a) => n + a.parts.length, 0);
    return count >= 50 && count <= 120;
  }, 'Build the illustration from 50–120 purposeful solid parts');
export const isometricProposalSchema = z.object({
  title: z.string().min(1).max(100),
  summary: z.string().min(1).max(1000),
  background: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  isometric: isometricPlanSchema,
});
export type IsometricPlan = z.infer<typeof isometricPlanSchema>;
export type IsometricPart = z.infer<typeof isometricPartSchema>;
