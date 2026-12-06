# Visual demo implementation plan

## Outcome

Build a desktop browser demo in which a user pastes an image, receives an AI-prepared animated scene with automatic input mappings, plays that scene with MIDI or ordinary computer controls, and exports the performance as video.

The defining behavior is image-specific interpretation. A flower should receive petal motion, a geometric poster should receive rhythmic transformations, and a landscape should receive depth and environmental motion. Applying the same full-image distortion preset to every upload does not satisfy the demo.

Status: first working demo implemented November 20, 2026. See README.md and docs/demo-validation.md for current capabilities and measured checks. The milestones below remain the roadmap; clean segmentation, generative background repair, AI revisions, and live provider benchmarking are still outstanding.

## First demo scope

Target current desktop Chrome and Edge on macOS and Windows. Feature-detect MIDI, WebGL, and export codecs independently; retain keyboard and mouse control when MIDI is unavailable. The browser owns rendering and performance playback. A small backend owns model calls and credentials.

Support pasted clipboard images and local PNG, JPEG, and WebP uploads. Decode and normalize orientation before analysis; preserve aspect ratio. Initial limits: 15 MB input, 4096 pixels on the longest decoded edge, and a 1536-pixel analysis copy. Treat these as configurable demo limits. Reject oversized decoded images before building GPU textures.

Produce a background and approximately three to six useful animated regions when the image permits it. Accept arbitrary images as input, but adapt the result to extraction confidence. Photographs may become layered cutouts; geometric art may become procedural shapes; inseparable textures may receive masked shader regions. Explain reduced extraction quality and allow region correction.

Deliver:

- Automatic scene preparation and mapping, with a short explanation of the AI's choices.
- Three to six visible, named controls that work without MIDI hardware.
- MIDI note, velocity, duration, channel, and CC handling.
- Keyboard triggers, normalized mouse movement, and click impulses.
- Mapping inspection, MIDI Learn, inversion, range editing, and regeneration of mappings without repeating segmentation.
- Performance recording, replay, local project save/load, and video download.
- A 10–30 second video export at 1920 × 1080 and 30 fps when supported, with WebM fallback if MP4 encoding is unavailable.

Defer full 3D reconstruction, rigged characters, generative video during performance, MIDI clock synchronization, MIDI file import, audio synthesis, audio muxing, accounts, collaboration, and hosted project storage. The first video export is silent; an external soundtrack can be added later.

## Demo interaction

1. Paste an image or open one of three bundled examples.
2. Show the image immediately and display preparation stages: analysing, separating regions, repairing background, preparing motion, assigning controls.
3. Present the scene in a large canvas. Briefly highlight the regions the AI selected.
4. Display a compact legend such as “Notes: petal bursts · CC1: wind · CC2: bloom · Mouse: direction.” Provide matching on-screen controls.
5. Start playing immediately. Hardware connection is optional. Offer MIDI Learn when the chosen CC numbers do not match the user's controller.
6. Let the user select a region, disable an unsuitable behavior, or request a different motion style. Preserve working parts when regenerating.
7. Record a take, stop, replay it, then export the take. Display export progress and allow cancellation.

Keep provider configuration in development settings. The performance interface should focus on the image, playable controls, and the take.

## Example acceptance scene

Use an original flower illustration with separated petals and a simple background as the first fixture.

| Image element | Proposed behavior | Initial input mapping |
| --- | --- | --- |
| Flower head | Bloom with a spring return | Note on triggers; velocity sets amplitude; note off starts release |
| Stem and leaves | Bend around an anchored base | CC1 sets wind strength; mouse X sets direction |
| Pollen area | Emit seeded particles | Click or selected note range triggers bursts |
| Background | Subtle parallax | Mouse Y and a separate CC shape depth within bounded ranges |

This fixture proves the runtime. Live AI preparation must subsequently create image-specific scenes from unseen uploads; prepared fixtures must be labelled as examples and must not substitute for that milestone.

## Architecture

```mermaid
flowchart TD
    A[Paste or upload image] --> B[Normalize image]
    B --> C[Backend scene preparation]
    C --> D[Vision analysis and animation proposal]
    D --> E[Segmentation and background repair]
    E --> F[Validated scene assets and control plan]
    F --> G[Browser scene runtime]
    H[MIDI keyboard mouse and screen controls] --> I[Normalized input events]
    I --> J[Mapping evaluator]
    J --> G
    I --> K[Performance event log]
    G --> L[Live canvas]
    K --> M[Fixed timeline replay]
    F --> M
    M --> N[Frame renderer and video encoder]
```

### Proposed stack

| Responsibility | Proposed choice | Reason |
| --- | --- | --- |
| Browser application | React, TypeScript, Vite | Straightforward UI and local development |
| Visual runtime | Three.js with a small imperative renderer | Textured layers, cameras, mesh deformation, shaders, and particles in one scene |
| UI transitions | Motion where useful | UI animation only; scene timing stays in the runtime |
| Backend | Node.js, TypeScript, Fastify | Small typed API with job status and provider adapters |
| Contracts | Zod schemas with explicit versions | Validate model output, projects, and API boundaries |
| Live MIDI | Web MIDI API | Receive controller events through browser permissions |
| Export | Mediabunny with WebCodecs | Explicit timestamps and browser video encoding |
| Tests | Vitest and Playwright | Deterministic engine checks and real browser flows |

Confirm compatible versions during scaffolding and commit the lockfile. Keep application state out of the per-frame React render path. The renderer owns GPU resources and disposes them when a project changes.

### AI preparation pipeline

1. **Understand:** a vision-capable model identifies salient objects, repeated forms, approximate regions, depth order, likely anchors, and appropriate motion. Return structured data with confidence and reasons.
2. **Extract:** a segmentation adapter turns proposed boxes or points into masks. Semantic recognition alone does not provide clean cutouts. Convert model coordinates into a single normalized image coordinate system.
3. **Repair:** remove selected foreground objects from the background and inpaint the exposed regions. Preserve a flattened original for comparison. Repair boundaries or restrict movement when inpainting produces artifacts.
4. **Rig:** construct subdivided textured planes, pivots, masks, and bounded deformation fields. Add procedural geometry only where the image supports a credible reconstruction.
5. **Compose:** the AI selects behaviors from a typed library, chooses ranges and response curves, and maps input roles to parameters.
6. **Validate:** reject unknown behaviors, invalid asset references, cyclic dependencies, out-of-bounds regions, and excessive resource budgets. Allow one bounded repair request, then surface a useful recoverable error.

Use adapters named `VisionPlanner`, `Segmenter`, and `BackgroundRepairer`. The first implementation milestone must benchmark available hosted providers on the same three images before selecting exact model IDs, SDKs, costs, and timeout budgets. SAM 2 is a reference segmentation option, not a commitment to run Python/GPU inference inside the browser.

AI returns declarative scene data. Do not execute arbitrary generated JavaScript or shaders. The initial behavior library supplies the actual code. A failed model call must leave the user's image and previous scene intact; offer retry or a clearly labelled basic animation mode.

### Animation vocabulary

Start with `translate`, `rotate`, `scalePulse`, `bend`, `ripple`, `parallax`, and `particleBurst`. Each declares compatible region types, anchor requirements, numeric limits, rest state, and supported trigger/continuous inputs.

Use layered image assets as the default. Full 3D geometry is appropriate for recognised circles, grids, repeated motifs, and simple extruded shapes; do not imply that hidden surfaces have been recovered from arbitrary photographs.

### Automatic mapping policy

The AI chooses the artistic associations. A deterministic validator enforces playable mappings:

- Notes and clicks trigger finite actions; velocity controls intensity and note duration controls sustain where appropriate.
- CC values and mouse position continuously control bounded parameters with smoothing.
- Pitch may select regions or vary color/position; filter by channel and note range explicitly.
- Always provide keyboard and on-screen equivalents for essential actions.
- Avoid assigning several competing absolute inputs to one parameter. Declare additive, maximum, or last-active composition where multiple sources are intentional.
- Distinguish a proposed CC assignment from a detected hardware control. Web MIDI does not reveal what every physical knob means; use Learn to resolve it.
- Give every mapping a readable name, range, curve, and one-sentence reason. Support locking a mapping before regeneration.

Handle note-on with velocity zero as note-off, repeated notes, overlapping channels, disconnects, and all-notes-off. Track note identity and voice state so releasing one note does not cancel another. Include a visible reset/panic action.

## Data and API contracts

Define these before writing renderer features:

| Contract | Required contents |
| --- | --- |
| `SceneManifest` | Schema version, image dimensions/hash, seed, regions, asset references, depth order, background, behaviors, parameter defaults, mappings |
| `Region` | Stable ID, label, confidence, normalized bounds, mask/cutout, pivot, depth, extraction method |
| `Mapping` | Source, channel/range filters, target parameter, normalization, curve, smoothing, composition, explanation, locked state |
| `InputEvent` | Relative timestamp, source, event type, channel/note/CC or pointer coordinates, normalized value, stable sequence number |
| `PerformanceTake` | Frozen scene/mapping snapshot, initial runtime state, random seed, events, exact duration |
| `ProjectBundle` | Versioned manifest, local assets, takes, and content hashes; no credentials |

Proposed API:

- `POST /api/prepare`: validated image upload and optional artistic direction; returns job ID.
- `GET /api/jobs/:id`: preparation stage, status, warnings, or completed manifest and assets.
- `POST /api/replan`: existing scene plus motion request and locked mappings; returns a validated revision.
- `DELETE /api/jobs/:id`: cancel work where supported and clean temporary artifacts.

Use server-generated asset identifiers and bounded file handling. Do not accept arbitrary URLs for backend fetching. Configure provider keys through server-only environment variables; add placeholder `.env.example` values when implementing. Ignore local secrets and temporary uploads in version control.

For the demo, temporary assets expire after one hour and server restart may discard them. Completed assets must download into the local project before that expiry. Tell users that AI preparation sends the image to the configured provider; check that provider's actual retention settings during selection.

## Performance recording and export

Use one monotonic performance timeline. Normalize pointer coordinates into image space and record every input or control change that affects the scene. Freeze AI output and mapping revisions for each take; regeneration starts a new scene revision.

Implement the runtime around `reset(snapshot)` and `advanceTo(time, events)`. Step simulation at a fixed 1/120-second interval, order equal-time events by sequence number, and use seeded randomness. Render independently of simulation. Avoid wall-clock shader time and unseeded randomness.

For export, restore the take's initial state and render at `frameIndex / fps`. Apply events on the simulation timeline, then feed frames to the encoder with explicit presentation timestamps. This must work more slowly than real time without skipping simulation. Use identical transition and smoothing rules in preview and export. Cross-device pixel-perfect GPU output is not a promise; event state and timing should be repeatable.

Preflight the chosen codec at the requested dimensions. Prefer MP4/H.264 when available; otherwise offer WebM with a supported codec. Set a 30-second initial take limit, bound encoder queues, release frame resources, and support cancellation. On export failure, preserve the take and offer reduced resolution or an alternate supported codec. Clip or letterbox to the selected aspect ratio without stretching the image.

## Implementation milestones

### 0 — Prove the uncertain pieces

Evaluate segmentation/background repair on a flower illustration, a geometric poster, and a landscape photo. Run a minimal Three.js canvas through Mediabunny export and codec preflight on the target browsers. Record preparation duration, provider cost, edge artifacts, export compatibility, and failure modes in `docs/provider-evaluation.md`.

Exit: one viable hosted preparation path and one working browser video path. If background repair fails, use smaller deformation ranges and document that constraint before building the complete workflow.

### 1 — Scaffold and establish contracts

Create the Vite frontend, Fastify backend, shared schemas, formatter/linter, test setup, and environment example. Add reproducible install/dev/build/test/lint commands to README. Use mock provider responses for development, explicitly labelled in the UI.

Exit: local UI and API run together; a fixture manifest passes validation; invalid manifests fail with useful messages.

### 2 — Make one image playable

Build the renderer, behavior library, normalized input layer, and mapping evaluator against the prepared flower fixture. Add keyboard/mouse/on-screen controls first, then MIDI selection, Learn, disconnect handling, and panic/reset.

Exit: three independent image regions respond with appropriate motion; continuous controls are smooth and note releases work correctly. Target input-to-visible-response below 50 ms on a documented reference laptop at a 1280 × 720 preview.

### 3 — Prepare an unseen image with AI

Wire the selected provider adapters into asynchronous jobs. Add mask previews, simple click-based region correction, preparation progress, bounded retries, and mapping explanations. Allow a motion request and selective mapping regeneration.

Exit: a fresh upload produces a valid image-specific scene without a developer editing its manifest. At least two visually distinct image categories succeed; unsuitable extraction is shown honestly and remains correctable.

### 4 — Capture, replay, and save

Implement takes, fixed-step replay, scene revision snapshots, local bundle export/import, and asset validation. Establish timing with a known event sequence before connecting the video encoder.

Exit: the same take produces the same parameter states and particle counts at sampled timestamps after reset and reload.

### 5 — Export and demonstrate

Implement bounded frame export, codec fallback, progress/cancel, and error recovery. Polish the paste-to-play flow, mapping legend, and stage layout. Add the three licensed/original examples and document actual browser/device results in `docs/demo-validation.md`.

Exit: export a 10-second performance to a playable downloadable video containing exactly 300 frames at 30 fps. Verify duration, dimensions, representative frame alignment, and playback in a separate video player.

## Validation and release gate

- Unit checks: event normalization, note identity, response curves, mapping composition, schema validation, seeds, and fixed-step timing.
- Integration checks: malformed AI output, mask alignment, invalid assets, failed/cancelled jobs, and project reload.
- Browser checks: paste/upload → prepare → mouse/keyboard performance → record → replay → export; include MIDI-denied and unavailable-codec paths.
- Hardware check: one real MIDI keyboard/controller and, where available, a DAW virtual MIDI port. Synthetic MIDI tests do not establish hardware latency.
- Visual checks: inspect all three fixture categories at rest and maximum permitted motion for holes, halos, incorrect overlap, and clipping.
- Export checks: compare preview/replay/export at selected event timestamps and measure frame count, dimensions, and duration. Do not require identical compressed pixels.

The demo is ready when an unseen image becomes playable with meaningful automatic mappings, the user can correct one poor mapping, and a recorded take exports successfully. Model latency and hardware measurements must be reported from actual runs rather than assumed.

## Main risks and decisions

| Risk | Initial treatment |
| --- | --- |
| Foreground movement reveals missing background | Inpaint once; cap deformation; retain original for comparison |
| AI proposes unsuitable motion | Bounded behavior vocabulary, confidence, region correction, selective regeneration |
| Automatic mappings feel arbitrary | Image-specific explanations, musical input roles, visible controls, MIDI Learn |
| Large assets exhaust GPU or export memory | Image/region/particle budgets, disposal, short takes, bounded encoder queues |
| Provider latency or failure blocks playing | Cache completed preparation, keep prior scene, offer bundled examples and explicit fallback |
| Live and exported animation diverge | One fixed-step runtime, frozen take snapshots, seeded randomness |

Outstanding implementation decisions: exact hosted model/provider combination, measured processing budget per image, reference laptop, and supported export codecs on that machine. These belong to milestone 0 and do not change the proposed product scope.

## Technical references

- [Three.js documentation](https://threejs.org/docs/): scene rendering and animation primitives.
- [Web MIDI API](https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API): browser MIDI access and permission requirements; confirm current compatibility during validation.
- [Mediabunny media writing guide](https://mediabunny.dev/guide/writing-media-files): explicit media timing and WebCodecs integration.
- [SAM 2 reference implementation](https://github.com/facebookresearch/sam2): image segmentation capabilities and deployment requirements.
- [PhysGen research and demo](https://stevenlsw.github.io/physgen/): image understanding and controllable dynamics; its real-time browser demo excludes generative refinement.

Library roles above are supported by these references. The combined architecture, mapping policy, limits, and milestones are proposed engineering decisions for Visual.
