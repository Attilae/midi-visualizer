# Demo validation

## Pattern grid camera moves, tilt and blocks on December 6, 2026

Based on the PatternGen video: frames from 0:41 and 3:25–4:25 show flat title planes placed at angles in a Gaussian-splat scene, a camera flying along a path, and solid blocks around the title plane. Pattern scenes now have three optional settings: `camera` (`still`, `push`, `orbit`, `flyby`; default `push`), `tilt` (0–45°, default 18) and `blocks` (default true). Older projects load with the defaults. Camera moves repeat there and back every 20 s of engine time. The grid is tilted in the world: a root group in the preview and a `Pattern Grid` empty in Blender. Motifs become solid blocks with seeded size, depth and height. The mouse is picked on the tilted grid by raycasting from the pattern camera.

Two Blender fixes:

- The camera was rolled whenever it was off-centre, because `to_track_quat` keeps world Z as up while this scene uses Y. The earlier renders from today were rotated 180°. The camera now uses an explicit look-at with +Y up, which matches three.js.
- Card rotations now use three.js order `ZYX`, which matches Blender's `XYZ` Euler order.

- `npm test`: 81 tests pass. The new ones cover legacy defaults, the tilt angles, each camera move and its cycle, seeded block ranges, and blocks in or out of the Blender payload.
- `npm run lint` passes. `vite build` and the server bundle succeed. `tsc --noEmit` reports only the existing `tests/browser/fracture-grid.spec.ts` error.
- `tests/browser/pattern.spec.ts` and `studio.spec.ts`: 4 passed, 1 skipped (the live Blender MCP test).
- Blender 5.1.1, headless: 12-second takes with push, orbit and fly-by, rendered at frames 1, 90 and 300 in EEVEE. All views are upright, the grid is tilted, blocks cast shadows, and the camera moves as designed.
- Desktop Chrome: preview screenshots of push, orbit and fly-by on the Botanical example, with D held, match the Blender look. There were no page errors.
- The file preview was regenerated.
- Not checked: the live Blender MCP bridge, a real MIDI device, and whether mouse waves start exactly under the pointer on the tilted grid.

## Pattern grid depth on December 6, 2026

Pattern cards now move in real depth. Before this change, cards moved at most about 0.2 units on Z, and an orthographic camera hid that movement in the browser and in Blender. Lifted cards also shrank. Both now use a shared perspective camera (30° vertical field of view) that frames the grid exactly at rest and drifts slowly with the motion macro. Played cards rise by up to 0.3 + 1.5 × depth toward the camera. Resting cards sit on staggered layers. Cards are 0.05-unit slabs, and motifs float 0.07 units in front. Blender adds a sun light, and photographs use a lit material with some emission. The camera streams through the bridge (`{ poses, camera }`) and is baked into exported takes as keyframes. PatternGen's upstream add-on was checked (commit 71a3590): it has no Z motion, only three static planes 0.1 m apart. No schema change; existing pattern takes replay with the deeper motion.

- `npm test`: 79 tests pass, including new checks for lift toward the camera, staggered resting layers, framing at rest, deterministic camera drift, and a perspective camera in the Blender script.
- `npm run lint` passes. `vite build` and the server bundle succeed. `tsc --noEmit` still reports only the existing `tests/browser/fracture-grid.spec.ts` (`toDataURL`) error.
- `tests/browser/pattern.spec.ts`: 2 passed, 1 skipped (the live Blender MCP test needs `TEST_BLENDER`). This includes exporting a verified pattern video.
- Blender 5.1.1, headless: a script exported from a 2-second take (CC2, note 66 and a mouse burst on a 960×540 test image) built 160 cards with a perspective camera and camera keyframes. Card Z ranged from 0.03–0.12 at rest to 0.68 while played. EEVEE renders show dark card sides and shadows cast by lifted cards and motifs.
- Desktop Chrome screenshots of the Botanical pattern grid at rest and with keys D and G held show played cards lifting with visible sides. There were no page errors.
- The file preview was regenerated.
- Not checked: the live Blender MCP bridge (the MCP server was not running) and a real MIDI device.

## Add and remove regions on December 5, 2026

Added **+ / −** buttons to the 03 / MAPPINGS header. **+** adds a region (up to the schema limit of 6) with a unique id, a free colour and a default square outline. It is selected and inherits the selected zone's `mode`, so a new zone in a mesh scene is a Triangle mesh zone. **−** removes the selected region and keeps at least one. Both are disabled while recording, replaying, exporting or preparing, and hidden in isometric scenes and the whole-scene modes (geometric, plotter, fracture-grid, line-art). No schema change.

- `npm test`: 77 tests pass. `npm run lint` passes. `tsc --noEmit` reports one error in `tests/browser/fracture-grid.spec.ts` (`toDataURL`), in a file this change did not touch.
- Playwright in installed desktop Chrome (`channel: 'chrome'`, set in a temporary config outside the repo): the new `tests/browser/regions.spec.ts` (mesh zone, add, inherited mode, note, remove, no page errors) and both studio tests pass. Playwright's own Chromium is not installed on this machine.
- The file preview was regenerated. Screenshots of the dev server and the `file://` preview (Botanical example) both show "Region 4" as Triangle Mesh, with the mosaic drawn inside its square.
- Follow-up the same day, after `npx playwright install chromium`: the full suite (`npm run test:browser`, default headless shell) gave 13 passed, 4 failed. Three particles tests timed out at 60 s, as noted on November 23 for software WebGL. The pattern-grid PatternGen test failed a 5 s `toContainText` while running alongside them, and passed 3 of 3 runs on its own. In desktop Chrome (`channel: 'chrome'`) all 17 browser tests pass in 25 s. `playwright.config.ts` now sets `channel: 'chrome'`, and `npm run test:browser` passes all 17 tests (24 s).
- Not checked: recording and exporting a take that includes an added region, and saving and reloading a project after adding regions.

## Gather particle behavior on November 23, 2026

Added a `gather` particle behavior, inspired by a study of the Gather 聚 Lite site (ideas only, no code copied). Each zone gets a second, "gathered" layout. Inside the zone, grains are redistributed by importance: brightness and edge contrast draw many grains, and flat shadow draws few. The grains and the importance walk both follow a Hilbert curve, so each grain travels a short distance. Each note flies the zone's grains between the photo and the gathered layout. Hits harder than velocity 0.75 swarm (any grain at any moment); softer hits melt (bright grains first). Velocity sets the splash. The flight is closed form in engine time, and a new note picks up the previous flight from wherever it is. The particle control frame grew from 72 to 120 floats to carry two flights per zone. `gather` is a new optional enum value, so older projects still load.

- `npm test`: 58 tests pass. The new ones cover the schema value, the gather notes bypassing impulses, toggling to the gathered layout and back, melt or swarm by velocity, the previous flight being kept, identical replay, panic clearing flights, grains staying inside their own zone, a deterministic layout, and grains crowding onto bright detail.
- `npm run lint`, `tsc` and `npm run build` pass. The file preview was regenerated.
- Playwright in installed desktop Chrome (`channel: 'chrome'`): all 9 browser tests pass. A new particles test checks that gather GPU checksums are bit-identical at 30 and 60 fps, including a second note landing mid-flight. It also checks that grains really move, and that after the return flight they match a `hold` zone with the same notes bit for bit.
- In the default Playwright headless shell (software WebGL), the particles export test times out at about 3% of export, and the determinism test nearly hits the 60 s limit. Both pass in desktop Chrome.
- Visual check through screenshots of the Botanical example: the photo at rest, a splash, mid-flight, and a gathered pointillist flower with bright petal outlines.
- Not checked: physical MIDI hardware, a live OpenRouter request that picks `gather`, and other GPUs.

## Image as particles on November 22, 2026

Implemented the third mode, following [particles research](particles-research.md). A GPU simulation runs in float render targets and does exactly one pass per 1/120 s engine tick, driven by per-tick control frames. Particles are seeded and snap home exactly. Trails run on a fixed 30 Hz tick clock. AI zones become per-particle zone IDs, and each zone has a behavior, release amount and lifespan. The schema additions are optional, so older projects still load.

- `npm test`: 45 tests pass. The 11 new ones cover schema back-compatibility, range checks, behavior inference, grid sizing, control frames that are identical at 30 and 60 Hz render cadence, impulse timing, panic epoch reset, the queue bound, and zone rasterization with smaller zones winning overlaps.
- `npm run lint` and `npm run build` pass. The file preview was regenerated.
- Playwright in installed desktop Chrome (`channel: 'chrome'`), against an isolated Vite server: all 4 browser tests pass.
  - `particles.spec.ts` replays a 2 s take on the Botanical example (about 150k particles). The GPU state checksum is **bit-identical** at 30 and 60 fps render cadence and in a separate WebGL context, which is how export renders. More than 1,000 particles are free while notes are held, and fewer after release.
  - Particles-mode record and 1080p export produces a verified video.
  - The existing matter export test now allows 45 s for export; the default 5 s expect timeout was too short.
- Visual check through screenshots: the image is intact at rest, zones dissolve along a front while a key is held, and the image reforms after release. Landscape shows curl water, depth ridges and a vortex sun.
- Not checked: other GPUs and drivers (the checksum may differ across hardware), the half-float fallback path, physical MIDI hardware, and a live OpenRouter request that returns the new particle fields (planner changes are covered by type checks only).

Validated November 20, 2026, on macOS arm64 with Node.js 24.14.0 and the installed desktop Google Chrome. Quantitative hardware latency and GPU model were not measured.

## Expressive animation modes on November 21, 2026

Implemented Living photograph (masked water/cloud/cloth/foliage/elastic motion with rigid protection) and Image as matter (approximately 9,000 image-colored particles, drag attraction, localized impulses, return springs, optional velocity trails). Mode, material, flow direction, damping, and grab events are preserved in scene/take contracts; older projects remain accepted.

- Build and lint pass. The suite now has 34 passing tests, including deterministic particle replay at different render cadences, impulse return, rigid protection in simulation, disabled particle regions, reset/release, legacy material inference, and API mode propagation. Provider requests remain mocked.
- Opened the regenerated self-contained preview in desktop Chrome. Verified both modes render, mouse dragging and keyboard notes move image-colored particles, and trail style is selectable. Recording freezes mode and mapping controls.
- Recorded and exported Living photograph at 1920 × 1080 / 30 fps: **197 verified frames, 6.57 seconds, MP4**.
- Recorded and exported particle trails at 1920 × 1080 / 30 fps: **566 verified frames, 18.87 seconds, MP4**. Opened the result in the native in-app video player and visibly confirmed the particle image and playback controls.
- The server-backed Playwright suite was updated for the material controls and particle export. It could not run here because local HTTP/tsx IPC listeners are sandbox-blocked. The browser checks used the file preview instead. No physical MIDI device or new paid AI request was used for these checks.
- Mask quality is still approximate. Living mode samples the intact source through bounded displacement; it does not reconstruct hidden backgrounds or generate full 3D geometry. GPU/codec differences can change compressed pixels.

## OpenRouter migration on November 21, 2026

The backend now uses OpenRouter Chat Completions, `OPENROUTER_API_KEY`, and `OPENROUTER_MODEL` (default `openai/gpt-4.1`). The UI, setup example, and provider documentation use the new configuration. The original November 20 browser results below remain historical checks of the unchanged rendering/export pipeline.

The migration suite has 25 passing tests, including the authenticated image/schema request, model selection, one bounded repair retry, credit/auth/rate errors, in-body provider errors, filtered/truncated responses, cancellation, and protection against reusing legacy OpenAI credentials. These provider tests use mocked HTTP responses; no live OpenRouter call or model quality benchmark has been performed. The build, lint, and standalone preview are regenerated for this migration.

## Automated checks on November 20

- `npm test`: 14 tests pass across engine determinism, overlapping/repeated MIDI notes, channel-filtered CC, smoothing, panic, protocol normalization, scene validation, image decoding, job lifecycle, external-origin rejection, and mocked OpenAI request/retry/error handling.
- `npm run lint`: passes, including React hook checks.
- `npm run build`: TypeScript and browser/server builds pass. The build currently warns about the main graphics bundle size. The video codec library is loaded dynamically when exporting.
- Two Playwright flows are provided for the server-backed UI: record/export verification and example/mapping editing. They were not run in this session because the execution sandbox cannot open local listening ports.

## Actual Chrome checks

Used the generated self-contained preview, opened as a local file, without an HTTP server.

1. Loaded the botanical image, its three regions, the Three.js canvas, source preview, mapping inspector, and performance controls. Visually inspected the studio and scene.
2. Exercised the on-screen note controls and native keyboard input while recording.
3. Confirmed Record changes to Stop, scene/mapping edits are disabled during a take, and recording produces an enabled Replay/Export action.
4. Confirmed the full-length take automatically stops at 30 seconds.
5. Completed a real browser video export at **1920 × 1080, 30 fps, 30 seconds**.
6. Reopened the generated MP4 bytes with Mediabunny. Its video track passed the exporter’s checks for **900 encoded frames**, **30.00-second duration**, and **1920 × 1080 dimensions**.
7. Opened the exported MP4 in the in-app native video player. Playback advanced and showed the rendered flower scene, with a 30-second duration. This verifies a real playable encode, not just a progress indicator.

An earlier 7.57-second export also completed. Its native Save dialog appeared, but Save remained disabled in the managed environment; the dialog was cancelled. A file written through the browser’s native download dialog was therefore not verified. The final interface now presents the encoded video and verified metadata before the separate Download action.

## Environment issues resolved or contained

- Shell `node --version` and npm script resolution used different Node installations. Checks explicitly used the installed Node 24 runtime. README and `.nvmrc` require Node 24.
- Restricted npm network access omitted the bundler’s macOS native dependency. Its official registry archive was retrieved and its lockfile integrity restored; the production build succeeds. Standard network-enabled `npm ci` should install this optional dependency normally.
- Unicode in an SVG fixture broke `btoa`. Fixtures now use UTF-8-safe SVG data URLs.
- Keyboard shortcuts initially ignored input when Record retained focus. Performance letters now work with buttons focused while remaining suppressed in editable fields and dialogs.
- The sandbox blocked local HTTP and tsx IPC listeners. Automatic approval review rejected server escalation because escalation is disabled. The self-contained preview allowed actual browser rendering and export checks without opening a port.

## Still unverified

- Live OpenAI requests, real image recognition/outline quality, request cost/latency, and provider-specific retention behavior. No key was supplied for this project; the integration tests use an explicit test planner or mocked HTTP response.
- Dedicated pixel-mask segmentation and generative background repair; neither is implemented yet.
- MIDI hardware/virtual ports, permissions, disconnects in an actual hardware session, and end-to-end MIDI latency. Protocol and engine behavior have unit coverage.
- Windows/Edge, mobile layouts on a device, fallback WebM encoding, export cancellation in the browser, project download/reload through native file dialogs, and arbitrary-image manual editing through the browser.
- Pixel-level preview/export alignment comparisons and a standalone external video player beyond the browser’s native player.

These are limits on verification and first-version scope. They do not turn the prepared examples into evidence of a working AI extraction benchmark.
