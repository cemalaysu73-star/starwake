/* =========================================================================
 *  trade.js — per-system galactic market. Prices are seeded per system and
 *  biased by its economy type & tier, so hauling goods between systems pays.
 * ========================================================================= */
(function (SW) {
  "use strict";

  /* economy type → which item categories it exports (cheap) / demands (dear) */
  const BIAS = {
    Mining:        { cheap: ["ferrox", "cobalt", "copper", "gold", "silver", "cinnabar"], dear: ["ration", "lattice", "bioglass"] },
    Agriculture:   { cheap: ["carbon", "pulp", "glowberry", "sunroot", "ration"], dear: ["hullPlate", "chargeCell", "lattice"] },
    Technology:    { cheap: ["lattice", "chargeCell", "shieldGel"], dear: ["gold", "silver", "quartzite", "salvage"] },
    Trading:       { cheap: [], dear: ["salvage"] },
    Manufacturing: { cheap: ["hullPlate", "bioglass", "liftCharge"], dear: ["ferrox", "carbon", "copper"] },
    Scientific:    { cheap: ["jumpCore", "lattice"], dear: ["sporemat", "thorium", "sulfur", "salvage"] },
    Salvage:       { cheap: ["ferrox", "hullPlate", "liftCharge"], dear: ["oxygen", "ionite", "ration", "salvage"] },
  };

  function priceOf(sys, id) {
    const item = SW.Items.get(id);
    if (!item) return 0;
    const r = (SW.hash(sys.seed + ":px:" + id) % 1000) / 1000;   /* 0..1 stable per system+item */
    let mul = 0.8 + r * 0.5;                                       /* ±25% local drift */
    const b = BIAS[sys.economy.type] || BIAS.Trading;
    if (b.cheap.indexOf(id) >= 0) mul *= 0.72;
    if (b.dear.indexOf(id) >= 0) mul *= 1.45;
    mul *= 1 + sys.economy.tier * 0.04;
    return Math.max(1, Math.round(item.value * mul));
  }

  /* what this station sells (stable per system) */
  function stock(sys) {
    const rng = SW.RNG(sys.seed + ":stock");
    const pool = ["liftCharge", "chargeCell", "ration", "shieldGel", "hullPlate",
      "oxygen", "ionite", "carbon", "ferrox", "deuterium", "jumpCore", "lattice", "bioglass"];
    const n = 7 + sys.economy.tier;
    const picked = rng.shuffle(pool.slice()).slice(0, n);
    if (picked.indexOf("liftCharge") < 0) picked.unshift("liftCharge");
    if (picked.indexOf("jumpCore") < 0) picked.push("jumpCore");
    return picked.map((id) => ({ id, price: Math.round(priceOf(sys, id) * 1.1), qty: rng.int(5, 40) }));
  }

  SW.Trade = { priceOf, stock, BIAS };
})(window.SW = window.SW || {});
