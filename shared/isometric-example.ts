import type { IsometricPart, IsometricPlan } from './isometric-schema';

const part = (
  kind: IsometricPart['kind'],
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  tone: IsometricPart['tone'] = 'hi',
  angle = 0,
): IsometricPart => ({
  kind,
  x,
  y,
  z,
  w,
  d,
  h,
  tone,
  angle: ((((angle + 180) % 360) + 360) % 360) - 180,
});
const base: IsometricPart[] = [
  ...[-38, 38].flatMap((x) => [-27, 27].map((y) => part('cylinder', x, y, 0, 12, 12, 4, 'lo'))),
  part('box', 0, 0, 4, 110, 88, 5, 'lo'),
  part('box', 0, 0, 9, 106, 84, 1.5, 'mid'),
  part('box', 0, 0, 10.5, 100, 78, 0.6, 'hi'),
  ...[-42, 42].flatMap((x) => [-31, 31].map((y) => part('cylinder', x, y, 11.1, 3, 3, 1, 'lit'))),
  part('cylinder', 0, 0, 11.1, 42, 42, 3, 'lo'),
  part('cylinder', 0, 0, 14.1, 34, 34, 16, 'mid'),
  part('cylinder', 0, 0, 30.1, 39, 39, 2, 'hi'),
  part('cylinder', 0, 0, 32.1, 30, 30, 0.8, 'lo'),
  part('box', 0, 31, 11.2, 27, 9, 0.8, 'mid'),
  ...[-10, 10].map((x) => part('cylinder', x, 31, 12, 1.3, 1.3, 0.4, 'lit')),
];
const stem: IsometricPart[] = [
  part('cylinder', 0, 0, 32.9, 7, 7, 83, 'hi'),
  ...Array.from({ length: 8 }, (_, i) => part('cylinder', 0, 0, 37 + i * 9, 7.8, 7.8, 0.8, 'mid')),
];
const leaf = (sign: number, z: number): IsometricPart[] => [
  part('cylinder', 0, 0, z, 8.5, 8.5, 2, 'mid'),
  part('leaf', sign * 22, 0, z + 1, 49, 19, 2.4, 'hi', sign * 12),
  part('leaf', sign * 22, 0, z + 3.4, 44, 14, 0.6, 'lit', sign * 12),
  part('leaf', sign * 22, 0, z + 4, 43, 1.4, 0.4, 'mid', sign * 12),
  ...[-1, 1].flatMap((side) =>
    [12, 23, 33].map((distance) =>
      part('leaf', sign * distance, side * 3, z + 4, 10, 0.8, 0.3, 'mid', sign * 12 + side * 35),
    ),
  ),
];
const head: IsometricPart[] = [
  part('cylinder', 0, 0, 115.9, 12, 12, 4, 'lo'),
  part('cylinder', 0, 0, 119.9, 28, 28, 3, 'mid'),
  ...Array.from({ length: 12 }, (_, i) => {
    const angle = i * 30;
    const x = Math.cos((angle * Math.PI) / 180) * 24;
    const y = Math.sin((angle * Math.PI) / 180) * 24;
    return [
      part('leaf', x, y, 122.9, 43, 13, 3, 'hi', angle),
      part('leaf', x * 1.05, y * 1.05, 125.9, 35, 6, 0.6, 'lit', angle),
    ];
  }).flat(),
  part('cylinder', 0, 0, 125.9, 25, 25, 3, 'mid'),
  part('cylinder', 0, 0, 128.9, 20, 20, 1, 'lit'),
  ...Array.from({ length: 18 }, (_, i) => {
    const r = Math.sqrt(i / 18) * 8;
    return part(
      'cylinder',
      Math.cos(i * 2.4) * r,
      Math.sin(i * 2.4) * r,
      129.9,
      1.6,
      1.6,
      0.8,
      'lo',
    );
  }),
];
export const BOTANICAL_ISOMETRIC: IsometricPlan = {
  azimuth: 52,
  assemblies: [
    {
      label: 'Display base',
      description:
        'The plinth, fasteners and planter stay grounded while the botanical sculpture moves.',
      color: '#666e62',
      behavior: 'float',
      strength: 0,
      parts: base,
    },
    {
      label: 'Stem',
      description: 'Notes gently bend the stem from its root collar; CC2 sustains the gesture.',
      color: '#71865b',
      behavior: 'bend',
      strength: 0.3,
      parts: stem,
    },
    {
      label: 'Left leaf',
      description: 'Notes lift the left leaf as a single sculpted assembly. CC3 holds its pose.',
      color: '#9cae72',
      behavior: 'rotate',
      strength: 0.55,
      parts: leaf(-1, 63),
    },
    {
      label: 'Right leaf',
      description:
        'Notes open the right leaf around its attachment collar. CC4 controls the opening.',
      color: '#8b9b65',
      behavior: 'rotate',
      strength: 0.45,
      parts: leaf(1, 86),
    },
    {
      label: 'Flower head',
      description:
        'Notes turn the layered petals around their hub. Velocity shapes the movement; CC5 sustains it.',
      color: '#e2b974',
      behavior: 'rotate',
      strength: 0.5,
      parts: head,
    },
  ],
};
