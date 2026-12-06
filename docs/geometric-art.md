# Geometric Art mode

Geometric Art is an original still-image composition mode inspired by the workflow of [GEOMETRIC Pro](https://geometric-art.com/en/pro). It is scene-wide: the app's regions guide subject emphasis, protection and MIDI response, while the whole image is rendered as one artwork.

Choose **Geometric Art** above the canvas. For a new image, choose Geometric Art in the image preparation dialog; it builds locally without an API key. The mode extracts luminance and Sobel edges, selects strong contour points, and builds a seeded look from source colors. The editable panels cover contours, nodes, connection systems, motifs, circle chains, grids, spectral curtain, portrait window, dither print, pixel memory, palette and motion. Each enabled effect has timeline-driven motion. The source image stays still. **Freeze artwork** fixes the generated effects at time zero.

**Randomize all** creates a new seeded combination of palette, effects, geometry, surface and motion settings. It preserves the source, subject and face controls, and freeze state. Undo and redo step through recent look edits. The source image and output settings do not change.

The look selector provides four built-in starting points. Name and save a custom look to keep it in this browser; saved looks can be applied to another image. They contain settings, not source media.

Select **MIDI Learn** beside Randomize CC and move a CC control. A value crossing 64 generates one look; a value of 48 or below rearms it. Region CC mappings remain available. During a recording, each randomized look is stored as an explicit event, so replay and the fixed 30 fps video export show the same sequence. Projects store the current look and the recorded take.

The first release uses still images and existing regions, with a manually positioned face protection area. It does not import video or audio and does not download object or face detection models. Rendering uses an internal canvas up to 1024 pixels on the long edge, scaled into the output frame.
