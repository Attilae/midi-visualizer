# Visual

Turn an image into a playable visual instrument. OpenRouter proposes object outlines, motion, and MIDI mappings; Three.js runs the scene locally. Play with MIDI notes/CC, the keyboard, mouse, or on-screen keys, then record and export a silent video.

Nine real-time modes are available: **Living photograph** uses feathered material masks, anchored springs, flowing water and drifting clouds while protecting rigid subjects. **Image as matter** samples the image into approximately 9,000 colored particles that disperse, follow drag gestures, and return to their original positions; switch between grains and velocity trails. **Image as particles** turns every pixel into a GPU point cloud (about 150,000 points at 16:9, up to 262,144) with brightness as relief. Playing a zone dissolves it along a front into flowing, glowing particles with trails; releasing it reforms the image. Each zone has a particle behavior (hold, curl, explode, vortex, gravity, depth or attract), a release amount and a lifespan, which the AI proposes and you can edit. See [particles research](docs/particles-research.md). **Triangle mesh** turns zones into a low-poly Delaunay mosaic (drawn with [Pts.js](https://ptsjs.org)) coloured from the photo; notes push vertices and shatter the nearest facets, which settle back. See [mesh mode](docs/mesh-mode.md). **Geometric Art** analyzes a still image into contours, tangent marks, connections, motifs, grids and print layers. Every generated layer moves on the fixed timeline; Randomize All is available on screen or through a learned MIDI CC. See [Geometric Art mode](docs/geometric-art.md). **Plotter Lines** uses Pintr’s seeded, local line generator to draw and reveal a still image, with MIDI CC reveal, note pulses, and PNG/SVG/TXT downloads. See [Plotter Lines mode](docs/plotter-lines.md). **3D Line Art** builds striped columns from image luminance and projects their visible strokes using the approach from [fogleman/ln](https://github.com/fogleman/ln). Notes and MIDI CC turn the camera, Motion controls its orbit, Depth changes its elevation, and Download SVG saves the current view. Region outlines are approximate polygons, not pixel-perfect segmentation or generated 3D. Three original prepared examples work without an API key.

**Isometric illustration** reimagines an uploaded image as a detailed shaded SVG using the Anatomy Asset kit. Choose it in image preparation, then create with OpenRouter. The object is built from 50–120 solid parts grouped into up to six animatable assemblies, each with its own note, CC, anchor and editable motion. Download the named SVG groups, save the editable illustration with the project, or record/export its performance. The **Isometric botanical** example works locally without an API key. Zones can also use living, matter or particle effects on the generated illustration. See [isometric mode](docs/isometric-mode.md).

**Pattern grid** splits an uploaded image into textured 3D cards, adds seeded geometric motifs, and connects the actual local PatternGen editor. Return edited artwork, play the grid with MIDI/keyboard/mouse, stream transforms into Blender through MCP, or export a Python scene with a recorded take baked at 30 fps. No AI key is needed. See [the video summary and Pattern grid workflow](docs/pattern-grid.md).

## Run locally

Prerequisites: Node.js 24 or newer, npm, and current desktop Chrome or Edge. Use `nvm use` if you have nvm installed; `.nvmrc` selects Node 24. Confirm `node --version` before running npm scripts.

```sh
cd visual
npm ci
cp .env.example .env
npm run dev
```

Open **http://127.0.0.1:5173**. The API listens on **127.0.0.1:3001**. Keep the application local; this demo has no hosted authentication or multi-user isolation.

Examples and manual outlines do not require credentials. To enable AI preparation, edit `.env` locally:

```dotenv
OPENROUTER_API_KEY=your-api-key
OPENROUTER_MODEL=openai/gpt-4.1
PORT=3001
```

Restart `npm run dev` after changing configuration. The previous `OPENAI_API_KEY` and `OPENAI_MODEL` variables are no longer used. The model is configurable and must support image inputs and structured outputs through the OpenRouter Chat Completions API. Routing requires structured-output parameter support. Images are sent through OpenRouter to the selected model provider; retention depends on your OpenRouter settings and that provider. Never put a secret in a `VITE_` environment variable. The browser receives readiness and the model name, not the key.

## OpenRouter authentication troubleshooting

If preparation reports a rejected API key, copy a complete key from [OpenRouter settings](https://openrouter.ai/settings/keys) into `OPENROUTER_API_KEY` in `visual/.env`. Standard OpenRouter keys begin with `sk-or-v1-`; do not substitute an API key from another provider or include `Bearer` in the value. Use the full model ID, such as `openai/gpt-4.1`.

Restart the development server after changing `.env`, then reload the browser. Setup and image preparation now show local credential/model-format errors before uploading an image. “Key loaded” confirms configuration format only; OpenRouter still verifies whether the credential is valid and active. See [OpenRouter authentication](https://openrouter.ai/docs/api/reference/authentication) for accepted API-key and access-token formats.

## Try it

1. Start with Botanical, Orbital, or Landscape. These are labelled prepared examples, not AI results.
2. Play **A S D F G H J K**, or use the on-screen keys. Move across the canvas for direction/parallax, click for a localized impulse, and hold and drag to attract particles. Choose the default mode above the canvas, then select a zone and use **Zone mode** to give it any of the three modes independently. For example, keep the flower head as Living photograph and turn the left leaf into Image as matter. Zones set to Default follow the top controls; explicit zone choices stay in place and are saved in projects, recordings, and exports. In matter mode, Cohesion controls how firmly particles return; Dispersion controls impulse size and Turbulence controls sustained flow. The instrument itself makes no sound.
3. Select an image region to change its material response, amount, MIDI CC, channel, enabled state, or inversion. Use **Refine outline**, click at least three points around the object, then **Apply points**.
4. Select **Connect a controller** for Web MIDI. MIDI Learn assigns the next CC to the selected region; it does not infer your hardware's knob names. A reset action clears stuck notes and particles.
5. Choose **Bring an image**, paste an image outside a text field, or drop one on the canvas. PNG/JPEG/WebP inputs must be under 15 MB and no larger than 4096 pixels on either edge. Analysis/render assets are normalized to at most 1536 pixels.
6. Enter an optional artistic direction and choose **Prepare with OpenRouter**. This explicitly sends the image through OpenRouter to the selected model provider via the server. Alternatively choose **Draw manually** to keep it local.
7. Select **Record take**, perform, and stop. Takes reset the scene at their start and stop automatically after 30 seconds. **Replay** uses the recorded scene snapshot; if current mappings differ, the first click restores that snapshot and the second starts playback.
8. Select 1080p or 720p, then **Export video**. A fixed-timeline renderer produces every frame at 30 fps, verifies the encoded file, and presents a playable preview. **Download video** saves MP4/H.264 when supported, otherwise WebM. Export is silent and letterboxes the original aspect ratio.
9. **Save project** downloads the image, regions, mappings, and last take as JSON. **Open a saved project** restores it. Provider credentials are excluded.

Continuous CC control holds its latest value until reset. Where notes and CC target the same region, CC takes priority after it has been moved; Reset returns the region to note control. Keyboard and mouse remain available if MIDI is denied or unavailable.

## Self-contained preview

```sh
npm run preview:file
```

Open [`preview/index.html`](preview/index.html) directly in Chrome. Examples, manual outlines, recording, playback, project files, and video encoding work without an HTTP server. AI preparation is disabled in this mode; use `npm run dev` for the backend. Rebuild the preview after source changes.

## Commands

| Command | Purpose |
| --- | --- |
| `npm ci` | Install locked dependencies |
| `npm run dev` | Run the API and Vite with file watching |
| `npm run build` | Type-check and build browser/server bundles |
| `npm start` | Serve the built application at http://127.0.0.1:3001 |
| `npm test` | Run engine, contracts, MIDI, and API tests |
| `npm run lint` | Run ESLint and React hook rules |
| `npm run format` | Format application, tests, and configuration |
| `npm run test:browser` | Run Playwright browser flows in installed desktop Chrome |
| `npm run preview:file` | Generate the self-contained preview |

For browser automation on a machine that can launch local servers, install Google Chrome, then run `npm run test:browser`. The config uses `channel: 'chrome'` because Playwright's bundled headless shell renders WebGL in software and the particles tests time out there. See [validation results](docs/demo-validation.md) for what was actually checked in this environment.

## Structure

```text
src/App.tsx          Studio interface and performance session
src/engine.ts       Fixed-step simulation, voices, smoothing, seeded particles
src/renderer.ts     Three.js material masks, image-colored grains and trails
src/photo-material.ts  Masked flow and particle shaders
src/particle-sim.ts  Particles mode: GPU ping-pong simulation, one pass per engine tick, trails
src/particle-shaders.ts  Particles mode simulation, point and trail GLSL
src/mesh-geometry.ts  Mesh mode: seeded Delaunay geometry and capped, pure per-frame offsets
src/mesh-layer.ts  Mesh mode: Pts.js CanvasForm drawing on an offscreen canvas, shown as a Three.js texture
src/geometric-layer.ts  Geometric Art: image analysis, seeded layers, canvas animation
src/plotter-layer.ts  Plotter Lines: line drawing, MIDI reveal, and static downloads
src/line-art-layer.ts  3D Line Art: image relief, camera orbit, and SVG download
src/particle-zones.ts  Per-particle home, luminance and zone data from image and regions
src/motion.ts       Material/particle-behavior inference and deterministic particle layout
src/images.ts       Image validation, cutouts, approximate background fill
src/inputs.ts       MIDI protocol normalization
src/fixtures.ts     Original artwork and prepared example regions
src/export.ts       Timeline rendering, encoding, demux verification, download
server/app.ts       Local API, image validation, jobs, cancellation, expiry
server/planner.ts   OpenRouter Chat Completions API adapter and bounded repair retry
shared/schema.ts    Validated scene, mapping, event, take, and project contracts
tests/              Unit/API checks and a separate browser suite
scripts/            Self-contained preview generation
```

No image files are written to the server's filesystem. Preparation jobs and image data live in memory for up to one hour, subject to a six-job budget; closing the server discards them. The frontend downloads the completed scene and explicitly deletes the job. Save a project to retain your work.

## Current limits and next work

- Live OpenRouter output quality and cost still need testing with a configured key. The adapter is tested with mocked provider responses; examples are not evidence of AI quality.
- Outlines are model-proposed polygons. Fine contours, hair, transparency, and overlapping objects need dedicated segmentation. Large displacements can stretch image details; living motion is deliberately bounded to 2.2% of the image. Rigid masks protect overlapping subjects, but contour quality depends on the proposed outline.
- Full 3D reconstruction, generative background repair, and AI revision of existing mappings are not implemented. Mapping locks currently prevent manual control edits; they will also constrain future AI revisions.
- Manual mode starts with one editable region. Adding/removing regions, editing pivots, and editing note ranges through the UI are follow-up work; AI manifests can already specify ranges and pivots.
- Physical MIDI hardware, Windows/Edge, fallback codecs, and quantitative latency need separate validation. Export codec support depends on the browser and device.
- Live rendering is GPU-dependent. Seeded simulation is repeatable; compressed pixels may differ across GPUs/codecs. Projects embed images and can be large.

The original [implementation plan](IMPLEMENTATION_PLAN.md) remains the roadmap. [Provider notes](docs/provider-evaluation.md) describe the current extraction decision and the next benchmark.

## Visual MCP server

The local stdio server works with saved Visual projects. In Visual, use **Save project** and put the JSON file in `visual-projects/` at the repository root. To use another folder, set `VISUAL_PROJECT_DIR` to its absolute path in the MCP client's server environment. The web app and an OpenRouter key are optional.

Configure a stdio MCP client to launch `npm` with arguments `["--silent", "--prefix", "/absolute/path/to/visual", "run", "mcp"]` after running `npm ci`. The silent flag keeps npm output off the protocol stream.

| Tool | Action |
| --- | --- |
| `list_projects` | List JSON file names in the project folder. |
| `inspect_project` | Validate a file and read its scene, zone IDs, MIDI assignments and take summary. |
| `set_midi_mapping` | Change an unlocked zone’s CC, channel, note range or inversion and save a new file. Channel 0 listens on all channels. |

For example, ask your MCP client to “inspect flower.json, set the Petals zone to CC 74 on channel 2, and save it as flower-live.json.” Open the new file in Visual to play the edited scene. Recorded takes retain their original mappings.
