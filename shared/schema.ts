import { isometricPlanSchema } from './isometric-schema';
import { geometricLookSchema } from './geometric';
import { plotterSchema } from './plotter';
import { z } from 'zod';

const unit = z.number().min(0).max(1);
export const pointSchema = z.tuple([unit, unit]);
export const visualModeSchema = z.enum([
  'living',
  'matter',
  'particles',
  'isometric',
  'mesh',
  'pattern',
  'geometric',
  'plotter',
  'line-art',
  'fracture-grid',
]);
export type VisualMode = z.infer<typeof visualModeSchema>;
export const particleBehaviorSchema = z.enum([
  'hold',
  'curl',
  'explode',
  'vortex',
  'gravity',
  'depth',
  'attract',
  'gather',
]);
export type ParticleBehavior = z.infer<typeof particleBehaviorSchema>;
const lifespan = z.number().min(0.5).max(8);
export const materialSchema = z.enum(['rigid', 'water', 'cloud', 'cloth', 'foliage', 'elastic']);
export const behaviorSchema = z.enum(['bend', 'rotate', 'pulse', 'ripple', 'float']);
const imageData = z
  .string()
  .max(24_000_000)
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/);
export const regionSchema = z
  .object({
    id: z.string().min(1).max(60),
    label: z.string().min(1).max(80),
    description: z.string().max(500),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    polygon: z.array(pointSchema).min(3).max(80),
    pivot: pointSchema,
    behavior: behaviorSchema,
    mode: visualModeSchema.optional(),
    material: materialSchema.optional(),
    flowAngle: z.number().min(-180).max(180).optional(),
    damping: unit.optional(),
    particleBehavior: particleBehaviorSchema.optional(),
    release: unit.optional(),
    lifespan: lifespan.optional(),
    depth: unit,
    strength: unit,
    enabled: z.boolean(),
    cc: z.number().int().min(0).max(119),
    channel: z.number().int().min(0).max(16),
    noteMin: z.number().int().min(0).max(127),
    noteMax: z.number().int().min(0).max(127),
    inverted: z.boolean(),
    locked: z.boolean(),
  })
  .refine((r) => r.noteMax >= r.noteMin, 'Note range is reversed');
export type Region = z.infer<typeof regionSchema>;
export const sceneSchema = z
  .object({
    version: z.literal(1),
    isometric: isometricPlanSchema.optional(),
    inspiration: z
      .object({
        image: imageData,
        width: z.number().int().positive().max(4096),
        height: z.number().int().positive().max(4096),
      })
      .optional(),
    mode: visualModeSchema.optional(),
    geometric: geometricLookSchema.optional(),
    plotter: plotterSchema.optional(),
    geometricRandomizeCc: z
      .object({ cc: z.number().int().min(0).max(119), channel: z.number().int().min(0).max(16) })
      .optional(),
    pattern: z
      .object({
        columns: z.number().int().min(4).max(32),
        rows: z.number().int().min(3).max(24),
        density: unit,
        gap: z.number().min(0).max(0.25),
        stagger: unit,
        /** Camera move through the 3D grid; defaults to `push` when absent. */
        camera: z.enum(['still', 'push', 'orbit', 'flyby']).optional(),
        /** Grid tilt in degrees; defaults to 18 when absent. */
        tilt: z.number().min(0).max(45).optional(),
        /** Motifs as solid blocks at seeded depths; defaults to true when absent. */
        blocks: z.boolean().optional(),
      })
      .optional(),
    matterStyle: z.enum(['grains', 'trails']).optional(),
    particleTrails: unit.optional(),
    particleGrid: z.number().int().min(128).max(512).optional(),
    particleField: particleBehaviorSchema.optional(),
    id: z.string().max(80),
    title: z.string().max(100),
    summary: z.string().max(1000),
    source: z.enum(['example', 'ai', 'manual']),
    image: imageData,
    width: z.number().int().positive().max(4096),
    height: z.number().int().positive().max(4096),
    seed: z.number().int().min(0).max(4294967295),
    background: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    regions: z.array(regionSchema).min(1).max(6),
  })
  .refine(
    (s) => new Set(s.regions.map((r) => r.id)).size === s.regions.length,
    'Duplicate region IDs',
  )
  .refine(
    (s) =>
      !(s.mode === 'isometric' || s.regions.some((r) => r.mode === 'isometric')) || !!s.isometric,
    'Isometric mode requires an illustration plan',
  )
  .refine(
    (s) => !s.isometric || s.isometric.assemblies.length === s.regions.length,
    'Each isometric assembly requires one mapped zone',
  );
export type SceneManifest = z.infer<typeof sceneSchema>;
export const eventSchema = z.object({
  time: z.number().min(0).max(31),
  seq: z.number().int().nonnegative(),
  kind: z.enum([
    'noteOn',
    'noteOff',
    'cc',
    'pointer',
    'burst',
    'macro',
    'panic',
    'grab',
    'geometricRandomize',
  ]),
  source: z.string().max(100),
  channel: z.number().int().min(0).max(16).optional(),
  note: z.number().int().min(0).max(127).optional(),
  cc: z.number().int().min(0).max(127).optional(),
  value: unit.optional(),
  x: unit.optional(),
  y: unit.optional(),
  target: z.enum(['energy', 'motion', 'depth']).optional(),
  geometric: geometricLookSchema.optional(),
});
export type InputEvent = z.infer<typeof eventSchema>;
export type EventData = Omit<InputEvent, 'time' | 'seq'>;
export const macroSchema = z.object({ energy: unit, motion: unit, depth: unit });
export const takeSchema = z
  .object({
    version: z.literal(1),
    scene: sceneSchema,
    initial: macroSchema,
    duration: z.number().min(0.1).max(30),
    events: z.array(eventSchema).max(100_000),
  })
  .refine(
    (t) => t.events.every((e) => e.time <= t.duration + 1 / 120),
    'Event exceeds take duration',
  );
export type PerformanceTake = z.infer<typeof takeSchema>;
export const projectSchema = z.object({
  version: z.literal(1),
  scene: sceneSchema,
  take: takeSchema.nullable(),
});

// Model output is deliberately narrower than the runtime contract. The compiler
// assigns stable IDs and hardware defaults; it never evaluates generated code.
export const proposalSchema = z.object({
  isometric: isometricPlanSchema.optional(),
  title: z.string().min(1).max(100),
  summary: z.string().min(1).max(1000),
  background: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  regions: z
    .array(
      z
        .object({
          label: z.string().min(1).max(80),
          description: z.string().min(1).max(500),
          color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
          polygon: z.array(pointSchema).min(3).max(80),
          pivot: pointSchema,
          behavior: behaviorSchema,
          material: materialSchema.optional(),
          flowAngle: z.number().min(-180).max(180).optional(),
          damping: unit.optional(),
          particleBehavior: particleBehaviorSchema.optional(),
          release: unit.optional(),
          lifespan: lifespan.optional(),
          depth: unit,
          strength: unit,
          cc: z.number().int().min(0).max(119),
          noteMin: z.number().int().min(0).max(127),
          noteMax: z.number().int().min(0).max(127),
        })
        .refine((r) => r.noteMin <= r.noteMax, 'Note range is reversed'),
    )
    .min(1)
    .max(6),
});
export type Proposal = z.infer<typeof proposalSchema>;
export function compileProposal(
  proposal: Proposal,
  image: string,
  width: number,
  height: number,
  seed = 42,
  mode: VisualMode = 'living',
): SceneManifest {
  return sceneSchema.parse({
    ...proposal,
    version: 1,
    id: `image-${seed}`,
    image,
    width,
    height,
    seed,
    source: 'ai',
    mode,
    regions: proposal.regions.map((r, i) => ({
      ...r,
      id: `region-${i}`,
      enabled: true,
      inverted: false,
      locked: false,
      channel: 0,
    })),
  });
}
