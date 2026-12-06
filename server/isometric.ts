import sharp from 'sharp';
import { compileProposal, sceneSchema, type Proposal } from '../shared/schema';
import { isometricProposalSchema } from '../shared/isometric-schema';
import { assemblyNote, buildIsometric, ISO_HEIGHT, ISO_WIDTH } from '../shared/isometric';

export function isometricProposal(input: unknown): Proposal {
  const p = isometricProposalSchema.parse(input);
  const built = buildIsometric(p.isometric, p.title, p.background);
  return {
    ...p,
    regions: p.isometric.assemblies.map((a, i) => ({
      label: a.label,
      description: a.description,
      color: a.color,
      polygon: built.layers[i].polygon,
      pivot: built.layers[i].pivot,
      behavior: a.behavior,
      material: a.strength === 0 ? 'rigid' : 'elastic',
      depth: 0.5,
      strength: a.strength,
      cc: i + 1,
      noteMin: assemblyNote(p.isometric, i),
      noteMax: assemblyNote(p.isometric, i),
    })),
  };
}
export async function compileIsometric(
  proposal: Proposal,
  image: string,
  width: number,
  height: number,
  seed: number,
) {
  if (!proposal.isometric)
    throw new Error('The model did not return an isometric illustration. Try again.');
  const built = buildIsometric(proposal.isometric, proposal.title, proposal.background);
  const png = await sharp(Buffer.from(built.svg)).png().toBuffer();
  const scene = compileProposal(
    proposal,
    `data:image/png;base64,${png.toString('base64')}`,
    ISO_WIDTH,
    ISO_HEIGHT,
    seed,
    'isometric',
  );
  return sceneSchema.parse({ ...scene, inspiration: { image, width, height } });
}
