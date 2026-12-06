import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
// A self-contained preview for environments that cannot open a local HTTP port.
// AI preparation requires npm run dev; examples, manual outlines and export work here.
await mkdir('preview', { recursive: true });
const result = await build({ entryPoints: ['src/main.tsx'], bundle: true, write: false, outfile: 'preview/app.js', format: 'iife', minify: true, target: 'es2022', define: { 'process.env.NODE_ENV': '"production"' }, sourcemap: false });
const js = result.outputFiles.find(f => f.path.endsWith('.js')).text.replaceAll('</script', '<\\/script');
const css = result.outputFiles.find(f => f.path.endsWith('.css')).text;
await writeFile('preview/index.html', `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Visual — local preview</title><style>${css}</style></head><body><div id="root"></div><script>${js}</script></body></html>`);
console.log('Open preview/index.html in a desktop browser. AI preparation needs the local server.');
