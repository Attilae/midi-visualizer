import type { Proposal } from '../shared/schema';
import { compileProposal } from '../shared/schema';
export const proposal: Proposal = {
  title: 'Test flower',
  summary: 'Image-specific motion',
  background: '#223322',
  regions: [
    {
      label: 'Petals',
      description: 'Notes open petals; CC1 sustains the bloom.',
      color: '#eeaa33',
      polygon: [
        [0.2, 0.2],
        [0.8, 0.2],
        [0.8, 0.8],
        [0.2, 0.8],
      ],
      pivot: [0.5, 0.8],
      behavior: 'pulse',
      depth: 0.5,
      strength: 0.5,
      cc: 1,
      noteMin: 0,
      noteMax: 127,
    },
  ],
};
// Valid 1x1 PNG. Server tests generate a real 16x16 input independently.
export const scene = compileProposal(
  proposal,
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
  1,
  1,
);
