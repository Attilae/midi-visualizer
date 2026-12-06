import {
  plotterLineCount,
  plotterStrokeSlider,
  plotterStrokeWidth,
  type PlotterSettings,
} from '../shared/plotter';

type Props = {
  settings: PlotterSettings;
  frozen: boolean;
  ready: boolean;
  learning: boolean;
  onChange: (settings: PlotterSettings) => void;
  onLearn: () => void;
  onClearMapping: () => void;
  onDownload: (kind: 'png' | 'svg' | 'txt') => void;
};
const ratios: { value: PlotterSettings['aspectRatio']; label: string }[] = [
  { value: 'original', label: 'Original' },
  { value: '1:1', label: 'Square 1:1' },
  { value: '4:5', label: 'Portrait 4:5' },
  { value: '5:4', label: 'Landscape 5:4' },
  { value: '2:3', label: 'Portrait 2:3' },
  { value: '3:2', label: 'Landscape 3:2' },
  { value: '3:4', label: 'Portrait 3:4' },
  { value: '4:3', label: 'Landscape 4:3' },
  { value: '9:16', label: 'Story 9:16' },
  { value: '16:9', label: 'Wide 16:9' },
  { value: '210:297', label: 'A series portrait' },
  { value: '297:210', label: 'A series landscape' },
  { value: '8.5:11', label: 'Letter portrait' },
  { value: '11:8.5', label: 'Letter landscape' },
  { value: '8.5:14', label: 'Legal portrait' },
  { value: '14:8.5', label: 'Legal landscape' },
];
export function PlotterControls({
  settings: s,
  frozen,
  ready,
  learning,
  onChange,
  onLearn,
  onClearMapping,
  onDownload,
}: Props) {
  const patch = (key: keyof PlotterSettings, value: unknown) => onChange({ ...s, [key]: value });
  const range = (
    key: keyof PlotterSettings,
    title: string,
    value: number,
    min = 0,
    max = 100,
    step = 1,
    action?: (value: number) => void,
  ) => (
    <label className="plotter-field" key={key}>
      <span>{title}</span>
      <output>{Math.round(value * 100) / 100}</output>
      <input
        type="range"
        aria-label={title}
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={frozen}
        onChange={(e) =>
          action ? action(Number(e.target.value)) : patch(key, Number(e.target.value))
        }
      />
    </label>
  );
  const toggle = (key: keyof PlotterSettings, title: string, disabled = frozen) => (
    <label className="plotter-toggle" key={key}>
      <input
        type="checkbox"
        checked={Boolean(s[key])}
        disabled={disabled}
        onChange={(e) => patch(key, e.target.checked)}
      />
      {title}
    </label>
  );
  return (
    <section className="plotter-controls" aria-label="Plotter Lines controls">
      <div className="plotter-head">
        <div>
          <span className="eyebrow">PLOTTER LINES / SOURCE → INK</span>
          <h2>Draw the image, one line at a time.</h2>
        </div>
        <span className="plotter-count">{plotterLineCount(s.lines).toLocaleString()} LINES</span>
      </div>
      <div className="plotter-grid">
        {range('lines', 'Lines', s.lines)}
        {range('contrast', 'Contrast', s.contrast, 0, 100, 10)}
        {range('definition', 'Definition', s.definition, 0, 100, 10)}
        {range('strokeWidth', 'Stroke width', plotterStrokeSlider(s.strokeWidth), 0, 100, 1, (v) =>
          patch('strokeWidth', plotterStrokeWidth(v)),
        )}
        {toggle('singleLine', 'Single line')}
      </div>
      <div className="plotter-midi">
        <span>
          REVEAL CC{' '}
          {s.revealCc ? `CC${s.revealCc.cc} · CH${s.revealCc.channel || 'ALL'}` : 'UNASSIGNED'}
        </span>
        <button disabled={frozen} onClick={onLearn}>
          {learning ? 'Move a MIDI CC…' : 'MIDI Learn'}
        </button>
        {s.revealCc && (
          <button disabled={frozen} onClick={onClearMapping}>
            Clear
          </button>
        )}
        <small>
          CC sets visible lines · notes pulse mapped regions · Reset restores the six-second draw-in
        </small>
      </div>
      <details className="plotter-advanced">
        <summary>Framing, print and output</summary>
        <div className="plotter-grid">
          <label className="plotter-field">
            <span>Aspect ratio</span>
            <select
              aria-label="Plotter aspect ratio"
              value={s.aspectRatio}
              disabled={frozen}
              onChange={(e) => patch('aspectRatio', e.target.value)}
            >
              {ratios.map((r) => (
                <option value={r.value} key={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          {range('padding', 'Padding', s.padding, 0, 25)}
          {toggle(
            'extend',
            'Extend original image',
            frozen || (s.padding === 0 && s.aspectRatio === 'original'),
          )}
          {toggle('vignette', 'Vignette')}
          {s.vignette && (
            <>
              {range('vignetteDistance', 'Vignette distance', s.vignetteDistance)}
              {range('vignetteHardness', 'Vignette hardness', s.vignetteHardness)}
              {toggle('vignetteSquare', 'Square vignette')}
            </>
          )}
          {range('smoothing', 'Smoothing', s.smoothing)}
          {toggle('transparentBackground', 'Transparent PNG + SVG')}
        </div>
        {!s.singleLine && s.smoothing > 0 && <p>Smoothing applies only to single line drawings.</p>}
      </details>
      <div className="plotter-downloads">
        <button disabled={!ready} onClick={() => onDownload('png')}>
          Download PNG
        </button>
        <button disabled={!ready} onClick={() => onDownload('svg')}>
          Download SVG
        </button>
        <button disabled={!ready} onClick={() => onDownload('txt')}>
          Download TXT
        </button>
        <span>TXT: x,y rows · top-left origin · full drawing</span>
      </div>
    </section>
  );
}
