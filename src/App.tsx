import { PatternControls } from './PatternControls';
import { GeometricControls } from './GeometricControls';
import { PlotterControls } from './PlotterControls';
import { defaultPlotterSettings, type PlotterSettings } from '../shared/plotter';
import {
  defaultGeometricLook,
  geometricCcEdge,
  randomGeometricLook,
  type GeometricLook,
} from '../shared/geometric';
import { buildPatternScene } from './pattern-grid';
import { buildIsometric } from '../shared/isometric';
import { MODE_LABELS, hasMode, modeFor } from './zone-modes';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpRight,
  AudioLines,
  Check,
  Circle,
  Command,
  Expand,
  ImagePlus,
  Keyboard,
  LoaderCircle,
  LockKeyhole,
  Minus,
  MousePointer2,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Save,
  ScanLine,
  SlidersHorizontal,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react';
import {
  sceneSchema,
  projectSchema,
  type SceneManifest,
  type VisualMode,
  type Region,
  type EventData,
  type PerformanceTake,
} from '../shared/schema';
import { Engine, DEFAULT_MACROS, replay, type Macros } from './engine';
import {
  materialFor,
  MATERIALS,
  PARTICLE_BEHAVIORS,
  particleBehaviorFor,
  particleLifespanFor,
  particleReleaseFor,
} from './motion';
import { SceneRenderer } from './renderer';
import { exampleScene, EXAMPLES } from './fixtures';
import { normalizeImage } from './images';
import { normalizeMidi } from './inputs';
import { download, exportTake } from './export';
import './style.css';

type Mode = 'live' | 'recording' | 'replay';
type PendingImage = { image: string; width: number; height: number; mode?: VisualMode };
const KEYS = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k'];
const MAX_REGIONS = 6;
const REGION_COLORS = ['#c4e890', '#e8b890', '#90c4e8', '#e890c4', '#e8e090', '#b890e8'];
// Whole-scene modes and isometric assemblies own their regions, so zones cannot be added there.
const FIXED_REGION_MODES = new Set([
  'geometric',
  'plotter',
  'fracture-grid',
  'line-art',
  'isometric',
]);
const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : 'Something went wrong. Please retry.';
const timecode = (time: number) =>
  `${Math.floor(time / 60)
    .toString()
    .padStart(2, '0')}:${Math.floor(time % 60)
    .toString()
    .padStart(2, '0')}.${Math.floor((time % 1) * 10)}`;
function editable(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    !!target.closest('input, textarea, select, [contenteditable=true]')
  );
}

export default function App() {
  const [scene, setScene] = useState<SceneManifest | null>(null);
  const [selected, setSelected] = useState(0);
  const [mode, setMode] = useState<Mode>('live');
  const [macros, setMacros] = useState<Macros>({ ...DEFAULT_MACROS });
  const [take, setTake] = useState<PerformanceTake | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const [activeKeys, setActiveKeys] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showRegions, setShowRegions] = useState(false);
  const [compare, setCompare] = useState(false);
  const [pending, setPending] = useState<PendingImage | null>(null);
  const [direction, setDirection] = useState('');
  const [busy, setBusy] = useState('');
  const [health, setHealth] = useState<{ ready: boolean; model: string; error?: string } | null>(
    () => (location.protocol === 'file:' ? { ready: false, model: '' } : null),
  );
  const [settings, setSettings] = useState(false);
  const [midiInputs, setMidiInputs] = useState<MIDIInput[]>([]);
  const [midiPort, setMidiPort] = useState('all');
  const [midiConnected, setMidiConnected] = useState(false);
  const [midiMessage, setMidiMessage] = useState('No controller connected');
  const [learn, setLearn] = useState<number | null>(null);
  const [geometricLearn, setGeometricLearn] = useState(false);
  const [plotterLearn, setPlotterLearn] = useState(false);
  const [recordingLook, setRecordingLook] = useState<GeometricLook | null>(null);
  const [geometricHistory, setGeometricHistory] = useState<{
    sceneId: string;
    items: GeometricLook[];
    index: number;
  }>({ sceneId: '', items: [], index: -1 });
  const [exporting, setExporting] = useState<number | null>(null);
  const [exportSize, setExportSize] = useState('1920');
  const [exported, setExported] = useState<{
    url: string;
    blob: Blob;
    extension: string;
    frames: number;
    duration: number;
    width: number;
    height: number;
  } | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [outline, setOutline] = useState<[number, number][]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const renderer = useRef<SceneRenderer | null>(null);
  const engine = useRef<Engine | null>(null);
  const origin = useRef(0);
  const modeRef = useRef<Mode>('live');
  const macrosRef = useRef(macros);
  const takeRef = useRef(take);
  const compareRef = useRef(false);
  const learnRef = useRef<number | null>(null);
  const geometricLearnRef = useRef(false);
  const plotterLearnRef = useRef(false);
  const ccArmed = useRef(true);
  const sceneRef = useRef(scene);
  const recordingLookRef = useRef<GeometricLook | null>(null);
  const randomizeRef = useRef<(source: string) => void>(() => {});
  const accessRef = useRef<MIDIAccess | null>(null);
  const jobRef = useRef<{ id?: string; controller: AbortController } | null>(null);
  const exportRef = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const initialMacros = useRef({ ...DEFAULT_MACROS });
  const finishRef = useRef<() => void>(() => {});
  const switchMode = (value: Mode) => {
    modeRef.current = value;
    setMode(value);
  };
  const switchLearn = (value: number | null) => {
    learnRef.current = value;
    setLearn(value);
  };
  useEffect(() => {
    sceneRef.current = scene;
  }, [scene]);
  const setCurrentTake = (value: PerformanceTake | null) => {
    takeRef.current = value;
    setTake(value);
  };

  useEffect(() => {
    let cancelled = false;
    exampleScene('flower')
      .then((s) => {
        if (!cancelled) setScene(s);
      })
      .catch((e) => setError(errorMessage(e)));
    if (location.protocol !== 'file:')
      fetch('/api/health')
        .then((r) => r.json())
        .then(setHealth)
        .catch(() => setHealth(null));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!scene || !canvasRef.current) return;
    let cancelled = false,
      frame = 0;
    const loading = new AbortController();
    let current: SceneRenderer | null = null;
    setReady(false);
    setDrawing(false);
    setOutline([]);
    switchMode('live');
    setElapsed(0);
    const el = canvasRef.current;
    const resetEngine = new Engine(scene, macrosRef.current);
    engine.current = resetEngine;
    origin.current = performance.now();
    let lastProgress = -1;
    SceneRenderer.create(el, scene, {
      signal: loading.signal,
      onProgress: (progress) => {
        const percent = Math.floor(progress * 10) * 10;
        if (!cancelled && percent > lastProgress) {
          lastProgress = percent;
          setNotice(`Drawing plotter lines · ${percent}%`);
        }
      },
    })
      .then((instance) => {
        if (cancelled) {
          instance.dispose();
          return;
        }
        instance.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        current = instance;
        renderer.current = instance;
        origin.current = performance.now();
        setReady(true);
        if (scene.mode === 'plotter')
          setNotice('Plotter Lines ready. The drawing reveals over six seconds.');
        let lastUpdate = 0;
        const animate = (now: number) => {
          if (cancelled) return;
          const runtime = engine.current;
          if (runtime) {
            let t = (now - origin.current) / 1000;
            if (modeRef.current === 'replay' && takeRef.current)
              t = Math.min(t, takeRef.current.duration);
            if (modeRef.current === 'recording') t = Math.min(t, 30);
            runtime.advanceTo(t);
            const rect = el.getBoundingClientRect();
            const w = Math.max(1, Math.round(rect.width * Math.min(devicePixelRatio, 1.5)));
            const h = Math.max(1, Math.round(rect.height * Math.min(devicePixelRatio, 1.5)));
            if (instance.width !== w || instance.height !== h) instance.resize(w, h);
            instance.render(runtime, compareRef.current);
            if (now - lastUpdate > 80) {
              setElapsed(t);
              setLevels(runtime.states.map((s) => s.value));
              lastUpdate = now;
            }
            if (modeRef.current === 'recording' && t >= 30) finishRef.current();
            if (modeRef.current === 'replay' && takeRef.current && t >= takeRef.current.duration) {
              engine.current = new Engine(scene, macrosRef.current);
              origin.current = performance.now();
              switchMode('live');
            }
            if (modeRef.current === 'live' && runtime.events.length > 10000) {
              runtime.events.splice(0, runtime.cursor);
              runtime.cursor = 0;
            }
          }
          frame = requestAnimationFrame(animate);
        };
        frame = requestAnimationFrame(animate);
      })
      .catch((e) => {
        if (!cancelled) setError(`Could not start the image stage: ${errorMessage(e)}`);
      });
    return () => {
      cancelled = true;
      loading.abort();
      cancelAnimationFrame(frame);
      current?.dispose();
      if (renderer.current === current) renderer.current = null;
    };
  }, [scene]);

  const emit = useCallback((event: EventData) => {
    const runtime = engine.current;
    if (!runtime || modeRef.current === 'replay') return;
    const time = (performance.now() - origin.current) / 1000;
    if (modeRef.current === 'recording' && time > 30) return;
    runtime.add({ ...event, time, seq: sequence.current++ });
  }, []);

  const look =
    mode === 'recording'
      ? (recordingLook ?? scene?.geometric ?? defaultGeometricLook)
      : (scene?.geometric ?? defaultGeometricLook);
  function changeGeometric(next: GeometricLook) {
    if (modeRef.current !== 'live') return;
    const parsed = next;
    setGeometricHistory((h) => {
      const items =
        h.sceneId !== scene?.id || h.index < 0
          ? [look, parsed]
          : [...h.items.slice(0, h.index + 1), parsed];
      return {
        sceneId: scene?.id ?? '',
        items: items.slice(-40),
        index: Math.min(items.length - 1, 39),
      };
    });
    setScene((s) => (s ? { ...s, geometric: parsed } : s));
  }
  function changePlotter(next: PlotterSettings) {
    if (modeRef.current !== 'live') return;
    setScene((s) => (s ? { ...s, plotter: next } : s));
  }
  async function downloadPlotter(kind: 'png' | 'svg' | 'txt') {
    const layer = renderer.current?.plotterLayer;
    if (!layer || scene?.mode !== 'plotter') return;
    try {
      const stem = `plotter-${layer.model.width}x${layer.model.height}`;
      if (kind === 'png') download(await layer.exportPng(), `${stem}.png`);
      if (kind === 'svg')
        download(new Blob([layer.exportSvg()], { type: 'image/svg+xml' }), `${stem}.svg`);
      if (kind === 'txt')
        download(new Blob([layer.exportTxt()], { type: 'text/plain' }), `${stem}.txt`);
    } catch (e) {
      setError(`Could not export plotter artwork: ${errorMessage(e)}`);
    }
  }
  function randomizeGeometric(source = 'screen') {
    const current = sceneRef.current;
    if (!current || current.mode !== 'geometric' || modeRef.current === 'replay') return;
    const base = recordingLookRef.current ?? current.geometric ?? defaultGeometricLook;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const next = randomGeometricLook(base, seed);
    if (modeRef.current === 'recording') {
      recordingLookRef.current = next;
      setRecordingLook(next);
      emit({ kind: 'geometricRandomize', source, geometric: next });
    } else changeGeometric(next);
    setNotice(`New geometric look · seed ${seed}.`);
  }
  useEffect(() => {
    randomizeRef.current = randomizeGeometric;
  });
  function stepGeometricHistory(direction: -1 | 1) {
    if (modeRef.current !== 'live') return;
    if (geometricHistory.sceneId !== scene?.id) return;
    const index = geometricHistory.index + direction;
    if (index < 0 || index >= geometricHistory.items.length) return;
    setGeometricHistory({ ...geometricHistory, index });
    setScene((s) => (s ? { ...s, geometric: geometricHistory.items[index] } : s));
  }

  const updateRegion = useCallback((index: number, patch: Partial<Region>) => {
    if (modeRef.current !== 'live') return;
    setScene((s) =>
      s
        ? sceneSchema.parse({
            ...s,
            regions: s.regions.map((r, i) => (i === index ? { ...r, ...patch } : r)),
          })
        : s,
    );
  }, []);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (
        document.querySelector('[role="dialog"]') ||
        editable(event.target) ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.repeat
      )
        return;
      const key = event.key.toLowerCase(),
        index = KEYS.indexOf(key);
      if (index >= 0) {
        event.preventDefault();
        emit({ kind: 'noteOn', source: 'keyboard', note: 60 + index * 2, value: 0.8 });
        setActiveKeys((k) => [...new Set([...k, key])]);
      }
    };
    const up = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase(),
        index = KEYS.indexOf(key);
      if (index >= 0) {
        emit({ kind: 'noteOff', source: 'keyboard', note: 60 + index * 2 });
        setActiveKeys((k) => k.filter((k) => k !== key));
      }
    };
    const blur = () => {
      emit({ kind: 'panic', source: 'window' });
      setActiveKeys([]);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [emit]);

  const ingestFile = useCallback(async (file?: File) => {
    if (!file) return;
    setError('');
    try {
      const img = await normalizeImage(file);
      setPending(img);
      setDirection('');
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (editable(e.target)) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (file) {
        e.preventDefault();
        void ingestFile(file);
      }
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [ingestFile]);

  useEffect(() => {
    const access = accessRef.current;
    if (!access || !midiConnected) return;
    const bind = () => {
      const ports = [...access.inputs.values()];
      setMidiInputs(ports);
      setMidiMessage(
        ports.length
          ? `${ports.length} input${ports.length > 1 ? 's' : ''} available`
          : 'Connected · waiting for a device',
      );
      ports.forEach((input) => {
        input.onmidimessage = (event) => {
          if (midiPort !== 'all' && input.id !== midiPort) return;
          const [status, data1 = 0, data2 = 0] = event.data ?? [];
          const type = status & 0xf0,
            channel = (status & 0x0f) + 1,
            source = `midi:${input.id}`;
          if (type === 0xb0 && data1 >= 120) {
            emit({ kind: 'panic', source });
            return;
          }
          if (
            type === 0xb0 &&
            geometricLearnRef.current &&
            sceneRef.current?.mode === 'geometric'
          ) {
            setScene((s) => (s ? { ...s, geometricRandomizeCc: { cc: data1, channel } } : s));
            geometricLearnRef.current = false;
            setGeometricLearn(false);
            ccArmed.current = data2 <= 48;
            setNotice(`Randomize All mapped to CC${data1} on channel ${channel}.`);
          } else if (type === 0xb0 && sceneRef.current?.mode === 'geometric') {
            const mapping = sceneRef.current.geometricRandomizeCc;
            if (
              mapping &&
              mapping.cc === data1 &&
              (!mapping.channel || mapping.channel === channel)
            ) {
              const edge = geometricCcEdge(ccArmed.current, data2);
              ccArmed.current = edge.armed;
              if (edge.trigger) randomizeRef.current(source);
            }
          }
          if (type === 0xb0 && plotterLearnRef.current && sceneRef.current?.mode === 'plotter') {
            setScene((s) =>
              s
                ? {
                    ...s,
                    plotter: {
                      ...(s.plotter ?? defaultPlotterSettings),
                      revealCc: { cc: data1, channel },
                    },
                  }
                : s,
            );
            plotterLearnRef.current = false;
            setPlotterLearn(false);
            setNotice(`Plotter reveal mapped to CC${data1} on channel ${channel}.`);
          }
          if (type === 0xb0 && learnRef.current !== null) {
            updateRegion(learnRef.current, { cc: data1, channel });
            switchLearn(null);
            setNotice(`Mapped CC${data1} on channel ${channel}.`);
          }
          const normalized = normalizeMidi(event.data ?? [], source);
          if (normalized) emit(normalized);
          setMidiMessage(
            type === 0xb0 ? `CC${data1} · ${data2} · CH${channel}` : `Note ${data1} · CH${channel}`,
          );
        };
      });
    };
    bind();
    access.onstatechange = () => {
      emit({ kind: 'panic', source: 'midi-disconnect' });
      bind();
    };
    return () => {
      access.onstatechange = null;
      access.inputs.forEach((input) => {
        input.onmidimessage = null;
      });
    };
  }, [midiConnected, midiPort, emit, updateRegion]);
  useEffect(
    () => () => {
      jobRef.current?.controller.abort();
      exportRef.current?.abort();
      accessRef.current?.inputs.forEach((p) => {
        p.onmidimessage = null;
      });
    },
    [],
  );

  async function connectMidi() {
    setError('');
    try {
      if (!navigator.requestMIDIAccess)
        throw new Error(
          'Web MIDI is unavailable. Try Chrome or Edge; keyboard and mouse still work.',
        );
      accessRef.current = await navigator.requestMIDIAccess({ sysex: false });
      setMidiConnected(true);
    } catch (e) {
      setError(`Could not connect MIDI: ${errorMessage(e)}`);
    }
  }
  async function chooseExample(id: string) {
    if (modeRef.current !== 'live' || busy || exporting !== null) return;
    try {
      setScene({
        ...(await exampleScene(id)),
        mode:
          id === 'isometric'
            ? 'isometric'
            : scene?.mode === 'isometric'
              ? 'living'
              : (scene?.mode ?? 'living'),
        matterStyle: scene?.matterStyle ?? 'grains',
        particleTrails: scene?.particleTrails,
        particleGrid: scene?.particleGrid,
        plotter: scene?.plotter,
      });
      setSelected(0);
      setCurrentTake(null);
      setError('');
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  const stopRecording = useCallback(() => {
    const runtime = engine.current;
    if (!runtime || modeRef.current !== 'recording') return;
    const duration = Math.max(
      0.1,
      Math.min(30, Math.max(runtime.time, runtime.events.at(-1)?.time ?? 0)),
    );
    setCurrentTake({
      version: 1,
      scene: structuredClone(runtime.scene),
      initial: { ...initialMacros.current },
      duration,
      events: runtime.events.filter((e) => e.time <= duration).map((e) => ({ ...e })),
    });
    if (runtime.scene.mode === 'geometric' && recordingLookRef.current) {
      const finalLook = recordingLookRef.current;
      setScene((s) => (s ? { ...s, geometric: finalLook } : s));
    }
    recordingLookRef.current = null;
    setRecordingLook(null);
    switchMode('live');
    setNotice('Take saved. Replay it or export a video.');
  }, []);
  useEffect(() => {
    finishRef.current = stopRecording;
  });
  function record() {
    if (modeRef.current === 'recording') {
      stopRecording();
      return;
    }
    if (!scene || !ready) return;
    initialMacros.current = { ...macrosRef.current };
    const snapshot =
      scene.mode === 'geometric'
        ? { ...scene, geometric: scene.geometric ?? defaultGeometricLook }
        : scene;
    engine.current = new Engine(snapshot, initialMacros.current);
    recordingLookRef.current = snapshot.geometric ?? null;
    setRecordingLook(recordingLookRef.current);
    origin.current = performance.now();
    sequence.current = 0;
    setActiveKeys([]);
    switchMode('recording');
    setElapsed(0);
    setNotice('Recording from a reset scene. Play notes, move, and click.');
  }
  function playTake() {
    if (!take) return;
    if (modeRef.current === 'replay') {
      engine.current = new Engine(scene!, macrosRef.current);
      origin.current = performance.now();
      switchMode('live');
      return;
    }
    // A take owns its scene snapshot; render that snapshot if mappings changed.
    if (scene !== take.scene && JSON.stringify(scene) !== JSON.stringify(take.scene)) {
      setScene(take.scene);
      setNotice('Restored the recorded scene. Press Replay again.');
      return;
    }
    engine.current = replay(take);
    origin.current = performance.now();
    switchMode('replay');
    setActiveKeys([]);
  }
  function macro(name: keyof Macros, value: number) {
    if (modeRef.current === 'replay') return;
    macrosRef.current = { ...macrosRef.current, [name]: value };
    setMacros(macrosRef.current);
    emit({ kind: 'macro', target: name, value, source: 'screen' });
  }
  const pendingMode = pending?.mode ?? scene?.mode ?? 'living';
  const preparesLocally = ['pattern', 'geometric', 'plotter', 'line-art', 'fracture-grid'].includes(
    pendingMode,
  );
  async function prepare() {
    if (!pending || jobRef.current) return;
    const fracture = pendingMode === 'fracture-grid';
    if (fracture || pendingMode === 'plotter' || pendingMode === 'line-art') {
      const lineArt = pendingMode === 'line-art';
      const region: Region = {
        id: fracture ? 'fracture-field' : lineArt ? 'line-art-field' : 'plotter-field',
        label: fracture ? 'Image grid' : lineArt ? 'Camera orbit' : 'Plotter field',
        description: fracture
          ? 'Notes increase the displacement of the grid.'
          : lineArt
            ? 'Notes and CC1 turn the camera around the columns.'
            : 'Notes pulse the ink in this region. Refine its outline to focus the response.',
        color: '#b4ee9e',
        polygon: [
          [0.02, 0.02],
          [0.98, 0.02],
          [0.98, 0.98],
          [0.02, 0.98],
        ],
        pivot: [0.5, 0.5],
        behavior: 'pulse',
        depth: 0.5,
        strength: 0.8,
        enabled: true,
        cc: 1,
        channel: 0,
        noteMin: 0,
        noteMax: 127,
        inverted: false,
        locked: false,
      };
      setScene(
        sceneSchema.parse({
          version: 1,
          id: crypto.randomUUID(),
          title: fracture ? 'Fracture Grid' : lineArt ? '3D line drawing' : 'Plotter drawing',
          summary: fracture
            ? 'An animated grid of stretched photographic fragments.'
            : lineArt
              ? 'An image-driven relief drawn in visible 3D strokes.'
              : 'A locally generated line drawing you can reveal and play.',
          source: 'manual',
          image: pending.image,
          width: pending.width,
          height: pending.height,
          seed: 1234,
          background: '#ffffff',
          mode: pendingMode,
          plotter:
            lineArt || fracture
              ? undefined
              : structuredClone(scene?.plotter ?? defaultPlotterSettings),
          regions: [region],
        }),
      );
      setSelected(0);
      setCurrentTake(null);
      setPending(null);
      setShowRegions(false);
      setNotice(
        fracture
          ? 'Fracture Grid is ready. Play A–K to accent the distortion.'
          : lineArt
            ? '3D Line Art is ready. Play A–K to turn the camera.'
            : 'Preparing Plotter Lines locally…',
      );
      return;
    }
    if ((pending.mode ?? scene?.mode) === 'geometric') {
      const region: Region = {
        id: 'geometric-field',
        label: 'Image field',
        description:
          'Notes and CC drive the generated layers. Refine this outline to focus the composition.',
        color: '#8ad8e9',
        polygon: [
          [0.02, 0.02],
          [0.98, 0.02],
          [0.98, 0.98],
          [0.02, 0.98],
        ],
        pivot: [0.5, 0.5],
        behavior: 'pulse',
        depth: 0.5,
        strength: 0.8,
        enabled: true,
        cc: 1,
        channel: 0,
        noteMin: 0,
        noteMax: 127,
        inverted: false,
        locked: false,
      };
      setScene(
        sceneSchema.parse({
          version: 1,
          id: crypto.randomUUID(),
          title: 'Geometric artwork',
          summary:
            'A source-driven animated signal field. Randomize the look or play it with MIDI.',
          source: 'manual',
          image: pending.image,
          width: pending.width,
          height: pending.height,
          seed: 24,
          background: '#091b26',
          mode: 'geometric',
          geometric: structuredClone(defaultGeometricLook),
          regions: [region],
        }),
      );
      setSelected(0);
      setCurrentTake(null);
      setPending(null);
      setShowRegions(false);
      setNotice('Geometric Art is ready. Randomize the look or play A–K.');
      return;
    }
    if ((pending.mode ?? scene?.mode) === 'pattern') {
      setScene(buildPatternScene(pending.image, pending.width, pending.height));
      setSelected(0);
      setCurrentTake(null);
      setPending(null);
      setShowRegions(false);
      setNotice('Pattern grid ready. Play A–K, use MIDI CC1–6, or move and click on the tiles.');
      return;
    }
    setError('');
    const controller = new AbortController();
    jobRef.current = { controller };
    setBusy(
      pending.mode === 'isometric'
        ? 'Designing an isometric illustration'
        : 'Understanding your image',
    );
    try {
      const response = await fetch('/api/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...pending,
          direction,
          mode: pending.mode ?? scene?.mode ?? 'living',
        }),
        signal: controller.signal,
      });
      const job = await response.json();
      if (!response.ok) throw new Error(job.error || 'Preparation could not start.');
      jobRef.current!.id = job.id;
      while (!controller.signal.aborted) {
        const statusResponse = await fetch(`/api/jobs/${job.id}`, { signal: controller.signal });
        const status = await statusResponse.json();
        if (!statusResponse.ok || status.status === 'error')
          throw new Error(status.error || 'Preparation failed.');
        if (status.status === 'complete') {
          setBusy('Separating outlines and preparing motion');
          setScene(sceneSchema.parse(status.scene));
          setSelected(0);
          setCurrentTake(null);
          setPending(null);
          setShowRegions(true);
          setNotice(
            status.scene.isometric
              ? 'Isometric illustration ready. Select an assembly in Mappings to shape its motion.'
              : 'AI scene prepared. Outlines are approximate; refine any region in Mappings.',
          );
          break;
        }
        setBusy(status.stage);
        await new Promise<void>((resolve, reject) => {
          const finish = () => {
            controller.signal.removeEventListener('abort', abort);
            resolve();
          };
          const timer = setTimeout(finish, 900);
          const abort = () => {
            clearTimeout(timer);
            reject(new DOMException('Cancelled', 'AbortError'));
          };
          controller.signal.addEventListener('abort', abort, { once: true });
        });
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(errorMessage(e));
    } finally {
      const id = jobRef.current?.id;
      if (id) void fetch(`/api/jobs/${id}`, { method: 'DELETE' }).catch(() => {});
      jobRef.current = null;
      setBusy('');
    }
  }
  function cancelPreparation() {
    jobRef.current?.controller.abort();
    setBusy('');
  }
  function manual() {
    if (!pending) return;
    const region: Region = {
      id: 'manual-1',
      label: 'Your first region',
      description:
        'Draw an outline around an object, then choose how it moves. Notes and CC1 control its intensity.',
      color: '#c4e890',
      polygon: [
        [0.3, 0.3],
        [0.7, 0.3],
        [0.7, 0.7],
        [0.3, 0.7],
      ],
      pivot: [0.5, 0.7],
      behavior: 'bend',
      depth: 0.5,
      strength: 0.5,
      enabled: true,
      cc: 1,
      channel: 0,
      noteMin: 0,
      noteMax: 127,
      inverted: false,
      locked: false,
    };
    setScene({
      ...pending,
      version: 1,
      id: crypto.randomUUID(),
      title: 'Untitled instrument',
      mode:
        (pending.mode ?? scene?.mode) === 'isometric'
          ? 'living'
          : (pending.mode ?? scene?.mode ?? 'living'),
      summary: 'Manual outlines. No image has been sent to an AI provider.',
      source: 'manual',
      seed: 42,
      background: '#252a22',
      regions: [region],
    });
    setSelected(0);
    setCurrentTake(null);
    setPending(null);
    setShowRegions(true);
    setNotice('Select Refine outline to trace your object.');
  }
  async function exportVideo() {
    if (!take || exporting !== null) return;
    const controller = new AbortController();
    exportRef.current = controller;
    setExporting(0);
    setError('');
    try {
      const result = await exportTake(take, {
        width: Number(exportSize),
        height: (Number(exportSize) * 9) / 16,
        signal: controller.signal,
        onProgress: setExporting,
      });
      setExported({ ...result, url: URL.createObjectURL(result.blob) });
      setNotice(
        `Exported ${result.frames} frames · ${result.duration.toFixed(2)}s · ${exportSize} × ${(Number(exportSize) * 9) / 16} · silent video.`,
      );
    } catch (e) {
      if (!controller.signal.aborted)
        setError(`Export failed: ${errorMessage(e)} Try 720p or another browser.`);
      else setNotice('Export cancelled. Your take is preserved.');
    } finally {
      setExporting(null);
      exportRef.current = null;
    }
  }
  async function loadProject(file?: File) {
    if (!file) return;
    try {
      if (file.size > 48 * 1024 * 1024) throw new Error('Project files must be under 48 MB.');
      const project = projectSchema.parse(JSON.parse(await file.text()));
      setScene(project.scene);
      setCurrentTake(project.take);
      setSelected(0);
      setError('');
      setNotice('Project restored.');
    } catch {
      setError(
        'This project could not be opened. Choose a valid Visual .json project under 48 MB.',
      );
    }
  }
  function addRegion() {
    if (!scene || !regionsEditable || scene.regions.length >= MAX_REGIONS) return;
    const ids = new Set(scene.regions.map((r) => r.id));
    let n = scene.regions.length + 1;
    while (ids.has(`region-${n}`)) n++;
    const used = new Set(scene.regions.map((r) => r.color.toLowerCase()));
    const color =
      REGION_COLORS.find((c) => !used.has(c)) ??
      REGION_COLORS[scene.regions.length % REGION_COLORS.length];
    // Offset each new square a little so it does not sit exactly on the last one.
    const o = 0.05 * ((scene.regions.length % 4) - 1.5);
    const base = scene.regions[selected] ?? scene.regions[0];
    const added: Region = {
      id: `region-${n}`,
      label: `Region ${n}`,
      description:
        'Trace an object with Refine outline, then choose how it moves. Notes and CC1 control its intensity.',
      color,
      polygon: [
        [0.35 + o, 0.35 + o],
        [0.65 + o, 0.35 + o],
        [0.65 + o, 0.65 + o],
        [0.35 + o, 0.65 + o],
      ],
      pivot: [0.5 + o, 0.65 + o],
      behavior: 'bend',
      depth: 0.5,
      strength: 0.5,
      enabled: true,
      cc: 1,
      channel: 0,
      noteMin: 0,
      noteMax: 127,
      inverted: false,
      locked: false,
      // Inherit the selected zone's mode, so a new zone in a mesh scene is also a mesh zone.
      ...(base?.mode ? { mode: base.mode } : {}),
    };
    setScene(sceneSchema.parse({ ...scene, regions: [...scene.regions, added] }));
    setSelected(scene.regions.length);
    switchLearn(null);
    setShowRegions(true);
    setNotice(`${added.label} added. Select Refine outline to trace your object.`);
  }
  function removeRegion() {
    if (!scene || !regionsEditable || scene.regions.length <= 1) return;
    const removed = scene.regions[selected];
    if (!removed) return;
    setScene(
      sceneSchema.parse({ ...scene, regions: scene.regions.filter((_, i) => i !== selected) }),
    );
    setSelected(Math.max(0, selected - 1));
    switchLearn(null);
    setNotice(`${removed.label} removed.`);
  }
  function finishOutline() {
    if (outline.length < 3 || !scene) return;
    updateRegion(selected, { polygon: outline });
    setDrawing(false);
    setOutline([]);
    setShowRegions(true);
  }
  useEffect(
    () => () => {
      if (exported) URL.revokeObjectURL(exported.url);
    },
    [exported],
  );
  const modalOpen = !!pending || settings || exporting !== null || !!exported;
  useEffect(() => {
    if (!modalOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const elements = () => [
      ...(dialog?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), textarea:not(:disabled), input:not(:disabled), select:not(:disabled), video[controls]',
      ) ?? []),
    ];
    elements()[0]?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = elements(),
        first = items[0],
        last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', trap);
    return () => {
      document.removeEventListener('keydown', trap);
      previous?.focus();
    };
  }, [modalOpen]);
  const region = scene?.regions[selected];
  const frozen = mode !== 'live' || exporting !== null || !!busy;
  const regionsEditable =
    !!scene && !scene.isometric && !FIXED_REGION_MODES.has(scene.mode ?? 'living');
  const dots = Array.from({ length: 50 }, (_, i) =>
    take?.events
      .filter((e) => e.kind === 'noteOn' || e.kind === 'burst')
      .some((e) => Math.abs(e.time / take.duration - i / 50) < 0.018),
  );
  return (
    <div className="app">
      <header className="topbar">
        <a className="wordmark" href="/" aria-label="Visual home">
          <span className="logo-symbol">v.</span> visual<span className="version">LAB / 001</span>
        </a>
        <div className="top-note">an image becomes an instrument</div>
        <div className="header-actions">
          <button className="quiet" onClick={() => setSettings(true)}>
            <SlidersHorizontal size={15} /> Setup
          </button>
          <span className="status">
            <i /> Local studio
          </span>
        </div>
      </header>
      <main>
        <section className="intro">
          <div>
            <div className="eyebrow">IMAGE → MOTION → PERFORMANCE</div>
            <h1>
              Give an image <em>a little life.</em>
            </h1>
            <p>Find its moving parts. Play them your way.</p>
          </div>
          <button
            className="upload-button"
            disabled={frozen}
            onClick={() => imageInput.current?.click()}
          >
            <ImagePlus size={18} /> Bring an image <ArrowUpRight size={16} />
          </button>
        </section>
        <div className="workspace">
          <aside className="source-panel">
            <div className="section-heading">
              <span>01 / SOURCE</span>
              <button
                className="icon-button"
                aria-label="Upload image"
                disabled={frozen}
                onClick={() => imageInput.current?.click()}
              >
                <Plus size={16} />
              </button>
            </div>
            <div className="source-preview">
              {scene && <img src={scene.image} alt="Original source" />}
              <span>
                {scene?.width ?? '—'} × {scene?.height ?? '—'}
              </span>
            </div>
            <h2>{scene?.title ?? 'Opening the studio…'}</h2>
            <span className={`source-badge ${scene?.source === 'ai' ? 'ai' : ''}`}>
              {scene?.source === 'ai' ? <Sparkles size={11} /> : <Circle size={9} />}{' '}
              {scene?.source === 'ai'
                ? 'AI prepared'
                : scene?.source === 'manual'
                  ? 'Manual outlines'
                  : 'Prepared example'}
            </span>
            <p className="source-summary">{scene?.summary}</p>
            <button
              className="source-drop"
              disabled={frozen}
              onClick={() => imageInput.current?.click()}
            >
              <Upload size={17} />
              <span>
                Drop or paste an image<small>PNG, JPG, WebP · up to 15 MB</small>
              </span>
              <kbd>⌘ V</kbd>
            </button>
            <div className="section-heading examples-heading">
              <span>START SOMEWHERE</span>
            </div>
            <div className="examples">
              {EXAMPLES.map((ex, i) => (
                <button
                  key={ex.id}
                  disabled={frozen}
                  className={`example ${scene?.id === ex.id || scene?.title === (i === 0 ? 'Botanical study' : i === 1 ? 'Orbital study' : 'The quiet hours') ? 'chosen' : ''}`}
                  onClick={() => void chooseExample(ex.id)}
                >
                  <span
                    className={`example-art ${ex.id}`}
                    style={{ '--example-color': ex.color } as React.CSSProperties}
                  >
                    {i === 0 ? '✳' : i === 1 ? '◉' : '◭'}
                  </span>
                  <span>
                    {ex.title}
                    <small>{ex.subtitle}</small>
                  </span>
                  <span className="example-index">0{i + 1}</span>
                </button>
              ))}
            </div>
            <div className="source-footer">
              <span>YOUR IMAGE. YOUR MOVEMENT.</span>
              <p>
                Examples stay on your device.
                <br />
                AI preparation uses OpenRouter.
              </p>
              <button
                className="text-button"
                disabled={frozen}
                onClick={() => projectInput.current?.click()}
              >
                Open a saved project <ArrowUpRight size={12} />
              </button>
            </div>
          </aside>
          <section className="stage-panel">
            {scene && hasMode(scene, 'pattern') && scene.mode !== 'geometric' && (
              <PatternControls
                key={JSON.stringify([scene.id, scene.seed, scene.pattern, scene.regions])}
                scene={scene}
                take={take && hasMode(take.scene, 'pattern') ? take : null}
                frozen={frozen}
                runtime={() => engine.current}
                change={setScene}
              />
            )}
            {scene?.mode === 'geometric' && (
              <GeometricControls
                look={look}
                frozen={frozen}
                recording={mode === 'recording'}
                onChange={changeGeometric}
                onRandomize={() => randomizeGeometric()}
                onUndo={() => stepGeometricHistory(-1)}
                onRedo={() => stepGeometricHistory(1)}
                canUndo={geometricHistory.sceneId === scene.id && geometricHistory.index > 0}
                canRedo={
                  geometricHistory.sceneId === scene.id &&
                  geometricHistory.index >= 0 &&
                  geometricHistory.index < geometricHistory.items.length - 1
                }
                onLearn={() => {
                  geometricLearnRef.current = !geometricLearnRef.current;
                  setGeometricLearn(geometricLearnRef.current);
                  switchLearn(null);
                }}
                learning={geometricLearn}
                mapping={scene.geometricRandomizeCc}
                onClearMapping={() =>
                  setScene((s) => (s ? { ...s, geometricRandomizeCc: undefined } : s))
                }
              />
            )}
            {scene?.mode === 'plotter' && (
              <PlotterControls
                settings={scene.plotter ?? defaultPlotterSettings}
                frozen={frozen || !ready}
                ready={ready}
                learning={plotterLearn}
                onChange={changePlotter}
                onLearn={() => {
                  plotterLearnRef.current = !plotterLearnRef.current;
                  setPlotterLearn(plotterLearnRef.current);
                  geometricLearnRef.current = false;
                  setGeometricLearn(false);
                  switchLearn(null);
                }}
                onClearMapping={() =>
                  setScene((s) =>
                    s
                      ? {
                          ...s,
                          plotter: {
                            ...(s.plotter ?? defaultPlotterSettings),
                            revealCc: undefined,
                          },
                        }
                      : s,
                  )
                }
                onDownload={(kind) => void downloadPlotter(kind)}
              />
            )}
            {scene?.mode === 'line-art' && (
              <button
                className="quiet"
                disabled={!ready || compare}
                onClick={() => {
                  const layer = renderer.current?.lineArtLayer;
                  if (layer)
                    download(
                      new Blob([layer.exportSvg()], { type: 'image/svg+xml' }),
                      '3d-line-art.svg',
                    );
                }}
              >
                <ArrowDownToLine size={15} /> Download SVG
              </button>
            )}
            <div className="visual-modes" role="group" aria-label="Visual mode">
              <span className="subtle">DEFAULT MODE</span>
              {(Object.keys(MODE_LABELS) as VisualMode[]).map((value) => (
                <button
                  key={value}
                  aria-pressed={(scene?.mode ?? 'living') === value}
                  disabled={frozen || !ready}
                  onClick={() => {
                    if (scene) {
                      if (value === 'isometric' && !scene.isometric) {
                        setPending({
                          image: scene.image,
                          width: scene.width,
                          height: scene.height,
                          mode: 'isometric',
                        });
                        return;
                      }
                      setScene({
                        ...scene,
                        mode: value,
                        geometric:
                          value === 'geometric'
                            ? (scene.geometric ?? structuredClone(defaultGeometricLook))
                            : scene.geometric,
                        plotter:
                          value === 'plotter'
                            ? (scene.plotter ?? structuredClone(defaultPlotterSettings))
                            : scene.plotter,
                      });
                      setCompare(false);
                      compareRef.current = false;
                    }
                  }}
                >
                  {MODE_LABELS[value]}
                </button>
              ))}
              {scene?.isometric && (
                <button
                  disabled={frozen}
                  onClick={() => {
                    const svg = buildIsometric(scene.isometric!, scene.title, scene.background).svg;
                    download(
                      new Blob([svg], { type: 'image/svg+xml' }),
                      `${scene.id}-isometric.svg`,
                    );
                  }}
                >
                  Download SVG
                </button>
              )}
              {scene && hasMode(scene, 'matter') && (
                <select
                  aria-label="Particle style"
                  value={scene.matterStyle ?? 'grains'}
                  disabled={frozen}
                  onChange={(e) =>
                    setScene({ ...scene, matterStyle: e.target.value as 'grains' | 'trails' })
                  }
                >
                  <option value="grains">Grains</option>
                  <option value="trails">Trails</option>
                </select>
              )}
              {scene && hasMode(scene, 'particles') && (
                <>
                  <label className="particle-setting">
                    Trails
                    <input
                      aria-label="Particle trails"
                      type="range"
                      min="0"
                      max="1"
                      step=".05"
                      value={scene.particleTrails ?? 0.6}
                      disabled={frozen}
                      onChange={(e) =>
                        setScene({ ...scene, particleTrails: Number(e.target.value) })
                      }
                    />
                  </label>
                  <select
                    aria-label="Particle density"
                    value={scene.particleGrid ?? 512}
                    disabled={frozen}
                    onChange={(e) => setScene({ ...scene, particleGrid: Number(e.target.value) })}
                  >
                    <option value={512}>Dense · 512</option>
                    <option value={384}>Medium · 384</option>
                    <option value={256}>Light · 256</option>
                  </select>
                </>
              )}
            </div>
            <div className="stage-toolbar">
              <span className="stage-title">
                <span className={`live-dot ${mode === 'recording' ? 'recording' : ''}`} />
                {mode === 'recording' ? 'RECORDING' : mode === 'replay' ? 'REPLAY' : 'LIVE CANVAS'}
              </span>
              <div>
                <button
                  className={`quiet ${showRegions ? 'active' : ''}`}
                  onClick={() => setShowRegions(!showRegions)}
                >
                  <ScanLine size={14} /> Regions
                </button>
                <button
                  className={`quiet ${compare ? 'active' : ''}`}
                  onClick={() => {
                    setCompare(!compare);
                    compareRef.current = !compare;
                  }}
                  aria-pressed={compare}
                >
                  Original
                </button>
                <button
                  className="icon-button"
                  aria-label="Fullscreen canvas"
                  onClick={() =>
                    void stageRef.current
                      ?.requestFullscreen()
                      .catch(() => setError('Fullscreen is unavailable in this browser.'))
                  }
                >
                  <Expand size={15} />
                </button>
              </div>
            </div>
            <div
              className={`stage ${drawing ? 'drawing' : ''}`}
              ref={stageRef}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!frozen) void ingestFile(e.dataTransfer.files[0]);
              }}
              onPointerMove={(e) => {
                if (drawing || (frozen && mode !== 'recording')) return;
                const p = renderer.current?.imagePoint(
                  e.clientX,
                  e.clientY,
                  e.currentTarget.getBoundingClientRect(),
                );
                if (p) emit({ kind: 'pointer', source: 'mouse', ...p });
              }}
              onPointerDown={(e) => {
                if (frozen && mode !== 'recording') return;
                const p = renderer.current?.imagePoint(
                  e.clientX,
                  e.clientY,
                  e.currentTarget.getBoundingClientRect(),
                );
                if (!p) return;
                if (drawing) {
                  setOutline((o) => (o.length < 80 ? [...o, [p.x, p.y]] : o));
                  return;
                }
                e.currentTarget.setPointerCapture(e.pointerId);
                emit({ kind: 'pointer', source: 'mouse', ...p });
                emit({ kind: 'grab', source: 'mouse', value: 1 });
                emit({ kind: 'burst', source: 'mouse', value: 1, ...p });
              }}
              onPointerUp={() => emit({ kind: 'grab', source: 'mouse', value: 0 })}
              onPointerCancel={() => emit({ kind: 'grab', source: 'mouse', value: 0 })}
              onLostPointerCapture={() => emit({ kind: 'grab', source: 'mouse', value: 0 })}
            >
              <canvas ref={canvasRef} aria-label="Interactive image stage" />
              {scene && (showRegions || drawing) && (
                <svg
                  className="region-overlay"
                  viewBox={`0 0 ${scene.width} ${scene.height}`}
                  preserveAspectRatio="xMidYMid meet"
                  aria-label="Image region outlines"
                >
                  {!drawing &&
                    scene.regions.map((r, i) => (
                      <g key={r.id} opacity={selected === i ? 1 : 0.5}>
                        <polygon
                          points={r.polygon
                            .map((p) => `${p[0] * scene.width},${p[1] * scene.height}`)
                            .join(' ')}
                          fill={`${r.color}12`}
                          stroke={r.color}
                          strokeWidth="2"
                          vectorEffect="non-scaling-stroke"
                        />
                        <circle
                          cx={r.pivot[0] * scene.width}
                          cy={r.pivot[1] * scene.height}
                          r="5"
                          fill={r.color}
                        />
                      </g>
                    ))}
                  {drawing && (
                    <>
                      <polyline
                        points={outline
                          .map((p) => `${p[0] * scene.width},${p[1] * scene.height}`)
                          .join(' ')}
                        stroke="#d5f89c"
                        fill="#d5f89c20"
                        strokeWidth="2"
                      />
                      {outline.map(([x, y], i) => (
                        <circle
                          key={i}
                          cx={x * scene.width}
                          cy={y * scene.height}
                          r="5"
                          fill="#d5f89c"
                        />
                      ))}
                    </>
                  )}
                </svg>
              )}
              {!ready && (
                <div className="stage-loading">
                  <LoaderCircle className="spin" size={22} />
                  <span>Preparing the stage</span>
                </div>
              )}
              {drawing && (
                <div className="drawing-hint">
                  Click around the object · {outline.length} points
                </div>
              )}
            </div>
            <div className="stage-caption">
              <span>
                <MousePointer2 size={12} /> Move to guide · hold to attract · click to scatter
              </span>
              <span>
                {scene && scene.regions.some((r) => modeFor(scene, r) !== (scene.mode ?? 'living'))
                  ? 'MIXED MODES · EACH ZONE HAS ITS OWN RESPONSE'
                  : scene?.mode === 'matter'
                    ? 'IMAGE-COLORED PARTICLES'
                    : scene?.mode === 'particles'
                      ? 'DISSOLVING POINT CLOUD · PLAY A ZONE TO RELEASE IT'
                      : scene?.mode === 'mesh'
                        ? 'TRIANGLE MESH · NOTES SHATTER THE NEAREST FACETS'
                        : 'MATERIAL MOTION / 2.5D'}
              </span>
            </div>
            <div className="performance">
              <div className="section-heading">
                <span>02 / PLAY</span>
                <span className="subtle">NO CONTROLLER REQUIRED</span>
              </div>
              <div className="macro-controls">
                {(['energy', 'motion', 'depth'] as const).map((name, i) => (
                  <label key={name}>
                    <span>
                      <i>0{i + 1}</i>
                      {scene?.mode === 'matter'
                        ? { energy: 'Dispersion', motion: 'Turbulence', depth: 'Cohesion' }[name]
                        : scene?.mode === 'particles'
                          ? { energy: 'Force', motion: 'Turbulence', depth: 'Relief' }[name]
                          : scene?.mode === 'mesh'
                            ? { energy: 'Shatter', motion: 'Wobble', depth: 'Edges' }[name]
                            : { energy: 'Energy', motion: 'Wind', depth: 'Camera' }[name]}
                      <b>{Math.round(macros[name] * 100)}</b>
                    </span>
                    <input
                      aria-label={name}
                      type="range"
                      min="0"
                      max="1"
                      step=".01"
                      value={macros[name]}
                      disabled={mode === 'replay' || exporting !== null}
                      onChange={(e) => macro(name, Number(e.target.value))}
                    />
                  </label>
                ))}
              </div>
              <div className="keyboard-strip">
                <div className="keyboard-label">
                  <Keyboard size={16} />
                  <span>
                    Play a note<small>Hold for expression</small>
                  </span>
                </div>
                <div className="piano">
                  {KEYS.map((key, i) => (
                    <button
                      aria-label={`Play note ${60 + i * 2} (${key.toUpperCase()})`}
                      key={key}
                      disabled={!ready || mode === 'replay' || exporting !== null}
                      className={activeKeys.includes(key) ? 'pressed' : ''}
                      onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        emit({ kind: 'noteOn', source: 'piano', note: 60 + i * 2, value: 0.8 });
                        setActiveKeys((k) => [...k, key]);
                      }}
                      onPointerUp={() => {
                        emit({ kind: 'noteOff', source: 'piano', note: 60 + i * 2 });
                        setActiveKeys((k) => k.filter((x) => x !== key));
                      }}
                      onPointerCancel={() => {
                        emit({ kind: 'panic', source: 'piano' });
                        setActiveKeys([]);
                      }}
                    >
                      {key.toUpperCase()}
                    </button>
                  ))}
                </div>
                <button
                  className="quiet reset"
                  onClick={() => {
                    emit({ kind: 'panic', source: 'screen' });
                    setActiveKeys([]);
                  }}
                  disabled={!ready || mode === 'replay'}
                  aria-label="Reset notes and particles"
                >
                  <RotateCcw size={14} /> Reset
                </button>
              </div>
            </div>
          </section>
          <aside className="mapping-panel">
            <div className="section-heading">
              <span>03 / MAPPINGS</span>
              <span className="region-actions">
                <span className="count">{scene?.regions.length ?? 0}</span>
                {regionsEditable && (
                  <>
                    <button
                      className="icon-button"
                      aria-label="Remove selected region"
                      title="Remove selected region"
                      disabled={frozen || (scene?.regions.length ?? 0) <= 1}
                      onClick={removeRegion}
                    >
                      <Minus size={14} />
                    </button>
                    <button
                      className="icon-button"
                      aria-label="Add region"
                      title={`Add region (up to ${MAX_REGIONS})`}
                      disabled={frozen || (scene?.regions.length ?? 0) >= MAX_REGIONS}
                      onClick={addRegion}
                    >
                      <Plus size={14} />
                    </button>
                  </>
                )}
              </span>
            </div>
            <div className="mapping-intro">
              <h2>
                Small gestures.
                <br />
                <em>New possibilities.</em>
              </h2>
              <p>
                {scene?.source === 'ai'
                  ? 'The model chose these movements from your image. Make them yours.'
                  : 'Each zone can use any mode. Select one to combine living motion, matter, and particles.'}
              </p>
            </div>
            <div className="region-list">
              {scene?.regions.map((r, i) => (
                <button
                  className={`region-card ${selected === i ? 'selected' : ''}`}
                  disabled={frozen}
                  key={r.id}
                  onClick={() => {
                    setSelected(i);
                    switchLearn(null);
                  }}
                >
                  <div className="region-card-top">
                    <span className="region-dot" style={{ background: r.color }} />
                    <strong>{r.label}</strong>
                    {r.locked && <LockKeyhole size={11} />}
                    <span className="region-number">0{i + 1}</span>
                  </div>
                  <div className="region-card-bottom">
                    <span>{MODE_LABELS[modeFor(scene, r)]}</span>
                    <span>
                      {r.noteMin === r.noteMax ? `NOTE ${r.noteMin}` : 'NOTES'} + CC{r.cc}
                    </span>
                  </div>
                  <div className="level">
                    <i
                      style={{
                        width: `${Math.max(2, (levels[i] ?? 0) * 100)}%`,
                        background: r.color,
                      }}
                    />
                  </div>
                </button>
              ))}
            </div>
            {region && (
              <div className="mapping-editor">
                <div className="editor-heading">
                  <span>SHAPE THE RESPONSE</span>
                  <button
                    className="icon-button"
                    disabled={frozen}
                    aria-label={region.locked ? 'Unlock mapping' : 'Lock mapping'}
                    onClick={() => updateRegion(selected, { locked: !region.locked })}
                  >
                    <LockKeyhole size={13} className={region.locked ? 'accent' : ''} />
                  </button>
                </div>
                <p className="mapping-reason">{region.description}</p>
                {scene?.mode !== 'geometric' &&
                  scene?.mode !== 'plotter' &&
                  scene?.mode !== 'fracture-grid' &&
                  scene?.mode !== 'line-art' && (
                    <label className="field-row">
                      Zone mode
                      <select
                        aria-label="Zone mode"
                        value={region.mode ?? 'default'}
                        disabled={frozen || region.locked}
                        onChange={(e) => {
                          updateRegion(selected, {
                            mode:
                              e.target.value === 'default'
                                ? undefined
                                : (e.target.value as VisualMode),
                          });
                          setCompare(false);
                          compareRef.current = false;
                        }}
                      >
                        <option value="default">
                          Default ({MODE_LABELS[scene?.mode ?? 'living']})
                        </option>
                        {Object.entries(MODE_LABELS)
                          .filter(
                            ([value]) =>
                              value !== 'geometric' &&
                              value !== 'plotter' &&
                              value !== 'fracture-grid' &&
                              value !== 'line-art' &&
                              (value !== 'isometric' || scene?.isometric),
                          )
                          .map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                {scene?.isometric && (
                  <label className="field-row">
                    Assembly motion
                    <select
                      aria-label="Assembly motion"
                      value={region.behavior}
                      disabled={frozen || region.locked}
                      onChange={(e) =>
                        updateRegion(selected, { behavior: e.target.value as Region['behavior'] })
                      }
                    >
                      {['bend', 'rotate', 'pulse', 'ripple', 'float'].map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="field-row">
                  Material response
                  <select
                    aria-label="Material response"
                    value={materialFor(region)}
                    disabled={frozen || region.locked}
                    onChange={(e) =>
                      updateRegion(selected, { material: e.target.value as Region['material'] })
                    }
                  >
                    {MATERIALS.map((b) => (
                      <option key={b}>{b}</option>
                    ))}
                  </select>
                </label>
                {scene && modeFor(scene, region) === 'particles' && (
                  <>
                    <label className="field-row">
                      Particle behavior
                      <select
                        aria-label="Particle behavior"
                        value={particleBehaviorFor(region)}
                        disabled={frozen || region.locked}
                        onChange={(e) =>
                          updateRegion(selected, {
                            particleBehavior: e.target.value as Region['particleBehavior'],
                          })
                        }
                      >
                        {PARTICLE_BEHAVIORS.map((b) => (
                          <option key={b}>{b}</option>
                        ))}
                      </select>
                    </label>
                    <label className="field-row">
                      Release
                      <input
                        aria-label="Release"
                        type="range"
                        min="0"
                        max="1"
                        step=".01"
                        value={particleReleaseFor(region)}
                        disabled={frozen || region.locked || particleBehaviorFor(region) === 'hold'}
                        onChange={(e) =>
                          updateRegion(selected, { release: Number(e.target.value) })
                        }
                      />
                    </label>
                    <label className="field-row">
                      Lifespan
                      <input
                        aria-label="Lifespan"
                        type="range"
                        min="0.5"
                        max="8"
                        step=".1"
                        value={particleLifespanFor(region)}
                        disabled={frozen || region.locked}
                        onChange={(e) =>
                          updateRegion(selected, { lifespan: Number(e.target.value) })
                        }
                      />
                    </label>
                  </>
                )}
                <label className="field-row">
                  Flow direction
                  <input
                    aria-label="Flow direction"
                    type="number"
                    min="-180"
                    max="180"
                    step="5"
                    value={region.flowAngle ?? 0}
                    disabled={frozen || region.locked}
                    onChange={(e) =>
                      updateRegion(selected, {
                        flowAngle: Math.max(-180, Math.min(180, Number(e.target.value))),
                      })
                    }
                  />
                </label>
                <label className="field-row">
                  Settling
                  <input
                    aria-label="Settling"
                    type="range"
                    min="0"
                    max="1"
                    step=".01"
                    value={region.damping ?? 0.65}
                    disabled={frozen || region.locked}
                    onChange={(e) => updateRegion(selected, { damping: Number(e.target.value) })}
                  />
                </label>
                <label className="field-row">
                  MIDI CC
                  <div className="cc-field">
                    <input
                      aria-label="MIDI CC"
                      type="number"
                      min="0"
                      max="119"
                      value={region.cc}
                      disabled={frozen || region.locked}
                      onChange={(e) =>
                        updateRegion(selected, {
                          cc: Math.max(0, Math.min(119, Number(e.target.value))),
                        })
                      }
                    />
                    <button
                      className={learn === selected ? 'learn active' : 'learn'}
                      disabled={frozen || region.locked}
                      onClick={() => {
                        geometricLearnRef.current = false;
                        setGeometricLearn(false);
                        plotterLearnRef.current = false;
                        setPlotterLearn(false);
                        switchLearn(learn === selected ? null : selected);
                      }}
                    >
                      {learn === selected ? 'Turn knob…' : 'Learn'}
                    </button>
                  </div>
                </label>
                <label className="field-row">
                  Channel
                  <select
                    aria-label="MIDI channel"
                    disabled={frozen || region.locked}
                    value={region.channel}
                    onChange={(e) => updateRegion(selected, { channel: Number(e.target.value) })}
                  >
                    <option value="0">All channels</option>
                    {Array.from({ length: 16 }, (_, i) => (
                      <option key={i} value={i + 1}>
                        {i + 1}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-row">
                  Amount
                  <span className="strength">
                    <input
                      aria-label="Region amount"
                      type="range"
                      min="0"
                      max="1"
                      step=".01"
                      disabled={frozen || region.locked}
                      value={region.strength}
                      onChange={(e) => updateRegion(selected, { strength: Number(e.target.value) })}
                    />
                    <small>{Math.round(region.strength * 100)}%</small>
                  </span>
                </label>
                <div className="check-row">
                  <label>
                    <input
                      type="checkbox"
                      checked={region.enabled}
                      disabled={frozen}
                      onChange={(e) => updateRegion(selected, { enabled: e.target.checked })}
                    />{' '}
                    Enabled
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={region.inverted}
                      disabled={frozen || region.locked}
                      onChange={(e) => updateRegion(selected, { inverted: e.target.checked })}
                    />{' '}
                    Invert
                  </label>
                </div>
                <button
                  className="outline-button"
                  disabled={frozen}
                  onClick={() => {
                    setDrawing(!drawing);
                    setOutline([]);
                  }}
                >
                  <ScanLine size={13} />
                  {drawing ? 'Cancel outline' : 'Refine outline'}
                </button>
                {drawing && (
                  <button
                    className="outline-button accent"
                    disabled={outline.length < 3}
                    onClick={finishOutline}
                  >
                    <Check size={13} /> Apply {outline.length} points
                  </button>
                )}
              </div>
            )}
            <div className="midi-footer">
              <div>
                <Radio size={14} />
                <strong>MIDI input</strong>
                <span className={`mini-dot ${midiConnected ? 'connected' : ''}`} />
              </div>
              {midiConnected ? (
                <select
                  aria-label="MIDI input device"
                  value={midiPort}
                  onChange={(e) => setMidiPort(e.target.value)}
                >
                  <option value="all">All MIDI inputs</option>
                  {midiInputs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name ?? 'MIDI device'}
                    </option>
                  ))}
                </select>
              ) : (
                <button className="outline-button" onClick={() => void connectMidi()}>
                  Connect a controller <ArrowUpRight size={12} />
                </button>
              )}
              <p>{midiMessage}</p>
            </div>
          </aside>
        </div>
        <section className="transport">
          <div className="transport-controls">
            <button
              className={`record-button ${mode === 'recording' ? 'recording' : ''}`}
              disabled={!ready || mode === 'replay' || exporting !== null || !!busy}
              onClick={record}
            >
              {mode === 'recording' ? (
                <Square size={13} fill="currentColor" />
              ) : (
                <Circle size={13} fill="currentColor" />
              )}
              {mode === 'recording' ? 'Stop recording' : 'Record take'}
            </button>
            <button
              className="quiet"
              disabled={!take || mode === 'recording' || exporting !== null}
              onClick={playTake}
            >
              {mode === 'replay' ? <Pause size={15} /> : <Play size={15} />}{' '}
              {mode === 'replay' ? 'Stop' : 'Replay'}
            </button>
            <span className="timecode">
              {timecode(mode === 'live' ? (take?.duration ?? 0) : elapsed)}
              <small> / 00:30</small>
            </span>
          </div>
          <div
            className="take-wave"
            aria-label={take ? 'Recorded take timeline' : 'No take recorded'}
          >
            {dots.map((active, i) => (
              <i
                key={i}
                style={{ height: active ? `${12 + ((i * 17) % 23)}px` : '3px' }}
                className={active ? 'has-event' : ''}
              />
            ))}
          </div>
          <div className="export-controls">
            <button
              className="quiet"
              disabled={!scene || frozen}
              onClick={() =>
                scene &&
                download(
                  new Blob(
                    [
                      JSON.stringify({
                        version: 1,
                        scene: scene.mode === 'geometric' ? { ...scene, geometric: look } : scene,
                        take,
                      }),
                    ],
                    {
                      type: 'application/json',
                    },
                  ),
                  'visual-project.json',
                )
              }
              aria-label="Save project"
            >
              <Save size={15} />
            </button>
            <select
              aria-label="Export resolution"
              value={exportSize}
              disabled={exporting !== null}
              onChange={(e) => setExportSize(e.target.value)}
            >
              <option value="1920">1080p / 30</option>
              <option value="1280">720p / 30</option>
            </select>
            <button
              className="export-button"
              disabled={!take || mode !== 'live' || exporting !== null}
              onClick={() => void exportVideo()}
            >
              <ArrowDownToLine size={15} /> Export video
            </button>
          </div>
        </section>
        <footer className="page-footer">
          <span>
            <Command size={11} /> Made to be played, not just watched.
          </span>
          <span>
            {scene?.source === 'ai'
              ? 'Approximate AI outlines · local background fill'
              : 'Original artwork · prepared regions'}{' '}
            <span className="footer-separator">/</span> VIDEO EXPORT IS SILENT
          </span>
        </footer>
        {(error || notice) && (
          <div className={`toast ${error ? 'error' : ''}`} role={error ? 'alert' : 'status'}>
            <span>{error || notice}</span>
            <button
              aria-label="Dismiss message"
              onClick={() => {
                setError('');
                setNotice('');
              }}
            >
              <X size={15} />
            </button>
          </div>
        )}
        <input
          className="hidden"
          ref={imageInput}
          aria-label="Image file"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            void ingestFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <input
          className="hidden"
          ref={projectInput}
          aria-label="Project file"
          type="file"
          accept=".json"
          onChange={(e) => {
            void loadProject(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {pending && (
          <div className="modal-backdrop">
            <section
              className="modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="prepare-title"
            >
              <div className="modal-header">
                <span className="eyebrow">A NEW INSTRUMENT</span>
                <button
                  className="icon-button"
                  aria-label="Close image preparation"
                  disabled={!!busy}
                  onClick={() => setPending(null)}
                >
                  <X size={18} />
                </button>
              </div>
              <img className="pending-image" src={pending.image} alt="Image to prepare" />
              <h2 id="prepare-title">
                What could this <em>become?</em>
              </h2>
              <p>
                {pendingMode === 'fracture-grid'
                  ? 'Stretch and reassemble your photograph in a moving rectangular grid. Play notes to push the fragments further apart.'
                  : pendingMode === 'line-art'
                    ? 'Turn image brightness into striped 3D columns. Play notes to orbit the sculpture and download the current view as SVG.'
                    : pendingMode === 'pattern'
                      ? 'Split your image into a playable 3D grid. Edit patterns locally and send the scene to Blender.'
                      : (pending.mode ?? scene?.mode) === 'plotter'
                        ? 'Turn this image into a playable pen-plotter drawing locally. Reveal the lines with MIDI, then download PNG, SVG or TXT.'
                        : (pending.mode ?? scene?.mode) === 'geometric'
                          ? 'Generate animated contours, marks, links, print layers and grids locally. Randomize the look and map that action to a MIDI CC.'
                          : (pending.mode ?? scene?.mode) === 'isometric'
                            ? 'Reimagine this image as a detailed isometric SVG. Its assemblies become separate zones you can play and animate.'
                            : 'Your selected model will find objects and patterns, choose their motion, and map your controls. Outlines are approximate and editable.'}
              </p>
              <label className="field-row">
                Artwork mode
                <select
                  aria-label="Artwork mode"
                  disabled={!!busy}
                  value={pending.mode ?? scene?.mode ?? 'living'}
                  onChange={(e) => setPending({ ...pending, mode: e.target.value as VisualMode })}
                >
                  {Object.entries(MODE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="direction-label">
                Give it a direction <span>optional</span>
                <textarea
                  autoFocus
                  value={direction}
                  maxLength={1200}
                  disabled={!!busy}
                  onChange={(e) => setDirection(e.target.value)}
                  placeholder="Gentle wind in the leaves. Make the flower open when I play…"
                />
              </label>
              <p className="privacy-note">
                {preparesLocally
                  ? 'This mode prepares on your device and does not require an AI key.'
                  : 'Preparing sends this image through OpenRouter to the selected model provider. Manual outlines stay on your device.'}
              </p>
              {health && !health.ready && !preparesLocally && (
                <div className="config-note">
                  {health.error ??
                    'OpenRouter is not configured yet. Add your key to visual/.env and restart, or draw outlines manually.'}
                </div>
              )}
              {busy ? (
                <div className="preparing">
                  <LoaderCircle size={17} className="spin" />
                  {busy}
                  <button onClick={cancelPreparation}>Cancel</button>
                </div>
              ) : (
                <div className="modal-actions">
                  <button className="quiet" onClick={manual}>
                    Draw manually
                  </button>
                  <button
                    className="primary"
                    onClick={() => void prepare()}
                    disabled={health?.ready === false && !preparesLocally}
                  >
                    <Sparkles size={15} />{' '}
                    {pendingMode === 'fracture-grid'
                      ? 'Create fracture grid'
                      : pendingMode === 'line-art'
                        ? 'Create 3D line drawing'
                        : pendingMode === 'pattern'
                          ? 'Create pattern grid'
                          : (pending.mode ?? scene?.mode) === 'plotter'
                            ? 'Create plotter drawing'
                            : (pending.mode ?? scene?.mode) === 'geometric'
                              ? 'Create geometric artwork'
                              : (pending.mode ?? scene?.mode) === 'isometric'
                                ? 'Create isometric illustration'
                                : 'Prepare with OpenRouter'}
                  </button>
                </div>
              )}
            </section>
          </div>
        )}
        {settings && (
          <div className="modal-backdrop">
            <section
              className="modal setup-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="setup-title"
            >
              <div className="modal-header">
                <span className="eyebrow">STUDIO SETUP</span>
                <button
                  className="icon-button"
                  aria-label="Close setup"
                  onClick={() => setSettings(false)}
                >
                  <X size={18} />
                </button>
              </div>
              <h2 id="setup-title">
                Connect the <em>possibilities.</em>
              </h2>
              <div className="setup-line">
                <Sparkles size={20} />
                <div>
                  <strong>OpenRouter image preparation</strong>
                  <p>
                    {health?.ready
                      ? `Key loaded · ${health.model}`
                      : (health?.error ??
                        'Not configured. Examples and manual outlines are ready to play.')}
                  </p>
                </div>
                <span className={`mini-dot ${health?.ready ? 'connected' : ''}`} />
              </div>
              <p>
                Add your API key to the server’s <code>.env</code> file. It is never stored in the
                browser or saved project.
              </p>
              <pre>
                OPENROUTER_API_KEY=your-key-here
                <br />
                OPENROUTER_MODEL=openai/gpt-4.1
              </pre>
              <p>
                Restart <code>npm run dev</code> after changing the file. AI prepares outlines and
                mappings once; the browser runs the animation locally.
              </p>
              <div className="setup-line">
                <AudioLines size={20} />
                <div>
                  <strong>Keyboard, mouse & MIDI</strong>
                  <p>
                    Use A–K, click the canvas, or connect a controller. MIDI Learn assigns your
                    knobs to selected regions.
                  </p>
                </div>
              </div>
              <button className="primary" onClick={() => setSettings(false)}>
                Back to the instrument <ArrowUpRight size={15} />
              </button>
            </section>
          </div>
        )}
        {exported && (
          <div className="modal-backdrop">
            <section
              className="modal export-result"
              role="dialog"
              aria-modal="true"
              aria-labelledby="result-title"
            >
              <div className="modal-header">
                <span className="eyebrow">YOUR PERFORMANCE, PRESERVED</span>
                <button
                  className="icon-button"
                  aria-label="Close exported video"
                  onClick={() => setExported(null)}
                >
                  <X size={18} />
                </button>
              </div>
              <h2 id="result-title">
                Ready to <em>take with you.</em>
              </h2>
              <video
                src={exported.url}
                controls
                playsInline
                preload="metadata"
                aria-label="Exported performance preview"
              />
              <p>
                {exported.width} × {exported.height} · {exported.frames} verified frames ·{' '}
                {exported.duration.toFixed(2)}s · {exported.extension.toUpperCase()} · silent
              </p>
              <div className="modal-actions">
                <button className="quiet" onClick={() => setExported(null)}>
                  Back to studio
                </button>
                <button
                  className="primary"
                  onClick={() =>
                    download(exported.blob, `visual-${Date.now()}.${exported.extension}`)
                  }
                >
                  <ArrowDownToLine size={15} /> Download video
                </button>
              </div>
            </section>
          </div>
        )}
        {exporting !== null && (
          <div className="modal-backdrop">
            <section
              className="modal export-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="export-title"
            >
              <span className="eyebrow">FRAME BY FRAME</span>
              <h2 id="export-title">
                Keeping every <em>gesture.</em>
              </h2>
              <p>
                Rendering your recorded performance at {exportSize} ×{' '}
                {(Number(exportSize) * 9) / 16}, 30 fps. You can export even when rendering is
                slower than real time.
              </p>
              <progress value={exporting} max="1" />
              <div className="export-progress">
                <span>{Math.round(exporting * 100)}%</span>
                <button className="quiet" onClick={() => exportRef.current?.abort()}>
                  Cancel export
                </button>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
