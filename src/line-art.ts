import { PerspectiveCamera, Plane, Vector3 } from 'three';

type Segment3 = [Vector3, Vector3];
export type Stroke = [number, number, number, number];
export type Column = { corners: Vector3[]; lines: Segment3[] };
type Shadow = { planes: Plane[]; bounds: [number, number, number, number] };

const faces = [
  [0, 1, 2, 3],
  [4, 7, 6, 5],
  [0, 4, 5, 1],
  [1, 5, 6, 2],
  [2, 6, 7, 3],
  [3, 7, 4, 0],
];

export function column(x: number, z: number, halfWidth: number, height: number): Column {
  const base = [
    [x - halfWidth, z - halfWidth],
    [x + halfWidth, z - halfWidth],
    [x + halfWidth, z + halfWidth],
    [x - halfWidth, z + halfWidth],
  ];
  const corners = [0, height].flatMap((y) => base.map(([x, z]) => new Vector3(x, y, z)));
  const lines: Segment3[] = [];
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    lines.push(
      [corners[i], corners[next]],
      [corners[i + 4], corners[next + 4]],
      [corners[i], corners[i + 4]],
    );
    for (let stripe = 1; stripe <= 3; stripe++) {
      const t = stripe / 4;
      lines.push([
        corners[i].clone().lerp(corners[next], t),
        corners[i + 4].clone().lerp(corners[next + 4], t),
      ]);
    }
  }
  return { corners, lines };
}

function shadowsFor(column: Column, camera: PerspectiveCamera): Shadow[] {
  const result: Shadow[] = [];
  const middle = column.corners[0].clone().lerp(column.corners[6], 0.5);
  for (const face of faces) {
    const points = face.map((i) => column.corners[i]);
    const front = new Plane().setFromCoplanarPoints(points[0], points[1], points[2]);
    if (front.distanceToPoint(middle) < 0) front.negate();
    if (front.distanceToPoint(camera.position) >= 0) continue;
    // Only points strictly behind the face are hidden. Surface strokes stay visible.
    front.constant -= 1e-6;
    const center = points[0].clone().lerp(points[2], 0.5);
    const sides = points.map((point, i) => {
      const plane = new Plane().setFromCoplanarPoints(
        camera.position,
        point,
        points[(i + 1) % points.length],
      );
      return plane.distanceToPoint(center) < 0 ? plane.negate() : plane;
    });
    const projected = points.map((p) => p.clone().project(camera));
    const xs = projected.map((p) => p.x);
    const ys = projected.map((p) => p.y);
    result.push({
      planes: [front, ...sides],
      bounds: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    });
  }
  return result;
}

function hiddenInterval(shadow: Shadow, a: Vector3, b: Vector3): [number, number] | null {
  let start = 0;
  let end = 1;
  for (const plane of shadow.planes) {
    const from = plane.distanceToPoint(a);
    const to = plane.distanceToPoint(b);
    if (from < 0 && to < 0) return null;
    if (from < 0) start = Math.max(start, from / (from - to));
    if (to < 0) end = Math.min(end, from / (from - to));
    if (start >= end) return null;
  }
  return [start, end];
}

export function projectLineArt(
  columns: Column[],
  camera: PerspectiveCamera,
  width: number,
  height: number,
): Stroke[] {
  const shadows = columns.flatMap((box) => shadowsFor(box, camera));
  const strokes: Stroke[] = [];
  const point = new Vector3();
  for (const box of columns) {
    for (const [a, b] of box.lines) {
      const pa = a.clone().project(camera);
      const pb = b.clone().project(camera);
      const left = Math.min(pa.x, pb.x);
      const right = Math.max(pa.x, pb.x);
      const bottom = Math.min(pa.y, pb.y);
      const top = Math.max(pa.y, pb.y);
      const hidden: [number, number][] = [];
      for (const shadow of shadows) {
        const [x0, y0, x1, y1] = shadow.bounds;
        if (left > x1 || right < x0 || bottom > y1 || top < y0) continue;
        const interval = hiddenInterval(shadow, a, b);
        if (interval) hidden.push(interval);
      }
      hidden.sort((a, b) => a[0] - b[0]);
      const emit = (start: number, end: number) => {
        if (end - start < 1e-6) return;
        point.copy(a).lerp(b, start).project(camera);
        const x = (point.x + 1) * width * 0.5;
        const y = (1 - point.y) * height * 0.5;
        point.copy(a).lerp(b, end).project(camera);
        const x2 = (point.x + 1) * width * 0.5;
        const y2 = (1 - point.y) * height * 0.5;
        if (Math.hypot(x2 - x, y2 - y) > 0.05) strokes.push([x, y, x2, y2]);
      };
      let start = 0;
      for (const [from, to] of hidden) {
        emit(start, from);
        start = Math.max(start, to);
      }
      emit(start, 1);
    }
  }
  return strokes;
}
