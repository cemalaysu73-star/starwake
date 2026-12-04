/* =========================================================================
 *  objectives.js — the Journey: a guided first-hour chain that teaches
 *  every system, followed by open-ended milestones with tiered rewards.
 *  Progress comes from events (scan, craft, dock, warp…) and from polling
 *  game state (inventory counts, stats).
 * ========================================================================= */
(function (SW) {
  "use strict";

  const inv = (G, id) => SW.Inventory.count(G.inv, id) + SW.Inventory.count(G.shipInv, id);

  /* ---- the guided chain ------------------------------------------------- */
  const CHAIN = [
    { id: "survey",  title: "First Contact",        desc: "Hold <kbd>F</kbd> to raise the Survey Lens and identify a plant or creature.", reward: 400,
      event: (e) => e.type === "discover" && (e.kind === "fauna" || e.kind === "flora") },
    { id: "ferrox",  title: "Living Off the Land",  desc: "Fire the field tool <kbd>LMB</kbd> at rocks and deposits. Gather 30 Ferrox.", reward: 500,
      poll: (G) => Math.min(1, inv(G, "ferrox") / 30), goal: "Ferrox", n: 30 },
    { id: "carbon",  title: "Green Fuel",           desc: "Cut down plants with the field tool. Gather 40 Carbon.", reward: 400,
      poll: (G) => Math.min(1, inv(G, "carbon") / 40), goal: "Carbon", n: 40 },
    { id: "lift",    title: "Ignition",             desc: "Open the inventory <kbd>I</kbd> and fabricate a <b>Lift Charge</b>, then use it.", reward: 600,
      poll: (G) => (G.ship.launchFuel >= 25 ? 1 : 0) },
    { id: "orbit",   title: "Break Orbit",          desc: "Board your ship <kbd>E</kbd>, throttle up <kbd>W</kbd> and climb until you reach space.", reward: 800,
      event: (e) => e.type === "orbit" },
    { id: "beacon",  title: "Signals in the Fog",   desc: "Land on any world and investigate a light beacon.", reward: 900,
      event: (e) => e.type === "poi" },
    { id: "dock",    title: "Port of Call",         desc: "Fly into the glowing bay of the space station and press <kbd>E</kbd>.", reward: 1000,
      event: (e) => e.type === "dock" },
    { id: "core",    title: "Folded Space",         desc: "Get a <b>Jump Core</b>: shoot asteroids for Deuterium, Silver & Gold and fabricate one — or buy one at a station.", reward: 1500,
      poll: (G) => (inv(G, "jumpCore") > 0 ? 1 : 0) },
    { id: "warp",    title: "Beyond the Horizon",   desc: "Open the galaxy map <kbd>M</kbd> while in space and jump to a new star.", reward: 3000,
      event: (e) => e.type === "warp" },
  ];

  /* ---- endless milestones ----------------------------------------------- */
  const MILESTONES = [
    { id: "species", title: "Xenobiologist", unit: "species catalogued", tiers: [5, 15, 40, 100], reward: 2500, value: (G) => Object.keys(G.discoveries.fauna).length + Object.keys(G.discoveries.flora).length },
    { id: "worlds",  title: "Planetfall",    unit: "worlds discovered",  tiers: [3, 8, 20, 50],   reward: 3000, value: (G) => Object.keys(G.discoveries.planets).length },
    { id: "stars",   title: "Starfarer",     unit: "systems visited",    tiers: [2, 5, 12, 30],   reward: 4000, value: (G) => Object.keys(G.visited).length },
    { id: "beacons", title: "Archaeologist", unit: "beacons explored",   tiers: [3, 10, 25, 60],  reward: 3000, value: (G) => G.stats.beacons || 0 },
    { id: "raiders", title: "Bounty Hunter", unit: "raiders destroyed",  tiers: [3, 10, 25, 60],  reward: 5000, value: (G) => G.stats.kills || 0 },
    { id: "wardens", title: "Outlaw",        unit: "Wardens downed",     tiers: [3, 10, 30, 80],  reward: 3500, value: (G) => G.stats.wardens || 0 },
  ];

  const O = { step: 0, tiers: {}, onComplete: null, pollT: 0 };

  O.init = function (saved, onComplete) {
    O.step = saved && typeof saved.step === "number" ? saved.step : 0;
    O.tiers = (saved && saved.tiers) || {};
    O.onComplete = onComplete;
  };
  O.serialize = function () { return { step: O.step, tiers: O.tiers }; };

  O.current = function () { return CHAIN[O.step] || null; };

  function completeStep(G) {
    const s = CHAIN[O.step];
    O.step++;
    if (O.onComplete) O.onComplete({ title: s.title, reward: s.reward, kind: "journey", next: CHAIN[O.step] || null });
  }

  O.event = function (e, G) {
    const s = CHAIN[O.step];
    if (s && s.event && s.event(e)) completeStep(G);
  };

  /* call often; cheap */
  O.tick = function (dt, G) {
    O.pollT -= dt;
    if (O.pollT > 0) return;
    O.pollT = 0.5;
    const s = CHAIN[O.step];
    if (s && s.poll && s.poll(G) >= 1) completeStep(G);
    for (const m of MILESTONES) {
      const t = O.tiers[m.id] || 0;
      if (t >= m.tiers.length) continue;
      if (m.value(G) >= m.tiers[t]) {
        O.tiers[m.id] = t + 1;
        if (O.onComplete) O.onComplete({ title: m.title + " " + "I".repeat(t + 1), reward: m.reward * (t + 1), kind: "milestone" });
      }
    }
  };

  /* tracker text for the HUD */
  O.tracker = function (G) {
    const s = CHAIN[O.step];
    if (s) {
      let prog = "";
      if (s.poll && s.n) prog = Math.floor(Math.min(1, s.poll(G)) * s.n) + " / " + s.n + " " + s.goal;
      return { title: s.title, desc: s.desc, prog, step: O.step + 1, total: CHAIN.length };
    }
    /* chain finished: show the closest milestone */
    let best = null, bestFrac = -1;
    for (const m of MILESTONES) {
      const t = O.tiers[m.id] || 0;
      if (t >= m.tiers.length) continue;
      const f = m.value(G) / m.tiers[t];
      if (f > bestFrac) { bestFrac = f; best = { m, t }; }
    }
    if (!best) return { title: "Wayfarer", desc: "Every milestone complete. The galaxy is yours.", prog: "" };
    return { title: best.m.title + " " + "I".repeat(best.t + 1), desc: "Keep exploring.", prog: best.m.value(G) + " / " + best.m.tiers[best.t] + " " + best.m.unit };
  };

  O.journalHTML = function (G) {
    let h = '<div class="disc-section"><h3>JOURNEY <span>' + Math.min(O.step, CHAIN.length) + "/" + CHAIN.length + "</span></h3>";
    CHAIN.forEach((s, i) => {
      const state = i < O.step ? "done" : i === O.step ? "now" : "todo";
      h += '<div class="obj-row ' + state + '"><b>' + (state === "done" ? "✓ " : state === "now" ? "▸ " : "· ") + s.title + "</b>" +
        (state === "now" ? "<small>" + s.desc + "</small>" : "") + "</div>";
    });
    h += '</div><div class="disc-section"><h3>MILESTONES</h3>';
    for (const m of MILESTONES) {
      const t = O.tiers[m.id] || 0;
      const done = t >= m.tiers.length;
      h += '<div class="obj-row ' + (done ? "done" : "") + '"><b>' + m.title + " " + (t ? "I".repeat(t) : "—") + "</b><small>" +
        (done ? "Complete" : m.value(G) + " / " + m.tiers[t] + " " + m.unit + " · reward ₡" + (m.reward * (t + 1)).toLocaleString()) + "</small></div>";
    }
    return h + "</div>";
  };

  SW.Objectives = O;
})(window.SW = window.SW || {});
