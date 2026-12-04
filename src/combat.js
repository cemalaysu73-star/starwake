/* =========================================================================
 *  combat.js — space combat: raider ambushes, plasma bolts, explosions.
 *  Lawless systems spawn raiders more often. Destroy them for bounties;
 *  if your hull fails you limp back to the station without your cargo.
 * ========================================================================= */
(function (SW) {
  "use strict";

  /* ---- shared explosion / spark FX (pooled sprites) ---------------------- */
  function createFX(scene) {
    const pool = [];
    const FX = {};
    FX.explode = function (pos, size, color) {
      let s = pool.find((p) => p.life <= 0);
      if (!s) {
        const spr = new THREE.Sprite(new THREE.SpriteMaterial({
          map: SW.Engine.softTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
        }));
        scene.add(spr);
        s = { spr, life: 0, size: 1 };
        pool.push(s);
      }
      s.spr.material.color.set(color || 0xffa04a).multiplyScalar(3);
      s.spr.position.copy(pos);
      s.life = 1; s.size = size || 30;
      s.spr.visible = true;
    };
    FX.update = function (dt) {
      for (const s of pool) {
        if (s.life <= 0) { s.spr.visible = false; continue; }
        s.life -= dt * 1.5;
        const k = 1 - s.life;
        s.spr.scale.setScalar(s.size * (0.3 + k * 1.4));
        s.spr.material.opacity = Math.max(0, s.life);
      }
    };
    FX.dispose = function () { for (const s of pool) { scene.remove(s.spr); s.spr.material.dispose(); } pool.length = 0; };
    return FX;
  }

  function create(scene, sys) {
    const rng = SW.RNG(sys.seed + ":raiders:" + Date.now());
    const C = { pirates: [], bolts: [], fx: createFX(scene) };
    /* the more lawless the system, the sooner raiders show up */
    const baseDelay = [260, 190, 140, 95, 65][sys.conflict] || 150;
    C.timer = baseDelay * rng.float(0.6, 1.2);

    const boltGeo = new THREE.CylinderGeometry(0.5, 0.5, 14, 6, 1, true);
    boltGeo.rotateX(Math.PI / 2);
    const boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.5, 0.35), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

    function spawnWave(ship) {
      const n = Math.min(4, 1 + Math.floor(sys.conflict / 2) + rng.int(0, 1));
      _f.set(0, 0, -1).applyQuaternion(ship.mesh.quaternion);
      for (let i = 0; i < n; i++) {
        const mesh = SW.Space.buildNPCShip(rng, true);
        mesh.position.copy(ship.mesh.position)
          .addScaledVector(_f, rng.float(900, 1400))
          .add(new THREE.Vector3(rng.float(-400, 400), rng.float(-200, 200), rng.float(-400, 400)));
        mesh.lookAt(mesh.position.clone().multiplyScalar(2).sub(ship.mesh.position));  /* nose is −Z */
        scene.add(mesh);
        C.pirates.push({ mesh, hp: 70 + sys.conflict * 12, vel: new THREE.Vector3(), fireT: rng.float(1, 2.5), bounty: 1800 + sys.conflict * 700 + rng.int(0, 900) });
      }
    }

    function killPirate(p, hooks) {
      C.fx.explode(p.mesh.position, 70, 0xff9a4a);
      C.fx.explode(p.mesh.position, 30, 0xffffff);
      scene.remove(p.mesh);
      SW.Engine.disposeGroup(p.mesh);
      C.pirates.splice(C.pirates.indexOf(p), 1);
      if (hooks && hooks.onKill) hooks.onKill(p);
    }

    /* player's ship lasers: ray vs raiders; returns hit point or null */
    C.playerFire = function (origin, dir, dt, dmgMul, hooks) {
      let best = null, bd = 1100;
      for (const p of C.pirates) {
        _v.copy(p.mesh.position).sub(origin);
        const along = _v.dot(dir);
        if (along < 5 || along > 1100) continue;
        const perp = Math.sqrt(Math.max(0, _v.lengthSq() - along * along));
        if (perp < 16 && along < bd) { bd = along; best = p; }
      }
      if (!best) return null;
      best.hp -= dt * 55 * (dmgMul || 1);
      const hitPos = best.mesh.position.clone();
      if (Math.random() < dt * 8) C.fx.explode(hitPos, 10, 0xffd080);
      if (best.hp <= 0) killPirate(best, hooks);
      return hitPos;
    };

    C.update = function (dt, ship, hooks, safe) {
      C.fx.update(dt);
      if (!C.pirates.length) {
        C.timer -= dt * (safe ? 0 : 1);
        if (C.timer <= 0) {
          C.timer = baseDelay * rng.float(0.8, 1.4);
          spawnWave(ship);
          if (hooks && hooks.onAmbush) hooks.onAmbush(C.pirates.length);
        }
      }
      const sp = ship.mesh.position;
      for (let i = C.pirates.length - 1; i >= 0; i--) {
        const p = C.pirates[i], m = p.mesh;
        const dist = m.position.distanceTo(sp);
        if (dist > 7000 || safe) {               /* lost them / you reached safety */
          scene.remove(m); SW.Engine.disposeGroup(m); C.pirates.splice(i, 1); continue;
        }
        /* steer toward a point behind & beside the player */
        _v.copy(sp).add(new THREE.Vector3(Math.sin(i * 2.1) * 60, Math.cos(i * 1.7) * 40, 0));
        _m.lookAt(m.position, _v, m.up);
        _q.setFromRotationMatrix(_m);
        m.quaternion.slerp(_q, Math.min(1, dt * 1.6));
        _f.set(0, 0, -1).applyQuaternion(m.quaternion);
        const speed = dist > 500 ? 260 : 150;
        p.vel.lerp(_f.clone().multiplyScalar(speed), Math.min(1, dt * 1.5));
        m.position.addScaledVector(p.vel, dt);
        m.userData.engine.scale.setScalar(6 + Math.random() * 3);
        /* fire when roughly lined up */
        p.fireT -= dt;
        _v.copy(sp).sub(m.position).normalize();
        if (p.fireT <= 0 && dist < 1000 && _f.dot(_v) > 0.94) {
          p.fireT = rng.float(0.45, 1.1);
          const b = new THREE.Mesh(boltGeo, boltMat);
          b.position.copy(m.position).addScaledVector(_f, 10);
          b.quaternion.copy(m.quaternion);
          scene.add(b);
          const lead = _v.clone().add(ship.vel.clone().multiplyScalar(0.0006)).normalize();
          C.bolts.push({ mesh: b, vel: lead.multiplyScalar(950), life: 2.2 });
          if (hooks && hooks.onFire) hooks.onFire();
        }
      }
      for (let i = C.bolts.length - 1; i >= 0; i--) {
        const b = C.bolts[i];
        b.life -= dt;
        b.mesh.position.addScaledVector(b.vel, dt);
        if (b.mesh.position.distanceTo(sp) < 11) {
          b.life = 0;
          C.fx.explode(b.mesh.position, 16, 0xff6a4a);
          if (hooks && hooks.onShipHit) hooks.onShipHit(7 + sys.conflict);
        }
        if (b.life <= 0) { scene.remove(b.mesh); C.bolts.splice(i, 1); }
      }
    };

    C.clear = function () {
      for (const p of C.pirates) { scene.remove(p.mesh); SW.Engine.disposeGroup(p.mesh); }
      for (const b of C.bolts) scene.remove(b.mesh);
      C.pirates.length = 0; C.bolts.length = 0;
    };
    C.dispose = function () { C.clear(); C.fx.dispose(); boltGeo.dispose(); boltMat.dispose(); };
    return C;
  }

  SW.Combat = { create, createFX };
})(window.SW = window.SW || {});
