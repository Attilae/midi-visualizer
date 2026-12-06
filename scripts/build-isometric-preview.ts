import { mkdir, writeFile } from 'node:fs/promises';
import { BOTANICAL_ISOMETRIC } from '../shared/isometric-example';
import { buildIsometric } from '../shared/isometric';

const asset = buildIsometric(BOTANICAL_ISOMETRIC, 'Botanical assemblage', '#1e2825');
await mkdir('artifacts/isometric', { recursive: true });
await writeFile('artifacts/isometric/botanical.svg', asset.svg);
await writeFile(
  'artifacts/isometric/preview.html',
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Botanical assemblage — Isometric illustration</title><style>body{margin:0;background:#1e2825;color:#e7dfca;font:15px system-ui}main{max-width:1000px;margin:auto;padding:32px 20px}.iso-svg{width:100%;height:auto;display:block}p{color:#acb4a3;line-height:1.6}h1{font-size:26px}</style></head><body><main><h1>Botanical assemblage</h1><p>A sculptural interpretation of the botanical example, built with the Anatomy Asset kit. Five playable assemblies: grounded display base, stem, left leaf, right leaf and layered flower head.</p>${asset.svg.replace('<svg', '<svg class="iso-svg"')}<p>In the instrument, each assembly responds to notes and CC independently. This standalone SVG preserves its named groups.</p></main></body></html>`,
);
