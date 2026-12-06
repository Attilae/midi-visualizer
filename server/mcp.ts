import { constants } from 'node:fs';
import { link, mkdir, open, readdir, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { projectSchema, regionSchema } from '../shared/schema';

const directory = resolve(process.env.VISUAL_PROJECT_DIR || 'visual-projects');
const fileName = z
  .string()
  .min(6)
  .max(255)
  .regex(/^[^./\\\p{Cc}][^/\\\p{Cc}]*\.json$/iu, 'Use a .json file name in the project directory.');
const limit = 48 * 1024 * 1024;
const server = new McpServer({ name: 'visual', version: '0.1.0' });
const { cc, channel, noteMin, noteMax, inverted } = regionSchema.shape;
const mapping = z
  .object({ cc, channel, noteMin, noteMax, inverted })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Specify a mapping field.');

async function readProject(name: string) {
  const file = await open(
    join(directory, name),
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > limit)
      throw new Error('Expected a Visual project file up to 48 MiB.');
    const raw = await file.readFile('utf8');
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      throw new Error('Invalid project JSON.');
    }
    const parsed = projectSchema.safeParse(value);
    if (!parsed.success)
      throw new Error('Invalid Visual project at ' + parsed.error.issues[0].path.join('.'));
    return parsed.data;
  } finally {
    await file.close();
  }
}

const reply = (data: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(data) }],
});

server.registerTool(
  'list_projects',
  {
    description: 'List candidate Visual project JSON files in the configured project directory.',
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  async () => {
    const files = await readdir(directory, { withFileTypes: true });
    return reply({
      projects: files
        .filter((f) => f.isFile() && fileName.safeParse(f.name).success)
        .map((f) => f.name)
        .sort(),
    });
  },
);

server.registerTool(
  'inspect_project',
  {
    description:
      'Validate a saved Visual project and inspect its scene, zones, MIDI mappings and recorded take.',
    inputSchema: { file: fileName },
    annotations: { readOnlyHint: true },
  },
  async ({ file }) => {
    const { scene, take } = await readProject(file);
    return reply({
      title: scene.title,
      summary: scene.summary,
      mode: scene.mode ?? 'living',
      width: scene.width,
      height: scene.height,
      regions: scene.regions,
      take: take && {
        title: take.scene.title,
        duration: take.duration,
        eventCount: take.events.length,
      },
    });
  },
);

server.registerTool(
  'set_midi_mapping',
  {
    description:
      'Set MIDI fields for one unlocked zone and save a new importable project. Channel 0 means omni. Use inspect_project for zone IDs.',
    inputSchema: { file: fileName, outputFile: fileName, regionId: z.string(), mapping },
    annotations: { destructiveHint: false },
  },
  async ({ file, outputFile, regionId, mapping }) => {
    const project = await readProject(file);
    const region = project.scene.regions.find((r) => r.id === regionId);
    if (!region) throw new Error('Unknown zone ID.');
    if (region.locked) throw new Error('This mapping is locked in Visual.');
    const updated = regionSchema.parse({ ...region, ...mapping });
    Object.assign(region, updated);
    const json = JSON.stringify(project);
    if (Buffer.byteLength(json) > limit) throw new Error('Output exceeds Visual’s import limit.');
    const temp = join(directory, '.' + randomUUID() + '.tmp');
    const handle = await open(temp, 'wx', 0o600);
    try {
      try {
        await handle.writeFile(json);
      } finally {
        await handle.close();
      }
      // Publish only a complete file, and never replace another editor’s output.
      await link(temp, join(directory, outputFile));
    } finally {
      await unlink(temp);
    }
    return reply({ file: outputFile, regionId, mapping });
  },
);

await mkdir(directory, { recursive: true });
await server.connect(new StdioServerTransport());
