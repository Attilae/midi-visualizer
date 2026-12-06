import type { PintrLine, PintrPoint } from './vendor/pintr-core';

export function plotterPaths(lines: PintrLine[]): PintrPoint[][] {
  const paths: PintrPoint[][] = [];
  let path: PintrPoint[] | null = null;
  let previous: PintrPoint | null = null;
  for (const [from, to] of lines) {
    if (!previous || previous[0] !== from[0] || previous[1] !== from[1]) {
      path = [from];
      paths.push(path);
    }
    path!.push(to);
    previous = to;
  }
  return paths;
}

function smoothness(amount: number) {
  const t = amount / 100;
  return t <= 0.5 ? t * 0.2 : 0.1 + (t - 0.5) * 1.8;
}
function controlPoints(points: PintrPoint[], index: number, amount: number) {
  const previous = points[Math.max(0, index - 1)];
  const start = points[index];
  const end = points[index + 1];
  const next = points[Math.min(points.length - 1, index + 2)];
  const s = smoothness(amount);
  return [
    start[0] + (end[0] - previous[0]) * s,
    start[1] + (end[1] - previous[1]) * s,
    end[0] - (next[0] - start[0]) * s,
    end[1] - (next[1] - start[1]) * s,
  ] as const;
}

export function drawPlotterLines(
  ctx: CanvasRenderingContext2D,
  lines: PintrLine[],
  options: {
    singleLine: boolean;
    smoothing: number;
    strokeWidth: number;
    count?: number;
    color?: string;
  },
) {
  const count = Math.min(lines.length, options.count ?? lines.length);
  if (!count) return;
  ctx.beginPath();
  if (options.singleLine) {
    const points = [lines[0][0], ...lines.slice(0, count).map((line) => line[1])];
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 0; i < points.length - 1; i++) {
      const end = points[i + 1];
      if (options.smoothing) {
        const [x1, y1, x2, y2] = controlPoints(points, i, options.smoothing);
        ctx.bezierCurveTo(x1, y1, x2, y2, end[0], end[1]);
      } else ctx.lineTo(end[0], end[1]);
    }
  } else {
    for (let i = 0; i < count; i++) {
      const [from, to] = lines[i];
      ctx.moveTo(from[0], from[1]);
      ctx.lineTo(to[0], to[1]);
    }
  }
  ctx.lineWidth = options.strokeWidth;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = options.color ?? '#111111';
  ctx.stroke();
}

export function plotterTxt(lines: PintrLine[]) {
  const paths = plotterPaths(lines);
  return (
    paths.map((path) => path.map(([x, y]) => `${x},${y}`).join('\n')).join('\n\n') +
    (paths.length ? '\n' : '')
  );
}

export function plotterSvg(
  lines: PintrLine[],
  options: {
    width: number;
    height: number;
    singleLine: boolean;
    smoothing: number;
    strokeWidth: number;
    transparent: boolean;
  },
) {
  const paths = plotterPaths(lines);
  const commands = paths
    .map((points) => {
      let d = `M ${points[0][0]},${points[0][1]}`;
      for (let i = 0; i < points.length - 1; i++) {
        const end = points[i + 1];
        if (options.singleLine && options.smoothing) {
          const [x1, y1, x2, y2] = controlPoints(points, i, options.smoothing);
          d += ` C ${x1},${y1} ${x2},${y2} ${end[0]},${end[1]}`;
        } else d += ` L ${end[0]},${end[1]}`;
      }
      return `<path d="${d}"/>`;
    })
    .join('');
  const paper = options.transparent
    ? ''
    : `<rect width="${options.width}" height="${options.height}" fill="white"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${options.width} ${options.height}" width="${options.width}" height="${options.height}">${paper}<g fill="none" stroke="#111" stroke-width="${options.strokeWidth}" stroke-linejoin="round">${commands}</g></svg>`;
}
