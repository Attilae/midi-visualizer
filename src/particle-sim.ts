import { defaultMode, modeFor } from './zone-modes';
import * as THREE from 'three';
import type { SceneManifest } from '../shared/schema';
import type { Engine } from './engine';
import {
  PARTICLE_BEHAVIORS,
  particleBehaviorFor,
  particleGridSize,
  particleLifespanFor,
  particleReleaseFor,
} from './motion';
import { gridPixels, particleFieldData } from './particle-zones';
import {
  pointFragment,
  pointVertex,
  quadVertex,
  simFragment,
  trailCompositeFragment,
  trailCompositeVertex,
  trailDecayFragment,
  trailSplatFragment,
  trailSplatVertex,
} from './particle-shaders';

const TRAIL_EVERY = 4; // 120 Hz ticks / 4 = a fixed 30 Hz trail clock, live and export alike
const TRAIL_LONG_EDGE = 1024;

type Uniforms = Record<string, THREE.IUniform>;
const zoneArray = (fill = 0) => new Float32Array(7).fill(fill);

/**
 * GPU particle simulation for particles mode. The state at tick k depends only on the
 * scene and the engine's control frames 1..k: it runs exactly one pass per frame, never
 * reads the clock, and restarts from the image whenever the engine epoch changes.
 */
export class ParticleSim {
  readonly cols: number;
  readonly rows: number;
  readonly group = new THREE.Group();
  readonly floatType: THREE.TextureDataType;
  private targets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private trails: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private home: THREE.DataTexture;
  private zone: THREE.DataTexture;
  private gather: THREE.DataTexture;
  private quadScene = new THREE.Scene();
  private quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private simMaterial: THREE.ShaderMaterial;
  private decayMaterial: THREE.ShaderMaterial;
  private splatScene = new THREE.Scene();
  private splat: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private bound: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private free: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private composite: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private epoch = -1;
  private needsTrailClear = true;
  private persistence = 0;

  constructor(
    private renderer: THREE.WebGLRenderer,
    manifest: SceneManifest,
    image: HTMLImageElement,
    imageTexture: THREE.Texture,
  ) {
    const grid = particleGridSize(manifest.width, manifest.height, manifest.particleGrid);
    const field = particleFieldData(manifest, gridPixels(image, grid.cols, grid.rows));
    this.cols = field.cols;
    this.rows = field.rows;
    // Float render targets are standard on WebGL2 desktop Chrome/Edge; half float is a fallback.
    this.floatType = renderer.extensions.has('EXT_color_buffer_float')
      ? THREE.FloatType
      : THREE.HalfFloatType;
    const stateTarget = () =>
      new THREE.WebGLRenderTarget(this.cols, this.rows, {
        count: 2,
        type: this.floatType,
        format: THREE.RGBAFormat,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: false,
        generateMipmaps: false,
      });
    this.targets = [stateTarget(), stateTarget()];
    const aspect = manifest.width / manifest.height;
    const trailW = aspect >= 1 ? TRAIL_LONG_EDGE : Math.round(TRAIL_LONG_EDGE * aspect),
      trailH = aspect >= 1 ? Math.round(TRAIL_LONG_EDGE / aspect) : TRAIL_LONG_EDGE;
    const trailTarget = () =>
      new THREE.WebGLRenderTarget(trailW, trailH, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        generateMipmaps: false,
      });
    this.trails = [trailTarget(), trailTarget()];
    const data = (array: Float32Array) => {
      const t = new THREE.DataTexture(
        array,
        this.cols,
        this.rows,
        THREE.RGBAFormat,
        THREE.FloatType,
      );
      t.minFilter = THREE.NearestFilter;
      t.magFilter = THREE.NearestFilter;
      t.needsUpdate = true;
      return t;
    };
    this.home = data(field.home);
    this.zone = data(field.zone);
    this.gather = data(field.gather);

    this.simMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: quadVertex,
      fragmentShader: simFragment,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms: {
        uState0: { value: null },
        uState1: { value: null },
        uHome: { value: this.home },
        uZone: { value: this.zone },
        uReset: { value: 1 },
        uTime: { value: 0 },
        uAspect: { value: aspect },
        uDrive: { value: zoneArray() },
        uFront: { value: zoneArray() },
        uBehavior: { value: zoneArray() },
        uStrength: { value: zoneArray() },
        uRelease: { value: zoneArray() },
        uLife: { value: zoneArray(2.5) },
        uDamping: { value: zoneArray(0.65) },
        uDepth: { value: zoneArray(0.3) },
        uPivot: { value: Array.from({ length: 7 }, () => new THREE.Vector2(0.5, 0.5)) },
        uFlow: { value: Array.from({ length: 7 }, () => new THREE.Vector2(1, 0)) },
        uPointer: { value: new THREE.Vector4(0.5, 0.5, 0, 0) },
        uPressed: { value: 0 },
        uMacros: { value: new THREE.Vector3() },
        uMean: { value: 0 },
        uImpulse: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, 0, -1)) },
        uGather: { value: this.gather },
        uFlight: { value: Array.from({ length: 12 }, () => new THREE.Vector4(-1, 0, 0, 0)) },
      },
    });
    this.decayMaterial = new THREE.ShaderMaterial({
      vertexShader: quadVertex,
      fragmentShader: trailDecayFragment,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms: {
        uPrevious: { value: null },
        uPersistence: { value: 0.9 },
        uDrift: { value: new THREE.Vector2(0, 0.0009) },
      },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.simMaterial);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    const count = this.cols * this.rows;
    const geometry = new THREE.BufferGeometry();
    const refs = new Float32Array(count * 2);
    for (let y = 0; y < this.rows; y++)
      for (let x = 0; x < this.cols; x++) {
        refs[(y * this.cols + x) * 2] = x;
        refs[(y * this.cols + x) * 2 + 1] = y;
      }
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('ref', new THREE.BufferAttribute(refs, 2));
    const pointUniforms = (): Uniforms => ({
      uState0: { value: null },
      uState1: { value: null },
      uHome: { value: this.home },
      uZone: { value: this.zone },
      uImage: { value: imageTexture },
      uZoneColor: { value: Array.from({ length: 7 }, () => new THREE.Color(1, 1, 1)) },
      uZoneDrive: { value: zoneArray() },
      uLife: this.simMaterial.uniforms.uLife,
      uAspect: { value: aspect },
      uSize: { value: 3 },
      uFreePass: { value: 0 },
    });
    const points = (free: boolean) => {
      const material = new THREE.ShaderMaterial({
        vertexShader: pointVertex,
        fragmentShader: pointFragment,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: free ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: pointUniforms(),
      });
      material.uniforms.uFreePass.value = free ? 1 : 0;
      const p = new THREE.Points(geometry, material);
      p.frustumCulled = false;
      p.renderOrder = free ? 6 : 4;
      return p;
    };
    this.bound = points(false);
    this.free = points(true);
    const splatMaterial = new THREE.ShaderMaterial({
      vertexShader: trailSplatVertex,
      fragmentShader: trailSplatFragment,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.AdditiveBlending,
      uniforms: { ...pointUniforms(), uSize: { value: Math.max(1.5, trailW / 640) } },
    });
    this.splat = new THREE.Points(geometry, splatMaterial);
    this.splat.frustumCulled = false;
    this.splatScene.add(this.splat);
    this.composite = new THREE.Mesh(
      new THREE.PlaneGeometry(aspect * 2, 2),
      new THREE.ShaderMaterial({
        vertexShader: trailCompositeVertex,
        fragmentShader: trailCompositeFragment,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTrail: { value: null } },
      }),
    );
    this.composite.renderOrder = 2;
    this.composite.frustumCulled = false;
    this.group.add(this.composite, this.bound, this.free);
  }

  get count() {
    return this.cols * this.rows;
  }

  /** Pixel pitch of one particle on the canvas, so bound particles tile the image. */
  setPointSize(pixels: number) {
    this.bound.material.uniforms.uSize.value = Math.max(1, pixels);
    this.free.material.uniforms.uSize.value = Math.max(1, pixels);
  }

  /** Runs one GPU step per pending control frame of `engine`, in order. */
  sync(engine: Engine) {
    const scene = engine.scene;
    this.configure(scene);
    if (engine.particleEpoch !== this.epoch || engine.particleDesync) {
      this.epoch = engine.particleEpoch;
      engine.particleDesync = false;
      this.reset();
    }
    const frames = engine.particleFrames;
    if (frames.length) {
      const previousTarget = this.renderer.getRenderTarget(),
        autoClear = this.renderer.autoClear;
      this.renderer.autoClear = false;
      for (const frame of frames) {
        this.step(frame);
        if (this.persistence > 0 && Math.round(frame[0]) % TRAIL_EVERY === 0) this.trailTick();
      }
      this.renderer.autoClear = autoClear;
      this.renderer.setRenderTarget(previousTarget);
      engine.particleFrames = [];
    }
    if (this.needsTrailClear) this.clearTrails();
    const [current] = this.targets;
    for (const material of [this.bound.material, this.free.material, this.splat.material]) {
      material.uniforms.uState0.value = current.textures[0];
      material.uniforms.uState1.value = current.textures[1];
    }
    this.composite.material.uniforms.uTrail.value = this.trails[0].texture;
    this.composite.visible = this.persistence > 0;
    scene.regions.forEach((_, i) => {
      const drive = engine.states[i]?.value ?? 0;
      this.free.material.uniforms.uZoneDrive.value[i] = drive;
      this.splat.material.uniforms.uZoneDrive.value[i] = drive;
    });
  }

  private configure(scene: SceneManifest) {
    const u = this.simMaterial.uniforms;
    const zones = scene.regions.map((r) => ({
      behavior: r.enabled && modeFor(scene, r) === 'particles' ? particleBehaviorFor(r) : 'hold',
      strength: r.strength,
      release: r.enabled && modeFor(scene, r) === 'particles' ? particleReleaseFor(r) : 0,
      life: particleLifespanFor(r),
      damping: r.damping ?? 0.65,
      depth: r.depth,
      pivot: r.pivot,
      flow: r.flowAngle ?? (particleBehaviorFor(r) === 'gravity' ? 90 : 0),
      color: r.color,
    }));
    const background = {
      behavior: defaultMode(scene) === 'particles' ? (scene.particleField ?? 'curl') : 'hold',
      strength: 0.5,
      release: defaultMode(scene) === 'particles' ? 1 : 0,
      life: 2.5,
      damping: 0.65,
      depth: 0.3,
      pivot: [0.5, 0.5] as [number, number],
      flow: -90,
      color: '#ffffff',
    };
    const slots = zones.map((zone, index) => ({ zone, index }));
    slots.push({ zone: background, index: 6 });
    for (const { zone, index } of slots) {
      u.uBehavior.value[index] = PARTICLE_BEHAVIORS.indexOf(zone.behavior);
      u.uStrength.value[index] = zone.strength;
      u.uRelease.value[index] = zone.release;
      u.uLife.value[index] = zone.life;
      u.uDamping.value[index] = zone.damping;
      u.uDepth.value[index] = zone.depth;
      u.uPivot.value[index].set(zone.pivot[0], zone.pivot[1]);
      const a = (zone.flow * Math.PI) / 180;
      u.uFlow.value[index].set(Math.cos(a), Math.sin(a));
      for (const material of [this.free.material, this.splat.material])
        material.uniforms.uZoneColor.value[index].set(zone.color);
    }
    const trails = scene.particleTrails ?? 0.6;
    this.persistence = trails > 0 ? 0.8 + trails * 0.17 : 0;
    this.decayMaterial.uniforms.uPersistence.value = this.persistence;
  }

  private reset() {
    const previousTarget = this.renderer.getRenderTarget();
    this.simMaterial.uniforms.uReset.value = 1;
    this.quad.material = this.simMaterial;
    for (const target of this.targets) {
      this.renderer.setRenderTarget(target);
      this.renderer.render(this.quadScene, this.quadCamera);
    }
    this.simMaterial.uniforms.uReset.value = 0;
    this.renderer.setRenderTarget(previousTarget);
    this.needsTrailClear = true;
  }

  private clearTrails() {
    const previousTarget = this.renderer.getRenderTarget(),
      color = this.renderer.getClearColor(new THREE.Color()),
      alpha = this.renderer.getClearAlpha();
    this.renderer.setClearColor(0x000000, 0);
    for (const target of this.trails) {
      this.renderer.setRenderTarget(target);
      this.renderer.clear(true, false, false);
    }
    this.renderer.setClearColor(color, alpha);
    this.renderer.setRenderTarget(previousTarget);
    this.needsTrailClear = false;
  }

  private step(frame: Float32Array) {
    const u = this.simMaterial.uniforms;
    const [current, next] = this.targets;
    u.uState0.value = current.textures[0];
    u.uState1.value = current.textures[1];
    u.uTime.value = frame[1];
    for (let i = 0; i < 6; i++) {
      u.uDrive.value[i] = frame[2 + i];
      u.uFront.value[i] = frame[8 + i];
    }
    u.uPointer.value.set(frame[14], frame[15], frame[16], frame[17]);
    u.uPressed.value = frame[18];
    u.uMacros.value.set(frame[19], frame[20], frame[21]);
    u.uMean.value = frame[22];
    for (let i = 0; i < 12; i++) {
      const o = 24 + i * 4;
      u.uImpulse.value[i].set(frame[o], frame[o + 1], frame[o + 2], frame[o + 3]);
    }
    for (let i = 0; i < 12; i++) {
      const o = 72 + i * 4;
      u.uFlight.value[i].set(frame[o], frame[o + 1], frame[o + 2], frame[o + 3]);
    }
    this.quad.material = this.simMaterial;
    this.renderer.setRenderTarget(next);
    this.renderer.render(this.quadScene, this.quadCamera);
    this.targets = [next, current];
  }

  private trailTick() {
    if (this.needsTrailClear) this.clearTrails();
    const [current, next] = this.trails;
    this.decayMaterial.uniforms.uPrevious.value = current.texture;
    this.quad.material = this.decayMaterial;
    this.renderer.setRenderTarget(next);
    this.renderer.render(this.quadScene, this.quadCamera);
    this.splat.material.uniforms.uState0.value = this.targets[0].textures[0];
    this.splat.material.uniforms.uState1.value = this.targets[0].textures[1];
    this.renderer.render(this.splatScene, this.quadCamera);
    this.quad.material = this.simMaterial;
    this.trails = [next, current];
  }

  /** Debug and test hook: a position checksum of the current GPU state. */
  checksum() {
    if (this.floatType !== THREE.FloatType) return NaN;
    const buffer = new Float32Array(this.count * 4);
    this.renderer.readRenderTargetPixels(
      this.targets[0],
      0,
      0,
      this.cols,
      this.rows,
      buffer,
      undefined,
      0,
    );
    let sum = 0;
    for (let i = 0; i < buffer.length; i += 4)
      sum += buffer[i] * 1.3 + buffer[i + 1] * 1.7 + buffer[i + 2] * 2.9 + buffer[i + 3];
    return sum;
  }

  /** Debug and test hook: how many particles are free (mode 1) right now. */
  freeCount() {
    if (this.floatType !== THREE.FloatType) return NaN;
    const buffer = new Float32Array(this.count * 4);
    this.renderer.readRenderTargetPixels(
      this.targets[0],
      0,
      0,
      this.cols,
      this.rows,
      buffer,
      undefined,
      0,
    );
    let free = 0;
    for (let i = 3; i < buffer.length; i += 4) if (buffer[i] > 0.5 && buffer[i] < 1.5) free++;
    return free;
  }

  dispose() {
    this.targets.forEach((t) => t.dispose());
    this.trails.forEach((t) => t.dispose());
    this.home.dispose();
    this.zone.dispose();
    this.gather.dispose();
    this.quad.geometry.dispose();
    this.simMaterial.dispose();
    this.decayMaterial.dispose();
    this.bound.geometry.dispose();
    this.bound.material.dispose();
    this.free.material.dispose();
    this.splat.material.dispose();
    this.composite.geometry.dispose();
    this.composite.material.dispose();
  }
}
