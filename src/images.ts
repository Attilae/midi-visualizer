import type { SceneManifest } from '../shared/schema';
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export async function loadImage(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}
export function canvas(width: number, height: number) {
  const result = document.createElement('canvas');
  result.width = width;
  result.height = height;
  return result;
}
export async function normalizeImage(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw new Error('Choose a PNG, JPEG, or WebP image.');
  if (file.size > MAX_IMAGE_BYTES) throw new Error('Images must be smaller than 15 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    if (Math.max(bitmap.width, bitmap.height) > 4096)
      throw new Error('Choose an image no larger than 4096 pixels on either edge.');
    const scale = Math.min(1, 1536 / Math.max(bitmap.width, bitmap.height));
    const target = canvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    target.getContext('2d')!.drawImage(bitmap, 0, 0, target.width, target.height);
    return { image: target.toDataURL('image/png'), width: target.width, height: target.height };
  } finally {
    bitmap.close();
  }
}
export function polygonPath(
  ctx: CanvasRenderingContext2D,
  points: number[][],
  w: number,
  h: number,
) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h)));
  ctx.closePath();
}
export async function buildAssets(scene: SceneManifest) {
  const image = await loadImage(scene.image);
  const { width: w, height: h } = scene;
  if (image.naturalWidth !== w || image.naturalHeight !== h)
    throw new Error('Image dimensions do not match this project.');
  const layers = scene.regions.map((region) => {
    const layer = canvas(w, h),
      ctx = layer.getContext('2d')!;
    polygonPath(ctx, region.polygon, w, h);
    ctx.clip();
    ctx.drawImage(image, 0, 0, w, h);
    return layer;
  });
  // A bounded local background approximation, not generative inpainting.
  // Multi-source flood fill propagates nearby background into removed regions.
  const scale = Math.min(1, 512 / Math.max(w, h));
  const small = canvas(Math.round(w * scale), Math.round(h * scale));
  const ctx = small.getContext('2d', { willReadFrequently: true })!;
  const sw = small.width,
    sh = small.height,
    size = sw * sh;
  ctx.drawImage(image, 0, 0, sw, sh);
  const pixels = ctx.getImageData(0, 0, sw, sh);
  const mask = canvas(sw, sh),
    m = mask.getContext('2d')!;
  m.fillStyle = 'white';
  m.strokeStyle = 'white';
  m.lineWidth = 4;
  scene.regions.forEach((r) => {
    polygonPath(m, r.polygon, sw, sh);
    m.fill();
    m.stroke();
  });
  const md = m.getImageData(0, 0, sw, sh).data;
  const visited = new Uint8Array(size),
    queue = new Int32Array(size);
  let head = 0,
    tail = 0;
  for (let p = 0; p < size; p++)
    if (md[p * 4 + 3] < 10) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  if (tail === 0) {
    ctx.fillStyle = scene.background;
    ctx.fillRect(0, 0, sw, sh);
  } else {
    while (head < tail) {
      const p = queue[head++],
        x = p % sw;
      const neighbors = [x > 0 ? p - 1 : -1, x < sw - 1 ? p + 1 : -1, p - sw, p + sw];
      for (const n of neighbors)
        if (n >= 0 && n < size && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
          for (let c = 0; c < 4; c++) pixels.data[n * 4 + c] = pixels.data[p * 4 + c];
        }
    }
    ctx.putImageData(pixels, 0, 0);
  }
  const background = canvas(w, h),
    bg = background.getContext('2d')!;
  bg.drawImage(image, 0, 0, w, h);
  bg.save();
  // Composite the filled image through the expanded region mask, keeping all
  // unmasked original pixels sharp.
  const repair = canvas(w, h),
    rc = repair.getContext('2d')!;
  rc.filter = 'blur(3px)';
  rc.drawImage(small, 0, 0, w, h);
  rc.filter = 'none';
  rc.globalCompositeOperation = 'destination-in';
  rc.drawImage(mask, 0, 0, w, h);
  bg.drawImage(repair, 0, 0);
  bg.restore();
  return { background, layers };
}
