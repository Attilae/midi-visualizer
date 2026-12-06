import { registerPatternBridge } from './pattern-bridge';
import { compileIsometric } from './isometric';
import Fastify from 'fastify';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { compileProposal, sceneSchema, visualModeSchema } from '../shared/schema';
import { OpenRouterPlanner, type VisionPlanner } from './planner';
import { configurationError } from './config';

type Job = {
  id: string;
  status: 'running' | 'complete' | 'error';
  stage: string;
  created: number;
  controller: AbortController;
  scene?: z.infer<typeof sceneSchema>;
  error?: string;
};
const payloadSchema = z.object({
  image: z
    .string()
    .max(24_000_000)
    .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/),
  direction: z.string().max(1200).default(''),
  mode: visualModeSchema.default('living'),
});
export function createApp(
  options: { planner?: VisionPlanner; apiKey?: string; model?: string } = {},
) {
  const app = Fastify({ bodyLimit: 25 * 1024 * 1024, logger: false });
  const key = (options.apiKey ?? process.env.OPENROUTER_API_KEY)?.trim();
  const model = (options.model ?? process.env.OPENROUTER_MODEL)?.trim() || 'openai/gpt-4.1';
  const configError = options.planner ? undefined : configurationError(key, model);
  const planner =
    options.planner ?? (!configError && key ? new OpenRouterPlanner(key, model) : null);
  const jobs = new Map<string, Job>();
  const cleanup = () => {
    for (const [id, job] of jobs)
      if (Date.now() - job.created > 3_600_000) {
        job.controller.abort();
        jobs.delete(id);
      }
  };
  const interval = setInterval(cleanup, 60_000);
  interval.unref();
  app.addHook('onClose', async () => {
    clearInterval(interval);
    jobs.forEach((j) => j.controller.abort());
  });
  app.addHook('onRequest', async (request, reply) => {
    if (!request.url.startsWith('/api/')) return;
    const origin = request.headers.origin;
    if (
      origin &&
      ![
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        'http://localhost:3001',
        'http://127.0.0.1:3001',
      ].includes(origin)
    ) {
      return reply.code(403).send({ error: 'This demo API only accepts local browser requests.' });
    }
    reply.header('Cache-Control', 'no-store');
  });
  app.setErrorHandler((error, _request, reply) => {
    const status = (error as { statusCode?: number }).statusCode ?? 500;
    reply.code(status).send({
      error:
        status === 413
          ? 'Image payload is too large.'
          : status < 500
            ? 'Invalid request.'
            : 'The server could not process this request.',
    });
  });
  registerPatternBridge(app);
  app.get('/api/health', async () => ({
    ready: !!planner,
    provider: 'OpenRouter',
    model,
    error: configError,
    extraction: 'polygon',
    backgroundRepair: 'masked-source',
  }));
  app.post('/api/prepare', async (request, reply) => {
    if (!planner)
      return reply.code(503).send({
        error: configError ?? 'Image preparation is not configured.',
      });
    const parsed = payloadSchema.safeParse(request.body);
    if (!parsed.success)
      return reply.code(400).send({
        error: 'Provide a PNG, JPEG, or WebP image and a direction shorter than 1200 characters.',
      });
    cleanup();
    if ([...jobs.values()].filter((j) => j.status === 'running').length >= 2)
      return reply
        .code(429)
        .send({ error: 'Two images are already being prepared. Wait or cancel one.' });
    if (jobs.size >= 6) {
      const old = [...jobs.values()].find((j) => j.status !== 'running');
      if (old) jobs.delete(old.id);
    }
    let image: string, width: number, height: number;
    try {
      const input = Buffer.from(parsed.data.image.split(',')[1], 'base64');
      if (input.length > 15 * 1024 * 1024)
        return reply.code(413).send({ error: 'Images must be smaller than 15 MB.' });
      const instance = sharp(input, { limitInputPixels: 4096 * 4096 });
      const metadata = await instance.metadata();
      if (
        !metadata.width ||
        !metadata.height ||
        Math.max(metadata.width, metadata.height) > 4096 ||
        !['png', 'jpeg', 'webp'].includes(metadata.format ?? '')
      )
        throw new Error('dimensions');
      const result = await instance
        .rotate()
        .resize({ width: 1536, height: 1536, fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer({ resolveWithObject: true });
      width = result.info.width;
      height = result.info.height;
      image = `data:image/png;base64,${result.data.toString('base64')}`;
    } catch {
      return reply.code(400).send({
        error:
          'Could not decode the image. Use a valid PNG, JPEG, or WebP no larger than 4096 pixels on either edge.',
      });
    }
    const job: Job = {
      id: randomUUID(),
      status: 'running',
      stage:
        parsed.data.mode === 'isometric'
          ? 'Designing the isometric object and its assemblies'
          : 'Understanding objects and choosing motion',
      created: Date.now(),
      controller: new AbortController(),
    };
    jobs.set(job.id, job);
    const timeout = setTimeout(() => job.controller.abort(), 120_000);
    void planner
      .plan(image, parsed.data.direction, job.controller.signal, parsed.data.mode)
      .then(async (proposal) => {
        if (job.controller.signal.aborted) return;
        const seed = Math.floor(Math.random() * 4294967295);
        job.stage =
          parsed.data.mode === 'isometric'
            ? 'Building shaded SVG and mapping assemblies'
            : 'Preparing motion';
        const result =
          parsed.data.mode === 'isometric'
            ? await compileIsometric(proposal, image, width, height, seed)
            : compileProposal(proposal, image, width, height, seed, parsed.data.mode);
        if (job.controller.signal.aborted || !jobs.has(job.id)) return;
        job.scene = result;
        job.status = 'complete';
        job.stage = 'Scene ready';
      })
      .catch((error) => {
        if (!jobs.has(job.id)) return;
        job.status = 'error';
        job.error = job.controller.signal.aborted
          ? 'Preparation timed out. Try a simpler image or retry.'
          : error instanceof Error
            ? error.message
            : 'Image preparation failed.';
      })
      .finally(() => clearTimeout(timeout));
    return reply.code(202).send({ id: job.id });
  });
  app.get<{ Params: { id: string } }>('/api/jobs/:id', async (request, reply) => {
    const job = jobs.get(request.params.id);
    if (!job)
      return reply.code(404).send({
        error: 'This preparation expired or was cancelled. Please prepare the image again.',
      });
    return { id: job.id, status: job.status, stage: job.stage, scene: job.scene, error: job.error };
  });
  app.delete<{ Params: { id: string } }>('/api/jobs/:id', async (request, reply) => {
    const job = jobs.get(request.params.id);
    job?.controller.abort();
    jobs.delete(request.params.id);
    return reply.code(204).send();
  });
  return app;
}
