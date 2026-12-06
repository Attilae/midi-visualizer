import { buildIsometric } from '../shared/isometric';
import { hasMode, modeFor, modeAtOwner, ownerAt, zoneOrder } from './zone-modes';
import * as THREE from 'three';
import type { SceneManifest } from '../shared/schema';
import { loadImage } from './images';
import { Engine } from './engine';
import { boundsOf, materialFor, MATERIALS, particleLayout } from './motion';
import { grainMaterial, modeTexture, photoMaterial, regionTextures } from './photo-material';
import { ParticleSim } from './particle-sim';
import { PatternLayer } from './pattern-layer';
import { MeshLayer } from './mesh-layer';
import { GeometricLayer } from './geometric-layer';
import { PlotterLayer } from './plotter-layer';
import { FractureGrid } from './fracture-grid';
import { LineArtLayer } from './line-art-layer';

export class SceneRenderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera(-2, 2, 1, -1, 0.1, 100);
  group = new THREE.Group();
  manifest: SceneManifest;
  photo: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  grains: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  trails: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
  points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  image: THREE.Texture;
  masks: THREE.Texture[];
  modes: THREE.Texture;
  private matterAlpha: Float32Array;
  private isometricLayers: { index: number; group: THREE.Group; texture: THREE.Texture }[] = [];
  /** GPU point cloud for particles mode; null in the other modes. */
  particles: ParticleSim | null = null;
  /** Pts.js Delaunay mosaic for mesh mode; null when no zone uses it. */
  meshLayer: MeshLayer | null = null;
  patternLayer: PatternLayer | null = null;
  geometricLayer: GeometricLayer | null = null;
  plotterLayer: PlotterLayer | null = null;
  fractureGrid: FractureGrid | null = null;
  lineArtLayer: LineArtLayer | null = null;
  ready = true;
  reducedMotion = false;
  width = 1280;
  height = 720;
  private constructor(
    element: HTMLCanvasElement,
    manifest: SceneManifest,
    image: HTMLImageElement,
    assemblyImages: HTMLImageElement[] = [],
  ) {
    this.manifest = manifest;
    this.renderer = new THREE.WebGLRenderer({
      canvas: element,
      antialias: true,
      preserveDrawingBuffer: true,
      alpha: false,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera.position.z = 10;
    this.scene.add(this.group);
    this.image = new THREE.Texture(image);
    this.image.colorSpace = THREE.SRGBColorSpace;
    this.image.needsUpdate = true;
    this.masks = regionTextures(manifest);
    this.modes = modeTexture(manifest);
    const aspect = manifest.width / manifest.height;
    this.photo = new THREE.Mesh(
      new THREE.PlaneGeometry(aspect * 2, 2),
      photoMaterial(this.image, this.masks, this.modes),
    );
    this.group.add(this.photo);
    if (manifest.isometric) {
      const built = buildIsometric(manifest.isometric, manifest.title, manifest.background);
      built.layers.forEach((layer, index) => {
        const texture = new THREE.Texture(assemblyImages[index]);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        const mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(aspect * 2, 2),
          new THREE.MeshBasicMaterial({
            map: texture,
            transparent: true,
            depthTest: false,
            depthWrite: false,
          }),
        );
        const pivot = manifest.regions[index].pivot;
        const group = new THREE.Group();
        group.name = `assembly:${layer.id}`;
        group.position.set((pivot[0] - 0.5) * aspect * 2, (0.5 - pivot[1]) * 2, 0);
        mesh.position.copy(group.position).multiplyScalar(-1);
        mesh.renderOrder = 1 + built.order.indexOf(layer.id);
        group.add(mesh);
        this.group.add(group);
        this.isometricLayers.push({ index, group, texture });
      });
    }

    const rest = particleLayout(manifest.width, manifest.height, manifest.seed),
      count = rest.length / 3;
    const sourceUV = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      sourceUV[i * 2] = rest[i * 3];
      sourceUV[i * 2 + 1] = 1 - rest[i * 3 + 1];
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(rest.slice(), 3));
    geometry.setAttribute('sourceUv', new THREE.BufferAttribute(sourceUV, 2));
    const order = zoneOrder(manifest);
    this.matterAlpha = Float32Array.from({ length: count }, (_, i) =>
      modeAtOwner(manifest, ownerAt(order, rest[i * 3], rest[i * 3 + 1])) === 'matter' ? 1 : 0,
    );
    geometry.setAttribute('alpha', new THREE.BufferAttribute(this.matterAlpha, 1));
    this.grains = new THREE.Points(geometry, grainMaterial(this.image, aspect));
    this.grains.frustumCulled = false;
    this.group.add(this.grains);
    const trailGeometry = new THREE.BufferGeometry(),
      trailUV = new Float32Array(count * 4),
      alpha = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      trailUV.set(sourceUV.subarray(i * 2, i * 2 + 2), i * 4);
      trailUV.set(sourceUV.subarray(i * 2, i * 2 + 2), i * 4 + 2);
      alpha[i * 2] = this.matterAlpha[i];
      alpha[i * 2 + 1] = this.matterAlpha[i] * 0.04;
    }
    trailGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(count * 6), 3),
    );
    trailGeometry.setAttribute('sourceUv', new THREE.BufferAttribute(trailUV, 2));
    trailGeometry.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
    this.trails = new THREE.LineSegments(trailGeometry, grainMaterial(this.image, aspect, true));
    this.trails.frustumCulled = false;
    this.group.add(this.trails);
    const dust = new THREE.BufferGeometry();
    dust.setAttribute('position', new THREE.BufferAttribute(new Float32Array(350 * 3), 3));
    dust.setAttribute('sourceUv', new THREE.BufferAttribute(new Float32Array(350 * 2), 2));
    dust.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(350), 1));
    dust.setDrawRange(0, 0);
    this.points = new THREE.Points(dust, grainMaterial(this.image, aspect));
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    this.group.add(this.points);
    if (manifest.mode !== 'geometric' && hasMode(manifest, 'particles')) {
      this.particles = new ParticleSim(this.renderer, manifest, image, this.image);
      this.group.add(this.particles.group);
    }
    if (manifest.mode !== 'geometric' && hasMode(manifest, 'pattern')) {
      // Drawn in a second, perspective pass; see render().
      this.patternLayer = new PatternLayer(manifest, image, this.image);
    }
    if (manifest.mode !== 'geometric' && hasMode(manifest, 'mesh')) {
      this.meshLayer = new MeshLayer(manifest, image);
      this.group.add(this.meshLayer.mesh);
    }
    if (manifest.mode === 'fracture-grid') {
      this.fractureGrid = new FractureGrid(this.image, aspect, manifest.seed);
      this.group.add(this.fractureGrid.mesh);
    }
    if (manifest.mode === 'geometric') {
      this.geometricLayer = new GeometricLayer(manifest, image);
      this.group.add(this.geometricLayer.mesh);
    }
  }
  static async create(
    element: HTMLCanvasElement,
    manifest: SceneManifest,
    options: { signal?: AbortSignal; onProgress?: (progress: number) => void } = {},
  ) {
    const image = await loadImage(manifest.image);
    if (image.naturalWidth !== manifest.width || image.naturalHeight !== manifest.height)
      throw new Error('Image dimensions do not match this project.');
    const layers = manifest.isometric
      ? buildIsometric(manifest.isometric, manifest.title, manifest.background).layers
      : [];
    const assemblyImages = await Promise.all(
      layers.map(async (layer) => {
        const url = URL.createObjectURL(new Blob([layer.svg], { type: 'image/svg+xml' }));
        try {
          return await loadImage(url);
        } finally {
          URL.revokeObjectURL(url);
        }
      }),
    );
    const instance = new SceneRenderer(element, manifest, image, assemblyImages);
    try {
      if (manifest.mode === 'line-art') {
        instance.lineArtLayer = new LineArtLayer(manifest, image);
        instance.group.add(instance.lineArtLayer.mesh);
      }
      if (manifest.mode === 'plotter') {
        instance.plotterLayer = await PlotterLayer.create(
          manifest,
          image,
          options.signal,
          options.onProgress,
        );
        instance.group.add(instance.plotterLayer.mesh);
      }
      return instance;
    } catch (error) {
      instance.dispose();
      throw error;
    }
  }
  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    const a = this.plotterLayer?.aspect ?? this.manifest.width / this.manifest.height,
      o = width / height,
      halfY = Math.max(1, a / o);
    this.camera.left = -halfY * o;
    this.camera.right = halfY * o;
    this.camera.top = halfY;
    this.camera.bottom = -halfY;
    this.camera.updateProjectionMatrix();
    this.patternLayer?.resize(o, halfY);
    const rows = Math.sqrt(9000 / a);
    this.grains.material.uniforms.uSize.value = Math.max(1.8, (height / (halfY * rows)) * 1.24);
    this.points.material.uniforms.uSize.value = Math.max(2, height / 280);
    this.particles?.setPointSize(height / (halfY * this.particles.rows));
  }
  imagePoint(clientX: number, clientY: number, rect: DOMRect) {
    if (this.patternLayer) {
      // The pattern grid is tilted and seen by a moving camera: pick the point on the grid itself.
      const hit = this.patternLayer.imagePoint(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((clientY - rect.top) / rect.height) * 2,
      );
      if (hit) return { x: Math.max(0, Math.min(1, hit.x)), y: Math.max(0, Math.min(1, hit.y)) };
    }
    const a = this.manifest.width / this.manifest.height,
      scale = Math.min(rect.width / (a * 2), rect.height / 2),
      w = a * 2 * scale,
      h = 2 * scale;
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left - (rect.width - w) / 2) / w)),
      y: Math.max(0, Math.min(1, (clientY - rect.top - (rect.height - h) / 2) / h)),
    };
  }
  render(engine: Engine, original = false) {
    const geometric = !!this.geometricLayer && !original;
    const plotter = !!this.plotterLayer && !original;
    const particles = this.particles;
    const cloud = !!particles && !original && !geometric && !plotter;
    const matter = hasMode(engine.scene, 'matter') && !original && !geometric && !plotter,
      living =
        hasMode(engine.scene, 'living') ||
        hasMode(engine.scene, 'isometric') ||
        hasMode(engine.scene, 'mesh') ||
        original,
      u = this.photo.material.uniforms;
    // The simulation advances even while comparing to the original, so it never skips ticks.
    if (particles) this.particles!.sync(engine);
    if (this.particles) this.particles.group.visible = cloud;
    this.photo.visible = living || (original && (!!this.geometricLayer || !!this.plotterLayer));
    if (this.fractureGrid) {
      this.fractureGrid.mesh.visible = !original;
      if (!original) this.fractureGrid.draw(engine, this.reducedMotion);
    }
    if (this.lineArtLayer) {
      this.lineArtLayer.mesh.visible = !original;
      if (!original) this.lineArtLayer.draw(engine, this.reducedMotion);
    }
    if (this.plotterLayer) {
      this.plotterLayer.mesh.visible = !original;
      if (!original) this.plotterLayer.draw(engine, this.reducedMotion);
    }
    if (this.geometricLayer) {
      this.geometricLayer.mesh.visible = !original;
      if (!original) this.geometricLayer.draw(engine, this.reducedMotion);
    }
    if (this.meshLayer) {
      this.meshLayer.mesh.visible = !original;
      if (!original) this.meshLayer.draw(engine, this.reducedMotion);
    }
    if (this.patternLayer) {
      this.patternLayer.group.visible = !original;
      if (!original) this.patternLayer.draw(engine, this.reducedMotion);
    }
    for (const { index, group } of this.isometricLayers) {
      const region = engine.scene.regions[index];
      const state = engine.states[index];
      group.visible = !original && modeFor(engine.scene, region) === 'isometric';
      const aspect = engine.scene.width / engine.scene.height;
      const strength =
        region.enabled && materialFor(region) !== 'rigid'
          ? region.strength * engine.macros.energy
          : 0;
      const activity =
        strength *
        (state.value +
          (this.reducedMotion
            ? 0
            : engine.macros.motion * 0.12 * Math.sin(state.phase * 2 + index)));
      group.position.set(
        (region.pivot[0] - 0.5) * aspect * 2 + (this.reducedMotion ? 0 : state.x * strength),
        (0.5 - region.pivot[1]) * 2 - (this.reducedMotion ? 0 : state.y * strength),
        0,
      );
      group.rotation.z = ['rotate', 'bend'].includes(region.behavior) ? activity * 0.12 : 0;
      group.scale.setScalar(
        region.behavior === 'pulse' || region.behavior === 'ripple' ? 1 + activity * 0.055 : 1,
      );
      if (region.behavior === 'float') group.position.y += activity * 0.045;
    }
    this.grains.visible = matter;
    this.trails.visible = matter && engine.scene.matterStyle === 'trails';
    this.renderer.setClearColor(matter ? '#0b100d' : cloud ? '#05070a' : engine.scene.background);
    this.group.rotation.set(0, 0, 0);
    this.group.scale.setScalar(1);
    this.group.position.set(0, 0, 0);
    if (cloud && !living && !matter) {
      const depth = 0.3 + engine.macros.depth;
      this.group.rotation.y = (engine.pointer.x - 0.5) * 0.22 * depth;
      this.group.rotation.x = (engine.pointer.y - 0.5) * 0.14 * depth;
    }
    if (living) {
      u.uOriginal.value = original;
      u.uTime.value = engine.time;
      u.uWind.value = engine.macros.motion;
      engine.scene.regions.forEach((r, i) => {
        const state = engine.states[i],
          b = boundsOf(r.polygon);
        u.uKind.value[i] =
          modeFor(engine.scene, r) === 'living' ? MATERIALS.indexOf(materialFor(r)) : -1;
        u.uStrength.value[i] = r.enabled ? r.strength * engine.macros.energy : 0;
        u.uDrive.value[i] = state.value;
        u.uPhase.value[i] = state.phase;
        u.uPivot.value[i].set(...r.pivot);
        u.uSpring.value[i].set(state.x, state.y);
        const a = ((r.flowAngle ?? 0) * Math.PI) / 180;
        u.uFlow.value[i].set(Math.cos(a), Math.sin(a));
        u.uExtent.value[i].set(b.maxX - b.minX, b.maxY - b.minY);
      });
      for (let i = 0; i < 12; i++) {
        const impulse = engine.impulses[i];
        u.uAge.value[i] = impulse ? engine.time - impulse.started : -1;
        u.uImpulse.value[i].set(
          impulse?.x ?? 0,
          impulse?.y ?? 0,
          (impulse?.amplitude ?? 0) * engine.macros.energy,
          0,
        );
      }
      if (!original && !matter && !cloud) {
        const depth = engine.macros.depth;
        this.group.scale.setScalar(1 + depth * 0.018);
        this.group.position.x = (engine.pointer.x - 0.5) * depth * 0.025;
        this.group.position.y = (0.5 - engine.pointer.y) * depth * 0.018;
      }
    }
    if (matter) {
      const position = this.grains.geometry.getAttribute('position') as THREE.BufferAttribute;
      if (position.array !== engine.matterPositions)
        this.grains.geometry.setAttribute(
          'position',
          new THREE.BufferAttribute(engine.matterPositions, 3),
        );
      (this.grains.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      if (!living && !cloud) {
        this.group.rotation.y = (engine.pointer.x - 0.5) * 0.12;
        this.group.rotation.x = (engine.pointer.y - 0.5) * 0.08;
      }
      if (this.trails.visible) {
        const p = this.trails.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < engine.matterOwners.length; i++) {
          const j = i * 3;
          p.setXYZ(
            i * 2,
            engine.matterPositions[j],
            engine.matterPositions[j + 1],
            engine.matterPositions[j + 2],
          );
          p.setXYZ(
            i * 2 + 1,
            engine.matterPositions[j] - engine.matterVelocities[j] * 0.12,
            engine.matterPositions[j + 1] - engine.matterVelocities[j + 1] * 0.12,
            engine.matterPositions[j + 2] - engine.matterVelocities[j + 2] * 0.12,
          );
        }
        p.needsUpdate = true;
      }
    }
    const pos = this.points.geometry.getAttribute('position') as THREE.BufferAttribute,
      uv = this.points.geometry.getAttribute('sourceUv') as THREE.BufferAttribute,
      alpha = this.points.geometry.getAttribute('alpha') as THREE.BufferAttribute;
    engine.particles.forEach((p, i) => {
      pos.setXYZ(i, p.x, p.y, 0.08);
      uv.setXY(i, p.ox, 1 - p.oy);
      alpha.setX(i, p.life / p.maxLife);
    });
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    alpha.needsUpdate = true;
    this.points.geometry.setDrawRange(
      0,
      original || cloud || this.lineArtLayer || this.fractureGrid ? 0 : engine.particles.length,
    );
    this.renderer.render(this.scene, this.camera);
    if (this.patternLayer?.group.visible) {
      // Pattern cards use a perspective camera so Z travel reads as depth; keep the flat pass's colour.
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.patternLayer.scene, this.patternLayer.camera);
      this.renderer.autoClear = true;
    }
  }
  dispose() {
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments) {
        o.geometry.dispose();
        const materials = Array.isArray(o.material) ? o.material : [o.material];
        materials.forEach((m: THREE.Material) => m.dispose());
      }
    });
    this.particles?.dispose();
    this.meshLayer?.dispose();
    this.patternLayer?.dispose();
    this.geometricLayer?.dispose();
    this.plotterLayer?.dispose();
    this.lineArtLayer?.dispose();
    this.fractureGrid?.dispose();
    this.isometricLayers.forEach(({ texture }) => texture.dispose());
    this.image.dispose();
    this.modes.dispose();
    this.masks.forEach((m) => m.dispose());
    this.renderer.dispose();
  }
}
