# Architecture

Everything is a small browser-global module (`window.SW.*`) loaded in order by
`index.html`. There is no build step.

## Generation (pure, deterministic)

| Module | Role |
|---|---|
| `rng.js` | xmur3 string hash + mulberry32 PRNG — every seed is a string |
| `noise.js` | simplex 2D/3D, fbm, ridged, domain warp, crater cells |
| `names.js` | syllable-based names per culture |
| `biomes.js` | 14 world archetypes: palettes, terrain profile weights, hazards, flora/fauna directives, resources |
| `universe.js` | galaxy → system → planet records (all derived from `seed + index`) |
| `items.js`, `trade.js` | element / product / upgrade tables, per-system prices |

## Rendering

| Module | Role |
|---|---|
| `engine.js` | renderer, camera, input, shared sprite textures |
| `postfx.js` | HDR target (half-float, MSAA) → bloom, god rays, lens ghosts, grade, sRGB, CA, vignette, grain |
| `shaders.js` | shared GLSL noise + linear colour helper |
| `spacescene.js` | nebula skybox, sun, GPU-procedural planets, clouds, atmospheres, rings, station, asteroid belt, NPC traffic, speed streaks |
| `sky.js` | single-pass planetary sky dome: gradient, sun, cloud deck, galaxy band, stars, meteors, moons, auroras; returns the lighting rig each frame |
| `terrain.js` | heightfield profiles, time-sliced near-chunk streaming, 7 km far ring with an exact hole under the near chunks, ground & water shaders |
| `flora.js` | per-planet plant species, instanced scatter, baked canopy AO, collision solids |
| `fauna.js` | creature species, assembled body plans, animation and behaviour |
| `weather.js` | precipitation particles and the storm scheduler |

## Simulation & gameplay

| Module | Role |
|---|---|
| `ship.js` | ship mesh and flight model (space / atmosphere / surge drive) |
| `player.js` | first-person controller, swimming, jetpack, tree collisions |
| `survival.js` | hazard lining, life support, shield, health |
| `mining.js`, `scanner.js` | field tool beam, survey lens, discovery registry |
| `wardens.js` | planetary drones and the alert ("heat") system |
| `poi.js` | beacons: ruins, pods, caches, monoliths |
| `combat.js` | raider ambushes, bolts, explosion FX |
| `objectives.js` | the guided Journey + tiered milestones |
| `inventory.js`, `save.js`, `audio.js` | slots & fabrication, localStorage saves, procedural WebAudio |
| `hud.js` | all DOM UI with cached writes |
| `game.js` | the mode machine (FOOT ⇄ ATMO ⇄ SPACE, STATION, DEAD, photo) and frame loop |

## Frame

```
input → mode update (flight / walking / photo) → sky → lights & fog
      → terrain plan + time-sliced chunk build → life, wardens, beacons
      → HUD (cached) → post-processing render
```

## Colour

Palettes are authored in sRGB hex. Everything that reaches the GPU is
converted to linear light; ACES tone mapping happens in the materials and the
final linear → sRGB conversion happens in the post-processing composite.
