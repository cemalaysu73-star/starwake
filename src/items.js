/* =========================================================================
 *  items.js — element / product / upgrade database.
 *  Raw elements are mined or harvested, products are fabricated,
 *  upgrades are bought at stations and installed instantly.
 * ========================================================================= */
(function (W) {
  "use strict";

  /* ---- raw elements ----------------------------------------------------- */
  const ELEMENTS = {
    carbon:     { name: "Carbon",         color: "#e05548", value: 7,   stack: 500, desc: "Harvested from any flora. Basic organic fuel." },
    denseCarbon:{ name: "Dense Carbon",   color: "#ff7a4a", value: 24,  stack: 500, desc: "Compressed carbon from ancient woods." },
    ferrox:     { name: "Ferrox",         color: "#b8a58a", value: 12,  stack: 500, desc: "Iron-rich rock grit. The backbone of every fabrication." },
    ionite:     { name: "Ionite",         color: "#54e0ff", value: 38,  stack: 250, desc: "Charged crystal grown by flowering plants. Recharges suit shielding." },
    oxygen:     { name: "Oxygen",         color: "#d9f0ff", value: 32,  stack: 250, desc: "Breathable gas extracted from foliage. Refills life support." },
    cobalt:     { name: "Cobalt",         color: "#4a6fe0", value: 180, stack: 250, desc: "Dense blue ore of airless and crystalline worlds." },
    copper:     { name: "Copper",         color: "#e08d3c", value: 120, stack: 250, desc: "Conductive ore baked into hot planetary crusts." },
    cryolite:   { name: "Cryolite",       color: "#8fd4f0", value: 64,  stack: 250, desc: "Glassy mineral that only forms below the frost line." },
    cinnabar:   { name: "Cinnabar",       color: "#e8503a", value: 66,  stack: 250, desc: "Blood-red crystal of sun-scorched strata." },
    thorium:    { name: "Thorium",        color: "#7de04a", value: 70,  stack: 250, desc: "Faintly warm ore from radiation-soaked worlds." },
    sulfur:     { name: "Sulfur",         color: "#d8e04a", value: 58,  stack: 250, desc: "Yellow crust left behind by caustic rain." },
    obsidian:   { name: "Obsidian",       color: "#5a4a6a", value: 72,  stack: 250, desc: "Volcanic glass with an edge sharp enough to cut light." },
    verdite:    { name: "Verdite",        color: "#5ee0b8", value: 60,  stack: 250, desc: "Green mineral veins threaded through living soil." },
    quartzite:  { name: "Quartzite",      color: "#e8d8ff", value: 90,  stack: 250, desc: "Prismatic crystal that rings when struck." },
    deuterium:  { name: "Deuterium",      color: "#9fc8ff", value: 6,   stack: 500, desc: "Heavy hydrogen trapped in asteroid ice. Jump fuel." },
    gold:       { name: "Gold",           color: "#ffd700", value: 220, stack: 250, desc: "Stellar metal prized by every guild." },
    silver:     { name: "Silver",         color: "#cfd8e0", value: 100, stack: 250, desc: "Lustrous metal from asteroid cores." },
    salt:       { name: "Sea Salt",       color: "#f0f4f8", value: 90,  stack: 250, desc: "Crystallised brine from tidal flats." },
    pulp:       { name: "Succulent Pulp", color: "#7dc84a", value: 26,  stack: 250, desc: "Water-heavy flesh of desert succulents." },
    icebloom:   { name: "Icebloom",       color: "#a8e4ff", value: 30,  stack: 250, desc: "Frozen petals that never melt." },
    sporemat:   { name: "Sporemat",       color: "#c86ee0", value: 22,  stack: 250, desc: "Felted fungal spores from marsh caps." },
    sunroot:    { name: "Sunroot",        color: "#ffcf4a", value: 70,  stack: 250, desc: "Tuber that stores raw starlight." },
    glowberry:  { name: "Glowberry",      color: "#6ee0a0", value: 34,  stack: 250, desc: "Bioluminescent fruit of gentle worlds." },
    salvage:    { name: "Warden Salvage", color: "#ff5a6a", value: 900, stack: 50,  desc: "Still-warm circuitry torn from a planetary Warden." },
  };

  /* ---- fabricated products --------------------------------------------- */
  const PRODUCTS = {
    liftCharge: { name: "Lift Charge",     color: "#ffae5a", value: 1400,  desc: "Solid booster charge. Refuels your ship's lift thrusters.", recipe: { ferrox: 30, carbon: 40 }, use: "lift" },
    ration:     { name: "Field Ration",    color: "#9de06e", value: 700,   desc: "Restores 45 health.", recipe: { carbon: 60, oxygen: 10 }, use: "heal" },
    shieldGel:  { name: "Shield Gel",      color: "#5ad4ff", value: 2200,  desc: "Restores suit shielding and hazard lining.", recipe: { ionite: 40, oxygen: 15 }, use: "gel" },
    chargeCell: { name: "Charge Cell",     color: "#ffd75a", value: 3000,  desc: "Restores ship shields (use in flight).", recipe: { ferrox: 40, cobalt: 15 }, use: "shipShield" },
    hullPlate:  { name: "Hull Plate",      color: "#c8d0d8", value: 900,   desc: "Pressed structural plate. Repairs 35 ship hull.", recipe: { ferrox: 60 }, use: "hull" },
    carbonMesh: { name: "Carbon Mesh",     color: "#ff8a5a", value: 1100,  desc: "Woven carbon lattice. Common trade good.", recipe: { carbon: 120 } },
    jumpCore:   { name: "Jump Core",       color: "#c88aff", value: 42000, desc: "Folded-space capacitor. Powers one interstellar jump.", recipe: { deuterium: 80, silver: 30, gold: 10 } },
    bioglass:   { name: "Bioglass",        color: "#aef0e0", value: 26000, desc: "Semi-living vitreous pane. Luxury trade good.", recipe: { quartzite: 40, ionite: 30 } },
    lattice:    { name: "Circuit Lattice", color: "#7de0ff", value: 12000, desc: "Printed logic weave. Valuable trade good.", recipe: { copper: 40, gold: 10 } },
  };

  /* ---- upgrades (bought with credits) ---------------------------------- */
  const UPGRADES = {
    jetpack2: { name: "Jet Booster Mk II",     cost: 16000, cat: "suit", desc: "+60% jetpack fuel",                apply: (g) => { g.upgrades.jetpack = 1.6; } },
    hazard2:  { name: "Climate Lining",        cost: 22000, cat: "suit", desc: "Hazards drain 40% slower",         apply: (g) => { g.upgrades.hazard = 0.6; } },
    shield2:  { name: "Deflector Weave",       cost: 28000, cat: "suit", desc: "+50% suit shield",                 apply: (g) => { g.upgrades.shield = 1.5; } },
    sprint2:  { name: "Muscle Stim",           cost: 11000, cat: "suit", desc: "+50% sprint stamina",              apply: (g) => { g.upgrades.sprint = 1.5; } },
    cargo2:   { name: "Cargo Lattice",         cost: 26000, cat: "suit", desc: "+8 suit slots",                    apply: (g) => { g.upgrades.slots = (g.upgrades.slots || 0) + 8; } },
    mining2:  { name: "Beam Focuser",          cost: 14000, cat: "tool", desc: "+70% mining speed & beam damage",  apply: (g) => { g.upgrades.mining = 1.7; } },
    scanner2: { name: "Spectral Lens",         cost: 20000, cat: "tool", desc: "×3 survey rewards",               apply: (g) => { g.upgrades.scan = 3; } },
    engine2:  { name: "Vector Thrusters",      cost: 32000, cat: "ship", desc: "+35% ship thrust",                 apply: (g) => { g.upgrades.engine = 1.35; } },
    surge2:   { name: "Surge Resonator",       cost: 38000, cat: "ship", desc: "+60% surge-drive speed",           apply: (g) => { g.upgrades.pulse = 1.6; } },
    guns2:    { name: "Pulse Cannons",         cost: 30000, cat: "ship", desc: "+80% ship laser damage",           apply: (g) => { g.upgrades.guns = 1.8; } },
    armor2:   { name: "Ablative Hull",         cost: 34000, cat: "ship", desc: "+60% ship shield & hull",          apply: (g) => { g.upgrades.armor = 1.6; } },
  };

  function get(id) { return ELEMENTS[id] || PRODUCTS[id] || null; }

  W.Items = { ELEMENTS, PRODUCTS, UPGRADES, get };
})(window.SW = window.SW || {});
