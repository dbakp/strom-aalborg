# STRØM: free roam. Shared contract for everybody who builds a part

STRØM is a street racer in the real Aalborg (three.js r180 vendored in lib/, WebGL2, ES modules, no build step, no network). New: **free roam**. The player drives anywhere in the city, stops, gets a camera that looks around freely, and the city must be so alive and so nicely made that people film it and send it to friends. Bar: Need for Speed Underground 2 / modern city games. Ages 7 to 70. Runs on phones and on an Intel laptop chip at 57 fps, 2340x1236, where the race already uses about 280 draw calls and 1.2 M triangles.

## Ground rules
- Work ONLY in your own worktree (path in your task). Write only the files your task names. Commit there. Never touch /home/claude/ev itself, nor other worktrees. Never publish anything, never use the Chrome or remote-device tools, never read outside /home/claude.
- Machine: 2 cores, 8 GB, no GPU (SwiftShader stills only). Run browsers through the lock so only one runs at a time: `flock /tmp/browser.lock timeout 280 node test/...`. Do not leave browsers or servers running, except your own test server on your own port (`node test/serve.mjs <worktree> <port>` started with setsid nohup in its own call).
- Performance is a feature: instancing, few draw calls (budget in your task), typed arrays, no garbage per frame, no allocations in hot loops. Update instance buffers with addUpdateRange like class Bunch in js/props.js.
- Shaders: materials must go through `hook(mat)` from js/gfx.js (gives haze, street lamps, headlights, sky light), `lite(mat)` first when `q.taps` is set. Never use float hashes at cell corners (`fract(p*123.34)` style); use the integer hash as in js/gfx.js h21. Additive glow uses the blending set as in js/life.js so alpha (a reflection mask) stays untouched. Materials for people etc. need `customProgramCacheKey`.
- Code style: compact like the rest, one short comment per idea, no em dashes, no "AI words". No real brands, logos, real people or known characters anywhere. Everything is modelled in code.
- Coordinates: metres. x east, z south, y up. Heading a: 0 = north, clockwise; forward = (sin a, 0, -cos a). A mesh that faces -z at rotation 0 gets rotation.y = -a.
- Night: `U.uNight` 0..1. Lamps, windows and headlights matter most there. Season: `JUL` from js/life.js is true in December (snow, hearts): dress people for winter then.
- Look at your work in stills, critically, from 3 m, 15 m and 60 m, by day and by night, and iterate until you would put it in a trailer. Say honestly what is weak.

## Data
- `assets/streets.json` (made by data/streets.py): `n`: nodes [x,z]; `e`: edges [from, to, kind, width m, oneway 0/1, bridge 0/1, stone 0/1, [x,z,x,z... inner points]]; kind 0 big road, 1 collector, 2 residential, 3 service, 4 pedestrian street, 5 footpath, 6 cycle path. `sig`: [x,z,0 traffic light | 1 crossing]; `places`: [0 square | 1 park | 2 market, [x,z,...polygon]]; `box` [x0,z0,x1,z1]. Danish traffic: drive on the right.
- `assets/solid.png`: grey 1536x1536, 2 m per pixel, pixel (i,j) centre at x = -1649+2i, z = -1121+2j; value (v-128)/10 = metres to the nearest wall or water (positive = free).
- Ground height: `land.h(x,z)` (class Land in js/city.js). On Limfjordsbroen the deck height comes from the bridge track. In the game you get a function `ground(x,z)`.

## Interfaces (fixed: the core in js/roam.js, written by the lead, calls exactly these)
### js/town.js (no three.js, no DOM; runs in node)
`export class Town { constructor(streets, { ground, solid, seed, cars, people, bikes, lights }) ; step(dt, focus, players) }`
- `focus`: {x,z,a,v} where the player is; life exists within ~170 m of it (more ahead than behind), is created out of sight (>95 m away or behind the camera >45 m) and recycled. `players`: array of {x,z,a,v,hw,hl}.
- `town.cars`: fixed-length pool of objects { on, kind:'car'|'van'|'bus'|'taxi', id:'lyn'|'klit'|'fjord'|'rav'|'storm', color:int hex, x,y,z,a,v, steer, brake:0..1, blink:-1|0|1, spin (wheel angle), len (half length), hit(ix,iz,force) }.
- `town.people`: pool of { on, x,y,z,a, v (m/s), pose:'walk'|'stand'|'run'|'sit'|'wave'|'phone'|'photo'|'dodge', seed:int, look (head turn rad, towards the player's car when it is near), t (own clock) }.
- `town.bikes`: pool of { on, x,y,z,a,v,seed,lean, spin, bell }.
- `town.lights`: [{ x,z,a, state:'g'|'y'|'r' }].
- `town.events`: array the core empties every frame: { k:'honk'|'bell'|'shout'|'cheer'|'hit', x,z, who }.
### js/people.js
`export class Folk { constructor(scene, q, max) ; draw(list, cams, dt) }`: draws an array shaped like `town.people` (skip !on), and `export class Riders { constructor(scene, q, max); draw(list, cams, dt) }` for `town.bikes`. Also `export function spectators(...)` replacing `person()` in js/props.js for the race crowd (same instancing approach as there: matrix + colour + pose variant), so races profit too.
### js/fleet.js
`export class Fleet { constructor(scene, cars, q, place) ; draw(list, cams, night, dt) }`: draws `town.cars`, all kinds.
### js/stuff.js
`export class Stuff { constructor(scene, place, q, streets, solid, ground, avoid) ; update(cams) ; near(x,z,r) -> movable objects ; step(dt, cars) }`: benches, bins, bike racks, café tables, stalls, bus stops, signs along ALL streets and squares; light things can be knocked over by a car.
