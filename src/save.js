/* =========================================================================
 *  save.js — persistence via localStorage (guarded for file:// quirks).
 * ========================================================================= */
(function (SW) {
  "use strict";

  const KEY = "starwake_save_v2";

  function canStore() {
    try { localStorage.setItem("__t", "1"); localStorage.removeItem("__t"); return true; }
    catch (e) { return false; }
  }

  function serialize(G) {
    return {
      v: 2,
      galaxySeed: G.galaxySeed,
      sysIndex: G.sysIndex,
      units: G.units,
      inv: G.inv.slots,
      invSize: G.inv.size,
      shipInv: G.shipInv.slots,
      upgradesOwned: Object.keys(G.upgrades.owned),
      discoveries: G.discoveries,
      visited: G.visited,
      stats: G.stats,
      looted: G.looted,
      objectives: SW.Objectives ? SW.Objectives.serialize() : null,
      ship: { lift: G.ship.launchFuel, shield: G.ship.shieldS, hull: G.ship.hull },
      landedPlanet: G.mode === "FOOT" || G.mode === "ATMO" ? G.planetIdx : -1,
    };
  }

  function save(G) {
    if (!canStore()) return false;
    try {
      localStorage.setItem(KEY, JSON.stringify(serialize(G)));
      return true;
    } catch (e) { return false; }
  }

  function load() {
    if (!canStore()) return null;
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      if (!d || d.v !== 2) return null;
      return d;
    } catch (e) { return null; }
  }

  function clear() { try { localStorage.removeItem(KEY); } catch (e) {} }
  function exists() { return !!load(); }

  SW.Save = { save, load, clear, exists, KEY };
})(window.SW = window.SW || {});
