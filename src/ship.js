/* =========================================================================
 *  ship.js — the player's starship: procedural mesh, 6-DOF space flight,
 *  atmospheric flight with gravity & auto-level, pulse drive, landing.
 * ========================================================================= */
(function (SW) {
  "use strict";

  /* hull paint with procedural panel lines, a spine stripe and weathering */
  function hullMaterial(color, accent, opts) {
    const m = new THREE.MeshStandardMaterial(Object.assign({ color, metalness: 0.55, roughness: 0.34 }, opts || {}));
    m.userData.accent = { value: accent };
    m.customProgramCacheKey = () => "sw-hull";
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uAccent = m.userData.accent;
      sh.vertexShader = "varying vec3 vHullP;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n  vHullP = position;");
      sh.fragmentShader = "varying vec3 vHullP;\nuniform vec3 uAccent;\n" + sh.fragmentShader.replace("#include <color_fragment>",
        "#include <color_fragment>\n" +
        "  { vec3 q = vHullP;\n" +
        "    float lz = smoothstep(0.035, 0.0, abs(fract(q.z * 0.62) - 0.5) - 0.465);\n" +
        "    float lx = smoothstep(0.035, 0.0, abs(fract(q.x * 0.8 + 0.25) - 0.5) - 0.465);\n" +
        "    diffuseColor.rgb *= 1.0 - max(lz, lx) * 0.45;\n" +
        "    float stripe = smoothstep(0.32, 0.26, abs(q.x)) * step(0.2, q.y);\n" +
        "    diffuseColor.rgb = mix(diffuseColor.rgb, uAccent, stripe * 0.85);\n" +
        "    float grime = fract(sin(dot(floor(q.xz * 3.0), vec2(12.9898, 78.233))) * 43758.5453);\n" +
        "    diffuseColor.rgb *= 0.93 + grime * 0.1; }");
    };
    return m;
  }

  function buildMesh(seed) {
    const rng = SW.RNG("ship:" + seed);
    const grp = new THREE.Group();
    const hue = rng.float(0, 1);
    const paintC = new THREE.Color().setHSL(hue, 0.42, 0.52).convertSRGBToLinear();
    const accentC = new THREE.Color().setHSL((hue + 0.5) % 1, 0.75, 0.5).convertSRGBToLinear();
    const paint = hullMaterial(paintC, accentC);
    const paintDS = hullMaterial(paintC, accentC, { side: THREE.DoubleSide });
    const accent = new THREE.MeshStandardMaterial({ color: accentC, metalness: 0.5, roughness: 0.35 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1c2028, metalness: 0.75, roughness: 0.45 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x8a919c, metalness: 0.95, roughness: 0.25 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x08202c, metalness: 1.0, roughness: 0.06, emissive: 0x0a3848, emissiveIntensity: 0.35 });
    const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.2, 3.4), toneMapped: false });

    /* fuselage: lathe-turned, flattened, nose toward −Z */
    const prof = [[0, -7.4], [0.3, -6.9], [0.75, -5.6], [1.2, -3.6], [1.48, -1.4], [1.56, 1.0], [1.42, 3.2], [1.12, 4.6], [0.8, 5.2], [0.0, 5.25]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const fus = new THREE.LatheGeometry(prof, 40);
    fus.rotateX(Math.PI / 2);
    fus.scale(1.15, 0.72, 1);
    grp.add(new THREE.Mesh(fus, paint));

    /* belly keel + dorsal spine */
    const keel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.4, 7.5), dark); keel.position.set(0, -0.82, 0.3); grp.add(keel);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 5.2), accent); spine.position.set(0, 0.95, 1.9); grp.add(spine);

    /* canopy */
    const can = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glass);
    can.scale.set(0.82, 0.62, 2.1); can.position.set(0, 0.62, -2.7); grp.add(can);
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.06, 6, 32, Math.PI), metal);
    frame.scale.set(1, 0.75, 1); frame.rotation.y = Math.PI / 2; frame.position.set(0, 0.62, -2.7); grp.add(frame);

    /* swept wings (bevelled extrusion), slight dihedral, wingtip pods */
    const ws = new THREE.Shape();
    ws.moveTo(0, -1.4); ws.lineTo(5.6, 1.1); ws.lineTo(6.3, 2.0); ws.lineTo(6.1, 2.7); ws.lineTo(1.3, 2.9); ws.lineTo(0, 2.5); ws.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(ws, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 2 });
    wingGeo.rotateX(Math.PI / 2);
    for (const sgn of [-1, 1]) {
      const w = new THREE.Mesh(wingGeo, paintDS);
      w.scale.x = sgn;
      w.position.set(1.05 * sgn, -0.18, -0.4);
      w.rotation.z = 0.07 * sgn;
      grp.add(w);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.1, 0.16), accent);
      edge.position.set(3.4 * sgn, -0.02, -0.4 + 0.15);
      edge.rotation.y = -0.42 * sgn; edge.rotation.z = 0.07 * sgn;
      grp.add(edge);
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.8, 12), dark);
      pod.rotation.x = Math.PI / 2; pod.position.set(7.25 * sgn, 0.25, 1.7); grp.add(pod);
      /* canards */
      const cs = new THREE.Shape(); cs.moveTo(0, 0); cs.lineTo(1.5, 0.7); cs.lineTo(1.4, 1.1); cs.lineTo(0, 1.0); cs.closePath();
      const can2 = new THREE.Mesh(new THREE.ExtrudeGeometry(cs, { depth: 0.1, bevelEnabled: false }), paintDS);
      can2.geometry.rotateX(Math.PI / 2); can2.scale.x = sgn; can2.position.set(0.9 * sgn, 0.05, -4.9); grp.add(can2);
      /* canted twin tail fins */
      const fs = new THREE.Shape(); fs.moveTo(0, 0); fs.lineTo(2.2, 0); fs.lineTo(2.9, 2.1); fs.lineTo(2.2, 2.2); fs.closePath();
      const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(fs, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 }), paintDS);
      fin.rotation.y = Math.PI / 2; fin.position.set(0.95 * sgn, 0.45, 4.9); fin.rotation.z = 0; fin.rotateX(-0.38 * sgn);
      grp.add(fin);
    }

    /* twin engine nacelles with intake rings and glowing nozzles */
    const glows = [];
    for (const sgn of [-1, 1]) {
      const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.84, 4.6, 32), paint);
      nac.rotation.x = Math.PI / 2; nac.position.set(1.95 * sgn, -0.1, 2.6); grp.add(nac);
      const intake = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.12, 8, 32), metal);
      intake.position.set(1.95 * sgn, -0.1, 0.32); grp.add(intake);
      const intakeDark = new THREE.Mesh(new THREE.CircleGeometry(0.66, 24), dark);
      intakeDark.position.set(1.95 * sgn, -0.1, 0.36); intakeDark.rotation.y = Math.PI; grp.add(intakeDark);
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.7, 0.8, 32, 1, true), metal);
      noz.rotation.x = Math.PI / 2; noz.position.set(1.95 * sgn, -0.1, 5.25); grp.add(noz);
      const core = new THREE.Mesh(new THREE.CircleGeometry(0.6, 32), glowMat);
      core.position.set(1.95 * sgn, -0.1, 5.3); grp.add(core);
      const g = new THREE.Sprite(new THREE.SpriteMaterial({
        map: SW.Engine.softTexture(), color: 0x66ccff, transparent: true, opacity: 0.8,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }));
      g.position.set(1.95 * sgn, -0.1, 5.75); g.scale.set(2.4, 2.4, 1);
      grp.add(g); glows.push(g);
    }

    /* landing gear */
    const gear = new THREE.Group();
    for (const [gx, gz] of [[-2.2, 2.4], [2.2, 2.4], [0, -4.2]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 1.7, 8), metal);
      leg.position.set(gx, -1.45, gz); gear.add(leg);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.16, 16), dark);
      foot.position.set(gx, -2.3, gz); gear.add(foot);
    }
    grp.add(gear);

    /* navigation lights: red port, green starboard, white tail strobe */
    const lights = [];
    for (const [x, y, z, c, ph] of [[-7.25, 0.25, 0.5, 0xff3030, 0], [7.25, 0.25, 0.5, 0x30ff60, 0], [0, 1.3, 5.0, 0xffffff, 1]]) {
      const l = new THREE.Sprite(new THREE.SpriteMaterial({ map: SW.Engine.softTexture(), color: c, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      l.position.set(x, y, z); l.scale.set(1.3, 1.3, 1);
      grp.add(l); lights.push({ s: l, ph });
    }

    grp.traverse((o) => { if (o.isMesh && o.material !== glowMat) { o.castShadow = true; o.receiveShadow = true; } });
    const bank = new THREE.Group();
    while (grp.children.length) bank.add(grp.children[0]);
    grp.add(bank);
    const heat = new THREE.Sprite(new THREE.SpriteMaterial({ map: SW.Engine.softTexture(), color: 0xff7a2a, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    heat.position.set(0, 0, -7); heat.scale.set(14, 14, 1);
    bank.add(heat);
    grp.userData = { glows, gear, bank, heat, lights, glowMat };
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

    /* orientation: mouse sets a target turn RATE; the hull eases toward it
       (inertia), and turns slow down at high speed so manoeuvres feel heavy */
    if (!ship.ang) ship.ang = { p: 0, y: 0, r: 0 };
    const sdt = Math.max(dt, 1 / 240);
    const agility = 1 / (1 + ship.boost * 0.6 + (ship.pulse.active ? 2.5 : 0));
    const maxRate = 2.4 * agility;
    let tp = Math.max(-maxRate, Math.min(maxRate, -md.y * 0.0018 / sdt));
    let ty = Math.max(-maxRate, Math.min(maxRate, -md.x * 0.0018 / sdt));
    let tr = 0;
    if (I.keys["KeyA"]) tr += 1.9;
    if (I.keys["KeyD"]) tr -= 1.9;
    if (I.keys["ArrowUp"]) tp -= 1.2;
    if (I.keys["ArrowDown"]) tp += 1.2;
    if (I.keys["ArrowLeft"]) ty += 1.2;
    if (I.keys["ArrowRight"]) ty -= 1.2;
    const k = Math.min(1, dt * 7);
    ship.ang.p += (tp - ship.ang.p) * k;
    ship.ang.y += (ty - ship.ang.y) * k;
    ship.ang.r += (tr - ship.ang.r) * Math.min(1, dt * 5);
    _e.set(ship.ang.p * dt, ship.ang.y * dt, ship.ang.r * dt, "YXZ");
    _q.setFromEuler(_e);
    m.quaternion.multiply(_q);
    /* cosmetic: the hull banks into yaw and noses into pitch */
    const bank = m.userData.bank;
    if (bank) {
      bank.rotation.z += ((-ship.ang.y * 0.42 + ship.ang.r * 0.12) - bank.rotation.z) * Math.min(1, dt * 6);
      bank.rotation.x += ((ship.ang.p * 0.08) - bank.rotation.x) * Math.min(1, dt * 6);
    }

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
    const t = performance.now() * 0.001;
    if (m.userData.lights) for (const l of m.userData.lights) {
      const on = l.ph ? (t % 1.4 < 0.08 ? 1 : 0) : 0.55 + 0.45 * Math.sin(t * 3);
      l.s.material.opacity = on; l.s.scale.setScalar(1 + on * 0.8);
    }
    if (m.userData.glowMat) m.userData.glowMat.color.setRGB(0.4 + gl * 0.5, 1.2 + gl * 0.9, 2.0 + gl * 1.3);

    return { speed: ship.vel.length() };
  }

  /* ---- engine trails: two camera-facing ribbons that fade along their length ---- */
  function createTrails(scene) {
    const N = 48;
    const mk = () => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
      geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
      const idx = [];
      for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      mesh.frustumCulled = false;
      scene.add(mesh);
      return { mesh, pts: [], t: 0 };
    };
    const R = { ribbons: [mk(), mk()] };
    const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
    R.update = function (ship, camPos, dt, visible) {
      const glows = ship.mesh.userData.glows;
      const power = ship.throttle * 0.6 + ship.boost * 1.2 + (ship.pulse.active ? 2.5 : 0);
      const col = ship.pulse.active ? [0.9, 1.3, 2.4] : [0.3, 1.1, 1.8];
      for (let r = 0; r < 2; r++) {
        const rb = R.ribbons[r];
        rb.mesh.visible = visible && power > 0.05;
        if (!rb.mesh.visible) { rb.pts.length = 0; continue; }
        glows[r].getWorldPosition(_p);
        if (rb.pts.length && rb.pts[0].distanceToSquared(_p) > 250 * 250 && !ship.pulse.active) rb.pts.length = 0;   /* teleport / scene change */
        rb.pts.unshift(_p.clone());
        if (rb.pts.length > N) rb.pts.length = N;
        const pos = rb.mesh.geometry.attributes.position.array, c = rb.mesh.geometry.attributes.color.array;
        const n = rb.pts.length;
        for (let i = 0; i < N; i++) {
          const pi = rb.pts[Math.min(i, n - 1)];
          const pj = rb.pts[Math.min(i + 1, n - 1)];
          _d.copy(pi).sub(pj); if (_d.lengthSq() < 1e-6) _d.set(0, 0, 1);
          _v.copy(camPos).sub(pi);
          _w.crossVectors(_d, _v).normalize();
          const f = 1 - i / (N - 1);
          const width = (0.35 + power * 0.55) * (0.3 + 0.7 * f);
          pos[i * 6] = pi.x + _w.x * width; pos[i * 6 + 1] = pi.y + _w.y * width; pos[i * 6 + 2] = pi.z + _w.z * width;
          pos[i * 6 + 3] = pi.x - _w.x * width; pos[i * 6 + 4] = pi.y - _w.y * width; pos[i * 6 + 5] = pi.z - _w.z * width;
          const a = (i < n ? f * f : 0) * Math.min(1, power);
          for (let s = 0; s < 2; s++) { c[i * 6 + s * 3] = col[0] * a; c[i * 6 + s * 3 + 1] = col[1] * a; c[i * 6 + s * 3 + 2] = col[2] * a; }
        }
        rb.mesh.geometry.attributes.position.needsUpdate = true;
        rb.mesh.geometry.attributes.color.needsUpdate = true;
      }
    };
    R.clear = function () { for (const rb of R.ribbons) { rb.pts.length = 0; rb.mesh.visible = false; } };
    return R;
  }

  SW.Ship = { buildMesh, createState, update, createTrails };
})(window.SW = window.SW || {});
