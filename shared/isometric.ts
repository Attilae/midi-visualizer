import {
  depthOf,
  extrude,
  fitProjection,
  iso,
  roundedPlan,
  type Plane,
  type Point3,
  type SolidPaths,
} from './vendor/anatomy/iso-kit';
import type { IsometricPart, IsometricPlan } from './isometric-schema';

export function assemblyNote(plan: IsometricPlan, index: number) {
  return 60 + 2 * plan.assemblies.slice(0, index).filter((a) => a.strength > 0).length;
}

export const ISO_WIDTH = 1200;
export const ISO_HEIGHT = 900;
const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!,
  );
function ring(part: IsometricPart): Plane[] {
  const base: Plane[] =
    part.kind === 'box'
      ? roundedPlan(
          {
            x: -part.w / 2,
            y: -part.d / 2,
            w: part.w,
            d: part.d,
            r: Math.min(1.4, part.w / 8, part.d / 8),
          },
          4,
        )
      : Array.from({ length: 40 }, (_, j): Plane => {
          const t = (j * Math.PI * 2) / 40;
          return part.kind === 'leaf'
            ? [(Math.cos(t) * part.w) / 2, (Math.sin(t) * Math.abs(Math.sin(t)) * part.d) / 2]
            : [(Math.cos(t) * part.w) / 2, (Math.sin(t) * part.d) / 2];
        });
  const a = (part.angle * Math.PI) / 180;
  return base.map(([x, y]) => [
    part.x + x * Math.cos(a) - y * Math.sin(a),
    part.y + x * Math.sin(a) + y * Math.cos(a),
  ]);
}
function tint(hex: string, amount: number) {
  return (
    '#' +
    [1, 3, 5]
      .map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16);
        return Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount))
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
}
function paint(s: SolidPaths, color: string, tone: IsometricPart['tone']) {
  const base = tint(color, { hi: 0, mid: -0.15, lo: -0.35, lit: 0.22 }[tone]);
  const path = (d: string, fill: string) => (d ? `<path d="${d}" fill="${fill}"/>` : '');
  return (
    path(s.fill, base) +
    s.shades.map((d, i) => path(d, tint(base, -0.48 + i * 0.09))).join('') +
    path(s.top, tint(base, 0.18)) +
    `<path d="${s.outline}" fill="none" stroke="${tint(base, -0.55)}" stroke-width=".7" stroke-linejoin="round"/>` +
    (s.bevel
      ? `<path d="${s.bevel}" fill="none" stroke="${tint(base, 0.38)}" stroke-width=".65"/>`
      : '')
  );
}
function hull(points: [number, number][]): [number, number][] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (a: number[], b: number[], c: number[]) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const half = (list: [number, number][]) => {
    const out: [number, number][] = [];
    for (const p of list) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    return out;
  };
  return [...half(sorted).slice(0, -1), ...half(sorted.reverse()).slice(0, -1)];
}

/** Trusted geometry only: model output never contains markup, CSS, URLs, or code. */
export function buildIsometric(plan: IsometricPlan, title: string, background: string) {
  const points = plan.assemblies.flatMap((a) =>
    a.parts.flatMap((p) =>
      ring(p).flatMap(([x, y]): Point3[] => [
        [x, y, p.z],
        [x, y, p.z + p.h],
      ]),
    ),
  );
  const projection = fitProjection(points, ISO_WIDTH, ISO_HEIGHT, {
    pad: 100,
    azimuth: plan.azimuth,
    elevation: 30,
  });
  const wrapper = (body: string, label: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ISO_WIDTH}" height="${ISO_HEIGHT}" viewBox="0 0 ${ISO_WIDTH} ${ISO_HEIGHT}" role="img" aria-label="${escape(label)}"><title>${escape(label)}</title>${body}</svg>`;
  const layers = plan.assemblies.map((a, i) => {
    const parts = a.parts
      .map((p) => ({ p, outline: ring(p) }))
      .sort(
        (a, b) =>
          depthOf([a.p.x, a.p.y, a.p.z + a.p.h / 2], projection) -
          depthOf([b.p.x, b.p.y, b.p.z + b.p.h / 2], projection),
      );
    const body = parts
      .map(({ p, outline }) =>
        paint(
          extrude(outline, p.z, p.h, projection, { bevel: Math.min(0.65, p.h / 3) }),
          a.color,
          p.tone,
        ),
      )
      .join('');
    const projected = a.parts.flatMap((p) =>
      ring(p).flatMap(([x, y]) => [
        iso([x, y, p.z], projection),
        iso([x, y, p.z + p.h], projection),
      ]),
    );
    const polygon = hull(projected).map(([x, y]): [number, number] => [
      Math.max(0, Math.min(1, x / ISO_WIDTH)),
      Math.max(0, Math.min(1, y / ISO_HEIGHT)),
    ]);
    const pivot = iso([a.parts[0].x, a.parts[0].y, a.parts[0].z], projection);
    const depth =
      a.parts.reduce((sum, p) => sum + depthOf([p.x, p.y, p.z + p.h / 2], projection), 0) /
      a.parts.length;
    return {
      id: `region-${i}`,
      body: `<g id="region-${i}" data-zone="${i}">${body}</g>`,
      svg: wrapper(body, a.label),
      polygon,
      pivot: [pivot[0] / ISO_WIDTH, pivot[1] / ISO_HEIGHT] as [number, number],
      depth,
    };
  });
  const sorted = [...layers].sort((a, b) => a.depth - b.depth);
  const ground = `<rect width="${ISO_WIDTH}" height="${ISO_HEIGHT}" fill="${background}"/>`;
  return {
    svg: wrapper(ground + sorted.map((l) => l.body).join(''), title),
    layers,
    order: sorted.map((l) => l.id),
  };
}
