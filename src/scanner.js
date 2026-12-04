/* =========================================================================
 *  scanner.js — scan pulse (ping unknowns), analysis visor (identify and
 *  catalogue species), and the permanent discovery registry.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const REWARD = { common: 400, uncommon: 1200, rare: 2600 };

  function createRegistry() {
    return { planets: {}, fauna: {}, flora: {}, minerals: {}, systems: {} };
  }

  function isKnown(reg, kind, id) { return !!reg[kind][id]; }

  function register(reg, kind, id, data) {
    if (reg[kind][id]) return null;
    reg[kind][id] = Object.assign({ when: Date.now() }, data);
    return reg[kind][id];
  }

  function create(scene) {
    const SC = { markers: [], analyzeT: 0, lastTargetId: null, pulseCooldown: 0 };

    /* ---- scan pulse: spawn fading 3D markers over unknowns --------------- */
    SC.pulse = function (T, fauna, playerPos, registry) {
      if (SC.pulseCooldown > 0) return 0;
      SC.pulseCooldown = 8;
      let found = 0;
      const addMarker = (pos, color) => {
        const spr = new THREE.Sprite(new THREE.SpriteMaterial({
          map: SW.Engine.softTexture(), color, transparent: true, opacity: 0.9,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        spr.position.copy(pos).add(new THREE.Vector3(0, 2.5, 0));
        spr.scale.set(3, 3, 1);
        scene.add(spr);
        SC.markers.push({ spr, life: 14 });
        found++;
      };
      for (const f of T.floraColliders) {
        if (f.harvested || isKnown(registry, "flora", f.species.id)) continue;
        if (f.pos.distanceTo(playerPos) < 90) addMarker(f.pos, 0x6ee08a);
      }
      for (const c of fauna.creatures) {
        if (c.scanned || isKnown(registry, "fauna", c.sp.id)) continue;
        if (c.mesh.position.distanceTo(playerPos) < 110) addMarker(c.mesh.position, 0xff8a5a);
      }
      for (const r of T.resources) {
        if (r.pos.distanceTo(playerPos) < 90) addMarker(r.pos, 0x54c8ff);
      }
      return found;
    };

    /* ---- analysis visor: dwell on a target to catalogue it --------------- */
    const _origin = new THREE.Vector3(), _dir = new THREE.Vector3(), _tmp = new THREE.Vector3();

    function visorTarget(T, fauna, camera, planet) {
      camera.getWorldPosition(_origin);
      camera.getWorldDirection(_dir);
      let best = null, bestD = 60;
      for (const c of fauna.creatures) {
        _tmp.copy(c.mesh.position).sub(_origin);
        const along = _tmp.dot(_dir);
        if (along < 1 || along > 60) continue;
        const perp = Math.sqrt(Math.max(0, _tmp.lengthSq() - along * along));
        if (perp < c.sp.size * 1.5 + 1 && along < bestD) {
          bestD = along;
          best = { kind: "fauna", id: c.sp.id, sp: c.sp, ref: c, dist: along };
        }
      }
      for (const f of T.floraColliders) {
        if (f.harvested) continue;
        _tmp.set(f.pos.x, (f.pos.y + f.top) / 2, f.pos.z).sub(_origin);
        const along = _tmp.dot(_dir);
        if (along < 1 || along > 40) continue;
        const perp = Math.sqrt(Math.max(0, _tmp.lengthSq() - along * along));
        if (perp < Math.max(2, f.r) && along < bestD) {
          bestD = along;
          best = { kind: "flora", id: f.species.id, sp: f.species, ref: f, dist: along };
        }
      }
      for (const r of T.resources) {
        _tmp.copy(r.pos).sub(_origin);
        const along = _tmp.dot(_dir);
        if (along < 1 || along > 40) continue;
        const perp = Math.sqrt(Math.max(0, _tmp.lengthSq() - along * along));
        if (perp < 2.5 && along < bestD) {
          bestD = along;
          best = { kind: "minerals", id: planet.seedStr + ":" + r.element, el: r.element, ref: r, dist: along };
        }
      }
      return best;
    }

    /* returns {target, discovery|null, progress} */
    SC.updateVisor = function (dt, ctx) {
      const { T, fauna, camera, active, registry, planet, scanMul } = ctx;
      if (!active) { SC.analyzeT = 0; SC.lastTargetId = null; return { target: null }; }
      const t = visorTarget(T, fauna, camera, planet);
      let discovery = null, progress = 0;
      if (t) {
        if (t.id === SC.lastTargetId) SC.analyzeT += dt;
        else { SC.analyzeT = 0; SC.lastTargetId = t.id; }
        const known = isKnown(registry, t.kind, t.id);
        progress = known ? 1 : Math.min(1, SC.analyzeT / 1.15);
        if (!known && progress >= 1) {
          if (t.kind === "fauna") {
            discovery = register(registry, "fauna", t.id, {
              name: t.sp.name, planet: planet.name, rarity: t.sp.rarity,
              plan: t.sp.plan, role: SW.Fauna.ROLES[t.sp.role], size: t.sp.size.toFixed(1) + "m",
              temperament: t.sp.temperament, diet: t.sp.diet,
            });
            discovery.reward = Math.round(REWARD[t.sp.rarity] * (scanMul || 1));
            if (t.ref) t.ref.scanned = true;
          } else if (t.kind === "flora") {
            discovery = register(registry, "flora", t.id, {
              name: t.sp.name, planet: planet.name, rarity: t.sp.rarity,
              archetype: t.sp.archetype, yield: SW.Items.get(t.sp.yield).name,
            });
            discovery.reward = Math.round(REWARD[t.sp.rarity] * 0.6 * (scanMul || 1));
          } else {
            const item = SW.Items.get(t.el);
            discovery = register(registry, "minerals", t.id, {
              name: SW.Names.mineral(SW.RNG(t.id)) + " (" + item.name + ")",
              planet: planet.name, rarity: t.ref.rarity, element: item.name,
            });
            discovery.reward = Math.round(900 * (scanMul || 1));
          }
          if (discovery) discovery.kind = t.kind;
        }
      } else { SC.analyzeT = 0; SC.lastTargetId = null; }
      return { target: t, discovery, progress };
    };

    SC.update = function (dt) {
      SC.pulseCooldown = Math.max(0, SC.pulseCooldown - dt);
      for (let i = SC.markers.length - 1; i >= 0; i--) {
        const m = SC.markers[i];
        m.life -= dt;
        m.spr.material.opacity = Math.min(0.9, m.life * 0.4);
        m.spr.position.y += dt * 0.3;
        if (m.life <= 0) {
          scene.remove(m.spr); m.spr.material.dispose();
          SC.markers.splice(i, 1);
        }
      }
    };

    SC.clearMarkers = function () {
      for (const m of SC.markers) { scene.remove(m.spr); m.spr.material.dispose(); }
      SC.markers.length = 0;
    };

    return SC;
  }

  SW.Scanner = { create, createRegistry, register, isKnown, REWARD };
})(window.SW = window.SW || {});
