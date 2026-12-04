/* =========================================================================
 *  poi.js — points of interest. Each world hides sites on a coarse grid;
 *  every unexplored site throws a pillar of light into the sky that you
 *  can see through fog from kilometres away. Walk up and press E.
 *    ruin      — weathered ring of pillars; lore fragment + credits
 *    pod       — crashed survival pod; expands your suit inventory
 *    cache     — sealed supply crate; a pile of useful materials
 *    monolith  — humming obelisk; a vision + a large credit reward
 * ========================================================================= */
(function (SW) {
  "use strict";

  const CELL = 650, RADIUS = 2;
  const TYPES = {
    ruin:     { label: "Ancient Ruin",       color: 0xffc66a, icon: "◈" },
    pod:      { label: "Crashed Pod",        color: 0x6ef0ff, icon: "⬡" },
    cache:    { label: "Supply Cache",       color: 0x8aff7a, icon: "▣" },
    monolith: { label: "Humming Monolith",   color: 0xd08aff, icon: "◆" },
  };

  const LORE_A = ["Before the first star cooled,", "In the age of the long silence,", "When the Drift was young,", "Long after the last fleet fell,", "Somewhere between two heartbeats of the galaxy,", "Carved by a hand that had no bones:"];
  const LORE_B = ["a people of glass sang their cities into the stone", "the wanderers counted the worlds and found one too many", "a single voice asked the void a question", "the sky here burned for a thousand years", "travellers left their names on every horizon", "something vast slept beneath this crust and dreamed of oceans"];
  const LORE_C = ["and the answer is still echoing.", "and nobody returned to finish the count.", "and the stone remembers every note.", "and the ash still falls as silver snow.", "and the wind has been reading them aloud ever since.", "and the dreaming has not stopped."];

  function lore(rng) { return rng.pick(LORE_A) + " " + rng.pick(LORE_B) + " — " + rng.pick(LORE_C); }

  function stoneMat(planet) {
    return new THREE.MeshStandardMaterial({ color: new THREE.Color(planet.palette.rock).offsetHSL(0, -0.1, 0.05).convertSRGBToLinear(), roughness: 0.95, flatShading: true });
  }

  function buildSite(type, planet, rng) {
    const g = new THREE.Group();
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(TYPES[type].color).multiplyScalar(2.4), toneMapped: false });
    if (type === "ruin") {
      const m = stoneMat(planet);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2, h = rng.float(2, 7);
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, h, 6), m);
        p.position.set(Math.cos(a) * 7, h / 2 - 0.3, Math.sin(a) * 7);
        p.rotation.set(rng.float(-0.12, 0.12), 0, rng.float(-0.12, 0.12));
        g.add(p);
      }
      const altar = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.1, 1.4), m);
      altar.position.y = 0.4; g.add(altar);
      const glyph = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.06, 6, 24), glow);
      glyph.position.y = 1.6; g.add(glyph);
      g.userData.spin = glyph;
    } else if (type === "pod") {
      const hull = new THREE.MeshStandardMaterial({ color: 0xd8dce4, metalness: 0.6, roughness: 0.4 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 3.2, 14), hull);
      body.rotation.z = 1.2; body.position.y = 0.6; g.add(body);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(1.1, 14, 10), hull);
      cap.position.set(1.5, 1.2, 0); g.add(cap);
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 1.6), glow);
      win.position.set(0.2, 1.1, 0); win.rotation.z = 1.2; g.add(win);
      const scorch = new THREE.Mesh(new THREE.CircleGeometry(4, 20), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.5, depthWrite: false }));
      scorch.rotation.x = -Math.PI / 2; scorch.position.y = 0.05; g.add(scorch);
    } else if (type === "cache") {
      const m = new THREE.MeshStandardMaterial({ color: 0x4a5260, metalness: 0.7, roughness: 0.45 });
      const box = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.5, 1.5, 6), m);
      box.position.y = 0.75; g.add(box);
      const seam = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 0.12, 6), glow);
      seam.position.y = 1.1; g.add(seam);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.4, 6), m);
      lid.position.y = 1.7; g.add(lid);
    } else {
      const m = new THREE.MeshStandardMaterial({ color: 0x14121c, metalness: 0.4, roughness: 0.2 });
      const ob = new THREE.Mesh(new THREE.BoxGeometry(1.8, 11, 0.9), m);
      ob.position.y = 5.2; ob.rotation.y = rng.angle(); g.add(ob);
      for (let i = 0; i < 3; i++) {
        const r = new THREE.Mesh(new THREE.TorusGeometry(2.2 + i * 0.7, 0.05, 6, 40), glow);
        r.position.y = 4 + i * 2.4; r.rotation.x = Math.PI / 2;
        g.add(r);
      }
      g.userData.spin = g.children[1];
    }
    /* the beacon: a tall additive pillar that ignores fog */
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 2.6, 900, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(TYPES[type].color).multiplyScalar(1.4), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false })
    );
    beam.position.y = 450;
    g.add(beam);
    const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: SW.Engine.softTexture(), color: TYPES[type].color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    flare.scale.set(14, 14, 1); flare.position.y = 3;
    g.add(flare);
    g.traverse((o) => { if (o.isMesh && o !== beam) { o.castShadow = true; o.receiveShadow = true; } });
    g.userData.beam = beam; g.userData.flare = flare;
    return g;
  }

  function create(T, parent, planet, looted) {
    const P = { sites: new Map(), parent, time: 0 };

    function siteAt(cx, cz) {
      const id = planet.seedStr + ":poi:" + cx + "," + cz;
      const rng = SW.RNG(id);
      if (!rng.chance(0.62)) return null;
      for (let tries = 0; tries < 6; tries++) {
        const x = cx * CELL + rng.float(-CELL * 0.35, CELL * 0.35);
        const z = cz * CELL + rng.float(-CELL * 0.35, CELL * 0.35);
        const h = T.field.height(x, z);
        if (h > T.field.waterY + 1.5) {
          const type = rng.weighted([["ruin", 4], ["pod", 2.2], ["cache", 3], ["monolith", 1.2]]);
          return { id, type, x, z, y: h, rng };
        }
      }
      return null;
    }

    P.update = function (dt, playerPos) {
      P.time += dt;
      const pcx = Math.round(playerPos.x / CELL), pcz = Math.round(playerPos.z / CELL);
      for (let dz = -RADIUS; dz <= RADIUS; dz++)
        for (let dx = -RADIUS; dx <= RADIUS; dx++) {
          const key = (pcx + dx) + "," + (pcz + dz);
          if (P.sites.has(key)) continue;
          const s = siteAt(pcx + dx, pcz + dz);
          if (!s) { P.sites.set(key, null); continue; }
          s.group = buildSite(s.type, planet, s.rng);
          s.group.position.set(s.x, s.y, s.z);
          s.looted = !!looted[s.id];
          if (s.looted) { s.group.userData.beam.visible = false; s.group.userData.flare.visible = false; }
          parent.add(s.group);
          P.sites.set(key, s);
        }
      for (const [key, s] of P.sites) {
        const [kx, kz] = key.split(",").map(Number);
        if (Math.abs(kx - pcx) > RADIUS + 1 || Math.abs(kz - pcz) > RADIUS + 1) {
          if (s) { parent.remove(s.group); SW.Engine.disposeGroup(s.group); }
          P.sites.delete(key);
          continue;
        }
        if (!s) continue;
        const ud = s.group.userData;
        if (ud.spin) ud.spin.rotation.z += dt * 0.8;
        if (!s.looted) {
          ud.beam.material.opacity = 0.16 + 0.08 * Math.sin(P.time * 2 + kx);
          ud.flare.material.opacity = 0.6 + 0.3 * Math.sin(P.time * 3 + kz);
        }
      }
    };

    P.nearest = function (pos, maxD) {
      let best = null, bd = maxD || 9;
      for (const s of P.sites.values()) {
        if (!s || s.looted) continue;
        const d = Math.hypot(s.x - pos.x, s.z - pos.z);
        if (d < bd) { bd = d; best = s; }
      }
      return best;
    };

    /* everything unexplored, for the compass */
    P.markers = function () {
      const out = [];
      for (const s of P.sites.values()) if (s && !s.looted) out.push({ x: s.x, z: s.z, color: TYPES[s.type].color, icon: TYPES[s.type].icon });
      return out;
    };

    /* open a site: returns a reward descriptor for the game to apply */
    P.open = function (s) {
      s.looted = true;
      looted[s.id] = 1;
      s.group.userData.beam.visible = false;
      s.group.userData.flare.visible = false;
      const rng = SW.RNG(s.id + ":loot");
      const R = { type: s.type, label: TYPES[s.type].label, credits: 0, items: [], slots: 0, lore: null };
      if (s.type === "ruin") { R.credits = rng.int(1200, 3200); R.lore = lore(rng); R.items.push(["quartzite", rng.int(8, 20)]); }
      else if (s.type === "pod") { R.slots = 2; R.credits = rng.int(200, 600); }
      else if (s.type === "cache") {
        const pool = ["ferrox", "carbon", "oxygen", "ionite", "cobalt", "copper", "silver", "gold"];
        for (let i = 0; i < 3; i++) R.items.push([rng.pick(pool), rng.int(20, 70)]);
        if (rng.chance(0.35)) R.items.push(["liftCharge", 1]);
      } else { R.credits = rng.int(3500, 7000); R.lore = lore(rng); }
      return R;
    };

    P.dispose = function () {
      for (const s of P.sites.values()) if (s) { parent.remove(s.group); SW.Engine.disposeGroup(s.group); }
      P.sites.clear();
    };
    return P;
  }

  SW.POI = { create, TYPES };
})(window.SW = window.SW || {});
