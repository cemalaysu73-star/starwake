/* =========================================================================
 *  universe.js — seeded galaxy → star system → planet generation.
 *  Everything derives from (galaxySeed, systemIndex, planetIndex), so any
 *  address always regenerates the exact same world.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const FACTIONS = [
    { key: "ashen",  name: "Ashen Combine",   culture: "trade",   mood: "mercantile", motto: "Everything has a price. Even sunlight." },
    { key: "vex",    name: "Vex Choir",       culture: "ancient", mood: "cryptic",    motto: "The lattice remembers what flesh forgets." },
    { key: "oruna",  name: "Or'Una Warhost",  culture: "harsh",   mood: "proud",      motto: "A calm sky is a wasted sky." },
    { key: "drift",  name: "Drifter Compact", culture: "flowing", mood: "gentle",     motto: "No home but the road between stars." },
  ];

  const ECONOMY_TYPES = ["Mining", "Agriculture", "Technology", "Trading", "Manufacturing", "Scientific", "Salvage"];
  const ECONOMY_TIERS = ["Struggling", "Developing", "Advanced", "Booming"];
  const CONFLICT = ["Tranquil", "Stable", "Uneasy", "Dangerous", "Lawless"];
  const SENTINEL = ["Minimal", "Passive", "Observant", "Aggressive", "Frenzied"];
  const RICHNESS = ["Devoid", "Sparse", "Occasional", "Frequent", "Abundant", "Overrun"];

  const STAR_CLASSES = [
    ["G", 24], ["K", 22], ["M", 26], ["F", 14], ["B", 8], ["E", 6],
  ];
  const STAR_STYLE = {
    G: { color: "#fff2c8", size: 1.0, temp: "5,600K", label: "Yellow Main-Sequence" },
    K: { color: "#ffd9a0", size: 0.85, temp: "4,400K", label: "Orange Dwarf" },
    M: { color: "#ff9a6a", size: 0.6, temp: "3,100K", label: "Red Dwarf" },
    F: { color: "#f8f8ff", size: 1.25, temp: "6,800K", label: "White-Gold Star" },
    B: { color: "#9ab8ff", size: 1.8, temp: "14,000K", label: "Blue Giant" },
    E: { color: "#d88aff", size: 1.1, temp: "??????", label: "Exotic Anomaly" },
  };

  /* per-planet palette jitter: rotate hue + tweak lightness so each world
   * is a distinct expression of its biome, never a straight copy */
  function jitterPalette(pal, rng, amount) {
    const out = {};
    const dH = rng.float(-amount, amount);
    const dL = rng.float(-0.05, 0.05);
    const c = new THREE.Color();
    for (const k in pal) {
      c.set(pal[k]);
      const hsl = { h: 0, s: 0, l: 0 };
      c.getHSL(hsl);
      c.setHSL((hsl.h + dH + 1) % 1, Math.min(1, Math.max(0, hsl.s + rng.float(-0.06, 0.06))), Math.min(0.97, Math.max(0.03, hsl.l + dL)));
      out[k] = "#" + c.getHexString();
    }
    return out;
  }

  function hazardLabel(h) {
    const names = { heat: "Heat", cold: "Cold", toxic: "Toxicity", radiation: "Radiation", none: "None" };
    if (h.type === "none" || h.day + h.night < 0.4) return "Benign";
    const lvl = Math.max(h.day, h.night);
    const adj = lvl > 2 ? "Extreme " : lvl > 1.2 ? "High " : "";
    return adj + names[h.type];
  }

  function makePlanet(sys, idx, rng) {
    const seedStr = sys.seed + ":p" + idx;
    const r = SW.RNG(seedStr);
    const biomeKey = SW.Biomes.pick(r, sys.star.cls);
    const B = SW.Biomes.get(biomeKey);

    const palette = jitterPalette(B.palette, r, B.hueJitter);
    const descriptor = r.pick(B.descriptors);
    const waterLevel = B.water ? r.float(B.water.level[0], B.water.level[1]) : -1;

    /* jitter terrain feature weights so same-biome worlds still differ */
    const tw = {};
    for (const k in B.terrain.weights) tw[k] = B.terrain.weights[k] * r.float(0.55, 1.45);
    /* occasionally borrow a foreign feature — a frozen world with dunes, etc. */
    if (r.chance(0.25)) {
      const extras = ["mesas", "canyons", "craters", "spires", "islands", "dunes"];
      tw[r.pick(extras)] = (tw[r.pick(extras)] || 0) + r.float(0.2, 0.6);
    }

    const hazard = {
      type: B.hazard.type, day: B.hazard.day * r.float(0.7, 1.3),
      night: B.hazard.night * r.float(0.7, 1.3), storm: B.hazard.storm,
      nightType: B.hazard.nightType || null, night2: B.hazard.night2 || 0,
    };
    hazard.label = hazardLabel(hazard);

    const sentinelLvl = r.weighted([[0, 3], [1, 4], [2, 3], [3, 1.4], [4, 0.5]]);
    const faunaRich = Math.min(5, Math.max(0, Math.round(B.fauna.density * 4 + r.float(-1, 1.6))));
    const floraRich = Math.min(5, Math.max(0, Math.round(B.flora.density * 4 + r.float(-1, 1.6))));

    const moons = [];
    const nMoons = r.weighted([[0, 5], [1, 3.2], [2, 1]]);
    for (let m = 0; m < nMoons; m++) {
      moons.push({
        name: SW.Names.moon(r, sys.culture),
        radius: r.float(32, 75), dist: r.float(2.1, 3.4) + m * 1.2,
        speed: r.float(0.02, 0.06) * r.sign(), phase: r.angle(),
        color: r.pick(["#9a948c", "#b0a89c", "#8a8a94", "#c8bca8"]),
      });
    }

    const rings = r.chance(0.22) ? {
      inner: r.float(1.4, 1.7), outer: r.float(2.0, 2.7),
      color: r.pick(["#c8b89a", "#9ab0c8", "#c89ab0", "#b0c89a"]), opacity: r.float(0.3, 0.65),
      tilt: r.float(-0.5, 0.5),
    } : null;

    const planet = {
      seedStr, sysIndex: sys.index, idx,
      name: SW.Names.planet(r, sys.culture),
      biomeKey, typeLabel: descriptor + " " + B.label.replace(" Planet", " World"),
      classLabel: B.label,
      radius: r.float(260, 520) * (biomeKey === "megaflora" ? 1.2 : 1),
      orbitDist: 6000 + idx * r.float(4200, 5600),
      orbitAngle: r.angle(), orbitY: r.float(-1500, 1500),
      spinSpeed: r.float(0.004, 0.014) * r.sign(),
      dayLength: r.float(420, 980),                     /* seconds per full cycle */
      dayPhase: r.float(0, 1),
      atmoDensity: Math.min(1, B.atmosphere * r.float(0.8, 1.2)),
      cloudCover: r.float(B.clouds.coverage[0], B.clouds.coverage[1]),
      cloudSpeed: B.clouds.speed * r.float(0.7, 1.4),
      waterLevel, lavaWater: !!B.lavaWater,
      palette, moons, rings,
      weather: {
        word: r.pick(B.weather.words),
        types: B.weather.types, stormChance: B.weather.stormChance * r.float(0.6, 1.5),
      },
      hazard,
      sentinel: { level: sentinelLvl, label: SENTINEL[sentinelLvl] },
      fauna: { richness: RICHNESS[faunaRich], level: faunaRich, mega: !!B.fauna.mega },
      flora: { richness: RICHNESS[floraRich], level: floraRich, mega: !!B.flora.mega },
      resources: {
        common: B.resources.common.slice(),
        uncommon: r.shuffle(B.resources.uncommon.slice()).slice(0, 2),
        rare: [r.pick(B.resources.rare)],
      },
      terrain: {
        seed: seedStr + ":terra",
        weights: tw,
        amplitude: B.terrain.amplitude * r.float(0.75, 1.35),
        roughness: (B.terrain.roughness || 1) * r.float(0.85, 1.2),
      },
      /* lazily-generated species tables (flora.js / fauna.js fill these) */
      floraSpecies: null, faunaSpecies: null, mineralSpecies: null,
    };
    return planet;
  }

  /* gas giants: banded, stormy, ringed, not landable — but scannable from orbit */
  const GAS_PALETTES = [
    ["#e8d2a8", "#c08a5a", "#f4e8d0", "#9a6040", "#d8b080"],      /* tawny */
    ["#9ec8e8", "#4a7ab8", "#d8ecf8", "#2a4a88", "#7aa8d8"],      /* ice blue */
    ["#d8a8e8", "#8a5ab8", "#f0d8f8", "#5a2a78", "#b888d8"],      /* violet */
    ["#e8b890", "#c85a3a", "#f8e0c8", "#7a2a1a", "#e09060"],      /* rust storm */
    ["#b8e0c0", "#5a9a7a", "#e0f4e8", "#2a5a4a", "#8ac8a0"],      /* methane green */
  ];
  function makeGasGiant(sys, idx, rng) {
    const r = SW.RNG(sys.seed + ":gas");
    const bands = r.pick(GAS_PALETTES);
    const pal = {
      grassLo: bands[1], grassHi: bands[0], rock: bands[3], cliff: bands[3], sand: bands[2], water: bands[1], snow: bands[2],
      skyZenith: bands[1], skyHorizon: bands[4], sunset: bands[4], night: "#05060c", sun: "#ffffff", fog: bands[4], clouds: bands[2],
    };
    const moons = [];
    for (let m = 0; m < r.int(2, 4); m++) {
      moons.push({ name: SW.Names.moon(r, sys.culture), radius: r.float(40, 95), dist: r.float(1.9, 2.4) + m * 0.75,
        speed: r.float(0.01, 0.035) * r.sign(), phase: r.angle(), color: r.pick(["#9a948c", "#b0a89c", "#c8bca8", "#a8b4c0", "#c89a7a"]) });
    }
    return {
      seedStr: sys.seed + ":gas", sysIndex: sys.index, idx, gas: true,
      name: SW.Names.planet(r, sys.culture), typeLabel: "Gas Giant", classLabel: "Gas Giant",
      radius: r.float(1300, 2100),
      orbitDist: 6000 + idx * 5000 + r.float(4000, 9000), orbitAngle: r.angle(), orbitY: r.float(-2500, 2500),
      spinSpeed: r.float(0.003, 0.008) * r.sign(), atmoDensity: 1, cloudCover: 0, cloudSpeed: 1,
      waterLevel: -1, lavaWater: false, palette: pal, bands, moons,
      rings: r.chance(0.6) ? { inner: r.float(1.3, 1.5), outer: r.float(1.9, 2.5), color: bands[2], opacity: r.float(0.35, 0.7), tilt: r.float(-0.45, 0.45) } : null,
      storm: { lat: r.float(-0.45, 0.45), lon: r.angle(), size: r.float(0.08, 0.16) },
      hazard: { type: "none", day: 0, night: 0, label: "Crushing pressure" },
      sentinel: { level: 0, label: "None" }, flora: { richness: "None", level: 0 }, fauna: { richness: "None", level: 0 },
      weather: { word: r.pick(["Hypersonic jet streams", "Planet-wide storms", "Ammonia cloud decks", "Endless lightning"]), types: ["none"], stormChance: 0 },
      resources: { common: [], uncommon: [], rare: [] },
      dayLength: 600, dayPhase: 0, terrain: null,
    };
  }

  const sysCache = new Map();

  function system(galaxySeed, index) {
    const key = galaxySeed + "#" + index;
    if (sysCache.has(key)) return sysCache.get(key);

    const seed = "sys:" + galaxySeed + ":" + index;
    const rng = SW.RNG(seed);
    const faction = rng.pick(FACTIONS);
    const starCls = rng.weighted(STAR_CLASSES);
    const style = STAR_STYLE[starCls];

    const sys = {
      index, seed, culture: faction.culture,
      name: SW.Names.system(rng, faction.culture),
      star: {
        cls: starCls, color: style.color, size: style.size,
        temp: style.temp, label: style.label,
      },
      faction,
      economy: {
        type: rng.pick(ECONOMY_TYPES),
        tier: rng.weighted([[0, 2], [1, 4], [2, 3], [3, 1]]),
      },
      conflict: rng.weighted([[0, 2], [1, 4], [2, 3], [3, 2], [4, 1]]),
      /* galaxy-map position: seeded scatter in a thick disc */
      pos: {
        x: (SW.hash(seed + "x") / 4294967296 - 0.5) * 1200,
        y: (SW.hash(seed + "y") / 4294967296 - 0.5) * 220,
        z: (SW.hash(seed + "z") / 4294967296 - 0.5) * 1200,
      },
      stationName: SW.Names.station(rng, faction.culture),
      planets: [],
    };
    sys.economy.tierLabel = ECONOMY_TIERS[sys.economy.tier];
    sys.conflictLabel = CONFLICT[sys.conflict];

    const nPlanets = starCls === "E" ? rng.int(1, 3) : rng.int(2, 6);
    for (let i = 0; i < nPlanets; i++) sys.planets.push(makePlanet(sys, i, rng));
    /* most systems also have a gas giant on an outer orbit */
    if (starCls !== "E" && rng.chance(0.72)) sys.planets.push(makeGasGiant(sys, nPlanets, rng));

    if (sysCache.size > 60) sysCache.clear();  /* keep memory bounded */
    sysCache.set(key, sys);
    return sys;
  }

  /* nearest-N other systems for the galaxy map / warp targets */
  function neighbors(galaxySeed, index, n) {
    const cur = system(galaxySeed, index);
    const list = [];
    for (let d = 1; list.length < (n || 8) * 3 && d < 60; d++) {
      for (const i of [index + d, index - d]) {
        if (i < 0 || i === index) continue;
        const s = system(galaxySeed, i);
        const dx = s.pos.x - cur.pos.x, dy = s.pos.y - cur.pos.y, dz = s.pos.z - cur.pos.z;
        list.push({ sys: s, dist: Math.sqrt(dx * dx + dy * dy + dz * dz) });
      }
    }
    list.sort((a, b) => a.dist - b.dist);
    return list.slice(0, n || 8);
  }

  SW.Universe = { FACTIONS, system, neighbors, STAR_STYLE };
})(window.SW = window.SW || {});
