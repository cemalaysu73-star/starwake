<div align="center">

# ✦ STARWAKE

**An infinite, procedural space-exploration game that runs in your browser.**
No install, no build step — every star, world, creature and sky is generated from a seed, dressed with photoscanned CC0 textures and rocks.

[**▶ Play in your browser**](https://cemalaysu73-star.github.io/starwake/) · [Controls](#controls) · [How it works](docs/ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md)

![A world eclipsing its sun, corona rays spilling around the limb](docs/screenshots/eclipse.jpg)

</div>

## What is it?

You wake up stranded on an alien world next to a ship with empty thrusters.
Survive the environment, harvest the land, fabricate fuel, break orbit —
and then keep going. The galaxy is infinite and the same seed always
produces the same universe, so you can share worlds with friends
(`index.html?seed=anything`).

| | |
|---|---|
| ![A living world from orbit](docs/screenshots/world-from-orbit.jpg) | ![Banded gas giant](docs/screenshots/gas-giant.jpg) |
| ![Leafy forest with bark and shadows](docs/screenshots/surface-afternoon.jpg) | ![Photoscanned ground up close](docs/screenshots/ground-detail.jpg) |
| ![Aurora over a frozen world](docs/screenshots/night-aurora.jpg) | ![Ringed ice world](docs/screenshots/space-ringed-world.jpg) |
| ![The explorer ship](docs/screenshots/ship.jpg) | ![Low-altitude flight](docs/screenshots/flight.jpg) |

## Features

**Universe** — seeded galaxy of star systems with banded, stormy gas giants, comets with ion & dust tails, and distant spiral galaxies;  (6 star classes, 4 factions, 7 economies, conflict levels), 14 world archetypes from verdant and oceanic to volcanic, crystalline and *anomalous*, each re-coloured and re-shaped per planet.

**Graphics** — photoscanned ground (grass, dirt, sand, snow, triplanar rock on cliffs) normal-mapped and tinted per world, scanned boulders, ferns and shrubs, trees with photographed leaf-cluster crowns and bark · HDR pipeline with MSAA, bloom, sun god-rays, lens ghosts, per-world colour grading, chromatic aberration, vignette and film grain · GPU-procedural planets (domain-warped continents, bump-lit mountains, craters, oceans with sun glint, ice caps, lava seas, cloud shadows, ring shadows, limb-scattering atmospheres) · nebula skybox · animated sun · real-time sun shadows · single-pass sky shader with a perspective cloud deck, silver linings, sunsets, galaxy band, shooting stars, moons and auroras · 7 km horizon that fades into atmospheric fog.

**Planets** — streamed terrain blending ten landform profiles (continents, mountains, dunes, mesas, canyons, islands, craters, spires…), procedural flora species with rarity and yields, animated fauna that graze, flee, hunt and attack, storms that intensify hazards, oceans you can swim in.

**Flight** — seamless planetfall (the surface streams in while you approach; you punch through the cloud layer and keep flying — no loading screen) and climbing back out to a darkening, starry sky · a detailed explorer ship with twin glowing nacelles and nav lights · inertial steering, banking hull, spring camera with boost/surge shake, twin engine trails, re-entry plasma, space dust and speed streaks.

**Gameplay** — a guided *Journey* plus endless milestones · survival (hazard lining, life support, shields) · field tool mining with heat · Survey Lens discoveries that pay credits · fabricator · **Wardens**: planetary drones that react to strip-mining and hunting · **beacons**: ruins with lore, crashed pods, caches and humming monoliths, visible as pillars of light through the fog · **raider ambushes** in lawless systems · asteroid mining · stations with per-system markets, upgrades and repairs · galaxy map and jump drive · photo mode · autosave.

## Controls

| On foot | Ship | Menus |
|---|---|---|
| `WASD` move · `Shift` sprint | Mouse steer · `W/S` throttle | `I` inventory & fabricator |
| `Space` jump / jetpack | `A/D` roll · `Shift` boost | `J` journal |
| `LMB` field tool | `Space` surge drive (space) | `M` galaxy map |
| hold `F` Survey Lens · `C` scan | `LMB` lasers | `P` photo mode |
| `E` interact · `T` headlamp | `E` land / dock | `F2` mute · `F3` quality |
| `O` refill oxygen · `H` hazard lining | climb to reach orbit | `Esc` pause / release mouse |

## Run locally

It's plain HTML + JavaScript. Any static server works:

```bash
git clone https://github.com/cemalaysu73-star/starwake.git
cd starwake
python -m http.server 8123      # or: npx serve .
# open http://localhost:8123
```

On Windows you can just double-click `launch.bat`.
Opening `index.html` directly from disk also works, but browsers block loading the HD assets and sometimes saving from `file://` — use a local server for the full look.

**Requirements:** a WebGL2-capable browser (any current Chrome, Edge, Firefox or Safari). Press `F3` for a performance mode on older GPUs.

## Project layout

```
index.html          UI shell, styles, script order
lib/three.min.js    three.js r128 (MIT, vendored — works offline)
assets/             CC0 photoscanned textures & models (Poly Haven), 1K
src/                ~30 small modules, one responsibility each
docs/               architecture notes and screenshots
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the pieces fit together.

## Contributing

Ideas, bug reports and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Good first areas: new creature body plans, new beacon types, biome palettes, audio, gamepad support.

## Credits & license

Code: [MIT](LICENSE). Rendering by [three.js](https://threejs.org) (MIT, see `lib/THREE-LICENSE`).
Textures and nature models by [Poly Haven](https://polyhaven.com) (CC0) — see [assets/README.md](assets/README.md).
Inspired by the great space-exploration games; STARWAKE is an independent, original project and is not affiliated with any other game or studio.
