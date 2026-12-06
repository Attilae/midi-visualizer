import { createApp } from './app';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
const app = createApp();
if (process.env.NODE_ENV === 'production' || existsSync(resolve('dist/index.html'))) {
  const { default: serveStatic } = await import('@fastify/static');
  await app.register(serveStatic, { root: resolve('dist') });
}
try {
  await app.listen({ host: '127.0.0.1', port: Number(process.env.PORT ?? 3001) });
  console.log('Visual API listening at http://127.0.0.1:' + (process.env.PORT ?? 3001));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Server failed to start');
  process.exit(1);
}
