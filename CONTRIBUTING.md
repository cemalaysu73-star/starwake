# Contributing to STARWAKE

Thanks for wanting to help! The project is deliberately simple to hack on:
no bundler, no framework, no build — edit a file, refresh the browser.

## Getting started

1. Fork and clone the repo.
2. Serve the folder: `python -m http.server 8123` (or `npx serve .`).
3. Open `http://localhost:8123/?seed=dev` — a fixed seed makes bugs reproducible.

## Ground rules

- **Plain browser JavaScript.** Every module is an IIFE that attaches to the
  global `SW` namespace. Keep that pattern; no imports, no transpilers.
- **Deterministic generation.** Anything that is part of the universe must come
  from `SW.RNG(seedString)` — never `Math.random()` — so seeds stay shareable.
  `Math.random()` is fine for purely cosmetic, short-lived effects.
- **Linear colour.** The renderer works in linear HDR. Convert sRGB palette
  colours with `.convertSRGBToLinear()` (or `SW.Shaders.lin()` for shader
  uniforms). Skipping this makes things look washed-out.
- **Custom shader variants need a cache key.** If you use `onBeforeCompile`
  with different code for different materials, set
  `material.customProgramCacheKey` — three.js otherwise reuses the first program.
- **No `pow()` on possibly-negative values in GLSL** — it returns NaN, which the
  bloom pass turns into black blocks. Write `x * x` instead.
- **Performance budget.** Aim for under 16 ms per frame on a mid-range GPU.
  Check `SW.Engine.renderer.info.render.calls` when adding scatter.
- Run a syntax check before opening a PR:
  ```bash
  for f in src/*.js; do node --check "$f"; done
  ```

## Good first contributions

- New creature body plans (`src/fauna.js`) or flora archetypes (`src/flora.js`)
- New beacon types and lore lines (`src/poi.js`)
- New world palettes / biomes (`src/biomes.js`)
- Gamepad support, key rebinding, accessibility options
- Procedural music (`src/audio.js`)

## Reporting bugs

Please include the **seed**, what you did, what you expected, and your
browser + GPU. A screenshot (photo mode `P` hides the HUD) helps a lot.
