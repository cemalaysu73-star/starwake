/* =========================================================================
 *  biomes.js — the archetype table every planet is grown from.
 *  Each biome defines: full sky palette (day / sunset / night), clouds,
 *  fog, water, terrain profile weights, hazards, weather, flora & fauna
 *  directives and resource tables. universe.js jitters these per planet
 *  so no two worlds are identical.
 * ========================================================================= */
(function (SW) {
  "use strict";

  /* helper: terrain profile shorthand */
  function terr(w, amp, rough) { return { weights: w, amplitude: amp, roughness: rough || 1 }; }

  const BIOMES = {
    /* ------------------------------------------------------------------ */
    lush: {
      label: "Verdant World", weight: 14,
      descriptors: ["Verdant", "Temperate", "Flourishing", "Viridescent", "Overgrown", "Bountiful"],
      palette: {
        grassLo: "#3e8f3a", grassHi: "#7ab648", rock: "#8a7a62", cliff: "#6b5d4c",
        sand: "#cfc08a", water: "#1a6f9e", snow: "#f2f6ff",
        skyZenith: "#3f7fd0", skyHorizon: "#aee2f2", sunset: "#ff9a52", night: "#060a1c",
        sun: "#fff2d8", fog: "#bcd8e8", clouds: "#ffffff",
      },
      hueJitter: 0.10, atmosphere: 0.9,
      clouds: { coverage: [0.35, 0.65], speed: 1 },
      water: { level: [0.30, 0.44] },
      terrain: terr({ continents: 1, hills: 0.8, mountains: 0.5, islands: 0.2 }, 34),
      hazard: { type: "none", day: 0, night: 0, storm: 1.4 },
      weather: { types: ["rain"], stormChance: 0.18, words: ["Light Showers", "Humid", "Balmy", "Occasional Rain", "Mild"] },
      flora: { density: 0.85, archetypes: [["broadleaf", 5], ["fern", 3], ["bulb", 2], ["pine", 1]], hues: [0.22, 0.38] },
      fauna: { density: 0.8, plans: [["quadruped", 5], ["biped", 2], ["flyer", 2], ["hexapod", 1]] },
      resources: { common: ["carbon", "ferrox"], uncommon: ["verdite", "ionite"], rare: ["glowberry", "gold"] },
    },
    /* ------------------------------------------------------------------ */
    paradise: {
      label: "Eden World", weight: 3,
      descriptors: ["Idyllic", "Tropical", "Blissful", "Perfect", "Emerald"],
      palette: {
        grassLo: "#38b06a", grassHi: "#8ee06e", rock: "#b09a7a", cliff: "#8a765c",
        sand: "#f0e0b0", water: "#18b0c8", snow: "#ffffff",
        skyZenith: "#2f8fe8", skyHorizon: "#c8f0f8", sunset: "#ff8a6a", night: "#081226",
        sun: "#fff8e0", fog: "#d0ecf4", clouds: "#ffffff",
      },
      hueJitter: 0.06, atmosphere: 1,
      clouds: { coverage: [0.25, 0.5], speed: 0.8 },
      water: { level: [0.38, 0.5] },
      terrain: terr({ islands: 1, hills: 0.6, continents: 0.3 }, 26),
      hazard: { type: "none", day: 0, night: 0, storm: 1 },
      weather: { types: ["rain"], stormChance: 0.05, words: ["Paradise", "Crystal Air", "Gentle Breeze", "Beautiful"] },
      flora: { density: 1, archetypes: [["palm", 5], ["broadleaf", 3], ["bulb", 3], ["fern", 2]], hues: [0.25, 0.42] },
      fauna: { density: 1, plans: [["quadruped", 4], ["biped", 3], ["flyer", 3]] },
      resources: { common: ["carbon", "ferrox"], uncommon: ["glowberry", "ionite"], rare: ["gold", "verdite"] },
    },
    /* ------------------------------------------------------------------ */
    ocean: {
      label: "Oceanic World", weight: 7,
      descriptors: ["Aquatic", "Drowned", "Pelagic", "Archipelago", "Endless-Sea"],
      palette: {
        grassLo: "#4a9e5c", grassHi: "#8ec86a", rock: "#7a8a92", cliff: "#5a6a74",
        sand: "#e0d4a4", water: "#0e5f96", snow: "#f2f6ff",
        skyZenith: "#2e6fc0", skyHorizon: "#9ed4ea", sunset: "#ff8f68", night: "#04081a",
        sun: "#fff4dc", fog: "#a8cede", clouds: "#f4fbff",
      },
      hueJitter: 0.08, atmosphere: 0.95,
      clouds: { coverage: [0.45, 0.75], speed: 1.4 },
      water: { level: [0.55, 0.68] },
      terrain: terr({ islands: 1, hills: 0.4 }, 30),
      hazard: { type: "none", day: 0, night: 0.4, storm: 1.6 },
      weather: { types: ["rain"], stormChance: 0.3, words: ["Sea Squalls", "Rolling Mist", "Monsoon", "Tidal Storms"] },
      flora: { density: 0.5, archetypes: [["palm", 4], ["reed", 4], ["bulb", 1]], hues: [0.24, 0.4] },
      fauna: { density: 0.7, plans: [["swimmer", 5], ["flyer", 3], ["quadruped", 1]] },
      resources: { common: ["carbon", "ferrox"], uncommon: ["salt", "oxygen"], rare: ["gold", "copper"] },
    },
    /* ------------------------------------------------------------------ */
    desert: {
      label: "Arid World", weight: 10,
      descriptors: ["Arid", "Parched", "Sun-Blasted", "Dust-Choked", "Wind-Scoured", "Bleached"],
      palette: {
        grassLo: "#c8963c", grassHi: "#e0bc6a", rock: "#a86a3c", cliff: "#7a4a2c",
        sand: "#e8c884", water: "#3a8a8a", snow: "#f8e8c8",
        skyZenith: "#7ab0d8", skyHorizon: "#f0d8a8", sunset: "#ff6a3a", night: "#0c0a18",
        sun: "#fff0c0", fog: "#e0c898", clouds: "#f8ecd8",
      },
      hueJitter: 0.07, atmosphere: 0.6,
      clouds: { coverage: [0.02, 0.2], speed: 1.6 },
      water: null,
      terrain: terr({ dunes: 1, mesas: 0.7, canyons: 0.4, hills: 0.2 }, 30),
      hazard: { type: "heat", day: 1.4, night: 0, storm: 2.6, nightType: "cold", night2: 1.2 },
      weather: { types: ["dust"], stormChance: 0.25, words: ["Scalding Wind", "Dust Devils", "Heat Haze", "Bone Dry"] },
      flora: { density: 0.18, archetypes: [["cactus", 5], ["reed", 1], ["crystal", 0.5]], hues: [0.16, 0.3] },
      fauna: { density: 0.35, plans: [["quadruped", 3], ["hexapod", 3], ["biped", 1]] },
      resources: { common: ["ferrox", "carbon"], uncommon: ["cinnabar", "pulp"], rare: ["gold", "sunroot"] },
    },
    /* ------------------------------------------------------------------ */
    frozen: {
      label: "Glacial World", weight: 10,
      descriptors: ["Glacial", "Frostbound", "Sub-Zero", "Icebound", "Hiemal", "Crystalline"],
      palette: {
        grassLo: "#c8dce8", grassHi: "#eef6fc", rock: "#7a94a8", cliff: "#4c6478",
        sand: "#d8e4ec", water: "#2a7ea8", snow: "#ffffff",
        skyZenith: "#8ab8dc", skyHorizon: "#e8f4fa", sunset: "#e87a9a", night: "#050c1e",
        sun: "#e8f4ff", fog: "#cfe4f0", clouds: "#f4faff",
      },
      hueJitter: 0.05, atmosphere: 0.7,
      clouds: { coverage: [0.3, 0.6], speed: 1.8 },
      water: { level: [0.24, 0.34] },
      terrain: terr({ mountains: 1, hills: 0.5, canyons: 0.3, spires: 0.2 }, 44),
      hazard: { type: "cold", day: 1.2, night: 2.2, storm: 3 },
      weather: { types: ["snow"], stormChance: 0.3, words: ["Blizzards", "Frost", "Whiteout Risk", "Snowfall", "Deep Freeze"] },
      flora: { density: 0.28, archetypes: [["pine", 5], ["crystal", 2], ["bulb", 0.6]], hues: [0.5, 0.62] },
      fauna: { density: 0.4, plans: [["quadruped", 4], ["biped", 2], ["flyer", 1]] },
      resources: { common: ["ferrox", "carbon"], uncommon: ["cryolite", "icebloom"], rare: ["silver", "gold"] },
    },
    /* ------------------------------------------------------------------ */
    toxic: {
      label: "Caustic World", weight: 9,
      descriptors: ["Poisonous", "Caustic", "Blighted", "Miasmic", "Rotting", "Acrid"],
      palette: {
        grassLo: "#6a8a2c", grassHi: "#9ab03c", rock: "#5c6a3c", cliff: "#3e4a28",
        sand: "#a0a45c", water: "#4a8a3c", snow: "#d8e0a8",
        skyZenith: "#7a9a4c", skyHorizon: "#c8d47a", sunset: "#c8642a", night: "#0a0e08",
        sun: "#f0ffc8", fog: "#a8b46a", clouds: "#d0d89a",
      },
      hueJitter: 0.09, atmosphere: 0.85,
      clouds: { coverage: [0.5, 0.85], speed: 1.2 },
      water: { level: [0.28, 0.4] },
      terrain: terr({ hills: 1, spires: 0.5, canyons: 0.3 }, 32),
      hazard: { type: "toxic", day: 1.6, night: 1.8, storm: 3.2 },
      weather: { types: ["rain", "spore"], stormChance: 0.32, words: ["Acid Rain", "Toxic Mist", "Poison Squalls", "Choking Fog"] },
      flora: { density: 0.55, archetypes: [["fungal", 5], ["tentacle", 2], ["fern", 1]], hues: [0.18, 0.34] },
      fauna: { density: 0.45, plans: [["hexapod", 4], ["quadruped", 2], ["flyer", 1]] },
      resources: { common: ["carbon", "ferrox"], uncommon: ["sulfur", "sporemat"], rare: ["gold", "cobalt"] },
    },
    /* ------------------------------------------------------------------ */
    irradiated: {
      label: "Radiant World", weight: 8,
      descriptors: ["Radioactive", "Gamma-Scarred", "Isotopic", "Contaminated", "Glowing"],
      palette: {
        grassLo: "#7aa03c", grassHi: "#b8d44a", rock: "#6a6a4a", cliff: "#4a4a34",
        sand: "#b0b060", water: "#4aa06a", snow: "#e0e8a0",
        skyZenith: "#5a8a5a", skyHorizon: "#c0d878", sunset: "#e0842a", night: "#080e06",
        sun: "#f8ffd0", fog: "#9ab470", clouds: "#c8d888",
      },
      hueJitter: 0.1, atmosphere: 0.75,
      clouds: { coverage: [0.2, 0.5], speed: 2 },
      water: { level: [0.22, 0.32] },
      terrain: terr({ canyons: 1, craters: 0.6, hills: 0.5, spires: 0.3 }, 38),
      hazard: { type: "radiation", day: 1.7, night: 1.7, storm: 3.4 },
      weather: { types: ["dust"], stormChance: 0.3, words: ["Radioactive Dust", "Particle Winds", "Gamma Squalls", "Fallout"] },
      flora: { density: 0.3, archetypes: [["crystal", 4], ["tentacle", 3], ["fungal", 2]], hues: [0.2, 0.36] },
      fauna: { density: 0.35, plans: [["hexapod", 4], ["biped", 2], ["quadruped", 1]] },
      resources: { common: ["ferrox", "carbon"], uncommon: ["thorium", "ionite"], rare: ["copper", "cobalt"] },
    },
    /* ------------------------------------------------------------------ */
    scorched: {
      label: "Seared World", weight: 8,
      descriptors: ["Charred", "Fiery", "Incandescent", "Sun-Cursed", "Blistered"],
      palette: {
        grassLo: "#a05a2c", grassHi: "#d08a3c", rock: "#7a3a1c", cliff: "#521f0e",
        sand: "#c87a3c", water: "#7a5a2a", snow: "#e8b878",
        skyZenith: "#c87a4a", skyHorizon: "#f0b878", sunset: "#ff4a1e", night: "#12060a",
        sun: "#ffd8a0", fog: "#d09058", clouds: "#e8b890",
      },
      hueJitter: 0.06, atmosphere: 0.55,
      clouds: { coverage: [0.02, 0.18], speed: 2.2 },
      water: null,
      terrain: terr({ mesas: 1, canyons: 0.7, craters: 0.4, dunes: 0.3 }, 36),
      hazard: { type: "heat", day: 2.2, night: 0.6, storm: 3.6 },
      weather: { types: ["ash"], stormChance: 0.3, words: ["Firestorms", "Furnace Wind", "Solar Flares", "Combustible Dust"] },
      flora: { density: 0.12, archetypes: [["cactus", 4], ["crystal", 2], ["tentacle", 0.6]], hues: [0.05, 0.14] },
      fauna: { density: 0.25, plans: [["hexapod", 3], ["quadruped", 2]] },
      resources: { common: ["ferrox", "carbon"], uncommon: ["cinnabar", "sunroot"], rare: ["copper", "gold"] },
    },
    /* ------------------------------------------------------------------ */
    volcanic: {
      label: "Volcanic World", weight: 6,
      descriptors: ["Erupting", "Magmatic", "Basalt", "Smouldering", "Pyroclastic"],
      palette: {
        grassLo: "#4a3a34", grassHi: "#6e5a4c", rock: "#38302c", cliff: "#241e1c",
        sand: "#5a4a42", water: "#c83a10", snow: "#8a7a6e",
        skyZenith: "#6a4438", skyHorizon: "#c87848", sunset: "#ff3a10", night: "#0e0406",
        sun: "#ffc890", fog: "#8a5a48", clouds: "#68443c",
      },
      hueJitter: 0.04, atmosphere: 0.8, lavaWater: true,
      clouds: { coverage: [0.4, 0.8], speed: 1.4 },
      water: { level: [0.16, 0.24] },      /* lava lakes */
      terrain: terr({ mountains: 1, spires: 0.6, craters: 0.5, canyons: 0.4 }, 48),
      hazard: { type: "heat", day: 2.6, night: 2, storm: 3.8 },
      weather: { types: ["ash"], stormChance: 0.4, words: ["Ashfall", "Pyroclastic Wind", "Magma Rain", "Eruptions"] },
      flora: { density: 0.1, archetypes: [["crystal", 3], ["tentacle", 2], ["cactus", 1]], hues: [0.0, 0.08] },
      fauna: { density: 0.15, plans: [["hexapod", 3], ["quadruped", 1]] },
      resources: { common: ["ferrox", "carbon"], uncommon: ["obsidian", "cinnabar"], rare: ["copper", "gold"] },
    },
    /* ------------------------------------------------------------------ */
    barren: {
      label: "Desolate World", weight: 9,
      descriptors: ["Lifeless", "Desolate", "Airless", "Abandoned", "Forsaken", "Empty"],
      palette: {
        grassLo: "#8a8078", grassHi: "#b0a89c", rock: "#6e665e", cliff: "#4c463e",
        sand: "#9a9088", water: "#3a4a52", snow: "#d8d4cc",
        skyZenith: "#1a1e2e", skyHorizon: "#5a5a62", sunset: "#a86a4a", night: "#020308",
        sun: "#ffffff", fog: "#78746c", clouds: "#8a8a8a",
      },
      hueJitter: 0.05, atmosphere: 0.12,
      clouds: { coverage: [0, 0.05], speed: 0.5 },
      water: null,
      terrain: terr({ craters: 1, hills: 0.6, mountains: 0.4 }, 30),
      hazard: { type: "cold", day: 0.5, night: 1.6, storm: 2 },
      weather: { types: ["none"], stormChance: 0.02, words: ["Vacuum Silence", "Still", "Airless", "Dead Calm"] },
      flora: { density: 0.02, archetypes: [["crystal", 1]], hues: [0.55, 0.7] },
      fauna: { density: 0.03, plans: [["hexapod", 1]] },
      resources: { common: ["ferrox"], uncommon: ["cobalt", "silver"], rare: ["gold", "quartzite"] },
    },
    /* ------------------------------------------------------------------ */
    swamp: {
      label: "Mire World", weight: 7,
      descriptors: ["Boggy", "Mire-Wreathed", "Fungal", "Sporal", "Fetid", "Murk-Sodden"],
      palette: {
        grassLo: "#3c5a34", grassHi: "#5c7a3c", rock: "#4c503c", cliff: "#343824",
        sand: "#6a6e4a", water: "#2a4a3a", snow: "#c8d0b0",
        skyZenith: "#4c6a5c", skyHorizon: "#a0b088", sunset: "#c08048", night: "#060a08",
        sun: "#e8f0c8", fog: "#78886a", clouds: "#a8b494",
      },
      hueJitter: 0.08, atmosphere: 0.95,
      clouds: { coverage: [0.6, 0.9], speed: 0.7 },
      water: { level: [0.4, 0.52] },
      terrain: terr({ hills: 1, islands: 0.6 }, 16),
      hazard: { type: "toxic", day: 0.8, night: 1.2, storm: 2.4 },
      weather: { types: ["rain", "spore"], stormChance: 0.28, words: ["Spore Drift", "Marsh Fog", "Endless Drizzle", "Damp Rot"] },
      flora: { density: 0.9, archetypes: [["fungal", 5], ["reed", 3], ["tentacle", 2], ["broadleaf", 1]], hues: [0.2, 0.36] },
      fauna: { density: 0.6, plans: [["hexapod", 3], ["quadruped", 2], ["swimmer", 2], ["flyer", 1]] },
      resources: { common: ["carbon", "ferrox"], uncommon: ["sporemat", "sulfur"], rare: ["verdite", "cobalt"] },
    },
    /* ------------------------------------------------------------------ */
    crystal: {
      label: "Crystalline World", weight: 4, exotic: true,
      descriptors: ["Vitreous", "Prismatic", "Shard-Strewn", "Refracting", "Glassy"],
      palette: {
        grassLo: "#7a5aa8", grassHi: "#b08ad8", rock: "#5a4a80", cliff: "#3c3058",
        sand: "#9a8ac0", water: "#4a3a9e", snow: "#e8e0ff",
        skyZenith: "#3a2a6a", skyHorizon: "#b89ae0", sunset: "#ff5ad8", night: "#0a0618",
        sun: "#f0e0ff", fog: "#9a8ac8", clouds: "#c8b8e8",
      },
      hueJitter: 0.14, atmosphere: 0.5,
      clouds: { coverage: [0.05, 0.3], speed: 0.6 },
      water: { level: [0.2, 0.3] },
      terrain: terr({ spires: 1, craters: 0.4, hills: 0.4 }, 42),
      hazard: { type: "radiation", day: 0.8, night: 1.2, storm: 2.6 },
      weather: { types: ["motes"], stormChance: 0.15, words: ["Glass Chimes", "Prism Light", "Shard Winds", "Resonance"] },
      flora: { density: 0.4, archetypes: [["crystal", 6], ["bulb", 2]], hues: [0.68, 0.85] },
      fauna: { density: 0.2, plans: [["hexapod", 3], ["flyer", 2]] },
      resources: { common: ["ferrox", "cobalt"], uncommon: ["quartzite", "silver"], rare: ["gold", "cryolite"] },
    },
    /* ------------------------------------------------------------------ */
    glitch: {
      label: "Anomalous World", weight: 3, exotic: true,
      descriptors: ["Impossible", "Corrupted", "Fractal", "Reality-Torn", "Non-Euclidean"],
      palette: {
        grassLo: "#1a1a2e", grassHi: "#3a3a5e", rock: "#e02a6a", cliff: "#8a1040",
        sand: "#2a2a44", water: "#0affc8", snow: "#ff2a8a",
        skyZenith: "#08000f", skyHorizon: "#e0186a", sunset: "#0affc8", night: "#000004",
        sun: "#ff4ad8", fog: "#3a1035", clouds: "#e0186a",
      },
      hueJitter: 0.3, atmosphere: 0.4,
      clouds: { coverage: [0, 0.15], speed: 3 },
      water: { level: [0.18, 0.26] },
      terrain: terr({ blocks: 1, spires: 0.5, craters: 0.3 }, 38),
      hazard: { type: "radiation", day: 1.2, night: 1.2, storm: 3 },
      weather: { types: ["motes"], stormChance: 0.2, words: ["Reality Static", "Signal Bleed", "Memory Leak", "//undefined//"] },
      flora: { density: 0.3, archetypes: [["glitch", 6], ["crystal", 2]], hues: [0.8, 1.0] },
      fauna: { density: 0.15, plans: [["hexapod", 2], ["flyer", 2], ["biped", 1]] },
      resources: { common: ["ferrox", "cobalt"], uncommon: ["quartzite", "gold"], rare: ["copper", "silver"] },
    },
    /* ------------------------------------------------------------------ */
    megaflora: {
      label: "Titanwood World", weight: 5,
      descriptors: ["Titan-Wooded", "Colossal", "Elder-Grown", "Canopied", "Giant"],
      palette: {
        grassLo: "#2e6e3c", grassHi: "#5a9a48", rock: "#7a6a52", cliff: "#584a3a",
        sand: "#b8a878", water: "#186a8e", snow: "#eef6ff",
        skyZenith: "#2a6ab8", skyHorizon: "#9ed8dc", sunset: "#ff8a42", night: "#04101a",
        sun: "#fff0d0", fog: "#a4c8c0", clouds: "#f0fff8",
      },
      hueJitter: 0.12, atmosphere: 0.95,
      clouds: { coverage: [0.3, 0.6], speed: 0.9 },
      water: { level: [0.26, 0.38] },
      terrain: terr({ hills: 1, continents: 0.5, mountains: 0.3 }, 28),
      hazard: { type: "none", day: 0, night: 0.4, storm: 1.6 },
      weather: { types: ["rain", "spore"], stormChance: 0.2, words: ["Canopy Drip", "Pollen Storms", "Green Twilight", "Humid"] },
      flora: { density: 0.9, mega: true, archetypes: [["broadleaf", 5], ["fungal", 2], ["fern", 2], ["palm", 1]], hues: [0.22, 0.4] },
      fauna: { density: 0.7, mega: true, plans: [["quadruped", 4], ["biped", 2], ["flyer", 2]] },
      resources: { common: ["carbon", "ferrox"], uncommon: ["verdite", "glowberry"], rare: ["gold", "denseCarbon"] },
    },
  };

  /* star-class → biome spawn bias (hot stars favor scorched, cold favor frozen) */
  const STAR_BIAS = {
    G: { lush: 1.6, paradise: 1.4, ocean: 1.3 },
    K: { desert: 1.3, lush: 1.2, swamp: 1.2 },
    M: { frozen: 1.6, barren: 1.3, toxic: 1.2 },
    F: { scorched: 1.4, desert: 1.4, irradiated: 1.2 },
    B: { scorched: 1.8, volcanic: 1.5, irradiated: 1.4 },
    E: { crystal: 3, glitch: 3, megaflora: 1.6 },
  };

  SW.Biomes = {
    TYPES: BIOMES,
    get(key) { return BIOMES[key]; },
    /* pick a biome key for a planet, biased by star class */
    pick(rng, starCls) {
      const bias = STAR_BIAS[starCls] || {};
      const pairs = [];
      for (const k in BIOMES) pairs.push([k, BIOMES[k].weight * (bias[k] || 1)]);
      return rng.weighted(pairs);
    },
  };
})(window.SW = window.SW || {});
