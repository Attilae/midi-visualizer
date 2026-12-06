import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { expect, it } from 'vitest';
import { scene } from './fixture';
import { projectSchema } from '../shared/schema';

it('discovers tools and round-trips a MIDI edit through the stdio server', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'visual-mcp-'));
  const client = new Client({ name: 'visual-test', version: '1' });
  const project = {
    version: 1,
    scene,
    take: {
      version: 1,
      scene,
      events: [],
      duration: 2,
      initial: { energy: 0, motion: 0, depth: 0 },
    },
  };
  const file = 'input.json';
  const outputFile = 'edited.json';
  const args = { file, outputFile, regionId: scene.regions[0].id, mapping: { cc: 74 } };
  try {
    await writeFile(join(directory, file), JSON.stringify(project));
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ['--import', 'tsx', 'server/mcp.ts'],
        env: { VISUAL_PROJECT_DIR: directory },
      }),
    );
    expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining(['list_projects', 'inspect_project', 'set_midi_mapping']),
    );
    const list = await client.callTool({ name: 'list_projects', arguments: {} });
    expect(list.content).toEqual([{ type: 'text', text: JSON.stringify({ projects: [file] }) }]);
    const inspect = await client.callTool({ name: 'inspect_project', arguments: { file } });
    expect(JSON.stringify(inspect.content)).toContain('Petals');
    expect(JSON.stringify(inspect.content)).not.toContain('base64');
    const edit = (arguments_: typeof args) =>
      client.callTool({ name: 'set_midi_mapping', arguments: arguments_ });
    expect((await edit(args)).isError).toBeFalsy();
    expect((await edit(args)).isError).toBe(true);
    expect((await edit({ ...args, outputFile: '../outside.json' })).isError).toBe(true);
    const saved = projectSchema.parse(
      JSON.parse(await readFile(join(directory, outputFile), 'utf8')),
    );
    expect(saved.scene.regions[0].cc).toBe(74);
    expect(saved.take).toEqual(project.take);
    expect(await readFile(join(directory, file), 'utf8')).toBe(JSON.stringify(project));
  } finally {
    await client.close();
    await rm(directory, { recursive: true, force: true });
  }
});
