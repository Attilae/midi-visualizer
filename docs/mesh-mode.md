# Mesh mode

**Triangle mesh** turns a zone, or the whole image, into a low-poly Delaunay mosaic. Each facet takes its colour from the photo.
- Notes push the vertices outward from the hit, shatter the nearest facets and brighten their edges.
- Facets settle back over the 3.5 s impulse life.
- Macros: **Shatter** (energy) sets push and break size. **Wobble** (motion) adds slow drift while a zone is held. **Edges** (depth) sets how bright the facet outlines are at rest.
- Rigid zones stay still.

## How it works

- **Library.** The mode uses [Pts.js](https://ptsjs.org) (`pts`, Apache-2.0), but only `Pt`, `Group`, `Create.delaunay` and `CanvasForm`.
  - Pts never runs its own animation loop, `Sound`, `recorder()` or `Num.random`, because these depend on wall-clock time or a global random state.
- **Geometry** (`src/mesh-geometry.ts`).
  - Built once per scene from a seeded jittered grid (`seededRandom(scene.seed)` in `src/motion.ts`) plus points sampled along each mesh zone's outline.
  - Triangulated in pixel space.
  - Each triangle belongs to the zone that owns its centroid (`ownerAt`, where smaller zones win). Triangles outside mesh zones are dropped.
- **Motion** (`meshOffset`, `shatterAt`).
  - These are pure functions of engine state: zone springs, phase, impulses and macros.
  - Every offset, including a shard's whole travel, is capped at 2.2% of the image, the same as living mode.
  - Reduced motion turns displacement off and keeps only the colour response.
- **Rendering** (`src/mesh-layer.ts`).
  - The mosaic is drawn with `CanvasForm` onto an offscreen 2D canvas at the scene's pixel size.
  - That canvas is uploaded as a `THREE.CanvasTexture` on a transparent plane inside `SceneRenderer`, above the photo and below isometric assemblies.
  - The still photo shows through gaps between shards.
- **Export and determinism.** Export records the WebGL canvas, so mesh frames are exported without extra work.
  - The layer keeps no state between frames, so output is the same at any render cadence.
- **Mixing modes.** Mesh can be the default mode or a per-zone mode, mixed with living, matter and particles.
- **AI preparation.** The planner prompt describes mesh, so AI preparation can propose it. It suits architecture, faces and bold graphic shapes, and works poorly on fine textures such as grass or hair.
