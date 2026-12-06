import * as THREE from 'three';
import type { SceneManifest } from '../shared/schema';
import type { Engine } from './engine';
import { PATTERN_CARD, PATTERN_DEFAULTS, PATTERN_FOV, patternBlock, patternCamera, patternSpace, patternTiles, patternTilt, tilePose, type GridTile } from './pattern-grid';

/** Original geometric motifs; the same atlas is used by Blender. */
export function patternAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = 7 * 128; canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  for (let i = 0; i < 7; i++) {
    ctx.save(); ctx.translate(i * 128, 0);
    ctx.fillStyle = '#e8edda'; ctx.fillRect(0, 0, 128, 128); ctx.fillStyle = '#202724';
    if (i === 0) { ctx.beginPath(); ctx.arc(64, 64, 45, 0, Math.PI * 2); ctx.fill(); }
    if (i === 1) for (let x = 12; x < 120; x += 24) ctx.fillRect(x, 12, 12, 104);
    if (i === 2) { ctx.fillRect(48, 12, 32, 104); ctx.fillRect(12, 48, 104, 32); }
    if (i === 3) for (let y = 24; y < 128; y += 40) for (let x = 24; x < 128; x += 40) { ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill(); }
    if (i === 4) { ctx.beginPath(); ctx.roundRect(12, 40, 104, 48, 24); ctx.fill(); }
    if (i === 5) { ctx.beginPath(); ctx.moveTo(64, 12); ctx.lineTo(116, 68); ctx.lineTo(84, 68); ctx.lineTo(84, 116); ctx.lineTo(44, 116); ctx.lineTo(44, 68); ctx.lineTo(12, 68); ctx.closePath(); ctx.fill(); }
    if (i === 6) ctx.fillRect(20, 20, 88, 88);
    ctx.restore();
  }
  return canvas;
}
/**
 * Pattern cards live in their own lit scene with a perspective camera, drawn after the flat
 * layers. The grid is tilted in the world, motifs are solid blocks at seeded depths, and the
 * camera moves through the space, so depth reads the way it does in a 3D title scene.
 */
export class PatternLayer {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(PATTERN_FOV, 16 / 9, 0.05, 100);
  /** The tilted grid; card poses are local to it. */
  group = new THREE.Group();
  readonly tiles: GridTile[];
  private atlas: THREE.CanvasTexture;
  private motifTextures: THREE.Texture[] = [];
  private halfY = 1;
  private aspect: number;
  private raycaster = new THREE.Raycaster();
  private cards: { group: THREE.Group; motif?: THREE.Object3D }[] = [];
  constructor(scene: SceneManifest, _image: HTMLImageElement, image: THREE.Texture) {
    this.tiles = patternTiles(scene);
    this.atlas = new THREE.CanvasTexture(patternAtlas()); this.atlas.colorSpace = THREE.SRGBColorSpace;
    const tilt = patternTilt(scene), space = patternSpace(scene);
    this.group.rotation.set(tilt[0], tilt[1], tilt[2], 'ZYX');
    this.scene.add(this.group, new THREE.AmbientLight('#ffffff', 0.55));
    const sun = new THREE.DirectionalLight('#ffffff', 1.6);
    sun.position.set(-2, 3, 4);
    this.scene.add(sun);
    const aspect = (this.aspect = scene.width / scene.height), gap = 1 - (scene.pattern?.gap ?? PATTERN_DEFAULTS.gap);
    const w = (this.tiles[0]?.w ?? 1) * aspect * 2 * gap, h = (this.tiles[0]?.h ?? 1) * 2 * gap;
    // Every tile has the same size, so the solid body behind each photograph is shared.
    const body = new THREE.BoxGeometry(w, h, PATTERN_CARD.thickness);
    body.translate(0, 0, -PATTERN_CARD.thickness / 2);
    const bodyMaterial = new THREE.MeshLambertMaterial({ color: '#24282a' });
    const photoMaterial = new THREE.MeshBasicMaterial({ map: image });
    const motifMaterial = new THREE.MeshBasicMaterial({ map: this.atlas });
    // Blocks: a unit cube, back face on z = 0, scaled per tile; the front face shows one motif.
    const cube = new THREE.BoxGeometry(1, 1, 1);
    cube.translate(0, 0, 0.5);
    const blockSide = new THREE.MeshLambertMaterial({ color: '#c9cebb' });
    const blockFaces = Array.from({ length: 7 }, (_, m) => {
      const map = this.atlas.clone();
      map.repeat.set(0.99 / 7, 1); map.offset.set((m + 0.005) / 7, 0); map.needsUpdate = true;
      this.motifTextures.push(map);
      return new THREE.MeshLambertMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.55 });
    });
    for (const tile of this.tiles) {
      const group = new THREE.Group(); group.name = tile.id; group.rotation.order = 'ZYX';
      group.add(new THREE.Mesh(body, bodyMaterial));
      const geometry = new THREE.PlaneGeometry(w, h);
      const uv = geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, tile.x - tile.w / 2 + uv.getX(i) * tile.w, 1 - tile.y - tile.h / 2 + uv.getY(i) * tile.h);
      const photo = new THREE.Mesh(geometry, photoMaterial);
      photo.position.z = 0.001; group.add(photo);
      let motif: THREE.Object3D | undefined;
      if (tile.motif >= 0 && space.blocks) {
        const b = patternBlock(tile, scene.seed), side = Math.min(w, h) * b.size;
        const block = new THREE.Mesh(cube, [blockSide, blockSide, blockSide, blockSide, blockFaces[tile.motif], blockSide]);
        block.scale.set(side, side, b.depth);
        motif = new THREE.Group(); motif.position.z = b.lift; motif.add(block); group.add(motif);
      } else if (tile.motif >= 0) {
        const g = new THREE.PlaneGeometry(w, h);
        const u = g.attributes.uv;
        for (let i = 0; i < u.count; i++) u.setX(i, (tile.motif + 0.005 + u.getX(i) * 0.99) / 7);
        motif = new THREE.Mesh(g, motifMaterial);
        motif.position.z = PATTERN_CARD.motifLift; group.add(motif);
      }
      this.cards.push({ group, motif }); this.group.add(group);
    }
  }
  /** Match the flat camera's framing: `halfY` is its half height, `aspect` the canvas aspect. */
  resize(aspect: number, halfY: number) {
    this.camera.aspect = aspect; this.halfY = halfY; this.camera.updateProjectionMatrix();
  }
  /**
   * Image coordinates under a canvas point (normalized device coordinates), found on the
   * tilted grid plane as the camera last drew it. Null when the ray misses the plane.
   */
  imagePoint(ndcX: number, ndcY: number) {
    this.scene.updateMatrixWorld();
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(this.group.quaternion);
    const hit = this.raycaster.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal, this.group.position), new THREE.Vector3());
    if (!hit) return null;
    const local = this.group.worldToLocal(hit);
    return { x: local.x / (this.aspect * 2) + 0.5, y: 0.5 - local.y / 2 };
  }
  draw(engine: Engine, reduced: boolean) {
    const c = patternCamera(engine, reduced, this.halfY);
    this.camera.position.set(c[0], c[1], c[2]); this.camera.lookAt(c[3], c[4], c[5]);
    this.tiles.forEach((tile, i) => {
      const p = tilePose(tile, engine, reduced), card = this.cards[i];
      card.group.position.set(p[0], p[1], p[2]); card.group.rotation.set(p[3], p[4], p[5]); card.group.scale.setScalar(p[6]);
      card.motif?.scale.set(p[7], p[7], 1);
    });
  }
  dispose() {
    this.scene.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: THREE.Material) => m.dispose());
      }
    });
    this.motifTextures.forEach(t => t.dispose());
    this.atlas.dispose();
  }
}
