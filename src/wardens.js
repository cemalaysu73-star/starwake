/* =========================================================================
 *  wardens.js — planetary Warden drones.
 *  They drift on patrol and scan the land. Strip-mining or hunting raises
 *  an alert ("heat"); past the threshold they converge, hover around you
 *  and fire beam lances. Shoot them down with the field tool for salvage —
 *  but every kill escalates the response.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const HOSTILE_AT = 25;
  const COUNT = [1, 2, 3, 5, 7];

  function buildDrone(rng) {
    const g = new THREE.Group();
    const shell = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, metalness: 0.85, roughness: 0.3 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xb8c4d4, metalness: 0.9, roughness: 0.25 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.9, 18, 12), shell);
    body.scale.set(1, 0.75, 1.15);
    g.add(body);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.09, 6, 28), trim);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    for (const s of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 1.2), trim);
      fin.position.set(s * 1.0, 0.1, 0.2); fin.rotation.z = s * 0.4;
      g.add(fin);
    }
    const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.6, 2.2), toneMapped: false });
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8), eyeMat);
    eye.position.set(0, 0, -0.95);
    g.add(eye);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: SW.Engine.softTexture(), color: 0x6ef0ff, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    glow.scale.set(2.2, 2.2, 1); glow.position.copy(eye.position);
    g.add(glow);
    /* scan cone shown while patrolling */
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(3.2, 7, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x6ef0ff, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
    );
    cone.position.y = -3.6;
    g.add(cone);
    /* lance beam (re-aimed when firing) */
    const beamGeo = new THREE.BufferGeometry();
    beamGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
    const beam = new THREE.Line(beamGeo, new THREE.LineBasicMaterial({ color: 0xff3a3a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    beam.frustumCulled = false;
    g.userData = { eyeMat, glow, cone, ring, beam };
    return g;
  }

  function create(T, parent, planet) {
    const rng = SW.RNG(planet.seedStr + ":wardens");
    const W = { list: [], heat: 0, parent, level: planet.sentinel.level, hostile: false, killed: 0 };
    const baseCount = COUNT[W.level] || 2;
    const _v = new THREE.Vector3(), _to = new THREE.Vector3();

    function spawn(playerPos, near) {
      const mesh = buildDrone(rng);
      const a = rng.angle(), d = near ? rng.float(45, 70) : rng.float(70, 130);
      const x = playerPos.x + Math.cos(a) * d, z = playerPos.z + Math.sin(a) * d;
      const gy = Math.max(T.field.height(x, z), T.field.waterY);
      mesh.position.set(x, gy + rng.float(7, 11), z);
      parent.add(mesh);
      parent.add(mesh.userData.beam);
      W.list.push({
        mesh, hp: 60, home: mesh.position.clone(), heading: rng.angle(),
        fireT: rng.float(0.8, 2), bobT: rng.float(0, 9), beamT: 0, dead: false,
      });
    }

    function remove(w) {
      parent.remove(w.mesh); parent.remove(w.mesh.userData.beam);
      SW.Engine.disposeGroup(w.mesh);
      w.mesh.userData.beam.geometry.dispose();
      W.list.splice(W.list.indexOf(w), 1);
    }

    W.addHeat = function (n) { W.heat = Math.min(140, W.heat + n * (0.6 + W.level * 0.25)); };

    W.hit = function (w, dmg, hooks) {
      if (w.dead) return;
      w.hp -= dmg;
      W.addHeat(dmg * 0.25);
      if (w.hp <= 0) {
        w.dead = true;
        W.killed++;
        W.addHeat(25);
        if (hooks && hooks.onDestroyed) hooks.onDestroyed(w.mesh.position.clone());
        remove(w);
      }
    };

    /* level 0..3 for the HUD */
    W.alertLevel = function () { return W.heat < HOSTILE_AT ? 0 : W.heat < 60 ? 1 : W.heat < 100 ? 2 : 3; };

    W.update = function (dt, playerPos, onFoot, hooks) {
      W.heat = Math.max(0, W.heat - dt * (W.hostile ? 1.4 : 3));
      W.hostile = W.heat >= HOSTILE_AT && onFoot;
      const want = baseCount + (W.hostile ? W.alertLevel() * 2 : 0);
      if (W.list.length < want && rng.chance(W.hostile ? 0.03 : 0.01)) spawn(playerPos, W.hostile);

      for (let i = W.list.length - 1; i >= 0; i--) {
        const w = W.list[i], m = w.mesh, ud = m.userData;
        w.bobT += dt;
        const dist = m.position.distanceTo(playerPos);
        if (dist > 240) { remove(w); continue; }
        const gy = Math.max(T.field.height(m.position.x, m.position.z), T.field.waterY);

        if (W.hostile && dist < 140) {
          /* orbit the player at ~15 m and fire lances */
          _to.copy(playerPos).sub(m.position); _to.y = 0;
          const flat = _to.length() || 1;
          _to.divideScalar(flat);
          const desired = flat > 17 ? 1 : flat < 11 ? -1 : 0;
          m.position.x += (_to.x * desired * 9 + -_to.z * 4) * dt;
          m.position.z += (_to.z * desired * 9 + _to.x * 4) * dt;
          const ty = Math.max(gy + 4, playerPos.y + 4.5) + Math.sin(w.bobT * 2) * 0.6;
          m.position.y += (ty - m.position.y) * Math.min(1, dt * 2);
          _v.set(playerPos.x, playerPos.y + 1.4, playerPos.z);
          m.lookAt(_v);
          w.fireT -= dt;
          if (w.fireT <= 0 && dist < 60) {
            w.fireT = Math.max(0.7, 1.7 - W.alertLevel() * 0.3) + rng.float(0, 0.6);
            w.beamT = 0.18;
            const arr = ud.beam.geometry.attributes.position.array;
            const eye = new THREE.Vector3(0, 0, -1).applyQuaternion(m.quaternion).add(m.position);
            arr[0] = eye.x; arr[1] = eye.y; arr[2] = eye.z; arr[3] = _v.x; arr[4] = _v.y - 0.3; arr[5] = _v.z;
            ud.beam.geometry.attributes.position.needsUpdate = true;
            if (hooks && hooks.onShoot) hooks.onShoot(6 + W.alertLevel() * 2.5);
          }
          ud.eyeMat.color.setRGB(2.6, 0.25, 0.2);
          ud.glow.material.color.setRGB(1, 0.25, 0.2);
          ud.cone.visible = false;
        } else {
          /* lazy patrol around home */
          w.heading += Math.sin(w.bobT * 0.3 + i) * dt * 0.6;
          m.position.x += Math.sin(w.heading) * 3 * dt;
          m.position.z += Math.cos(w.heading) * 3 * dt;
          if (m.position.distanceTo(w.home) > 40) w.heading = Math.atan2(w.home.x - m.position.x, w.home.z - m.position.z);
          const ty = gy + 8 + Math.sin(w.bobT * 1.3) * 0.8;
          m.position.y += (ty - m.position.y) * Math.min(1, dt * 1.5);
          m.rotation.set(0, w.heading + Math.PI, 0);
          ud.eyeMat.color.setRGB(0.3, 1.6, 2.2);
          ud.glow.material.color.setRGB(0.43, 0.94, 1);
          ud.cone.visible = true;
          ud.cone.material.opacity = 0.05 + 0.04 * Math.sin(w.bobT * 3);
        }
        ud.ring.rotation.z += dt * (W.hostile ? 6 : 1.5);
        w.beamT -= dt;
        ud.beam.material.opacity = w.beamT > 0 ? 1 : 0;
      }
    };

    W.dispose = function () { while (W.list.length) remove(W.list[0]); };
    return W;
  }

  SW.Wardens = { create, HOSTILE_AT };
})(window.SW = window.SW || {});
