# Pattern grid

The reference is [I built my own motion graphics app](https://www.youtube.com/watch?v=edUOvt6Y5ts), by Designer In Japan. Its English transcript was retrieved with [youtube-relay-mcp](https://github.com/gabros20/youtube-relay-mcp). The transcript ends mid-sentence near the video's end; the workflow explanation is present.

Anton replaces manual Figma exports, Blender placement, shader wiring, and keyframe timing with a reusable system. Figma compositions use a 20-pixel grid. A plugin exports PNG assets, positions, colors, and animation defaults in JSON. A browser app controls procedural pattern density, proximity, placement, and animation previews. It renders three transparent PNG sequences, which a Blender plugin imports as stacked planes. The reusable design system generates the motion instead of requiring each title card to be animated manually. See the [PatternGen source and workflow](https://github.com/halfof8/patterngen-oss).

## Depth

Pattern scenes are built like a 3D title scene: a tilted grid of solid cards, solid motif blocks at different depths, and a camera that moves through the space. The browser preview and Blender use the same values from `src/pattern-grid.ts`. Three settings control it; projects saved before they existed get the defaults.

- **Camera** (default **Push in**). The field of view is 30°. Each move goes there and back once every 20 seconds of engine time, so it never runs out in a long take. The **motion** macro adds a small drift on top.
  - **Still** looks straight at the grid from the distance that frames it exactly.
  - **Push in** moves toward the grid to 55% of that distance and rises slightly.
  - **Orbit** swings about 34° to each side.
  - **Fly-by** passes from left to right at 72% of the distance, panning to follow the grid.
- **Tilt** (0–45°, default 18°). The whole grid turns to one side by the tilt and leans back by about a third of it.
- **Blocks** (default on). Each motif becomes a solid block with the motif on its front face. Its size (45–80% of the card), depth (0.08–0.38 units) and height above the card (0.08–0.83 units) are seeded per tile. Blocks ride on their card, so played cards carry them toward the camera. With Blocks off, motifs are flat plates 0.07 units in front of the card.

How cards move:

- **Z travel.** Resting cards sit on staggered layers 0.03–0.12 units in front of the grid. A played card rises by up to 0.3 + 1.5 × the **depth** macro and grows as it approaches the camera.
- **Solid cards.** Each card has a 0.05-unit body with dark sides. The preview lights the bodies and blocks. Blender adds a sun light, so cards and blocks cast shadows on each other.

The camera depends only on engine time, so live play, replay, video export and baked Blender keyframes all match. Reduced motion keeps the camera still in front of the grid; the tilt stays.

Mouse moves and clicks are picked on the tilted grid as the camera currently sees it, so waves start under the pointer. The browser draws pattern cards in a second perspective pass on top of the flat layers. In scenes that mix modes, the pattern zones no longer line up with the flat zones.

PatternGen's video ([I built my own motion graphics app](https://www.youtube.com/watch?v=edUOvt6Y5ts)) shows the same idea: the add-on adds no Z motion of its own; its depth comes from flat planes placed at angles inside a Gaussian-splat scan of a street, a camera flying along a path, and solid blocks around the title plane.

## Use

1. Bring an image, select **Pattern grid**, and choose **Create pattern grid**. It runs locally without OpenRouter. Alternatively select Pattern grid on an existing scene to retain its existing zones and mappings.
2. Adjust columns, rows, pattern density, gap, and stagger. Regenerate changes the deterministic seed. The grid supports 12–768 cards; six separate banks on new uploads map notes and CC1–6. Existing scenes keep their original mappings.
3. **Edit in PatternGen** opens the actual vendored app. **Send image tiles to PatternGen** transfers individually cropped tiles snapped to its 20-pixel grid. Adjust density, proximity, colors and motifs, generate, reposition, and preview. **Return artwork** transfers the current rendered frame back as a 1920×1080 image and splits that composition into playable cards. Returning a frame flattens PatternGen's animation; the instrument adds its own live card animation.
4. **Send to Blender** creates a new scene through the Blender MCP server on localhost:9876, preserving existing scenes. It creates solid photograph cards, a floating motif plane per selected card, packed images, a perspective camera, a sun light, and a main-thread polling timer. Start Blender MCP before connecting. The local Visual API must remain running on port3001 (or configured PORT).
5. Play MIDI, A–K, and pointer gestures. Transform packets stream at about12Hz; Blender polls at15Hz. Notes/CC lift banks toward the camera and turn them; the camera pose streams with the card transforms; mouse motion and clicks create local waves. Macros adjust intensity, speed and relief. Disconnect stops updates; changing grid, mappings or seed disconnects to avoid applying transforms to a different layout. Reconnect creates a fresh scene. The bridge is a visual performance preview, not sample-accurate audio synchronization.
6. Record a take for deterministic replay and normal browser video export. **Download Blender scene + take** exports a Python script with packed image data and sampled card and camera transforms at30fps. Run it in Blender's Scripting workspace. It creates a new scene with baked keyframes without requiring the API or MCP afterward. With no pattern take, the button exports the current static scene. Save from Blender to produce a .blend file.

For PatternGen's original timed reveals, use its **EXPORT** button and import the resulting ZIP with the preserved [upstream Blender add-on](../integrations/patterngen/blender-addon/README.md). This retains all three image-sequence layers; those layers are raster planes, not reconstructed solid geometry.

The live bridge only accepts fixed scene/transform payloads and invokes a fixed importer, never browser-provided Python. Sessions use random IDs, expire when updates stop, and are limited to four. The API binds to127.0.0.1 and rejects foreign browser origins. Blender is changed only when connecting or running an exported script. A real MIDI device was not available during automated testing; normalized CC events, keyboard, pointer input, replay, and the actual Blender bridge are verified separately.
