# PatternGen integration

Vendored from https://github.com/halfof8/patterngen-oss (MIT; see LICENSE), retrieved 2026-11-23. The original Blender PNG-sequence importer is preserved in blender-addon/.

Local changes: seven original SVG motifs, Vite base URL for /patterngen/, responsive embedding styles, and a same-origin postMessage bridge. Visual sends cropped image tiles; Return artwork renders the current composition to a 1920×1080 PNG. Upstream EXPORT still produces the three animated transparent PNG-sequence layers.

The built web app is committed in ../../public/patterngen so normal installation requires no additional build. Rebuild after editing:

```sh
npm ci --prefix integrations/patterngen
npm run build:patterngen
```

Requires Node 24+. The host app accepts return messages only from its editor iframe and the same origin. Transfer stays on the local machine.
