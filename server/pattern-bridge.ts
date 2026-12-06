import type { FastifyInstance } from 'fastify';
import { createConnection } from 'node:net';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { sceneSchema } from '../shared/schema';
import { blenderPatternScript } from '../shared/blender-pattern';
import { patternTiles } from '../src/pattern-grid';

const posesSchema = z.array(z.tuple(Array.from({ length: 8 }, () => z.number().finite().min(-100).max(100)) as [z.ZodNumber,z.ZodNumber,z.ZodNumber,z.ZodNumber,z.ZodNumber,z.ZodNumber,z.ZodNumber,z.ZodNumber])).max(768);
const n = () => z.number().finite().min(-100).max(100);
/** Perspective camera position and look-at target; optional so older clients still connect. */
const cameraSchema = z.tuple([n(), n(), n(), n(), n(), n()]).optional();
const stateSchema = z.object({ poses: posesSchema, camera: cameraSchema });
export function registerPatternBridge(app: FastifyInstance) {
  const sessions = new Map<string, z.infer<typeof stateSchema> & { updated: number }>();
  app.post('/api/pattern/connect', async (request, reply) => {
    const parsed = z.object({ scene: sceneSchema, atlas: z.string().max(2_000_000).regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/), poses: posesSchema, camera: cameraSchema }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid pattern scene.' });
    const tiles = patternTiles(parsed.data.scene);
    if (!tiles.length || tiles.length !== parsed.data.poses.length) return reply.code(400).send({ error: 'Tile layout does not match the scene.' });
    for (const [key, session] of sessions) if (Date.now() - session.updated > 30_000) sessions.delete(key);
    if (sessions.size >= 4) return reply.code(429).send({ error: 'Disconnect an existing Blender session first.' });
    const id = randomUUID();
    sessions.set(id, { poses: parsed.data.poses, camera: parsed.data.camera, updated: Date.now() });
    const url = `http://127.0.0.1:${process.env.PORT ?? 3001}/api/pattern/state/${id}`;
    const code = blenderPatternScript({ ...parsed.data, tiles }, url);
    try {
      await sendBlenderCode(code);
      return { id };
    } catch (error) {
      sessions.delete(id);
      return reply.code(503).send({ error: `Blender connection failed. Open Blender and start MCP on port 9876, then retry. ${error instanceof Error ? error.message : ''}` });
    }
  });
  app.get<{ Params: { id: string } }>('/api/pattern/state/:id', async (request) => {
    const state = sessions.get(request.params.id);
    if (!state || Date.now() - state.updated > 10_000) { sessions.delete(request.params.id); return { closed: true }; }
    return { poses: state.poses, camera: state.camera };
  });
  app.put<{ Params: { id: string } }>('/api/pattern/state/:id', async (request, reply) => {
    const session = sessions.get(request.params.id);
    if (!session) return reply.code(404).send({ error: 'Reconnect Blender to resume streaming.' });
    const parsed = stateSchema.safeParse(request.body);
    if (!parsed.success || parsed.data.poses.length !== session.poses.length) return reply.code(400).send({ error: 'Invalid tile transforms.' });
    session.poses = parsed.data.poses; session.camera = parsed.data.camera; session.updated = Date.now();
    return { ok: true };
  });
  app.delete<{ Params: { id: string } }>('/api/pattern/state/:id', async (request, reply) => {
    sessions.delete(request.params.id); return reply.code(204).send();
  });
}
function sendBlenderCode(code: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: '127.0.0.1', port: 9876 });
    let response = '';
    socket.setTimeout(20_000);
    socket.on('connect', () => socket.write(JSON.stringify({ type: 'execute_code', params: { code } })));
    socket.on('timeout', () => socket.destroy(new Error('MCP request timed out.')));
    socket.on('error', reject);
    socket.on('data', chunk => {
      response += chunk.toString();
      if (response.length > 2_000_000) return socket.destroy(new Error('Unexpected MCP response.'));
      let parsed: { status?: string; error?: string; message?: string };
      try { parsed = JSON.parse(response); } catch { return; }
      socket.end();
      if (parsed.status === 'error' || parsed.error) reject(new Error(parsed.error ?? parsed.message ?? 'MCP rejected the scene.'));
      else resolve();
    });
    socket.on('end', () => reject(new Error(response ? 'Incomplete MCP response.' : 'MCP closed without a response.')));
  });
}
