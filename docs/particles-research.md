# Particles mode: TouchDesigner research and integration plan

Status: research and recommendation only. No source files were changed.
Date: 2026-11-22.

## 1. Summary

Build a third mode, `particles` ("Image as particles"). It follows the
TouchDesigner "image to point cloud plus dissolve" pattern:

- Each pixel of a 512-long-edge grid becomes one particle, 147k at 16:9 and 262k
  at 1:1.
- Luminance pushes each particle out on z, so the photo reads as a relief.
- AI zones dissolve on notes. Each zone dissolves along a threshold front and
  then flies under its own force field (curl, explode, vortex, gravity, depth or
  attract). When the note is released, the particles reform into the image.
- Released particles are drawn additively and leave trails from a fixed-clock
  feedback buffer.

The simulation runs on the GPU as a ping-pong of float textures ("GPGPU"). This
is the web equivalent of TouchDesigner's GLSL TOP + Feedback TOP particle
technique and of the POP `Particle → Force → Feedback` loop. It is stepped once
per engine tick (1/120 s) from a per-tick control frame that the deterministic
`Engine` produces. The renderer never advances time itself.

How it differs from "Image as matter":

| | Image as matter (existing) | Image as particles (new) |
|---|---|---|
| Count | ~9k, CPU | 65k–262k, GPU |
| Sampling | Jittered grid, uniform grain | One particle per pixel, so the image stays readable |
| Depth | Small z noise | Luminance relief, perspective camera, parallax |
| State | Always spring-tethered | Bound → released (with age) → returning → rebound lifecycle |
| Zone use | Strength scales one shared curl | Each zone has its own force type, release front and lifespan |
| Look | Normal-blended dots, or velocity line segments | Bound particles drawn normally, released particles drawn additively with glow, feedback trails, zone tint |
| Instrument gesture | Note gives impulse, grains spring back | Note dissolves a zone, holding keeps it dissolved, release reforms it, CC scrubs the dissolve |

## 2. How TouchDesigner does particles

### 2.1 Particle SOP (classic, CPU)

The Particle SOP emits from the points of its source geometry, at `birth` per
second, with `life` and `lifevar`. Its forces are:

- `external`: gravity-like, scaled by mass
- `wind`: velocity-relative
- `turb`: chaotic, with a `period` for spatial scale
- `drag` and `mass`
- limit planes that kill, bounce or stick
- surface attractors on the 4th input

It is CPU bound. Practical counts are thousands to low tens of thousands, the
same regime as our "matter" mode.
Source: [Particle SOP](https://docs.derivative.ca/Particle_SOP).

### 2.2 particlesGpu palette component (GLSL in TOPs)

particlesGpu is a palette component. Particle state lives in float textures that
are updated by GLSL each frame:

- **Emission:** a source shape or a `particleSource` TOP whose RGB is XYZ, plus a
  `particleSourceColor` TOP. A fixed `Particles` count or a `Birth` rate.
  `Life` and `Lifevariance`.
- **Forces:** Initial velocity with turbulence. External, Wind and Turbulence,
  each with type, magnitude, variance and a lookup CHOP. Turbulence also has
  period, seed and speed. Drag, max velocity, and optical flow from a TOP.
- **Extra Forces CHOP:** one row per force, of type Radial, Axial, Vortex or
  Spiral. These are the attractors and vortices.
- **Rendering:** size and colour can follow age, velocity or an effector TOP.
  Fade in and fade out. Sprite textures. Order-independent transparency.

Source: [Palette:particlesGpu](https://derivative.ca/UserGuide/Palette:particlesGpu).
Pao Olea's [Reactive Particles tutorial 14](https://derivative.ca/community-post/tutorial/reactive-particles-touchdesigner-tutorial-14/71081)
uses particlesGpu with optical flow and feedback.

Under the hood, and in many hand-built TD networks, the pattern is:

1. A 32-bit float TOP holds positions, and another holds velocities.
2. A GLSL TOP integrates forces.
3. A Feedback TOP loops the result to the next frame.
4. A Geometry COMP instances a point or quad, reading translate from the
   position TOP and colour from the image TOP.

That pattern is exactly WebGL render-target ping-pong.

### 2.3 POPs (Point Operators, GPU, official in TouchDesigner 2025)

POPs are a new GPU operator family that succeeds SOPs. They were first released
in experimental builds in 2024–2025 (for example 2025.30060 and 2025.30770) and
became official with the 2025 official build in October 2025. A 2025.32820
official build is current as of May 2026.
Sources: [Learning About POPs](https://docs.derivative.ca/Learning_About_POPs),
[Experimental release notes](https://docs.derivative.ca/Release_Notes/Experimental),
[What's new in 2025](https://derivative.ca/community-post/whats-new-2025-touchdesigner-release/73348).

- **Particle POP** adds and integrates `PartId`, `P`, `PartVel`, `PartForce`,
  `PartMass`, `PartDrag`, age and lifespan. It uses the Timer-CHOP-style
  Initialize/Start/pre-roll scheme. Anything placed between the Particle POP and
  a Null POP, such as Force or Noise POPs, feeds back into the next frame.
  [Particle POP](https://docs.derivative.ca/Particle_POP).
- **Force Radial POP** writes `PartForce`. It has Radial, Axial, Spiral (vortex)
  and Planar local forces with S-curve, bias, inverse-distance or no falloff. It
  also has a global force and wind, per-point force specifications, and
  attribute mapping. Field POP masks it through `Weight`.
  [Force Radial POP](https://derivative.ca/UserGuide/Force_Radial_POP),
  [Force POP overhaul build](https://derivative.ca/release/experimental-202530960/72780).
- **Noise POP** offers Perlin or Simplex in 2D, 3D or 4D, with outputs
  `NoiseGradient`, `NoiseCurl` (3D) and `NoiseCurl2`. Curl noise is the standard
  divergence-free "smoke" flow for particles. It is animated by translating the
  noise with time. [Noise POP](https://docs.derivative.ca/Noise_POP).
- **TOP to POP** converts image pixels into points that carry colour, so "image
  to particles" is native. Lookup Texture POP samples TOPs by attribute.
  Rendering still goes through a Geometry COMP and Render TOP, with instancing
  preferred. [Learning About POPs](https://docs.derivative.ca/Learning_About_POPs).

Tutorials that show the image and texture to particles path:

- Jack DiLaura, [3D particles from 2D textures](https://derivative.ca/community-post/tutorial/touchdesigner-3d-particles-2d-textures/73861)
- [Simple particle systems from any TOP](https://derivative.ca/community-post/tutorial/simple-particle-systems-touchdesigner-tops/73598)
- Bileam Tschepe (elekktronaut), First POP Experiments
  [part 1](https://derivative.ca/community-post/tutorial/first-pop-experiments-part-1/72641)
  and [part 2](https://derivative.ca/community-post/tutorial/first-pop-experiments-part-2/73537).
  These cover Copy, Noise, Proximity, Texture Lookup, Particle and Feedback POPs.
- [Point typography](https://derivative.ca/community-post/tutorial/create-point-typography/73967):
  any text or image, pointillised with POPs.
- [Wavy particle systems with POPs](https://derivative.ca/community-post/tutorial/wavy-particle-systems-touchdesigner-using-pops/73315)
- [Exploding particles with POPs](https://derivative.ca/community-post/tutorial/touchdesigner-pops-exploding-particles/72444)

### 2.4 Instancing and image to point cloud

The classic recipe has five steps:

1. Downsample the image, for example to 256²–512².
2. Turn each pixel into one instance, from TOP-to-CHOP/SOP or from instancing
   straight from a TOP.
3. Put x and y in the pixel grid.
4. Set z = luminance × depth, using a Math or Channel Mix TOP into the blue
   channel.
5. Set instance colour from the same TOP. Point Clouds "View as Points" treats
   RGB as XYZ.

The usual pitfall is that the position texture and colour texture must have the
same resolution and pixel order. Audio-reactive variants modulate the
displacement amount.
Sources: [Point Clouds](https://docs.derivative.ca/Point_Cloud),
[Point cloud instancing texture (forum)](https://forum.derivative.ca/t/point-cloud-instancing-texture/180573),
[Point clouds tutorial](https://derivative.ca/community-post/tutorial/point-clouds-touchdesigner/62036),
[Audio-reactive 3D point clouds](https://derivative.ca/community-post/tutorial/audio-reactive-3d-point-clouds-touchdesigner/68021).

### 2.5 Feedback-TOP trails and "fake particles"

The Feedback TOP keeps the previous frame. The typical chain is

`Feedback → Level (opacity < 1) → Transform/Displace (small drift) → Composite over new frame`

This gives "fake motion blur" trails. Reset clears it.
[Feedback TOP](https://docs.derivative.ca/Feedback_TOP).

elekktronaut's *Particle Displacement* tutorial (TouchDesigner Tutorial 7)
builds a particle look purely from feedback, blur, composite and displace on an
image. a.melv's
[feedback flowfield "fake particle look"](https://derivative.ca/community-post/tutorial/touchdesigner-beginner-tutorial-feedback-flowfield-fake-particle-look/71665)
does the same with a noise flowfield and credits an elekktronaut overlay.

I could not find verifiable image-dissolve tutorials by Paketa12 or "Noto". The
only Paketa12 reference I found is a network credited in a
[RayTK texture tutorial](https://derivative.ca/community-post/tutorial/raytk-tutorials-uvs-and-textures/66229).
I do not cite them further.

### 2.6 How audio and MIDI drive these systems

The standard chain is

`MIDI In CHOP / Audio Spectrum → Lag CHOP or Trigger CHOP → Math → exported to parameters`

- MIDI In CHOP gives note, velocity and controller channels.
- Lag CHOP gives separate rise and fall times, which is the attack and release
  of a visual parameter.
- Trigger CHOP builds an ADSR envelope from a note.

The typical targets are turbulence magnitude, force strength, birth rate or
emission mask threshold, displacement depth, and feedback opacity.
Sources: [MIDI In CHOP](https://docs.derivative.ca/MIDI_In_CHOP),
[Lag CHOP](https://docs.derivative.ca/Lag_CHOP),
[Trigger CHOP](https://docs.derivative.ca/Trigger_CHOP).

Our `Engine` already does this. `RegionState.value` is a lagged note or CC
envelope with rise 18/s and fall 4/s.

## 3. Which look is most iconic

The image-to-particles look from popular TD work combines four effects:

1. A dense, pixel-true point cloud, so the image is still fully legible at rest.
2. Luminance-to-z relief seen with slight camera parallax. This is the
   "it's 3D" moment.
3. A dissolve that starts at a noise threshold or a front and sends particles
   into curl noise as glowing, additive smoke with feedback trails.
4. Reassembly into the image.

Uniform grains springing around, which is what "matter" does, is the less
iconic version. Pick the dissolve-and-reform point cloud. It also maps naturally
to an instrument: note-on dissolves, sustain holds the cloud, note-off reforms
the image, and CC works as a dissolve fader.

## 4. Recommendation for this app

### 4.1 Compute approach: GPGPU with THREE render targets

Recommended: a custom `ParticleSim` class with two `THREE.WebGLRenderTarget`s
using `{ count: 2, type: FloatType, RGBAFormat, NearestFilter, depthBuffer: false }`.
These are multiple render targets (MRT), ping-ponged. One full-screen
`RawShaderMaterial` pass (GLSL3) runs per tick and writes both textures:

| Texture | RGBA contents |
|---|---|
| `state0` | `pos.xyz`, `release` (0 = bound … 1 = free) |
| `state1` | `vel.xyz`, `age` (seconds since release, < 0 while returning) |
| `home` (static, float) | `homeUV.x`, `homeUV.y`, `homeZ` (luminance relief), `hash` (per-particle random, seeded) |
| `zone` (static, RGBA8) | zone index + 1 (0 = background), `sweep` (0..1 along the zone flow direction), `lum`, unused |

Points are drawn with a `BufferGeometry` that has only a `particleIndex` (or
`uv`) attribute. The vertex shader fetches `state0` with `texelFetch`. This is
TD's "instance from TOP".

Alternatives considered and rejected:

- **CPU, our matter approach:** 260k particles × 120 Hz is about 31M curl-noise
  updates per second, and it needs a 3 MB upload every frame. That is not viable
  on the main thread. A worker plus WASM still pays the upload.
- **WebGL2 transform feedback:** Three.js has no abstraction for it. Raw GL
  calls would fight `WebGLRenderer` state tracking. It has no advantage over
  fragment ping-pong at this count.
- **WebGPU / TSL compute (three r187 `WebGPURenderer`):** the long-term right
  answer. It would require moving the whole renderer and `export.ts` off
  `WebGLRenderer`. Defer it.
- **`GPUComputationRenderer` addon:** works, and is present in
  `node_modules/three/examples/jsm/misc/`. But it needs two passes per tick and
  hides the reset and texture-swap semantics that our determinism contract
  depends on. Roughly 100 lines of our own code is clearer and testable.

Particle count:

- The grid has 512 cells on the long edge, with `rows = round(512 / aspect)`.
  That gives 512×288 = 147,456 at 16:9 and 262,144 at 1:1.
- One sim pass over 262k texels costs well under 0.5 ms on desktop GPUs. At most
  4 ticks per 30 fps export frame, or about 2 per 60 Hz live frame.
- Drawing 262k points of 1–4 px each is trivial.
- Store the grid size in the scene (`particleGrid`, default 512, allowed
  128–512). Live and export then always simulate the same set.
- A lower tier (384 or 256) is a user setting, not automatic. An automatic tier
  would change results between machines and sessions.

### 4.2 Determinism and export

The contract is that the GPU state at tick `k` is a pure function of `scene`
plus the control frames for ticks `1..k`.

1. **The engine owns control. The GPU owns only integration.**
   `Engine.step()` already computes everything that depends on input:
   `states[i].value` (lagged drive), `impulses`, `pointer`, and `macros`.
   In `particles` mode, `step()` also pushes a compact `ParticleControl` frame
   for each tick into `engine.particleTicks: Float32Array[]`. It holds:
   - tick and time
   - 6 drives and 6 enabled flags
   - 12 impulses (x, y, amplitude, age)
   - pointer x, y, vx, vy and pressed
   - 3 macros

   That is about 70 floats.
2. **The renderer drains frames, never time.** On each `render(engine)`,
   `ParticleSim.sync(engine)` runs exactly one GPU pass per pending frame, in
   order. Uniforms come only from that frame. It never uses `performance.now`,
   `Math.random`, or the render dt.
   - Export calls `advanceTo(i/30)` and then `render`, which runs 4 passes per
     frame.
   - Live runs about 2 passes per frame.
   - The cadence does not matter, which is the GPU version of the existing
     "replays the same state regardless of render cadence" test.
3. **Reset from a snapshot.** The initial state is a copy of `home` into
   `state0` and zero into `state1`, built only from the image, `scene.seed` and
   `particleGrid`.
   - The sim resets when it sees a new `Engine` instance, tracked by an
     `engine.particleEpoch` id. App creates a new engine on record, replay and
     reset.
   - It also resets on `panic`: the engine bumps the epoch and clears its queue.
   - Replay and export always start from a fresh engine at tick 0, so no rewind
     is ever needed.
   - Bound the queue at 7,200 frames. If it overflows, for example because no
     renderer is attached, set a `desync` flag. The renderer then resets and the
     UI shows "particles restarted".
4. **Seeded hashing in GLSL3.** Use an integer PCG hash of
   `(particleIndex, seed)` and of `(particleIndex, tick)` with `uint` math. Do
   not use `fract(sin(x)*43758)`, because its precision differs between GPUs.
   Animate noise with `uTime = tick * STEP`.
5. **Errors cannot accumulate.** Rebinding snaps `pos = home` and `vel = 0`.
   Since every released particle eventually rebinds, chaotic float drift in the
   curl field is erased instead of growing over a 30 s take.
6. **Do not clamp catch-up ticks in live mode.** If the tab stalls, run every
   pending tick. Otherwise the live view diverges from what export will produce.
   Cost: about 0.3 ms per tick at 262k.
7. **Trails must not depend on frame rate.** A screen-space feedback buffer
   updated once per rendered frame would decay differently at 60 Hz live and
   30 Hz export. Instead, update the trail buffer on a fixed trail clock inside
   `sync()`: after every tick where `tick % 4 === 0`, which is 30 Hz, run
   `decay` and then splat the released particles.
   - The buffer has a fixed resolution: long edge 1024, image aspect,
     independent of canvas size.
   - It is drawn with a fixed stage camera, then composited as a textured quad
     under the live points.
   - Live and export then produce identical trail contents. Only the final
     upscale differs.

Determinism limit, already stated in the README: results are bit-identical on
the same GPU and driver, and may differ slightly across GPUs.

### 4.3 Particle lifecycle and forces

These run in the update shader, one tick at a time, with `dt = 1/120`. TD
equivalents are given in brackets.

- **Bound** (`release == 0`): a stiff spring to `home + vec3(0, 0, breathe)`.
  `breathe` is a small luminance-scaled z oscillation, driven by
  `macros.motion` and `drive`. [Particle POP at rest, pinned]
- **Release test (dissolve front):** `threshold = mix(hash, sweep, frontMix)`.
  `sweep` is the particle's position along the zone `flowAngle`. A particle
  releases when `drive * release > threshold`. The particle then gets
  `release = 1` and `age = 0`, plus an initial velocity:
  - `explode`: radial from the pivot, scaled by note velocity
  - every other behaviour: a small curl kick

  [Field POP weight mask, particlesGpu emission threshold]
- **Free:** `F = behaviourForce + turbulence + impulses + pointer`. Then
  `vel += F*dt`, `vel *= exp(-drag*dt)`, `vel` is clamped to `maxVel`, and
  `pos += vel*dt`. `age += dt`.
- **Return** happens when `age > lifespan * (0.7 + 0.6*hash)`, or when
  `drive*release < threshold - hysteresis`. A magnet force pulls the particle
  home with critical damping, so it reforms instead of teleporting. It rebinds
  (snap) within `epsilon`. [Attractor toward a target, "return to image"]
  - For `gravity` zones, a "fall and respawn" variant fades the particle out at
    end of life and fades it in at home. This is TD's life and birth cycle.

Per-zone `particleBehavior`. `strength` scales each force, `pivot` is the centre
and `flowAngle` is the direction:

| Behaviour | Force (TD analogue) | Feel |
|---|---|---|
| `hold` | Never releases. Bound breathing only. | Protected subject (face, logo) |
| `curl` | 3D simplex curl noise advected along `flowAngle` (Noise POP `NoiseCurl`, particlesGpu Turbulence) | Smoke or ink dissolve. The default. |
| `explode` | Radial impulse from the pivot at release, then drag (Force Radial, radial) | Shatter on hits |
| `vortex` | Tangential around the pivot, slight inward pull, z lift (Force Radial, spiral; Extra Forces Vortex) | Swirl or galaxy |
| `gravity` | Constant force along `flowAngle`, default 90° (down), with fall and respawn (External force) | Sand or rain |
| `depth` | Push along +z scaled by luminance, plus weak curl (luminance displacement) | Relief bulging toward the viewer |
| `attract` | Toward the pointer while pressed, otherwise orbit around the pivot (surface or point attractor) | Magnetic pull |

The background, meaning pixels outside every zone, uses `scene.particleField`.
The default is `curl` with release capped at 0.35 and driven by the mean zone
drive.

Global uniforms:

- `macros.energy` scales force and explosion speed.
- `macros.motion` scales turbulence amplitude and noise speed.
- `macros.depth` scales luminance relief and camera parallax.
- Hard bounds: `maxVel 1.5`, and particles more than 0.6 outside the image
  bounds start returning.

### 4.4 AI zones become per-particle zone IDs

Building the static `zone` texture in a new `src/particle-zones.ts` happens once
per scene, on the CPU, with a canvas:

1. Create a canvas at the sim grid size (`cols × rows`) with antialiasing off in
   practice. Threshold the alpha at 128.
2. Fill each enabled or disabled region polygon with `polygonPath` from
   `images.ts`, in order of descending area, so smaller (foreground) zones win
   overlaps.
3. Write `zoneIndex + 1` into R.
4. For each particle in a zone, compute `sweep` = the projection of `home - pivot`
   onto the flow direction, normalised by the zone's extent to 0..1. Write it to
   G.
5. Compute luminance (Rec. 709 from the downsampled sRGB image, linearised) into
   B. The same pass fills the `home` texture: uv, z = (lum − 0.5) × relief ×
   (0.5 + region.depth), and the hash.

Zone visibility:

- The existing SVG `region-overlay` stays.
- Driven zones also tint their released particles toward `region.color`, scaled
  by drive. Idle zones show a faint shimmer along their edges, so players can
  see where each key acts.
- `enabled = false` forces `hold`. `inverted` keeps its existing meaning of
  inverting the drive.

### 4.5 Input mapping

Most of this reuses the engine as it is:

| Input | Effect |
|---|---|
| Note on (in a zone's range) | `drive` rises at 18/s toward `velocity`. Dissolves a fraction `velocity^1.5 × release` of the zone along its front. The front origin follows the pitch: the existing `note % 12` maps to x across the zone bounds, so a scale sweeps across the zone. Also adds one shockwave impulse at that point. |
| Note held | Keeps the zone released, so the particles continue under the zone force |
| Note off | `drive` falls at 4/s. Particles pass the hysteresis and return, and the image reforms. |
| Velocity | Initial speed for `explode`, the fraction released, and trail brightness |
| CC (zone `cc`) | Directly sets `drive`, so the CC works as a dissolve fader. CC priority over notes is unchanged. |
| Pointer move | Orbits the camera (±8° yaw, ±5° pitch) × depth macro, and adds local wind from pointer velocity |
| Click (`burst`) | Radial shockwave that releases particles within a radius in non-`hold` zones |
| Drag (`grab`) | Point attractor at the cursor for released particles. Bound particles are pulled out only inside `attract` zones. |
| Macros | Energy, motion and depth, as in §4.3 |
| Panic | Bumps the epoch, and the sim resets to the image |

The CPU "dust" `burst()` particles can stay as sparks. Keep them off in
particles mode if they read as noise.

### 4.6 Visualisation

- **Camera:** in particles mode, use a `PerspectiveCamera` with fov 30°, framed
  to the same letterbox as the orthographic stage. Rotation comes only from
  `engine.pointer` and macros. This is deterministic.
- **Points:** `gl_PointSize = base × (0.6 + 0.8·lum) × (1 + 0.5·speed)`,
  attenuated by depth. Use a round soft sprite. `base` is set from pixel pitch,
  so bound particles at rest tile the image without gaps.
- **Two blend passes:**
  - Bound particles are drawn with normal blending, so the photo stays faithful.
  - Released particles (`release > 0`) are drawn additively at
    `alpha = 0.35 × (1 − age/lifespan)`, plus the zone tint.
  - The same geometry is drawn twice, and the vertex shader discards by the
    `release` flag. This avoids washing out bright photos, which pure additive
    blending would do.
- **Trails:** the fixed-clock feedback buffer from §4.2. Each trail tick runs
  `trail = trail × persistence + splat(released points)`, with persistence =
  0.80–0.97 mapped from `scene.particleTrails`. It applies a 0.5 px upward or
  `flowAngle` drift, like TD's feedback Transform. The buffer is composited
  additively under the points.
- **Glow, optional:** `UnrealBloomPass` on the final frame. It is stateless per
  frame and therefore deterministic. It costs export time, so put it behind
  `particleTrails > 0`.
- **Background:** a dark clear colour (`#05070a`), as matter mode does.
  "Compare to original" shows the photo plane.

### 4.7 Exact schema additions (`shared/schema.ts`)

All additions are optional or have defaults, so existing projects and takes
still parse. `version` stays `1`.

```ts
export const visualModeSchema = z.enum(['living', 'matter', 'particles']);
export type VisualMode = z.infer<typeof visualModeSchema>;
export const particleBehaviorSchema = z.enum([
  'hold', 'curl', 'explode', 'vortex', 'gravity', 'depth', 'attract',
]);
export type ParticleBehavior = z.infer<typeof particleBehaviorSchema>;

// regionSchema: add
particleBehavior: particleBehaviorSchema.optional(), // inferred by particleBehaviorFor() when absent
release: unit.optional(),                            // max fraction of the zone that dissolves at full drive; default 0.8 (hold → 0)
lifespan: z.number().min(0.5).max(8).optional(),     // seconds free before returning; default 2.5

// sceneSchema: add
particleTrails: unit.optional(),                     // feedback persistence 0..1; default 0.6
particleGrid: z.number().int().min(128).max(512).optional(), // sim long edge; default 512
particleField: particleBehaviorSchema.optional(),    // behaviour outside all zones; default 'curl'

// proposalSchema region: add the same three optional region fields
particleBehavior: particleBehaviorSchema.optional(),
release: unit.optional(),
lifespan: z.number().min(0.5).max(8).optional(),

// compileProposal: mode parameter type becomes VisualMode
```

Existing fields are reused rather than duplicated:

- `strength`: force magnitude
- `pivot`: explode, vortex or attract centre
- `flowAngle`: curl advection, gravity direction and sweep axis
- `damping`: drag and cohesion
- `depth`: zone z offset and relief

Add an inference function in `src/motion.ts`, in the same spirit as
`materialFor`:

```ts
export function particleBehaviorFor(r): ParticleBehavior {
  if (r.particleBehavior) return r.particleBehavior;
  return ({ rigid: 'depth', water: 'curl', cloud: 'curl', cloth: 'vortex',
            foliage: 'gravity', elastic: 'explode' } as const)[materialFor(r)];
}
```

Rigid maps to `depth`, with default release 0.3 for rigid zones. Faces then
bulge and only lightly dissolve. Choose `hold` explicitly to protect a zone
fully.

Server side:

- `server/planner.ts` builds its response schema with *every* property in
  `required`, which strict structured outputs need. Add `particleBehavior`
  (enum), `release` (0..1) and `lifespan` (0.5..8) to `properties`, which makes
  them required for the model. They stay optional in Zod, so old data is
  unaffected.
- Widen the `mode` type to `VisualMode`.
- Extend the system prompt with: "particles: the image becomes a point cloud.
  Choose particleBehavior per region (hold for faces or logos that must stay
  intact, curl for smoke/water/sky, explode for percussive graphics, vortex for
  round or spiral subjects, gravity for sand/leaves/rain, depth for sculptural
  subjects, attract for interactive focal points). Set release 0.3–0.9 and
  lifespan 1–4 s."
- `server/app.ts:24` should use `visualModeSchema.default('living')` instead of
  its own `z.enum(['living','matter'])`.

### 4.8 Files that change

| File | Change |
|---|---|
| `shared/schema.ts` | Enums and fields from §4.7, and the `compileProposal` mode type |
| `server/planner.ts` | JSON schema properties, prompt text, `mode` type |
| `server/app.ts` | Request `mode` enum uses `visualModeSchema` |
| `src/motion.ts` | `PARTICLE_BEHAVIORS`, `particleBehaviorFor`, `particleGridSize(width, height, grid)` |
| `src/engine.ts` | `ParticleControl` frames, `particleTicks` queue, `particleEpoch` and `desync`. `excite`, `burst` and panic branches for `particles` (no CPU particle loop). Recording the per-zone note-pitch front origin. |
| **new** `src/particle-zones.ts` | Builds the `home` and `zone` textures and luminance from image and regions (DOM canvas) |
| **new** `src/particle-sim.ts` | `ParticleSim`: MRT ping-pong, `reset()`, `sync(engine)`, trail-clock hook, `dispose()`, debug `checksum()` through `readRenderTargetPixels` |
| **new** `src/particle-shaders.ts` | GLSL3 update shader (PCG hash, simplex curl, behaviours), point vertex and fragment shaders, trail decay and composite shaders |
| `src/renderer.ts` | Particles-mode branch: perspective camera, two point draws, trail RT and composite, uniform upload of zone colours. `dispose` frees the new RTs. |
| `src/App.tsx` | Third mode button ("Image as particles"). Region inspector controls for behaviour, release and lifespan. Scene controls for trails and grid. Mode-specific helper text. |
| `src/fixtures.ts` | Add `particleBehavior` to example regions so the examples showcase the mode |
| `tests/*.test.ts` | Schema back-compat for old projects, inference mapping, engine control-frame determinism |
| `tests/browser/studio.spec.ts` | GPU determinism, mode switch, export in particles mode |
| `README.md`, `docs/demo-validation.md` | Mode description and validation results. Rebuild `preview/` with `npm run preview:file`. |

`src/export.ts` needs no logic change. Its `advanceTo(i/fps)` then
`render(engine)` loop drives the sim correctly. Only confirm that it disposes
the new targets.

### 4.9 Step-by-step implementation plan

1. **Schema and inference.** Add the §4.7 fields, `particleBehaviorFor` and
   `particleGridSize`. Add unit tests:
   - an old project JSON without the new fields still parses
   - `mode: 'particles'` parses
   - out-of-range `lifespan` is rejected
   - the mapping table holds
2. **Engine control frames.** In `particles` mode, `step()` pushes one
   `ParticleControl` per tick. `panic` bumps `particleEpoch`. `excite` records
   impulses without the CPU particle loop. Unit test: the same take advanced at
   1/30 and 1/60 cadence yields identical concatenated frames, and panic clears
   the queue and bumps the epoch.
3. **Static textures.** Write `particle-zones.ts` with home, zone, sweep and
   luminance, plus a browser test that checks zone IDs at known fixture points.
4. **ParticleSim core.** Build MRT ping-pong, reset, and one pass per frame using
   only the `curl` and `hold` behaviours. Render the points with normal
   blending. Browser test:
   - a 600-tick checksum is equal under 2- and 4-tick batching
   - it is equal again after a reset
   - it is equal in a second `WebGLRenderer` context, which simulates export
5. **Lifecycle.** Add the release front, age, return magnet, snap rebind and
   lifespan. Then add the remaining behaviours: explode, vortex, gravity with
   respawn, depth and attract.
6. **Look.** Add the perspective camera and parallax, luminance relief, size by
   brightness, the bound-normal and released-additive split, zone tint, and the
   fixed-clock trail buffer. Bloom is optional.
7. **UI.** Add the mode button, inspector fields, the trails slider, and the
   grid selector (512, 384 or 256).
8. **AI.** Add the planner schema and prompt, and a mock-planner server test
   that returns the new fields.
9. **Export validation.** Export a 10 s take at 720p and 1080p. Compare the
   last-frame sim checksum with live replay of the same take. Record the
   results in `docs/demo-validation.md`. Update the README and rebuild the
   preview.

## 5. Risks

1. **GPU float determinism across contexts.** Live and export use different
   WebGL contexts. In practice ANGLE compiles the same shader identically, but
   this must be proven by the step 4 checksum test.
   - Mitigation: integer hashes, no `sin`-hash, snap-rebind, and bounded
     lifespans. These turn any drift into a temporary visual difference.
   - Cross-GPU differences are accepted and already documented.
2. **Trails depending on frame rate.** Section 4.2 point 7 solves this. A naive
   `AfterimagePass` would silently break the "export matches preview" contract.
3. **Additive blow-out on bright images.** Mitigated by additive blending for
   released particles only, the age fade, and an exposure clamp.
4. **Export time.** At 262k particles, trails and bloom, each 1080p export frame
   needs 4 sim passes, about 8 trail ticks over 2 frames, and 2 point draws.
   That should still be faster than real time on desktop GPUs. Measure it.
5. **Memory and float RT support.** The cost at 512² is 4 float RTs × 4 MB plus
   statics, about 25 MB. Rendering to float targets needs
   `EXT_color_buffer_float`, which Chrome and Edge have on WebGL2. Check it at
   create time and fall back to the 256 grid with `HalfFloatType`, with a
   visible notice.
6. **Zone quality.** Polygons are approximate, so dissolve edges show the
   polygon shape. The sweep front and hash mixing (`frontMix ≈ 0.5`) hide the
   hard edges. A 1-texel dilation in rasterisation avoids seams.
7. **Context loss.** It wipes sim state. In live mode, reset. During export,
   abort with a clear error, as export already does for encoder failures.
8. **Catch-up hitches.** After a stalled tab, hundreds of pending ticks run in
   one frame. That is acceptable, and preferable to diverging from export.
9. **Overlap with matter mode in UX.** Keep the labels and help text distinct:
   "Image as matter" for grains with spring and drag, and "Image as particles"
   for a dissolving point cloud played per zone.
10. **App.tsx size.** At about 1,600 lines, the inspector additions should go in
    a small `ParticleZoneControls` component.
