import { BOTANICAL_ISOMETRIC } from '../shared/isometric-example';
import { assemblyNote, buildIsometric } from '../shared/isometric';
import type { SceneManifest, Region } from '../shared/schema';
import { canvas, loadImage } from './images';
const petal = (angle: number) =>
  `<ellipse cx="600" cy="200" rx="68" ry="138" fill="#eee7cf" stroke="#202d25" stroke-width="2" transform="rotate(${angle} 600 345)"/>`;
const flower = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900"><rect width="1200" height="900" fill="#23332c"/><g opacity=".12" stroke="#d8dfce">${Array.from({ length: 12 }, (_, i) => `<path d="M${i * 110} 0V900"/>`).join('')}${Array.from({ length: 9 }, (_, i) => `<path d="M0 ${i * 110}H1200"/>`).join('')}</g><circle cx="600" cy="380" r="310" fill="none" stroke="#c8d1ba" opacity=".16"/><path d="M600 840Q550 650 600 410" stroke="#9cac72" stroke-width="15" fill="none"/><path d="M575 720Q405 725 398 567Q535 553 575 720" fill="#a1ac79"/><path d="M582 610Q742 632 775 480Q630 466 582 610" fill="#8e9c67"/><g>${Array.from({ length: 10 }, (_, i) => petal(i * 36)).join('')}</g><circle cx="600" cy="345" r="84" fill="#dc7040"/><circle cx="600" cy="345" r="66" fill="#ed9d53"/>${Array.from(
  { length: 70 },
  (_, i) => {
    const a = i * 2.4,
      r = Math.sqrt(i / 70) * 61;
    return `<circle cx="${600 + Math.cos(a) * r}" cy="${345 + Math.sin(a) * r}" r="3.5" fill="#633d27"/>`;
  },
).join(
  '',
)}<g fill="#cbd3bc" font-family="monospace" font-size="12" opacity=".6"><text x="55" y="65">SPECIMEN 001</text><text x="55" y="850">BOTANICAL STUDY / CALENDULA</text><text x="1080" y="850">01—03</text></g></svg>`;
const orbit = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#e1d9c8"/><g stroke="#292d2a" fill="none" stroke-width="2">${[180, 240, 300].map((r) => `<circle cx="600" cy="450" r="${r}"/>`).join('')}</g><circle cx="600" cy="450" r="113" fill="#de5935"/><circle cx="370" cy="260" r="63" fill="#353d83"/><circle cx="820" cy="650" r="83" fill="#677b57"/><path d="M150 450H1050M600 70V830" stroke="#292d2a" opacity=".2"/><g fill="#292d2a" font-family="monospace" font-size="15"><text x="55" y="65">ORBITS / A STUDY IN BALANCE</text><text x="55" y="845">NO. 002</text></g></svg>`;
const landscape = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#d3cec0"/><circle cx="850" cy="230" r="95" fill="#dd7552"/><path d="M0 590L240 250L560 620L800 380L1200 650V900H0" fill="#858f7d"/><path d="M0 720L350 420L630 730L950 460L1200 740V900H0" fill="#475c53"/><path d="M0 790Q320 680 600 770T1200 730V900H0" fill="#243d37"/><path d="M0 840Q250 760 530 845T1200 810V900H0" fill="#a5b5ac"/><g fill="#424b43" font-family="monospace" font-size="14"><text x="55" y="65">FIELD NOTES / THE QUIET HOURS</text><text x="55" y="125">48° N — 19° E</text></g></svg>`;
export const EXAMPLES = [
  {
    id: 'isometric',
    title: 'Isometric botanical',
    subtitle: 'Sculpted · layered · playable',
    color: '#e2b974',
  },
  { id: 'flower', title: 'Botanical', subtitle: 'Sway · settle · scatter', color: '#8e9c67' },
  { id: 'orbit', title: 'Orbital', subtitle: 'Elastic · flow · particles', color: '#de5935' },
  { id: 'landscape', title: 'Landscape', subtitle: 'Drift · ripple · depth', color: '#a5b5ac' },
] as const;
// Particles-mode behaviour for each example zone, chosen to show the range of forces.
const PARTICLE_EXAMPLES: Record<string, Region['particleBehavior']> = {
  Core: 'vortex',
  Satellite: 'explode',
  Moon: 'depth',
  'Setting sun': 'vortex',
  'Near ridge': 'depth',
  Water: 'curl',
  'Flower head': 'explode',
  'Left leaf': 'gravity',
  'Right leaf': 'gravity',
};
const reg = (
  id: string,
  label: string,
  behavior: Region['behavior'],
  polygon: Region['polygon'],
  pivot: Region['pivot'],
  cc: number,
  color: string,
  description: string,
  i: number,
): Region => ({
  id,
  label,
  behavior,
  material: ['Core', 'Satellite', 'Moon', 'Setting sun'].includes(label) ? 'elastic' : undefined,
  particleBehavior: PARTICLE_EXAMPLES[label],
  polygon,
  pivot,
  cc,
  color,
  description,
  depth: 0.3 + i * 0.2,
  strength: 0.75,
  enabled: true,
  channel: 0,
  noteMin: 0,
  noteMax: 127,
  inverted: false,
  locked: false,
});
export async function exampleScene(id: string): Promise<SceneManifest> {
  if (id === 'isometric') {
    const title = 'Botanical assemblage';
    const background = '#1e2825';
    const built = buildIsometric(BOTANICAL_ISOMETRIC, title, background);
    const rendered = await loadImage(
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(built.svg)}`,
    );
    const out = canvas(1200, 900);
    out.getContext('2d')!.drawImage(rendered, 0, 0);
    return {
      version: 1,
      id: 'isometric-botanical',
      mode: 'isometric',
      title,
      summary:
        'A botanical sculpture inspired by the prepared flower: a machined display base, collared stem, veined leaves and layered petals. Five assemblies with independent musical motion.',
      source: 'example',
      image: out.toDataURL('image/png'),
      width: 1200,
      height: 900,
      seed: 42,
      background,
      isometric: BOTANICAL_ISOMETRIC,
      regions: BOTANICAL_ISOMETRIC.assemblies.map((a, i) => ({
        ...reg(
          `region-${i}`,
          a.label,
          a.behavior,
          built.layers[i].polygon,
          built.layers[i].pivot,
          i + 1,
          a.color,
          a.description,
          i,
        ),
        material: a.strength === 0 ? 'rigid' : 'elastic',
        strength: a.strength,
        noteMin: assemblyNote(BOTANICAL_ISOMETRIC, i),
        noteMax: assemblyNote(BOTANICAL_ISOMETRIC, i),
      })),
    };
  }
  const svg = id === 'orbit' ? orbit : id === 'landscape' ? landscape : flower;
  const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  const out = canvas(1200, 900);
  out.getContext('2d')!.drawImage(image, 0, 0);
  const circle = (x: number, y: number, rx: number, ry: number): Region['polygon'] =>
    Array.from({ length: 40 }, (_, i) => [
      x + Math.cos((i / 40) * Math.PI * 2) * rx,
      y + Math.sin((i / 40) * Math.PI * 2) * ry,
    ]);
  const regions =
    id === 'orbit'
      ? [
          reg(
            'sun',
            'Core',
            'pulse',
            circle(0.5, 0.5, 0.095, 0.127),
            [0.5, 0.5],
            1,
            '#de5935',
            'Notes send elastic waves through the core; velocity shapes their strength.',
            0,
          ),
          reg(
            'satellite',
            'Satellite',
            'rotate',
            circle(370 / 1200, 260 / 900, 0.054, 0.072),
            [0.5, 0.5],
            2,
            '#8990d1',
            'Held notes and CC2 sustain local elastic motion.',
            1,
          ),
          reg(
            'moon',
            'Moon',
            'float',
            circle(820 / 1200, 650 / 900, 0.071, 0.095),
            [0.68, 0.72],
            3,
            '#8caa78',
            'CC3 increases the moon’s local elastic response.',
            2,
          ),
        ]
      : id === 'landscape'
        ? [
            reg(
              'sun',
              'Setting sun',
              'float',
              circle(850 / 1200, 230 / 900, 0.081, 0.108),
              [0.71, 0.26],
              1,
              '#dd7552',
              'Notes excite the sun’s surface; CC1 sustains its response.',
              0,
            ),
            reg(
              'ridge',
              'Near ridge',
              'bend',
              [
                [0, 0.81],
                [0.29, 0.46],
                [0.53, 0.81],
                [0.79, 0.5],
                [1, 0.83],
                [1, 0.9],
                [0, 0.9],
              ],
              [0.5, 0.88],
              2,
              '#8aa192',
              'The ridge stays rigid in Living photograph. In matter mode, CC2 shapes its particle flow.',
              1,
            ),
            reg(
              'water',
              'Water',
              'ripple',
              [
                [0, 0.94],
                [0.15, 0.9],
                [0.3, 0.9],
                [0.5, 0.98],
                [0.7, 0.97],
                [1, 0.9],
                [1, 1],
                [0, 1],
              ],
              [0.5, 0.98],
              3,
              '#a5b5ac',
              'CC3 and notes wake ripples in the water.',
              2,
            ),
          ]
        : [
            reg(
              'bloom',
              'Flower head',
              'pulse',
              circle(0.5, 345 / 900, 0.233, 0.31),
              [0.5, 345 / 900],
              1,
              '#ed9d53',
              'Notes bend the flower from its anchor. Velocity shapes the impulse; release lets it settle.',
              0,
            ),
            reg(
              'leaf-left',
              'Left leaf',
              'bend',
              [
                [0.48, 0.81],
                [0.41, 0.8],
                [0.35, 0.73],
                [0.33, 0.63],
                [0.4, 0.62],
                [0.46, 0.69],
              ],
              [0.48, 0.81],
              2,
              '#a1ac79',
              'CC2 bends the leaf around its base. Mouse X changes the wind direction.',
              1,
            ),
            reg(
              'leaf-right',
              'Right leaf',
              'rotate',
              [
                [0.48, 0.68],
                [0.54, 0.59],
                [0.6, 0.53],
                [0.65, 0.53],
                [0.63, 0.62],
                [0.58, 0.68],
              ],
              [0.48, 0.68],
              3,
              '#8e9c67',
              'CC3 tilts the leaf; held notes add a gentle rotation.',
              2,
            ),
          ];
  return {
    version: 1,
    id,
    title:
      id === 'orbit' ? 'Orbital study' : id === 'landscape' ? 'The quiet hours' : 'Botanical study',
    summary:
      'An original, prepared example. Try A–K, move across the image, or connect a MIDI controller.',
    source: 'example',
    image: out.toDataURL('image/png'),
    width: 1200,
    height: 900,
    seed: 42,
    background: id === 'orbit' ? '#e1d9c8' : id === 'landscape' ? '#d3cec0' : '#23332c',
    regions,
  };
}
