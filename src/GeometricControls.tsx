import { useState } from 'react';
import {
  geometricLayers,
  geometricLookSchema,
  geometricPresets,
  type GeometricLook,
} from '../shared/geometric';

type Props = {
  look: GeometricLook;
  frozen: boolean;
  recording: boolean;
  onChange: (look: GeometricLook) => void;
  onRandomize: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onLearn: () => void;
  learning: boolean;
  mapping?: { cc: number; channel: number };
  onClearMapping: () => void;
};
const titles: Record<(typeof geometricLayers)[number], string> = {
  contours: 'Source contours',
  nodes: 'Geometry nodes',
  links: 'Edge link graph',
  motifs: 'Anchor motifs',
  chain: 'Circle chain',
  grid: 'Grid system',
  curtain: 'Spectral curtain',
  window: 'Portrait window',
  dither: 'Dither print',
  memory: 'Pixel memory',
  labels: 'Node labels',
};
const selectOptions = {
  palette: ['cyan', 'solar', 'mono', 'violet', 'forest', 'red'],
  sourceColor: ['original', 'hybrid', 'duotone'],
  blend: ['normal', 'screen', 'multiply', 'overlay', 'difference'],
  contourMethod: ['topographic', 'flow'],
  shape: ['circle', 'square', 'diamond', 'cross', 'bracket', 'mixed'],
  linkSystem: ['proximity', 'delaunay', 'chain', 'radial', 'orthogonal', 'hybrid'],
  subjectMode: ['off', 'emphasize', 'protect', 'only'],
  gridProgram: ['measure', 'editorial', 'fragment', 'data'],
  ditherAlgorithm: ['bayer', 'atkinson', 'floyd', 'noise'],
  memoryProgram: ['archive', 'echo', 'glyph'],
  motionProgram: [
    'flow',
    'pulse',
    'sweep',
    'parallax',
    'assemble',
    'orbit',
    'wave',
    'glitch',
    'sequence',
  ],
} as const;
type SelectKey = keyof typeof selectOptions;
const rangeSettings: [keyof GeometricLook, string, number, number, number][] = [
  ['contourLevels', 'Contour levels', 4, 32, 1],
  ['contourDetail', 'Line detail', 0, 1, 0.01],
  ['contourOpacity', 'Contour opacity', 0, 1, 0.01],
  ['flowSpeed', 'Flow speed', 0, 1, 0.01],
  ['nodeDensity', 'Node density', 0, 1, 0.01],
  ['edgeThreshold', 'Edge threshold', 0, 1, 0.01],
  ['pointRadius', 'Point radius', 0.4, 4, 0.1],
  ['minShape', 'Min shape', 2, 40, 1],
  ['maxShape', 'Max shape', 4, 120, 1],
  ['hierarchy', 'Size hierarchy', 0, 1, 0.01],
  ['shapeStroke', 'Shape stroke', 0.25, 3, 0.05],
  ['linkDistance', 'Link distance', 18, 160, 1],
  ['lineConfidence', 'Line confidence', 0, 1, 0.01],
  ['lineWeight', 'Line weight', 0.2, 2.5, 0.05],
  ['scanlines', 'Scanline field', 0, 1, 0.01],
  ['grain', 'Grain', 0, 1, 0.01],
  ['sourceOpacity', 'Source opacity', 0, 1, 0.01],
  ['overlayOpacity', 'Overlay opacity', 0, 1, 0.01],
  ['faceProtection', 'Face protection', 0, 1, 0.01],
  ['faceX', 'Face X', 0, 1, 0.01],
  ['faceY', 'Face Y', 0, 1, 0.01],
  ['faceRadius', 'Face radius', 0.03, 0.35, 0.01],
  ['gridModules', 'Grid modules', 4, 28, 1],
  ['gridVariation', 'Grid variation', 0, 1, 0.01],
  ['gridMotion', 'Grid motion', 0, 1, 0.01],
  ['curtainLength', 'Curtain length', 0, 1, 0.01],
  ['windowWidth', 'Window width', 0.1, 0.7, 0.01],
  ['ditherPitch', 'Dither pitch', 1, 32, 1],
  ['ditherThreshold', 'Dither threshold', 0, 1, 0.01],
  ['ditherOpacity', 'Dither opacity', 0, 1, 0.01],
  ['memoryPitch', 'Memory pitch', 3, 48, 1],
  ['memoryWindows', 'Memory windows', 0, 10, 1],
  ['chainCount', 'Chain count', 3, 15, 1],
  ['chainAngle', 'Chain angle', 0, 180, 1],
  ['chainRadius', 'Chain radius', 36, 320, 1],
  ['motionSpeed', 'Motion speed', 0, 1, 0.01],
  ['motionAmount', 'Motion amount', 0, 1, 0.01],
];
const groups = [
  {
    name: 'Field + contours',
    selects: ['contourMethod'] as SelectKey[],
    keys: [
      'contourLevels',
      'contourDetail',
      'contourOpacity',
      'flowSpeed',
      'nodeDensity',
      'edgeThreshold',
      'pointRadius',
    ],
  },
  {
    name: 'Shapes + connections',
    selects: ['shape', 'linkSystem'] as SelectKey[],
    keys: [
      'minShape',
      'maxShape',
      'hierarchy',
      'shapeStroke',
      'linkDistance',
      'lineConfidence',
      'lineWeight',
      'chainCount',
      'chainAngle',
      'chainRadius',
    ],
  },
  {
    name: 'Surface + color',
    selects: ['palette', 'sourceColor', 'blend'] as SelectKey[],
    keys: ['scanlines', 'grain', 'sourceOpacity', 'overlayOpacity'],
  },
  {
    name: 'Subjects + effects',
    selects: ['subjectMode', 'gridProgram', 'ditherAlgorithm', 'memoryProgram'] as SelectKey[],
    keys: [
      'faceProtection',
      'faceX',
      'faceY',
      'faceRadius',
      'gridModules',
      'gridVariation',
      'gridMotion',
      'curtainLength',
      'windowWidth',
      'ditherPitch',
      'ditherThreshold',
      'ditherOpacity',
      'memoryPitch',
      'memoryWindows',
    ],
  },
  {
    name: 'Motion',
    selects: ['motionProgram'] as SelectKey[],
    keys: ['motionSpeed', 'motionAmount'],
  },
];
const label = (key: string) => key.replace(/([A-Z])/g, ' $1').replace(/^./, (x) => x.toUpperCase());
const storageKey = 'visual-geometric-presets-v1';
function readPresets(): { name: string; look: GeometricLook }[] {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    if (!Array.isArray(value)) return [];
    return value
      .slice(0, 50)
      .filter(
        (p) =>
          typeof p.name === 'string' &&
          p.name.length <= 50 &&
          geometricLookSchema.safeParse(p.look).success,
      );
  } catch {
    return [];
  }
}
export function GeometricControls(props: Props) {
  const { look, frozen, recording, onChange } = props;
  const [presets, setPresets] = useState(readPresets);
  const [presetName, setPresetName] = useState('');
  const [presetSelection, setPresetSelection] = useState('');
  const savePreset = () => {
    const name = presetName.trim().slice(0, 50);
    if (!name) return;
    const next = [
      ...presets.filter((p) => p.name !== name),
      { name, look: structuredClone(look) },
    ].slice(-50);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      return;
    }
    setPresets(next);
    setPresetName('');
    setPresetSelection(`saved:${name}`);
  };
  const patch = (key: keyof GeometricLook, value: unknown) => {
    const next = { ...look, [key]: value };
    if (key === 'minShape' && next.minShape > next.maxShape) next.maxShape = next.minShape;
    if (key === 'maxShape' && next.maxShape < next.minShape) next.minShape = next.maxShape;
    onChange(next);
  };
  return (
    <section className="geometric-controls" aria-label="Geometric Art controls">
      <div className="geometric-head">
        <div>
          <span className="eyebrow">GEOMETRIC ART / LIVE COMPOSITION</span>
          <h2>Make the image a signal field.</h2>
        </div>
        <div className="geometric-actions">
          <button type="button" onClick={props.onRandomize} disabled={frozen && !recording}>
            Randomize all
          </button>
          <button
            type="button"
            onClick={props.onUndo}
            disabled={frozen || !props.canUndo}
            aria-label="Undo geometric look"
          >
            ↶
          </button>
          <button
            type="button"
            onClick={props.onRedo}
            disabled={frozen || !props.canRedo}
            aria-label="Redo geometric look"
          >
            ↷
          </button>
        </div>
      </div>
      <div className="geometric-midi">
        <span>
          Randomize CC{' '}
          {props.mapping
            ? `CC${props.mapping.cc} · CH${props.mapping.channel || 'ALL'}`
            : 'unassigned'}
        </span>
        <button type="button" onClick={props.onLearn} disabled={frozen}>
          {props.learning ? 'Move a MIDI CC…' : 'MIDI Learn'}
        </button>
        {props.mapping && (
          <button type="button" onClick={props.onClearMapping} disabled={frozen}>
            Clear
          </button>
        )}
        <small>Cross 64 to randomize · return to 48 to rearm</small>
      </div>
      <div className="geometric-presets">
        <label>
          LOOK PRESET{' '}
          <select
            aria-label="Geometric look preset"
            value={presetSelection}
            disabled={frozen}
            onChange={(e) => {
              const value = e.target.value;
              setPresetSelection(value);
              const entry = value.startsWith('built:')
                ? geometricPresets[Number(value.slice(6))]
                : presets.find((p) => p.name === value.slice(6));
              if (entry) onChange(structuredClone(entry.look));
            }}
          >
            <option value="">Custom / manual</option>
            {geometricPresets.map((p, i) => (
              <option key={p.name} value={`built:${i}`}>
                {p.name}
              </option>
            ))}
            {presets.map((p) => (
              <option key={p.name} value={`saved:${p.name}`}>
                Saved · {p.name}
              </option>
            ))}
          </select>
        </label>
        <input
          aria-label="Preset name"
          value={presetName}
          maxLength={50}
          disabled={frozen}
          onChange={(e) => setPresetName(e.target.value)}
          placeholder="Name this look"
        />
        <button type="button" disabled={frozen || !presetName.trim()} onClick={savePreset}>
          Save preset
        </button>
      </div>
      <details className="geometric-detail">
        <summary>Signal layers · {Object.values(look.layers).filter(Boolean).length} on</summary>
        <div className="geometric-layer-grid">
          {geometricLayers.map((name) => (
            <label key={name}>
              <input
                type="checkbox"
                checked={look.layers[name]}
                disabled={frozen}
                onChange={(e) =>
                  onChange({ ...look, layers: { ...look.layers, [name]: e.target.checked } })
                }
              />
              {titles[name]}
            </label>
          ))}
        </div>
      </details>
      {groups.map((group) => (
        <details className="geometric-detail" key={group.name}>
          <summary>{group.name}</summary>
          <div className="geometric-fields">
            {group.selects.map((key) => (
              <label key={key}>
                {label(key)}
                <select
                  value={look[key]}
                  disabled={frozen}
                  onChange={(e) => patch(key, e.target.value)}
                >
                  {selectOptions[key].map((option) => (
                    <option value={option} key={option}>
                      {label(option)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            {rangeSettings
              .filter(([key]) => group.keys.includes(key))
              .map(([key, title, min, max, step]) => (
                <label key={key}>
                  {title}
                  <span>{Number(look[key]).toFixed(step < 1 ? 2 : 0)}</span>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={step}
                    value={Number(look[key])}
                    disabled={frozen}
                    onChange={(e) => patch(key, Number(e.target.value))}
                  />
                </label>
              ))}
            {group.name === 'Motion' && (
              <label>
                <input
                  type="checkbox"
                  checked={look.frozen}
                  disabled={frozen}
                  onChange={(e) => patch('frozen', e.target.checked)}
                />{' '}
                Freeze artwork
              </label>
            )}
          </div>
        </details>
      ))}
      <span className="geometric-seed">STRUCTURE SEED {look.seed.toString().padStart(6, '0')}</span>
    </section>
  );
}
