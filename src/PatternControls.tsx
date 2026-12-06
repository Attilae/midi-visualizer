import { useEffect, useRef, useState } from 'react';
import type { SceneManifest, PerformanceTake } from '../shared/schema';
import { blenderPatternScript } from '../shared/blender-pattern';
import { Engine, replay } from './engine';
import { PATTERN_CAMERAS, PATTERN_DEFAULTS, patternCamera, patternSpace, patternTiles, tilePose, type PatternCameraMove } from './pattern-grid';
import { patternAtlas } from './pattern-layer';
import { loadImage } from './images';
import { download } from './export';

const CAMERA_LABELS: Record<PatternCameraMove, string> = { still: 'Still', push: 'Push in', orbit: 'Orbit', flyby: 'Fly-by' };
type Props = { scene: SceneManifest; take: PerformanceTake | null; frozen: boolean; runtime: () => Engine | null; change: (scene: SceneManifest) => void };
export function PatternControls({ scene, take, frozen, runtime, change }: Props) {
  const [status, setStatus] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [session, setSession] = useState('');
  const [editor, setEditor] = useState(false);
  const [ready, setReady] = useState(false);
  const iframe = useRef<HTMLIFrameElement>(null);
  const config = scene.pattern ?? PATTERN_DEFAULTS;
  const space = patternSpace(scene);
  const frozenRef = useRef(frozen);
  const sceneRef = useRef(scene), runtimeRef = useRef(runtime), changeRef = useRef(change);
  useEffect(() => { frozenRef.current = frozen; sceneRef.current = scene; runtimeRef.current = runtime; changeRef.current = change; });
  useEffect(() => {
    if (!session) return;
    let inFlight = false;
    const timer = setInterval(async () => {
      if (inFlight) return;
      const engine = runtimeRef.current();
      if (!engine) return;
      inFlight = true;
      try {
        const poses = patternTiles(engine.scene).map(tile => tilePose(tile, engine));
        const body = JSON.stringify({ poses, camera: patternCamera(engine) });
        const response = await fetch(`/api/pattern/state/${session}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body });
        if (!response.ok) throw new Error('Blender session ended. Reconnect to resume.');
      } catch (e) { setStatus(e instanceof Error ? e.message : 'Blender stream failed.'); setSession(''); }
      finally { inFlight = false; }
    }, 80);
    return () => { clearInterval(timer); void fetch(`/api/pattern/state/${session}`, { method: 'DELETE' }).catch(() => {}); };
  }, [session, scene]);
  useEffect(() => {
    const receive = async (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== iframe.current?.contentWindow) return;
      if (event.data?.type === 'patterngen-ready') setReady(true);
      if (event.data?.type === 'patterngen-loaded') setStatus(`${event.data.count} image tiles sent. Generate patterns, then choose Return artwork in PatternGen.`);
      if (event.data?.type === 'patterngen-return' && typeof event.data.image === 'string' && /^data:image\/png;base64,/.test(event.data.image) && event.data.image.length < 24_000_000) {
        if (frozenRef.current) { setStatus('Stop recording or replay before returning artwork.'); return; }
        const s = sceneRef.current;
        changeRef.current({ ...s, image: event.data.image, width: 1920, height: 1080, seed: s.seed + 1, pattern: { ...(s.pattern ?? PATTERN_DEFAULTS), density: 0 } });
        setEditor(false); setStatus('PatternGen artwork returned. Play the new tiles or send them to Blender.');
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);
  async function payload() {
    const current = runtime();
    const engine = current?.scene === scene ? current : new Engine(scene);
    const tiles = patternTiles(scene);
    return { scene, atlas: patternAtlas().toDataURL('image/png'), tiles, poses: tiles.map(tile => tilePose(tile, engine)), camera: patternCamera(engine) };
  }
  async function connect() {
    setConnecting(true); setStatus('Creating a new scene in Blender…');
    try {
      const data = await payload();
      const response = await fetch('/api/pattern/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not connect to Blender.');
      setSession(result.id); setStatus('Blender live. MIDI, keyboard, and mouse now animate both scenes.');
    } catch (e) { setStatus(e instanceof Error ? e.message : 'Connection failed. Start the local API and Blender MCP, then retry.'); }
    finally { setConnecting(false); }
  }
  async function exportBlender() {
    try {
      const data = await payload();
      let frames: ReturnType<typeof tilePose>[][] = [];
      const cameraFrames: ReturnType<typeof patternCamera>[] = [];
      if (take) {
        const engine = replay(take), tiles = patternTiles(take.scene);
        frames = Array.from({ length: Math.ceil(take.duration * 30) + 1 }, (_, i) => {
          engine.advanceTo(Math.min(i / 30, take.duration));
          cameraFrames.push(patternCamera(engine));
          return tiles.map(tile => tilePose(tile, engine));
        });
        data.scene = take.scene; data.tiles = tiles; data.poses = frames[0]; data.camera = cameraFrames[0];
      }
      download(new Blob([blenderPatternScript({ ...data, frames, cameraFrames })], { type: 'text/x-python' }), `${scene.id}-blender.py`);
      setStatus(take ? 'Blender script includes the recorded take at 30 fps. Run it in Blender’s Scripting workspace.' : 'Run the downloaded script in Blender’s Scripting workspace to create the grid scene.');
    } catch (e) { setStatus(e instanceof Error ? e.message : 'Export failed.'); }
  }
  async function transfer() {
    try {
      const image = await loadImage(scene.image), tiles = patternTiles(scene);
      const scale = Math.min(1720 / scene.width, 880 / scene.height), w = scene.width * scale, h = scene.height * scale;
      const titles = tiles.map(tile => {
        const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(tile.w * scene.width)); c.height = Math.max(1, Math.round(tile.h * scene.height));
        c.getContext('2d')!.drawImage(image, (tile.x - tile.w / 2) * scene.width, (tile.y - tile.h / 2) * scene.height, tile.w * scene.width, tile.h * scene.height, 0, 0, c.width, c.height);
        return { id: tile.id, dataUrl: c.toDataURL(), x: Math.round(((1920 - w) / 2 + (tile.x - tile.w / 2) * w) / 20) * 20, y: Math.round(((1080 - h) / 2 + (tile.y - tile.h / 2) * h) / 20) * 20, w: Math.max(20, Math.round(tile.w * w * 0.8 / 20) * 20), h: Math.max(20, Math.round(tile.h * h * 0.8 / 20) * 20) };
      });
      iframe.current?.contentWindow?.postMessage({ type: 'visual-grid', titles, seed: scene.seed }, location.origin);
      setStatus('Transferring image tiles to PatternGen…');
    } catch (e) { setStatus(e instanceof Error ? e.message : 'Could not transfer tiles.'); }
  }
  return <div className="pattern-workflow">
    <div className="pattern-settings">
      <label>Columns <input aria-label="Grid columns" type="number" min="4" max="32" value={config.columns} disabled={frozen} onChange={e => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 4 && n <= 32) change({ ...scene, pattern: { ...config, columns: n } }); }} /></label>
      <label>Rows <input aria-label="Grid rows" type="number" min="3" max="24" value={config.rows} disabled={frozen} onChange={e => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 3 && n <= 24) change({ ...scene, pattern: { ...config, rows: n } }); }} /></label>
      <label>Patterns <input aria-label="Pattern density" type="range" min="0" max="1" step="0.05" value={config.density} disabled={frozen} onChange={e => change({ ...scene, pattern: { ...config, density: Number(e.target.value) } })} /></label>
      <label>Gap <input aria-label="Grid gap" type="range" min="0" max="0.25" step="0.01" value={config.gap} disabled={frozen} onChange={e => change({ ...scene, pattern: { ...config, gap: Number(e.target.value) } })} /></label>
      <label>Stagger <input aria-label="Pattern stagger" type="range" min="0" max="1" step="0.05" value={config.stagger} disabled={frozen} onChange={e => change({ ...scene, pattern: { ...config, stagger: Number(e.target.value) } })} /></label>
      <label>Camera <select aria-label="Camera move" value={space.camera} disabled={frozen} onChange={e => change({ ...scene, pattern: { ...config, camera: e.target.value as PatternCameraMove } })}>
        {PATTERN_CAMERAS.map(move => <option key={move} value={move}>{CAMERA_LABELS[move]}</option>)}
      </select></label>
      <label>Tilt <input aria-label="Grid tilt" type="range" min="0" max="45" step="1" value={space.tilt} disabled={frozen} onChange={e => change({ ...scene, pattern: { ...config, tilt: Number(e.target.value) } })} /></label>
      <label><input aria-label="Solid blocks" type="checkbox" checked={space.blocks} disabled={frozen} onChange={e => change({ ...scene, pattern: { ...config, blocks: e.target.checked } })} /> Blocks</label>
      <button className="quiet" disabled={frozen} onClick={() => change({ ...scene, seed: (scene.seed + 1) >>> 0 })}>Regenerate</button>
      <button className="quiet" disabled={frozen} onClick={() => { setEditor(!editor); setReady(false); }}> {editor ? 'Close PatternGen' : 'Edit in PatternGen'}</button>
      <button className="quiet" disabled={connecting || frozen} onClick={() => session ? setSession('') : void connect()}>{connecting ? 'Connecting…' : session ? 'Disconnect Blender' : 'Send to Blender'}</button>
      <button className="quiet" disabled={connecting} onClick={() => void exportBlender()}>Download Blender scene{take ? ' + take' : ''}</button>
    </div>
    <p className="subtle">Upload → grid → PatternGen → Blender. Play A–K, map a CC to each bank, or move and click over the tiles. Record a take for video or Blender keyframes.</p>
    {status && <p className="pattern-status" role="status">{status}</p>}
    {editor && <div className="pattern-editor"><div className="pattern-editor-actions"><button className="quiet" disabled={!ready || frozen} onClick={() => void transfer()}>Send image tiles to PatternGen</button><span className="subtle">Return artwork imports the current frame. EXPORT keeps PatternGen’s layered PNG animation.</span></div><iframe ref={iframe} title="PatternGen editor" src="/patterngen/index.html" onLoad={() => { iframe.current?.contentWindow?.postMessage({ type: 'visual-ping' }, location.origin); }} /></div>}
  </div>;
}
