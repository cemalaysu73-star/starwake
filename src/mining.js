/* =========================================================================
 *  mining.js — the multi-tool mining beam: harvest flora, break mineral
 *  deposits, defend against wildlife. Includes beam visuals & heat.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const RANGE = 14;

  function create(scene) {
    const M = { heat: 0, overheated: false, active: false };

    /* beam visual: a stretched glowing cylinder we re-aim every frame */
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffb04a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.09, 1, 6, 1, true), beamMat);
    beam.visible = false;
    scene.add(beam);
    const impact = new THREE.Sprite(new THREE.SpriteMaterial({
      map: SW.Engine.softTexture(), color: 0xffc86a, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    impact.scale.set(1.6, 1.6, 1);
    impact.visible = false;
    scene.add(impact);
    M.beam = beam; M.impact = impact;

    const _origin = new THREE.Vector3(), _dir = new THREE.Vector3(), _hit = new THREE.Vector3(), _tmp = new THREE.Vector3();
    const _mid = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

    /* closest target along the view ray: mineral deposits, flora, creatures */
    function findTarget(T, fauna, camera, wardens) {
      camera.getWorldPosition(_origin);
      camera.getWorldDirection(_dir);
      let best = null, bestD = RANGE;
      for (const r of T.resources) {
        _tmp.copy(r.pos).sub(_origin);
        const along = _tmp.dot(_dir);
        if (along < 0 || along > RANGE) continue;
        const perp = Math.sqrt(Math.max(0, _tmp.lengthSq() - along * along));
        if (perp < 2.4 && along < bestD) { bestD = along; best = { kind: "mineral", ref: r, point: r.pos }; }
      }
      for (const f of T.floraColliders) {
        if (f.harvested) continue;
        _tmp.set(f.pos.x, (f.pos.y + f.top) / 2, f.pos.z).sub(_origin);
        const along = _tmp.dot(_dir);
        if (along < 0 || along > RANGE) continue;
        const perp = Math.sqrt(Math.max(0, _tmp.lengthSq() - along * along));
        if (perp < Math.max(1.6, f.r) && along < bestD) {
          bestD = along;
          best = { kind: "flora", ref: f, point: _tmp.copy(f.pos).setY((f.pos.y + f.top) / 2).clone() };
        }
      }
      if (wardens) {
        for (const w of wardens.list) {
          if (w.dead) continue;
          _tmp.copy(w.mesh.position).sub(_origin);
          const along = _tmp.dot(_dir);
          if (along < 0 || along > RANGE * 2.5) continue;
          const perp = Math.sqrt(Math.max(0, _tmp.lengthSq() - along * along));
          if (perp < 1.6 && along < bestD * 2.5) { bestD = along / 2.5; best = { kind: "warden", ref: w, point: w.mesh.position }; }
        }
      }
      if (fauna) {
        for (const c of fauna.creatures) {
          _tmp.copy(c.mesh.position).sub(_origin);
          const along = _tmp.dot(_dir);
          if (along < 0 || along > RANGE * 1.6) continue;
          const perp = Math.sqrt(Math.max(0, _tmp.lengthSq() - along * along));
          if (perp < c.sp.size * 1.2 + 0.5 && along < bestD) { bestD = along; best = { kind: "creature", ref: c, point: c.mesh.position }; }
        }
      }
      return best;
    }

    /* fire for one frame; returns events for the HUD */
    M.update = function (dt, ctx) {
      const { T, fauna, camera, firing, miningMul, game, wardens } = ctx;
      const ev = [];

      if (M.overheated) {
        M.heat = Math.max(0, M.heat - dt * 0.55);
        if (M.heat <= 0.05) M.overheated = false;
      } else if (!firing) {
        M.heat = Math.max(0, M.heat - dt * 0.4);
      }

      const canFire = firing && !M.overheated;
      let target = null;
      if (canFire) {
        M.heat = Math.min(1, M.heat + dt * 0.24);
        if (M.heat >= 1) M.overheated = true;
        target = findTarget(T, fauna, camera, wardens);
      }

      if (canFire) {
        camera.getWorldPosition(_origin);
        camera.getWorldDirection(_dir);
        /* beam starts slightly right-low like a handheld tool */
        _tmp.set(0.35, -0.28, -0.4).applyQuaternion(camera.quaternion).add(_origin);
        const end = target ? _hit.copy(target.point) : _hit.copy(_origin).addScaledVector(_dir, RANGE);
        _mid.copy(_tmp).add(end).multiplyScalar(0.5);
        beam.position.copy(_mid);
        beam.scale.set(1, _tmp.distanceTo(end), 1);
        beam.quaternion.setFromUnitVectors(_up, end.clone().sub(_tmp).normalize());
        beam.visible = true;
        beamMat.opacity = 0.55 + Math.random() * 0.25;
        impact.visible = !!target;
        if (target) { impact.position.copy(end); impact.material.opacity = 0.5 + Math.random() * 0.5; }
      } else {
        beam.visible = false;
        impact.visible = false;
      }

      /* apply mining progress */
      if (canFire && target) {
        const rate = 26 * (miningMul || 1) * dt;
        if (target.kind === "mineral") {
          const r = target.ref;
          r.progress = (r.progress || 0) + rate;
          if (r.progress >= 6) {
            r.progress = 0;
            const got = Math.min(6, r.amount);
            r.amount -= got;
            ev.push({ type: "yield", id: r.element, qty: got });
            ev.push({ type: "heat", amount: 3.5 });
            r.mesh.scale.multiplyScalar(0.94);
            if (r.amount <= 0) {
              r.mesh.parent.remove(r.mesh);
              T.resources.splice(T.resources.indexOf(r), 1);
              ev.push({ type: "depleted" });
            }
          }
        } else if (target.kind === "flora") {
          const f = target.ref;
          f.progress = (f.progress || 0) + rate;
          if (f.progress >= 10) {
            f.harvested = true;
            if (f.solid) f.solid.r = 0;
            /* hide every instanced part of this plant */
            const zero = new THREE.Matrix4().makeScale(0, 0, 0);
            for (const e of f.entries) { e.im.setMatrixAt(e.idx, zero); e.im.instanceMatrix.needsUpdate = true; }
            ev.push({ type: "yield", id: f.species.yield, qty: f.species.yieldAmt });
          }
        } else if (target.kind === "warden") {
          ev.push({ type: "hitWarden", ref: target.ref, dmg: rate * 1.6 });
        } else if (target.kind === "creature") {
          const c = target.ref;
          c.hp = (c.hp === undefined ? c.sp.size * 26 : c.hp) - rate * 2;
          c.state = c.sp.role === "predator" ? "attack" : "flee";
          if (c.hp <= 0 && !c.deadHandled) {
            c.deadHandled = true;
            fauna.parent.remove(c.mesh);
            SW.Engine.disposeGroup(c.mesh);
            fauna.creatures.splice(fauna.creatures.indexOf(c), 1);
            ev.push({ type: "yield", id: "carbon", qty: Math.round(c.sp.size * 14) });
            ev.push({ type: "kill", name: c.sp.name });
            ev.push({ type: "heat", amount: 30 });
          }
        }
      }
      M.target = target;
      return ev;
    };

    M.dispose = function () {
      scene.remove(beam); scene.remove(impact);
      beam.geometry.dispose(); beamMat.dispose(); impact.material.dispose();
    };
    return M;
  }

  SW.Mining = { create, RANGE };
})(window.SW = window.SW || {});
