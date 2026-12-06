import { useStore } from './store';
import { evaluate } from './engine/timeline';
import { renderFrame } from './export/renderer';
let source: Window | null = null;
window.addEventListener('message', async event => {
  if (event.origin !== location.origin || event.source !== window.parent) return;
  if (event.data?.type === 'visual-ping') { window.parent.postMessage({ type: 'patterngen-ready' }, location.origin); return; }
  if (event.data?.type !== 'visual-grid' || !Array.isArray(event.data.titles) || event.data.titles.length > 768) return;
  source = null;
  if (useStore.getState().loadingPatterns) await useStore.getState().init();
  const titles = [];
  for (const t of event.data.titles) {
    if (typeof t.dataUrl !== 'string' || !t.dataUrl.startsWith('data:image/png;base64,')) continue;
    const img = new Image(); img.src = t.dataUrl; await img.decode();
    titles.push({ id: t.id, img, x: t.x, y: t.y, w: t.w, h: t.h });
  }
  useStore.setState({ titles, patterns: [], squares: [], dots: [], seed: event.data.seed, sceneName: 'Visual image grid', elapsedMs: 0, playing: false });
  useStore.getState().generate(event.data.seed);
  useStore.getState().setElapsedMs(useStore.getState().durationMs * 2.5);
  source = window.parent;
  source.postMessage({ type: 'patterngen-loaded', count: titles.length }, location.origin);
});
export async function returnArtwork() {
  if (!source) return;
  const s = useStore.getState(), c = document.createElement('canvas');
  c.width = 1920; c.height = 1080;
  const state = evaluate(s.elapsedMs, s.durationMs, s.titles, s.patterns, s.squares, s.dots, s.easing, s.stagger);
  await renderFrame(c.getContext('2d')!, state, s.titles, s.patterns, s.squares, s.dots, s.patternDefsMap, 1, undefined, '#323232', s.bgImage);
  source.postMessage({ type: 'patterngen-return', image: c.toDataURL('image/png') }, location.origin);
}
