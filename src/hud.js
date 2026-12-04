/* =========================================================================
 *  hud.js — all on-screen UI: suit & ship instruments, compass, journey
 *  tracker, alerts, toasts, discovery popups, planet cards, survey lens,
 *  pause screen, and the DOM panels (inventory / journal / map / station).
 *  DOM writes are cached so nothing is touched unless it changed.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const H = { openPanel: null, _cache: {} };
  const CR = (n) => "₡" + Math.round(n).toLocaleString();

  /* write text/html only when it changes */
  function setText(el, key, v) { if (H._cache[key] !== v) { H._cache[key] = v; el.textContent = v; } }
  function setHTML(el, key, v) { if (H._cache[key] !== v) { H._cache[key] = v; el.innerHTML = v; } }

  H.init = function (G) {
    H.G = G;
    H.el = {
      fade: $("fade"), vignette: $("vignette"),
      reticle: $("reticle"), interact: $("interact"),
      barsHazard: $("bar-hazard"), barsLife: $("bar-life"), barsShield: $("bar-shield"),
      barsHealth: $("bar-health"), barsJet: $("bar-jet"), barsStam: $("bar-stam"),
      hazardLabel: $("hazard-label"), suitPanel: $("suit-panel"),
      shipPanel: $("ship-panel"), shipSpeed: $("ship-speed"), shipAlt: $("ship-alt"),
      shipThrottle: $("ship-throttle"), shipPulse: $("ship-pulse"), shipFuel: $("ship-fuel"),
      shipShield: $("ship-shield"), shipHull: $("ship-hull"), orbitHint: $("orbit-hint"),
      locSys: $("loc-sys"), locPlanet: $("loc-planet"), locExtra: $("loc-extra"),
      approach: $("approach-card"), toasts: $("toasts"), discovery: $("discovery"),
      banner: $("banner"), units: $("units-count"), help: $("help"),
      visor: $("visor-frame"), visorInfo: $("visor-info"), visorProg: $("visor-prog-fill"),
      beamHeat: $("beam-heat"), beamHeatFill: $("beam-heat-fill"),
      compass: $("compass"), compassStrip: $("compass-strip"), compassMarks: $("compass-marks"),
      objective: $("objective"), alert: $("alert"), pause: $("pause"), lore: $("lore"),
      panels: { inventory: $("panel-inventory"), journal: $("panel-journal"), map: $("panel-map"), station: $("panel-station") },
      death: $("death-screen"),
    };
    /* compass ticks: N … NW at 45° spacing, twice around so it can scroll */
    const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    let html = "";
    for (let k = -1; k <= 2; k++) for (let i = 0; i < 8; i++) {
      const deg = (k * 8 + i) * 45;
      html += '<span class="cmp-tick' + (i % 2 ? " minor" : "") + '" style="left:' + (deg * 2) + 'px">' + dirs[i] + "</span>";
    }
    H.el.compassStrip.innerHTML = html;
  };

  /* ---------------- fade ---------------- */
  H.fade = function (mid, holdMs) {
    const f = H.el.fade;
    f.style.transition = "opacity .45s";
    f.style.opacity = "1";
    f.style.pointerEvents = "auto";
    setTimeout(() => {
      if (mid) mid();
      setTimeout(() => { f.style.opacity = "0"; f.style.pointerEvents = "none"; }, holdMs || 250);
    }, 470);
  };

  /* ---------------- toasts & popups ---------------- */
  H.toast = function (text, cls) {
    const t = document.createElement("div");
    t.className = "toast " + (cls || "");
    t.innerHTML = text;
    H.el.toasts.appendChild(t);
    requestAnimationFrame(() => t.classList.add("show"));
    setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 500); }, 3800);
    while (H.el.toasts.children.length > 6) H.el.toasts.firstChild.remove();
  };

  H.discovery = function (d) {
    const el = H.el.discovery;
    const kindLabel = { fauna: "SPECIES IDENTIFIED", flora: "FLORA CATALOGUED", minerals: "MINERAL ANALYSED", planets: "NEW WORLD DISCOVERED", systems: "STAR SYSTEM CHARTED", journey: "JOURNEY STEP COMPLETE", milestone: "MILESTONE REACHED", poi: "SITE EXPLORED" }[d.kind] || "DISCOVERY";
    el.innerHTML =
      '<div class="disc-kind">' + kindLabel + "</div>" +
      '<div class="disc-name">' + d.name + "</div>" +
      (d.rarity ? '<div class="disc-sub">' + d.rarity.toUpperCase() + (d.role ? " · " + d.role : "") + "</div>" : "") +
      (d.sub ? '<div class="disc-sub">' + d.sub + "</div>" : "") +
      (d.reward ? '<div class="disc-reward">+' + CR(d.reward) + "</div>" : "");
    el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
    clearTimeout(H._discT);
    H._discT = setTimeout(() => el.classList.remove("show"), 4200);
    SW.Audio.play("discovery");
  };

  H.banner = function (title, sub) {
    const b = H.el.banner;
    b.innerHTML = '<div class="banner-title">' + title + '</div><div class="banner-sub">' + (sub || "") + "</div>";
    b.classList.remove("show"); void b.offsetWidth; b.classList.add("show");
    clearTimeout(H._banT);
    H._banT = setTimeout(() => b.classList.remove("show"), 5200);
  };

  H.lore = function (title, text) {
    const el = H.el.lore;
    el.innerHTML = '<div class="lore-title">' + title + '</div><div class="lore-text">“' + text + '”</div>';
    el.classList.add("show");
    clearTimeout(H._loreT);
    H._loreT = setTimeout(() => el.classList.remove("show"), 9000);
  };

  /* ---------------- instruments ---------------- */
  function setBar(el, key, v, warnBelow) {
    const w = Math.max(0, Math.min(100, v)) | 0;
    if (H._cache[key] === w) return;
    H._cache[key] = w;
    el.style.width = w + "%";
    el.classList.toggle("warn", v < (warnBelow || 25));
  }

  H.updateSuit = function (suit, P, haz, storm) {
    const shMax = 100 * ((H.G && H.G.upgrades.shield) || 1);
    setBar(H.el.barsHazard, "hz", suit.hazard);
    setBar(H.el.barsLife, "ls", suit.lifeSupport);
    setBar(H.el.barsShield, "sh", (suit.shield / shMax) * 100);
    setBar(H.el.barsHealth, "hp", suit.health, 40);
    setBar(H.el.barsJet, "jet", P ? P.jetpack : 100);
    setBar(H.el.barsStam, "st", P ? P.stamina : 100);
    const icons = SW.Survival.HAZARD_ICONS, names = SW.Survival.HAZARD_NAMES;
    const label = haz && haz.level > 0.05
      ? icons[haz.type] + " " + names[haz.type] + (storm > 0.4 ? ' <span class="storm-warn">⚠ STORM</span>' : "")
      : "✓ Environment stable";
    setHTML(H.el.hazardLabel, "hzl", label);
    const danger = Math.max(suit.hazard < 20 ? 0.35 : 0, suit.health < 35 ? 0.55 : 0, suit.lifeSupport < 15 ? 0.3 : 0);
    if (H._cache.vig !== danger) { H._cache.vig = danger; H.el.vignette.style.opacity = danger; }
  };

  H.updateShip = function (info) {
    setText(H.el.shipSpeed, "spd", Math.round(info.speed) + " u/s");
    setText(H.el.shipAlt, "alt", info.alt !== undefined ? Math.max(0, Math.round(info.alt)) + " m" : "—");
    setBar(H.el.shipThrottle, "thr", info.throttle * 100);
    setBar(H.el.shipPulse, "pul", info.pulse * 100);
    setBar(H.el.shipShield, "ssh", info.shield, 30);
    setBar(H.el.shipHull, "shu", info.hull, 35);
    setText(H.el.shipFuel, "fuel", Math.round(info.fuel) + "%");
    const hint = info.orbitIn !== undefined && info.orbitIn < 600 ? "ORBIT IN " + Math.max(0, Math.round(info.orbitIn)) + " m" : "";
    setText(H.el.orbitHint, "orb", hint);
  };

  H.setLoc = function (sysName, planetName, extra) {
    setText(H.el.locSys, "ls1", sysName || "");
    setText(H.el.locPlanet, "ls2", planetName || "");
    setText(H.el.locExtra, "ls3", extra || "");
  };

  H.setUnits = function (n) { setText(H.el.units, "units", CR(n)); };

  H.interact = function (text) {
    const v = text ? "<kbd>E</kbd> " + text : "";
    setHTML(H.el.interact, "ia", v);
    if (H._cache.iao !== !!text) { H._cache.iao = !!text; H.el.interact.style.opacity = text ? 1 : 0; }
  };

  H.objective = function (t) {
    if (!t) { setHTML(H.el.objective, "obj", ""); return; }
    setHTML(H.el.objective, "obj",
      '<div class="obj-head">' + (t.step ? "JOURNEY " + t.step + "/" + t.total : "MILESTONE") + "</div>" +
      '<div class="obj-title">' + t.title + "</div>" +
      '<div class="obj-desc">' + t.desc + "</div>" +
      (t.prog ? '<div class="obj-prog">' + t.prog + "</div>" : ""));
  };

  H.alert = function (level) {
    const v = level > 0 ? '⚠ WARDENS ALERTED <span class="alert-pips">' + "●".repeat(level) + "○".repeat(3 - level) + "</span>" : "";
    setHTML(H.el.alert, "alert", v);
    if (H._cache.alo !== level > 0) { H._cache.alo = level > 0; H.el.alert.classList.toggle("show", level > 0); }
  };

  H.raidAlert = function (n) {
    const v = n > 0 ? "⚠ RAIDERS ENGAGING · " + n : "";
    setHTML(H.el.alert, "alert", v);
    if (H._cache.alo !== n > 0) { H._cache.alo = n > 0; H.el.alert.classList.toggle("show", n > 0); }
  };

  /* compass: heading in radians (0 = north/-Z), markers [{x,z,color,icon}] */
  H.compass = function (heading, from, markers) {
    let deg = ((-heading * 180 / Math.PI) % 360 + 360) % 360;
    const off = Math.round(-(deg * 2) + 180 - 720);
    if (H._cache.cmp !== off) { H._cache.cmp = off; H.el.compassStrip.style.transform = "translateX(" + (off + 720) + "px)"; }
    let html = "";
    if (markers && from) for (const m of markers) {
      const ang = Math.atan2(m.x - from.x, -(m.z - from.z)) * 180 / Math.PI;
      let rel = ((ang - deg + 540) % 360) - 180;
      if (Math.abs(rel) > 88) continue;
      const dist = Math.hypot(m.x - from.x, m.z - from.z);
      const col = "#" + new THREE.Color(m.color).getHexString();
      html += '<span class="cmp-mark" style="left:' + (180 + rel * 2) + "px;color:" + col + '">' + m.icon +
        "<i>" + (dist > 999 ? (dist / 1000).toFixed(1) + "k" : Math.round(dist)) + "</i></span>";
    }
    setHTML(H.el.compassMarks, "cmk", html);
  };

  H.setMode = function (mode) {
    document.body.dataset.mode = mode;
    H.el.suitPanel.style.display = mode === "FOOT" ? "" : "none";
    H.el.shipPanel.style.display = (mode === "SPACE" || mode === "ATMO") ? "" : "none";
    H.el.reticle.dataset.kind = mode === "FOOT" ? "dot" : "ship";
    const help = {
      SPACE: "<kbd>W/S</kbd> throttle · <kbd>Mouse</kbd> steer · <kbd>A/D</kbd> roll · <kbd>Shift</kbd> boost · <kbd>Space</kbd> surge · <kbd>LMB</kbd> fire · <kbd>M</kbd> map · <kbd>J</kbd> journal",
      ATMO: "<kbd>W/S</kbd> throttle · <kbd>Mouse</kbd> steer · <kbd>A/D</kbd> roll · <kbd>E</kbd> land (low & slow) · climb to reach orbit",
      FOOT: "<kbd>WASD</kbd> move · <kbd>Space</kbd> jet · <kbd>LMB</kbd> field tool · hold <kbd>F</kbd> lens · <kbd>C</kbd> scan · <kbd>T</kbd> lamp · <kbd>I</kbd> items · <kbd>J</kbd> journal · <kbd>P</kbd> photo",
      STATION: "", DEAD: "", PHOTO: "<kbd>Mouse</kbd> look · <kbd>WASD/QE</kbd> fly · <kbd>Shift</kbd> fast · <kbd>Wheel</kbd> time of day · <kbd>P</kbd> exit",
    };
    setHTML(H.el.help, "help", help[mode] || "");
  };

  H.approach = function (planet, dist) {
    const el = H.el.approach;
    if (!planet) { if (H._cache.ap) { H._cache.ap = null; el.classList.remove("show"); } return; }
    const res = planet.resources;
    const resNames = res.uncommon.concat(res.rare).map((id) => { const it = SW.Items.get(id); return it ? it.name : id; }).join(" · ");
    const key = planet.seedStr + Math.round(dist / 50);
    if (H._cache.ap === key) return;
    H._cache.ap = key;
    el.innerHTML =
      '<div class="ap-name">' + planet.name + "</div>" +
      '<div class="ap-type">' + planet.typeLabel + "</div>" +
      '<div class="ap-grid">' +
      "<span>Hazard</span><b>" + planet.hazard.label + "</b>" +
      "<span>Wardens</span><b>" + planet.sentinel.label + "</b>" +
      "<span>Flora</span><b>" + planet.flora.richness + "</b>" +
      "<span>Fauna</span><b>" + planet.fauna.richness + "</b>" +
      "<span>Weather</span><b>" + planet.weather.word + "</b>" +
      "<span>Resources</span><b>" + (resNames || "—") + "</b>" +
      "</div>" +
      '<div class="ap-dist">' + Math.round(dist) + (planet.gas ? " u — gas giant: no landing · scan by flying close" : " u — keep flying in to make planetfall") + "</div>";
    el.classList.add("show");
  };

  H.pause = function (on) {
    if (H._cache.pause === on) return;
    H._cache.pause = on;
    H.el.pause.classList.toggle("show", on);
  };

  /* ---------------- survey lens ---------------- */
  H.visor = function (on) {
    if (H._cache.vis === on) return;
    H._cache.vis = on;
    H.el.visor.style.opacity = on ? 1 : 0;
    if (!on) { H.el.visorInfo.innerHTML = ""; H.el.visorProg.style.width = "0%"; H._cache.vinfo = ""; }
  };

  H.updateVisor = function (res, registry) {
    if (!res || !res.target) {
      setHTML(H.el.visorInfo, "vinfo", '<div class="v-hint">Sweep the lens over plants, creatures or minerals</div>');
      H.el.visorProg.style.width = "0%";
      return;
    }
    const t = res.target;
    const known = SW.Scanner.isKnown(registry, t.kind, t.id);
    let name = "Unknown " + (t.kind === "fauna" ? "Lifeform" : t.kind === "flora" ? "Flora" : "Mineral");
    let extra = "";
    if (known) {
      const d = registry[t.kind][t.id];
      name = d.name;
      extra = t.kind === "fauna" ? d.role + " · " + d.size + " · " + d.temperament : t.kind === "flora" ? "Yields " + d.yield : d.element || "";
    }
    setHTML(H.el.visorInfo, "vinfo",
      '<div class="v-name ' + (known ? "known" : "") + '">' + name + "</div>" +
      '<div class="v-extra">' + extra + "</div>" +
      '<div class="v-dist">' + Math.round(t.dist) + " m</div>");
    H.el.visorProg.style.width = Math.round((res.progress || 0) * 100) + "%";
  };

  H.beamHeat = function (heat, overheated, visible) {
    const op = visible && heat > 0.02 ? 1 : 0;
    if (H._cache.bh !== op) { H._cache.bh = op; H.el.beamHeat.style.opacity = op; }
    setBar(H.el.beamHeatFill, "bhf", heat * 100, -1);
    H.el.beamHeatFill.classList.toggle("warn", overheated);
  };

  /* ================================================================
   *  PANELS
   * ================================================================ */
  H.closePanels = function () {
    for (const k in H.el.panels) H.el.panels[k].classList.remove("show");
    H.openPanel = null;
    if (H.G && H.G.mode !== "STATION" && !H.G.dead && !H.G.photo) SW.Input.lock();
  };

  H.togglePanel = function (name) {
    if (H.openPanel === name) { H.closePanels(); SW.Audio.play("close"); return false; }
    for (const k in H.el.panels) H.el.panels[k].classList.remove("show");
    H.openPanel = name;
    H.el.panels[name].classList.add("show");
    SW.Input.unlock();
    SW.Audio.play("open");
    return true;
  };

  /* ---------------- inventory + fabrication ---------------- */
  H.renderInventory = function (G) {
    const refresh = () => H.renderInventory(G);
    SW.Inventory.renderGrid($("inv-grid"), G.inv, {
      onClick: (s) => {
        if (G.useItem(s.id)) { refresh(); return; }
        const left = SW.Inventory.add(G.shipInv, s.id, s.qty);
        SW.Inventory.remove(G.inv, s.id, s.qty - left);
        SW.Audio.play("ui");
        refresh();
      },
    });
    SW.Inventory.renderGrid($("ship-grid"), G.shipInv, {
      onClick: (s) => {
        if (G.useItem(s.id, true)) { refresh(); return; }
        const left = SW.Inventory.add(G.inv, s.id, s.qty);
        SW.Inventory.remove(G.shipInv, s.id, s.qty - left);
        SW.Audio.play("ui");
        refresh();
      },
    });
    $("inv-cap").textContent = G.inv.slots.filter(Boolean).length + "/" + G.inv.size;
    const craftList = $("craft-list");
    craftList.innerHTML = "";
    for (const pid in SW.Items.PRODUCTS) {
      const p = SW.Items.PRODUCTS[pid];
      const ok = SW.Inventory.canCraft(G.inv, p.recipe);
      const row = document.createElement("div");
      row.className = "craft-row" + (ok ? " ok" : "");
      const ing = Object.keys(p.recipe).map((id) => {
        const has = SW.Inventory.count(G.inv, id), need = p.recipe[id], it = SW.Items.get(id);
        return '<span class="' + (has >= need ? "have" : "lack") + '">' + (it ? it.name : id) + " " + has + "/" + need + "</span>";
      }).join(" + ");
      row.innerHTML = '<div class="craft-ico" style="background:' + p.color + '"></div>' +
        "<div class='craft-body'><b>" + p.name + "</b><small>" + p.desc + "</small><small>" + ing + "</small></div>" +
        "<button " + (ok ? "" : "disabled") + ">FABRICATE</button>";
      row.querySelector("button").onclick = () => {
        if (SW.Inventory.craft(G.inv, pid)) {
          H.toast("Fabricated " + p.name);
          SW.Audio.play("buy");
          if (G.onCraft) G.onCraft(pid);
          refresh();
        } else SW.Audio.play("denied");
      };
      craftList.appendChild(row);
    }
  };

  /* ---------------- journal (journey + discoveries) ---------------- */
  H.renderJournal = function (G) {
    const reg = G.discoveries;
    const sections = [
      ["planets", "WORLDS", (d) => d.type + " · " + (d.system || "")],
      ["fauna", "FAUNA", (d) => d.rarity + " · " + d.role + " · " + d.size + " · " + d.planet],
      ["flora", "FLORA", (d) => d.rarity + " · yields " + d.yield + " · " + d.planet],
      ["minerals", "MINERALS", (d) => (d.element || "") + " · " + d.planet],
    ];
    let html = SW.Objectives.journalHTML(G), total = 0;
    for (const [key, label, fmt] of sections) {
      const entries = Object.values(reg[key]);
      total += entries.length;
      html += '<div class="disc-section"><h3>' + label + " <span>" + entries.length + "</span></h3>";
      if (!entries.length) html += '<div class="disc-empty">Nothing catalogued yet.</div>';
      for (const d of entries.slice().reverse().slice(0, 40)) {
        html += '<div class="disc-row' + (d.rarity === "rare" ? " rare" : "") + '"><b>' + (d.rarity === "rare" ? "★ " : "") + d.name + "</b><small>" + fmt(d) + "</small></div>";
      }
      html += "</div>";
    }
    $("journal-total").textContent = total + " discoveries · " + Object.keys(G.visited).length + " systems visited";
    $("journal-body").innerHTML = html;
  };

  /* ---------------- galaxy map ---------------- */
  H.renderMap = function (G, onWarp) {
    const body = $("map-body"), cur = G.sys;
    $("map-current").innerHTML =
      '<div class="map-cur-name" style="color:' + cur.star.color + '">◉ ' + cur.name + "</div>" +
      '<div class="map-cur-sub">' + cur.star.label + " · " + cur.faction.name + " · " + cur.economy.type +
      " (" + cur.economy.tierLabel + ") · Conflict: " + cur.conflictLabel + "</div>";
    const cells = SW.Universe.neighbors(G.galaxySeed, G.sysIndex, 10);
    const nCores = SW.Inventory.count(G.inv, "jumpCore") + SW.Inventory.count(G.shipInv, "jumpCore");
    const canJump = G.mode === "SPACE";
    $("map-fuel").innerHTML = "Jump Cores: <b>" + nCores + "</b>" + (canJump ? "" : ' <span class="lack"> · return to space to jump</span>');
    body.innerHTML = "";
    for (const { sys, dist } of cells) {
      const row = document.createElement("div");
      const visited = G.visited[sys.index];
      row.className = "map-row" + (visited ? " visited" : "");
      row.innerHTML =
        '<span class="map-star" style="color:' + sys.star.color + '">✦</span>' +
        "<div class='map-name'><b>" + sys.name + "</b><small>" + sys.star.label + " · " + sys.planets.length + " planets · " +
        sys.economy.type + " · " + sys.conflictLabel + (visited ? " · VISITED" : "") + "</small></div>" +
        '<div class="map-dist">' + Math.round(dist) + " ly</div>" +
        "<button" + (nCores > 0 && canJump ? "" : " disabled") + ">JUMP</button>";
      row.querySelector("button").onclick = () => onWarp(sys.index);
      body.appendChild(row);
    }
  };

  /* ---------------- station terminal ---------------- */
  H.renderStation = function (G, actions) {
    const sys = G.sys;
    $("station-name").textContent = sys.stationName;
    $("station-sub").innerHTML = sys.faction.name + " · " + sys.economy.type + " economy (" + sys.economy.tierLabel + ")" +
      '<div class="station-motto">"' + sys.faction.motto + '"</div>';
    const tabs = ["buy", "sell", "upgrades", "repair"];
    if (!H._stationTab) H._stationTab = "buy";
    const setTab = (tab) => {
      H._stationTab = tab;                 /* remember: purchases no longer bounce you back */
      for (const t of tabs) {
        $("stab-" + t).classList.toggle("active", t === tab);
        $("stbody-" + t).style.display = t === tab ? "" : "none";
      }
    };
    for (const t of tabs) $("stab-" + t).onclick = () => { setTab(t); SW.Audio.play("ui"); };
    setTab(H._stationTab);

    const buyBody = $("stbody-buy");
    buyBody.innerHTML = "";
    for (const offer of G.stationStock) {
      const item = SW.Items.get(offer.id);
      if (!item || offer.qty <= 0) continue;
      const row = document.createElement("div");
      row.className = "trade-row";
      row.innerHTML = '<div class="craft-ico" style="background:' + item.color + '"></div>' +
        "<div class='craft-body'><b>" + item.name + "</b><small>" + item.desc + "</small></div>" +
        '<div class="trade-price">' + CR(offer.price) + "<br><small>×" + offer.qty + "</small></div>" +
        "<button" + (G.units >= offer.price ? "" : " disabled") + ">BUY</button>";
      row.querySelector("button").onclick = () => actions.buy(offer);
      buyBody.appendChild(row);
    }

    const sellBody = $("stbody-sell");
    sellBody.innerHTML = "";
    const listed = {};
    const listInv = (inv, label) => {
      for (const s of inv.slots) {
        if (!s || listed[label + s.id]) continue;
        listed[label + s.id] = true;
        const item = SW.Items.get(s.id);
        const total = SW.Inventory.count(inv, s.id);
        const price = Math.round(SW.Trade.priceOf(sys, s.id) * 0.85);
        const row = document.createElement("div");
        row.className = "trade-row";
        row.innerHTML = '<div class="craft-ico" style="background:' + (item ? item.color : "#888") + '"></div>' +
          "<div class='craft-body'><b>" + (item ? item.name : s.id) + "</b><small>" + label + " · ×" + total + " · total " + CR(price * total) + "</small></div>" +
          '<div class="trade-price">' + CR(price) + " ea</div><button>SELL ALL</button>";
        row.querySelector("button").onclick = () => actions.sell(inv, s.id, total, price);
        sellBody.appendChild(row);
      }
    };
    listInv(G.inv, "Suit");
    listInv(G.shipInv, "Ship");
    if (!sellBody.children.length) sellBody.innerHTML = '<div class="disc-empty">Nothing to sell.</div>';

    const upBody = $("stbody-upgrades");
    upBody.innerHTML = "";
    for (const uid in SW.Items.UPGRADES) {
      const u = SW.Items.UPGRADES[uid];
      const owned = !!G.upgrades.owned[uid];
      const row = document.createElement("div");
      row.className = "trade-row" + (owned ? " owned" : "");
      row.innerHTML = '<div class="craft-ico" style="background:' + (owned ? "#3a7" : "#557") + '"></div>' +
        "<div class='craft-body'><b>" + u.name + "</b><small>" + u.desc + " · [" + u.cat + "]</small></div>" +
        '<div class="trade-price">' + (owned ? "INSTALLED" : CR(u.cost)) + "</div>" +
        (owned ? "" : "<button" + (G.units >= u.cost ? "" : " disabled") + ">BUY</button>");
      const btn = row.querySelector("button");
      if (btn) btn.onclick = () => actions.upgrade(uid, u);
      upBody.appendChild(row);
    }

    const rep = $("stbody-repair");
    const cost = actions.repairCost();
    rep.innerHTML = '<div class="trade-row"><div class="craft-ico" style="background:#c8d0d8"></div>' +
      "<div class='craft-body'><b>Full Ship Service</b><small>Restore hull, shields and lift thrusters to 100%.</small></div>" +
      '<div class="trade-price">' + (cost > 0 ? CR(cost) : "NOT NEEDED") + "</div>" +
      (cost > 0 ? "<button" + (G.units >= cost ? "" : " disabled") + ">REPAIR</button>" : "") + "</div>";
    const rb = rep.querySelector("button");
    if (rb) rb.onclick = () => actions.repair();

    $("station-units").textContent = CR(G.units);
    $("station-exit").onclick = () => actions.exit();
  };

  H.death = function (show, title, text, onRespawn) {
    H.el.death.classList.toggle("show", show);
    if (show) {
      $("death-title").textContent = title;
      $("death-text").textContent = text;
      SW.Input.unlock();
      $("respawn-btn").onclick = onRespawn;
    }
  };

  H.CR = CR;
  SW.HUD = H;
})(window.SW = window.SW || {});
