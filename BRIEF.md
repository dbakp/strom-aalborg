# STRØM: shared brief (read all of it)
STRØM (Danish: electric current, and the current in the fjord) is a street racing game in the browser with original electric cars on the real
streets of Aalborg, Denmark (real building outlines, streets, trees and lamps from OpenStreetMap). Six cars on the grid, or two players on a split screen, desktop and phone.
Quality bar: people should ask "this runs in a browser?". REALISTIC, not cartoon: physically based materials, believable proportions, restrained colour,
cinematic light. Tracks: (1) harbour front loop at night, just after rain, wet asphalt full of reflections; (2) sunset sprint down Vesterbro, over Limfjordsbroen; (3) tight old town lap in low
morning sun; (4) green hills of Hasseris and Skovbakken on a clear afternoon.
No real car brands, no logos, no recognisable copies of real cars. Everything is made in code; no external files.
## Tech
- Plain ES modules, no build step, no minifying. `import * as THREE from '../lib/three.module.min.js'` (r180 core only, no addons). WebGL2.
- Metres. Y up. North is -Z, east is +X. Vehicles face -Z, their right is +X, origin on the ground between the wheels.
- Must also run on phones: merge everything rigid, few draw calls, no per-frame allocation in updates, deterministic (own rng with seeds, no Math.random at build).
- Scene is linear HDR; the game does ACES tone mapping afterwards. Preview with ACESFilmicToneMapping, a directional light and a PMREM environment you generate yourself (a sky gradient plus bright horizon band and some lit windows makes good car reflections).
- Haze, far shadows and lamp light are injected by the game into every material through onBeforeCompile (it chains yours). Use MeshStandardMaterial / MeshPhysicalMaterial (or patches of them), vertex colours where useful. Export `MATERIALS` (array of all materials you use).
- Server: http://localhost:8124 serves /home/claude/ev. Playwright: `const require=createRequire('/opt/npm-tools/node_modules/');const {chromium}=require('playwright')`, launch args `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`. No GPU: render single stills (960x540), never a running loop. 2 cores shared by several people.
- LOOK at your own renders with Read, criticise like an art director and fix. At least 5 rounds. Save a working, importable version early and keep it importable.
- Only write your own files and test pages under test/. Do not spawn agents. No em dashes in any text.
