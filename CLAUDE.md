# Nordschleife GT3: how this project works

A private, non-commercial racing sim for an iPad (10th generation), in plain JavaScript with three.js r170 and WebGL 2.
No build step: the folder is the game. It runs from any web server, as a web app on GitHub Pages, and as a Claude artifact.

## Rules that always apply

1. **As realistic as possible.** No simplified or toy-like models anywhere. Every model has to hold up close to the camera.
2. **Find things, do not invent them.** Scans, recordings, surveyed data. Every surface is a photographed PBR material: colour, relief, gloss, cavities.
   Sounds and music are real recordings. Only build by hand what the data describes (house bodies, hedges, signs), and cover it with scans.
3. **At least 40 fps on the iPad at the best graphics.** An optimisation may never be visible.
4. **Nothing pops up, stands up or fades in from nothing.** Distant versions must look the same as near ones and change over where nobody can tell.
5. Guide stripes never show in free roam.
6. Every source is named in the credits (`#credits` in `index.html`) with its licence.
7. This repository is public: no names, addresses or other private details in files or commits.
8. Talk to the owner in short, plain sentences. Say honestly what was not tested on a real iPad.

## Files

| File | What it does |
|---|---|
| `index.html`, `css/app.css` | menu, settings, displays, credits, version label (`#ver`) |
| `js/main.js` | settings (`S`), quality (`BASE` + `QUALITY` + own values = `Q`), sessions, main loop |
| `js/track.js` | the lap as data: `s` along, `d` across, height, surface, walls |
| `js/physics.js`, `driver.js` | car model and computer drivers |
| `js/world.js` | all materials (`MATS`), the one big surface shader, loading of circuit tiles, `cull()` |
| `js/light.js`, `sunmap.js` | sun, sky, haze, shared shader values, shadows of the landscape |
| `js/flora.js` | trees, bushes, grass |
| `js/post.js`, `motion.js`, `res.js` | picture effects, motion blur, automatic resolution |
| `js/gfx.js` | the Graphics tab: one row per setting in `GFX` |
| `js/land.js` | **free roam**: ground, loading of blocks, collisions, parked cars, shadows, cutting the circuit in |
| `js/town.js` | **builds the houses** from short records, in the background thread |
| `js/props.js` | **street furniture**: hedges, walls, fences, rails, lamps, signs, stops |
| `js/roam.js` | map, fast travel, traffic, road look-up, region constants |
| `js/unpack.js`, `worker.js`, `assets.js`, `astc.js` | fetching, unpacking, texture squeezing |
| `js/replay.js`, `video.js`, `aac.js` | replay and film export |
| `sw.js`, `files.json` | offline storage. Written by `tools/app/pack.py`, never by hand |

## Free roam

**Coordinates.** x east, z south, metres. Easting = 355107 + x, northing = 5580564 − z (EPSG:25832), y = altitude − 329.79.
Region: x −7050 … 6774, z −6230 … 5546. Tiles of 512 m (27 × 23), blocks of 2 × 2 tiles in `assets/roam/XX_ZZ.json`.
The outermost columns 00, 12 and 13 are one file each (`c00.json`; `EDGE` in `land.js`, `tools/roam/columns.mjs`), because an artifact holds 512 files at most (now 501).

**Ground.** `Ground` in `land.js` answers the same questions as the lap (`track.js`), with s = x and d = z. `main.js` swaps one for the other (`onto()`).
Where two roads cross above each other, the level nearest to the car's own height counts.

**The seam.** The country has a hole where the circuit runs. `cut()` trims the circuit's own meshes at the edge (`seam.json`).
At the five bridges `hang()` ends barriers at the edge of the bridge. The hole falls into five parts at these bridges: all of them must be kept.

**Detail levels.** All of them follow the setting "Level of detail (LOD)" (`Q.lod`, 50 to 250 %).
- Houses and street furniture: five levels in squares of 51 m. Triangles are sorted from coarse to fine, so each level is the first part of one list.
  `fine` in `town.js`/`props.js`: 0 always, 3 up to 300 m, 1 up to 120 m, 2 up to 45 m, 4 up to 20 m.
- Every house of the region also exists as a plain body (`houses.json`, `skyline()`), shown where a block is not loaded.
  It draws its random numbers in the same order as `house()`, so the colours match: keep both in step.
- Cars: six levels (72,000 to 450 triangles), `RANGE` and `CAPS` in `land.js`. Lamps, benches, plants, tables: three.
- Landscape: full, light and horizon ring. Trees: near and far. Traffic: same cars as the parked ones.

**Vertex format.** 32 bytes: position 3 × float, normal 3 × byte, uv 2 × float, two shorts (/32, /256), four bytes of tone.

**Window pieces** (`w_open`). One flat piece per opening. The shader works out the depth of the reveal and the room behind the glass.
uv holds type, room and depth; half a unit is added on every side so that edge pixels do not read the neighbouring type.

## Building the map again

Everything is in `tools/roam/`. The scripts expect to be in a folder `roam/` inside a working folder, with raw data in `roam/raw/`; paths at their tops need adapting.
`rebuild.sh all` runs them in order (about 8 minutes); without `all` only from the houses on.

`net` roads and heights → `plan` land cover → `split`, `atlas` → `surf`/`all` ground → `house`, `farh`, `special` buildings → `marks` paint and wear →
`props` furniture → `built` bridges and castle → `ptex` signs → `trees` → `farm`, `ring`, `farp` distance → `netx` map → `pk`, `packl` packing.
Cars and garden furniture: `fleet_b.py` (Blender: turns every face to the side it is seen from, drops what is never seen), `smooth.py`, `fleet.mjs`.

Sources: Overture Maps (OpenStreetMap, ODbL), state survey Rhineland-Palatinate (dl-de/by-2-0), Terrain Tiles on AWS, Copernicus Sentinel-2,
Poly Haven (CC0), and the car models named in the credits.

## Traps we fell into

- **A `//` comment in the middle of a long line switches off everything behind it**, also in shader text. It once hid all parked cars without any error.
  `tools/test/chk.sh` looks for this. Use `/* */` inside lines.
- A number that suddenly looks much better usually means something is no longer drawn. Look at the picture too.
- Map data puts walls and rails on roads. `props.py` and `built.py` keep them off; the test drives through every underpass both ways.
- Downloaded models have faces turned inside out. Check them from all sides, close up.
- Keep shader constants and macro names apart (`MAP` clashed once).
- Graphics memory: about 430 MB while racing, about 610 MB in free roam. More risks the browser closing the page.

## Tests

`tools/test/`, run with Node and Playwright against a local server (`srv.mjs <folder> 8102`).
`chk.sh` syntax; `roamt.mjs A|B` free roam; `lodt.mjs` detail setting; `perf.mjs race|roam1|roam2` cost of a picture; `abl.mjs` cost by kind; `roammem.mjs` graphics memory;
`ctl`, `uit A|B|C`, `mt`, `padt "<controller name>" PS5` controls and settings; `rec4` replay; `small` small screens; `rvd.mjs` + `rv.sh` pictures from any spot.
Web app and offline start: `srvroot.mjs <folder> 8109`, then `tools/app/t.mjs`.
Their speeds come from a computer without a graphics chip: compare them only with each other.

## Releasing

1. Change the label `#ver` in `index.html`.
2. Run the tests.
3. `python3 tools/app/pack.py` writes the web folder with `sw.js` and `files.json`. Copy it over this repository, commit, push `main`. Pages does the rest.
4. The artifact gets the same files in several steps (at most 256 files and 64 MB each), without `sw.js`, `files.json` and `tools/`.
5. On the iPad: open the app, wait for "new version", close it completely, open it again.
