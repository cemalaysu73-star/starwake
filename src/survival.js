/* =========================================================================
 *  survival.js — the suit simulation: hazard protection, life support,
 *  shield & health, environmental drain driven by biome, night and storms.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const HAZARD_ICONS = { heat: "☀", cold: "❄", toxic: "☣", radiation: "☢", none: "" };
  const HAZARD_NAMES = { heat: "Extreme Heat", cold: "Extreme Cold", toxic: "Toxic Air", radiation: "Radiation", none: "Environment" };

  function createSuit() {
    return {
      health: 100, shield: 100, hazard: 100, lifeSupport: 100,
      lastHit: -99, dead: false,
    };
  }

  /* effective hazard level right now (0 = safe) */
  function hazardLevel(planet, night, storm, underwater) {
    const H = planet.hazard;
    let type = H.type, lvl;
    if (night > 0.5 && H.nightType) { type = H.nightType; lvl = H.night2 * night; }
    else lvl = H.day * (1 - night) + H.night * night;
    lvl += storm * H.storm;
    if (underwater) lvl = Math.max(lvl * 0.3, 0);   /* water shelters from most hazards */
    return { type, level: Math.max(0, lvl) };
  }

  function update(suit, dt, ctx) {
    if (suit.dead) return;
    const g = ctx.game;
    const haz = hazardLevel(ctx.planet, ctx.night, ctx.storm, ctx.underwater);
    ctx.hazardNow = haz;

    /* hazard protection drain / recover */
    const hazMul = (g && g.upgrades.hazard) || 1;
    if (haz.level > 0.05 && !ctx.indoors) {
      suit.hazard = Math.max(0, suit.hazard - dt * haz.level * 0.7 * hazMul);
      if (suit.hazard <= 0) damage(suit, dt * haz.level * 1.6, ctx.now);
    } else {
      suit.hazard = Math.min(100, suit.hazard + dt * 3.5);
    }

    /* life support: slow burn, faster when sprinting / jetting / underwater */
    let ls = 0.28;
    if (ctx.sprinting) ls += 0.5;
    if (ctx.jetting) ls += 0.7;
    if (ctx.underwater) ls = 2.6;                     /* oxygen! */
    if (ctx.indoors) ls = 0;
    suit.lifeSupport = Math.max(0, suit.lifeSupport - dt * ls);
    if (suit.lifeSupport <= 0) damage(suit, dt * 3, ctx.now);

    /* shield regen after 6 quiet seconds */
    const shieldMax = 100 * ((g && g.upgrades.shield) || 1);
    if (ctx.now - suit.lastHit > 6) suit.shield = Math.min(shieldMax, suit.shield + dt * 7);

    if (suit.health <= 0) suit.dead = true;
  }

  function damage(suit, amt, now) {
    suit.lastHit = now || 0;
    if (suit.shield > 0) {
      suit.shield -= amt * 1.4;
      if (suit.shield < 0) { suit.health += suit.shield / 1.4; suit.shield = 0; }
    } else {
      suit.health = Math.max(0, suit.health - amt);
    }
    if (suit.health <= 0) suit.dead = true;
  }

  SW.Survival = { createSuit, update, damage, hazardLevel, HAZARD_ICONS, HAZARD_NAMES };
})(window.SW = window.SW || {});
