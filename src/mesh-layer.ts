import { CanvasForm, Group, Pt } from 'pts';
import * as THREE from 'three';
import type { SceneManifest } from '../shared/schema';
import type { Engine } from './engine';
import {
  buildMeshGeometry,
  MESH_DISPLACEMENT_CAP,
  meshDrives,
  meshOffset,
  shatterAt,
  type MeshGeometry,
} from './mesh-geometry';

/**
 * Mesh mode: a Pts.js Delaunay mosaic drawn on an offscreen 2D canvas and shown as a
 * Three.js texture, so preview and export use the same pixels. Pts never runs its own
 * animation loop here; `draw` is called once per rendered frame with the engine state.
 */
export class MeshLayer {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private form: CanvasForm;
  private texture: THREE.CanvasTexture;
  private geometry: MeshGeometry;
  /** Triangle fill colors sampled from the source image, r,g,b per triangle. */
  private colors: Uint8ClampedArray;
  private offset: [number, number] = [0, 0];
  private moved: Float32Array;

  constructor(manifest: SceneManifest, image: HTMLImageElement) {
    const { width, height } = manifest;
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d')!;
    this.form = new CanvasForm(this.ctx);
    this.geometry = buildMeshGeometry(manifest);
    this.moved = new Float32Array(this.geometry.vertices.length);
    this.colors = sampleColors(image, width, height, this.geometry.centroids);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const aspect = width / height;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(aspect * 2, 2),
      new THREE.MeshBasicMaterial({
        map: this.texture,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    // Above the photo, below isometric assemblies (renderOrder 1+).
    this.mesh.renderOrder = 0.5;
    this.mesh.frustumCulled = false;
  }

  draw(engine: Engine, reducedMotion: boolean) {
    const { width, height } = engine.scene;
    const { vertices, vertexOwners, triangles, triangleOwners, centroids } = this.geometry;
    const drives = meshDrives(engine);
    const background = drives.length - 1;
    for (let v = 0; v < vertexOwners.length; v++) {
      const owner = vertexOwners[v];
      const o = meshOffset(
        vertices[v * 2],
        vertices[v * 2 + 1],
        drives[owner < 0 ? background : owner],
        engine,
        reducedMotion,
        this.offset,
      );
      this.moved[v * 2] = vertices[v * 2] + o[0];
      this.moved[v * 2 + 1] = vertices[v * 2 + 1] + o[1];
    }
    const ctx = this.ctx;
    ctx.clearRect(0, 0, width, height);
    ctx.lineJoin = 'round';
    const depth = engine.macros.depth;
    for (let t = 0; t < triangleOwners.length; t++) {
      const owner = triangleOwners[t];
      const drive = drives[owner < 0 ? background : owner];
      const cx = centroids[t * 2],
        cy = centroids[t * 2 + 1];
      const shard = reducedMotion || drive.strength <= 0 ? 0 : shatterAt(cx, cy, engine);
      // Shards slide away from the centre of the hit and shrink, staying inside the cap.
      const push = shard * MESH_DISPLACEMENT_CAP * 0.8,
        shrink = 1 - shard * 0.35;
      const corners = new Group();
      let sx = 0,
        sy = 0;
      for (let c = 0; c < 3; c++) {
        const v = triangles[t * 3 + c];
        sx += this.moved[v * 2];
        sy += this.moved[v * 2 + 1];
      }
      sx /= 3;
      sy /= 3;
      const nearest = nearestImpulse(engine, cx, cy);
      const away = nearest ? normalize(cx - nearest.x, cy - nearest.y) : [0, 0];
      // The whole facet's travel from rest also respects the displacement cap.
      let mx = sx - cx + away[0] * push,
        my = sy - cy + away[1] * push;
      const travel = Math.hypot(mx, my);
      if (travel > MESH_DISPLACEMENT_CAP) {
        mx *= MESH_DISPLACEMENT_CAP / travel;
        my *= MESH_DISPLACEMENT_CAP / travel;
      }
      for (let c = 0; c < 3; c++) {
        const v = triangles[t * 3 + c];
        const x = cx + mx + (this.moved[v * 2] - sx) * shrink,
          y = cy + my + (this.moved[v * 2 + 1] - sy) * shrink;
        corners.push(new Pt(x * width, y * height));
      }
      const lift = Math.min(1, drive.value * 0.3 + shard * 0.25);
      const r = this.colors[t * 3],
        g = this.colors[t * 3 + 1],
        b = this.colors[t * 3 + 2];
      const fill = `rgba(${Math.round(r + (255 - r) * lift)},${Math.round(g + (255 - g) * lift)},${Math.round(b + (255 - b) * lift)},${(1 - shard * 0.45).toFixed(3)})`;
      const edge = Math.min(0.9, 0.05 + depth * 0.3 + drive.value * 0.45 + shard * 0.3);
      this.form.fill(fill).stroke(`rgba(255,255,255,${edge.toFixed(3)})`, 1).polygon(corners);
    }
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

function sampleColors(image: HTMLImageElement, width: number, height: number, centroids: Float32Array) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  const count = centroids.length / 2;
  const colors = new Uint8ClampedArray(count * 3);
  for (let t = 0; t < count; t++) {
    // Average a small 3x3 neighbourhood so single noisy pixels do not set a facet's colour.
    const px = Math.round(centroids[t * 2] * (width - 1)),
      py = Math.round(centroids[t * 2 + 1] * (height - 1));
    let r = 0,
      g = 0,
      b = 0,
      n = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = Math.min(width - 1, Math.max(0, px + dx)),
          y = Math.min(height - 1, Math.max(0, py + dy));
        const i = (y * width + x) * 4;
        r += data[i];
        g += data[i + 1];
        b += data[i + 2];
        n++;
      }
    colors[t * 3] = r / n;
    colors[t * 3 + 1] = g / n;
    colors[t * 3 + 2] = b / n;
  }
  return colors;
}

function nearestImpulse(engine: Engine, x: number, y: number) {
  let best: Engine['impulses'][number] | null = null,
    bestD = Infinity;
  for (const impulse of engine.impulses) {
    const d = (impulse.x - x) ** 2 + (impulse.y - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = impulse;
    }
  }
  return best;
}

function normalize(x: number, y: number): [number, number] {
  const length = Math.hypot(x, y) || 1;
  return [x / length, y / length];
}
