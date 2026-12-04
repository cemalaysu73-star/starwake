/* =========================================================================
 *  ship.js — the player's starship: procedural mesh, 6-DOF space flight,
 *  atmospheric flight with gravity & auto-level, pulse drive, landing.
 * ========================================================================= */
(function (SW) {
  "use strict";

  function buildMesh(seed) {
    const rng = SW.RNG("ship:" + seed);
    const grp = new THREE.Group();
    const hue = rng.float(0, 1);
    const primary = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(hue, 0.5, 0.55).convertSRGBToLinear(), metalness: 0.8, roughness: 0.32 });
    const accent = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL((hue + 0.5) % 1, 0.75, 0.5).convertSRGBToLinear(), metalness: 0.7, roughness: 0.35 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x22262e, metalness: 0.6, roughness: 0.55 });
    const canopy = new THREE.MeshStandardMaterial({ color: 0x54c8e8, metalness: 0.9, roughness: 0.08, transparent: true, opacity: 0.85 });

    /* fuselage */
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.6, 8), primary);
    grp.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.35, 4.4, 4), accent);
    nose.rotation.x = -Math.PI / 2; nose.rotation.y = Math.PI / 4; nose.position.z = -6;
    grp.add(nose);
    /* cockpit */
    const glass = new THREE.Mesh(new THREE.SphereGeometry(1.05, 12, 8), canopy);
    glass.scale.set(1, 0.75, 1.7); glass.position.set(0, 0.95, -1.6);
    grp.add(glass);
    /* wings (swept) */
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.32, 3.4), primary);
      wing.position.set(3.6 * s, -0.2, 1.6);
      wing.rotation.z = 0.13 * s; wing.rotation.y = -0.35 * s;
      grp.add(wing);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.5, 2.2), accent);
      tip.position.set(6.1 * s, 0.1, 2.3); grp.add(tip);
      /* engine pods */
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 3.2, 8), dark);
      pod.rotation.x = Math.PI / 2; pod.position.set(1.9 * s, -0.15, 3.4);
      grp.add(pod);
    }
    /* tail fin */
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2, 2.6), accent);
    fin.position.set(0, 1.4, 3); grp.add(fin);

    /* engine glow sprites */
    const glows = [];
    for (const s of [-1, 1]) {
      const g = new THREE.Sprite(new THREE.SpriteMaterial({
        map: SW.Engine.softTexture(), color: 0x66ccff, transparent: true,
        opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      g.position.set(1.9 * s, -0.15, 5.3); g.scale.set(2.4, 2.4, 1);
      grp.add(g); glows.push(g);
    }
    /* landing gear (toggled) */
    const gear = new THREE.Group();
    for (const [gx, gz] of [[-1.8, 2.6], [1.8, 2.6], [0, -3.4]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.6, 6), dark);
      leg.position.set(gx, -1.5, gz);
      gear.add(leg);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.18, 1.1), dark);
      foot.position.set(gx, -2.3, gz);
      gear.add(foot);
    }
    grp.add(gear);
    grp.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    grp.userData = { glows, gear };
    return grp;
  }

  function createState(seed) {
    return {
      mesh: buildMesh(seed),
      vel: new THREE.Vector3(),
      throttle: 0,
      boost: 0,
      pulse: { active: false, charge: 0 },
      landed: true,
      launchFuel: 100,
      health: 100, shieldS: 100,
    };
  }

  /* -----------------------------------------------------------------------
   * Flight update. opts: { mode: "space"|"atmo", heightAt(x,z)|null,
   *   engineMul, pulseMul, nearPlanetDist }
   * Returns { speed, wantLand } for the HUD / game logic.
   * --------------------------------------------------------------------- */
  const _fwd = new THREE.Vector3(), _up = new THREE.Vector3(), _right = new THREE.Vector3();
  const _q = new THREE.Quaternion(), _e = new THREE.Euler();

  function update(ship, dt, opts) {
    const I = SW.Input, m = ship.mesh;
    const md = I.consumeMouse();

    /* orientation: mouse = pitch/yaw, Q/E = roll */
    const sens = 0.0018;
    const pitch = -md.y * sens;
    const yaw = -md.x * sens;
    let roll = 0;
    if (I.keys["KeyA"]) roll += 1.9 * dt;
    if (I.keys["KeyD"]) roll -= 1.9 * dt;
    /* arrows as alternative steering */
    let p2 = 0, y2 = 0;
    if (I.keys["ArrowUp"]) p2 -= 1.2 * dt;
    if (I.keys["ArrowDown"]) p2 += 1.2 * dt;
    if (I.keys["ArrowLeft"]) y2 += 1.2 * dt;
    if (I.keys["ArrowRight"]) y2 -= 1.2 * dt;

    _e.set(pitch + p2, yaw + y2, roll, "YXZ");
    _q.setFromEuler(_e);
    m.quaternion.multiply(_q);

    /* atmo auto-level: gently roll toward horizon */
    if (opts.mode === "atmo") {
      _up.set(0, 1, 0).applyQuaternion(m.quaternion);
      _right.set(1, 0, 0).applyQuaternion(m.quaternion);
      const rollErr = _right.y;
      _e.set(0, 0, -rollErr * dt * 1.2, "YXZ");
      _q.setFromEuler(_e);
      m.quaternion.multiply(_q);
    }

    /* thrust */
    const baseSpeed = (opts.mode === "atmo" ? 95 : 150) * (opts.engineMul || 1);
    let target = 0;
    if (I.keys["KeyW"]) target = 1;
    if (I.keys["KeyS"]) target = -0.4;
    ship.throttle += (target - ship.throttle) * Math.min(1, dt * 3);

    const boosting = I.keys["ShiftLeft"] || I.keys["ShiftRight"];
    ship.boost += ((boosting && target > 0 ? 1 : 0) - ship.boost) * Math.min(1, dt * 2.5);

    /* pulse drive (space only) */
    if (opts.mode === "space") {
      if (I.keys["Space"] && ship.throttle > 0.3 && !opts.pulseBlocked) {
        ship.pulse.charge = Math.min(1, ship.pulse.charge + dt * 1.6);
        ship.pulse.active = ship.pulse.charge >= 1;
      } else { ship.pulse.charge = Math.max(0, ship.pulse.charge - dt * 3); ship.pulse.active = false; }
    } else { ship.pulse.active = false; ship.pulse.charge = 0; }

    _fwd.set(0, 0, -1).applyQuaternion(m.quaternion);
    let speed = baseSpeed * ship.throttle * (1 + ship.boost * 2.2);
    if (ship.pulse.active) speed = 5200 * (opts.pulseMul || 1);

    /* velocity with damping (arcadey, readable) */
    const damp = opts.mode === "atmo" ? 2.2 : 1.6;
    ship.vel.lerp(_fwd.clone().multiplyScalar(speed), Math.min(1, dt * damp));

    /* gravity + ground avoidance in atmosphere */
    if (opts.mode === "atmo") {
      ship.vel.y -= 26 * dt * (1 - Math.min(1, ship.throttle * 1.2));
      if (opts.heightAt) {
        const gy = opts.heightAt(m.position.x, m.position.z);
        const alt = m.position.y - gy;
        if (alt < 6) {                       /* belly-scrape protection */
          m.position.y = gy + 6;
          if (ship.vel.y < 0) ship.vel.y = 0;
        }
        ship.altitude = alt;
      }
      /* soft ceiling: leave atmo by climbing */
      if (m.position.y > (opts.ceiling || 1200)) ship.wantOrbit = true; else ship.wantOrbit = false;
    }

    m.position.addScaledVector(ship.vel, dt);

    /* engine glow feedback */
    const glows = m.userData.glows;
    const gl = 0.25 + ship.throttle * 1 + ship.boost * 1.6 + (ship.pulse.active ? 3 : 0);
    for (const g of glows) { g.scale.set(1.6 + gl * 1.6, 1.6 + gl * 1.6, 1); g.material.opacity = Math.min(1, 0.3 + gl * 0.4); }
    m.userData.gear.visible = !!ship.landed || (ship.altitude !== undefined && ship.altitude < 30);

    return { speed: ship.vel.length() };
  }

  SW.Ship = { buildMesh, createState, update };
})(window.SW = window.SW || {});
