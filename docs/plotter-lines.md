# Plotter Lines mode

Plotter Lines is a local still-image mode using the [Pintr](https://github.com/javierbyte/pintr) generation core, vendored from commit `7581cb42f23038d5a080b5611f9e8d1155c38e40` under its BSD 3-Clause license. The license is retained at `src/vendor/pintr-core/LICENSE`. This is an integration, not an endorsement by Pintr's author.

Select **Plotter Lines** above the canvas, or choose it when bringing in a new image. No AI key is required. The image is prepared at up to 1080 pixels on the long edge. Adjust Lines, Contrast, Definition, Single Line and Stroke Width. Advanced settings cover framing, padding, image extension, vignette, smoothing and transparent downloads. Source and generation changes rebuild the drawing; lowering Lines reuses previously generated coordinates.

The drawing reveals once over six seconds and then holds. MIDI Learn assigns a global CC to reveal amount. After the first value arrives, the CC controls the visible fraction until Reset. Notes briefly pulse the already revealed ink inside their mapped region. Recording captures MIDI and note events; replay and video export use the same seed and engine timeline.

PNG, SVG and TXT downloads contain the **complete configured drawing**, even when the preview is partly revealed. PNG and SVG can use transparent or white paper. TXT uses top-left-origin `x,y` rows and a blank line between disconnected paths. The existing project format stores source image and plotter settings; it does not store a duplicate line buffer.
