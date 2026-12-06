import type { PerformanceTake } from '../shared/schema';
import { replay } from './engine';
import { SceneRenderer } from './renderer';
export async function exportTake(
  take: PerformanceTake,
  options: {
    width: number;
    height: number;
    signal: AbortSignal;
    onProgress: (progress: number) => void;
  },
) {
  const {
    BufferTarget,
    CanvasSource,
    Output,
    Mp4OutputFormat,
    WebMOutputFormat,
    canEncodeVideo,
    QUALITY_HIGH,
    Input,
    BlobSource,
    ALL_FORMATS,
  } = await import('mediabunny');
  const { width, height, signal, onProgress } = options;
  const fps = 30;
  const codec = (await canEncodeVideo('avc', { width, height }))
    ? 'avc'
    : (await canEncodeVideo('vp9', { width, height }))
      ? 'vp9'
      : (await canEncodeVideo('vp8', { width, height }))
        ? 'vp8'
        : null;
  if (!codec)
    throw new Error('This browser has no supported video encoder. Try current Chrome or Edge.');
  const target = new BufferTarget();
  const output = new Output({
    format: codec === 'avc' ? new Mp4OutputFormat() : new WebMOutputFormat(),
    target,
  });
  const element = document.createElement('canvas');
  const preparationShare = take.scene.mode === 'plotter' ? 0.15 : 0;
  const renderer = await SceneRenderer.create(element, take.scene, {
    signal,
    onProgress: (progress) => onProgress(progress * preparationShare),
  });
  const engine = replay(take);
  try {
    renderer.resize(width, height);
    const source = new CanvasSource(element, { codec, bitrate: QUALITY_HIGH });
    output.addVideoTrack(source, { frameRate: fps });
    await output.start();
    const frames = Math.max(1, Math.ceil(take.duration * fps));
    for (let i = 0; i < frames; i++) {
      if (signal.aborted) throw new DOMException('Export cancelled', 'AbortError');
      engine.advanceTo(i / fps);
      renderer.render(engine);
      await source.add(i / fps, 1 / fps);
      if (i % 5 === 0) {
        onProgress(preparationShare + ((i + 1) / frames) * (1 - preparationShare));
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    source.close();
    await output.finalize();
    const extension = codec === 'avc' ? 'mp4' : 'webm';
    onProgress(1);
    const blob = new Blob([target.buffer!], { type: `video/${extension}` });
    const verification = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    try {
      const track = await verification.getPrimaryVideoTrack();
      if (!track) throw new Error('The encoded file contains no video track.');
      const stats = await track.computePacketStats();
      const duration = await track.computeDuration();
      if (
        stats.packetCount !== frames ||
        Math.abs(duration - frames / fps) > 1 / fps ||
        track.displayWidth !== width ||
        track.displayHeight !== height
      ) {
        throw new Error(
          'Video verification failed: frame count, timing, or dimensions do not match.',
        );
      }
      return {
        blob,
        extension,
        frames: stats.packetCount,
        duration,
        width: track.displayWidth,
        height: track.displayHeight,
      };
    } finally {
      verification.dispose();
    }
  } catch (error) {
    await output.cancel().catch(() => {});
    throw error;
  } finally {
    renderer.dispose();
  }
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
