/* =========================================================================
 *  sky.js — the planetary sky, rendered by one HDR dome shader:
 *   · Rayleigh-style day gradient, density-dependent
 *   · HDR sun disc + forward-scatter glow (feeds bloom & god rays)
 *   · procedural cloud deck projected onto a plane (real perspective),
 *     sunlit tops, silver linings, sunset-coloured undersides, wind
 *   · horizon fades exactly into the fog colour → no terrain seam
 *   · night: galaxy band + dust lanes, twinkling stars, shooting stars,
 *     moons, a sibling planet, auroras on cold / exotic worlds
 *  update() returns the lighting rig values the world lights follow.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const DOME_R = 9000;
  const lin = (c) => SW.Shaders.lin(c);

  function moonTexture(seed, colorHex) {
    const cv = document.createElement("canvas"); cv.width = cv.height = 128;
    const g = cv.getContext("2d");
    const rng = SW.RNG(seed);
    g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2);
    g.fillStyle = colorHex; g.fill();
    for (let i = 0; i < 30; i++) {
      const a = rng.angle(), r = rng.float(0, 50);
      g.beginPath(); g.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, rng.float(2, 10), 0, Math.PI * 2);
      g.fillStyle = "rgba(0,0,0," + rng.float(0.08, 0.22).toFixed(2) + ")"; g.fill();
    }
    const grad = g.createRadialGradient(44, 44, 8, 64, 64, 62);
    grad.addColorStop(0, "rgba(255,255,255,0.18)");
    grad.addColorStop(0.65, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(0,0,0,0.6)");
    g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fillStyle = grad; g.fill();
    return new THREE.CanvasTexture(cv);
  }

  function create(planet, sys) {
    const pal = planet.palette;
    const rng = SW.RNG(planet.seedStr + ":sky");
    const group = new THREE.Group();
    /* land in daylight, but a different hour on every world */
    const SK = { group, planet, dayTime: 0.27 + planet.dayPhase * 0.38, storm: 0 };

    const uniforms = {
      uZenith: { value: lin(pal.skyZenith) }, uHorizon: { value: lin(pal.skyHorizon) },
      uNightZ: { value: lin(pal.night) }, uNightH: { value: lin(new THREE.Color(pal.night).lerp(new THREE.Color(pal.skyHorizon), 0.16)) },
      uSunset: { value: lin(pal.sunset) }, uSunCol: { value: lin(pal.sun) },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uFog: { value: lin(pal.fog) },
      uNight: { value: 0 }, uSunsetF: { value: 0 }, uStorm: { value: 0 }, uAtmo: { value: planet.atmoDensity },
      uTime: { value: 0 }, uSpace: { value: 0 }, uCover: { value: planet.cloudCover }, uCloudCol: { value: lin(pal.clouds) },
      uSeed: { value: new THREE.Vector2(rng.float(0, 90), rng.float(0, 90)) },
      uWind: { value: new THREE.Vector2(rng.float(-1, 1), rng.float(-1, 1)).normalize().multiplyScalar(0.012 * planet.cloudSpeed) },
      uBandAxis: { value: new THREE.Vector3(rng.float(-0.6, 0.6), rng.float(0.2, 0.6), 1).normalize() },
      uBandCol: { value: new THREE.Color().setHSL(rng.float(0, 1), 0.45, 0.7).convertSRGBToLinear() },
    };
    SK.uniforms = uniforms;

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(DOME_R, 64, 32),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
        vertexShader: `varying vec3 vDir; void main(){ vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: SW.Shaders.NOISE + `
          varying vec3 vDir;
          uniform vec3 uZenith, uHorizon, uNightZ, uNightH, uSunset, uSunCol, uSunDir, uFog, uCloudCol, uBandAxis, uBandCol;
          uniform float uNight, uSunsetF, uStorm, uAtmo, uTime, uCover, uSpace;
          uniform vec2 uSeed, uWind;
          void main(){
            vec3 nd = normalize(vDir);
            vec3 sd = normalize(uSunDir);
            float t = clamp(nd.y, 0.0, 1.0);
            float s = max(dot(nd, sd), 0.0);
            float dayVis = 1.0 - uNight;

            /* --- sky gradient --- */
            vec3 day = mix(uHorizon, uZenith, pow(t, 0.45 + uAtmo * 0.35));
            float sw = uSunsetF * (1.0 - t) * (0.3 + 0.7 * pow(s, 2.5));
            day = mix(day, uSunset, clamp(sw * 1.15, 0.0, 0.92));
            vec3 night = mix(uNightH, uNightZ, pow(t, 0.6));
            vec3 col = mix(day, night, uNight);
            /* high altitude: the sky thins to black, only a glowing horizon band remains */
            col = mix(col, uNightZ * 0.12, uSpace * pow(t, 0.45));

            /* --- galaxy band (night) --- */
            float starVis = max(uNight, uSpace);
            if (starVis > 0.01) {
              float bd = dot(nd, uBandAxis) * 3.2; float band = exp(-bd * bd);   /* pow(neg, 2.0) is NaN in GLSL */
              float n = swFbm3(nd * 5.0 + vec3(uSeed, 0.0), 5);
              float dust = smoothstep(0.5, 0.72, swFbm3(nd * 11.0 + vec3(uSeed * 0.7, 3.0), 4));
              col += uBandCol * band * (0.25 + 0.75 * n) * (1.0 - dust * 0.8) * 0.22 * starVis * (1.0 - uStorm);
            }

            /* --- sun --- */
            col += uSunCol * smoothstep(0.99935, 0.99972, s) * 14.0 * dayVis;
            col += uSunCol * pow(s, 120.0) * 0.9 * dayVis;
            col += mix(uSunCol, uSunset, uSunsetF) * pow(s, 9.0) * (0.14 + uSunsetF * 0.3) * dayVis;

            /* --- cloud deck: project the view ray onto a plane --- */
            float cloudA = 0.0;
            if (uCover > 0.02 && nd.y > 0.0) {
              vec2 p = nd.xz / (nd.y + 0.12) * 1.15 + uSeed + uWind * uTime;
              float warp = swNoise3(vec3(p * 0.35, uTime * 0.004));
              float c = swFbm3(vec3(p * 0.9 + warp * 1.4, uTime * 0.008), 5);
              float th = 1.0 - uCover * 0.85 - uStorm * 0.25;
              float dens = smoothstep(th, th + 0.22, c);
              float fadeH = smoothstep(0.015, 0.22, nd.y);
              cloudA = dens * fadeH * (1.0 - uSpace);
              /* lighting: lit tops, warm undersides at dusk, silver edge near the sun */
              float edge = dens * (1.0 - dens) * 4.0;
              vec3 cDay = uCloudCol * (0.65 + 0.55 * clamp(sd.y * 2.0, 0.0, 1.0));
              cDay = mix(cDay, uSunset * 1.1, uSunsetF * (0.55 + 0.45 * (1.0 - dens)));
              cDay += uSunCol * pow(s, 6.0) * edge * 2.2 * dayVis;
              cDay *= mix(1.0, 0.72, dens * 0.6);
              vec3 cNight = uNightH * 1.6 + vec3(0.01, 0.012, 0.02);
              vec3 cCol = mix(cDay, cNight, uNight);
              cCol = mix(cCol, vec3(dot(cCol, vec3(0.33))) * 0.35, uStorm * 0.8);
              col = mix(col, cCol, cloudA * 0.96);
            }
            /* the sun bleeds through thin cloud */
            col += uSunCol * pow(s, 400.0) * 4.0 * dayVis * cloudA;

            /* storms mute the whole sky */
            col = mix(col, vec3(dot(col, vec3(0.333))) * 0.4, uStorm * 0.6);

            /* --- horizon → fog colour, so terrain fades seamlessly --- */
            float fogBlend = 1.0 - smoothstep(-0.04, 0.16 + uStorm * 0.2, nd.y);
            col = mix(col, uFog, fogBlend);
            gl_FragColor = vec4(col, 1.0);
          }`,
      })
    );
    dome.renderOrder = -100;
    dome.frustumCulled = false;
    group.add(dome);

    /* ---------------- stars ---------------- */
    const starN = 1800, spos = new Float32Array(starN * 3), scol = new Float32Array(starN * 3);
    for (let i = 0; i < starN; i++) {
      const u = rng.float(0.03, 1), th = rng.angle(), r = Math.sqrt(1 - u * u), R = DOME_R * 0.9;
      spos[i * 3] = r * Math.cos(th) * R; spos[i * 3 + 1] = u * R; spos[i * 3 + 2] = r * Math.sin(th) * R;
      const b = Math.pow(rng.float(0.15, 1), 2) * 1.8;
      scol[i * 3] = b; scol[i * 3 + 1] = b * 0.97; scol[i * 3 + 2] = b * rng.float(0.9, 1.15);
    }
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute("position", new THREE.Float32BufferAttribute(spos, 3));
    sgeo.setAttribute("color", new THREE.Float32BufferAttribute(scol, 3));
    SK.stars = new THREE.Points(sgeo, new THREE.PointsMaterial({
      size: 26, map: SW.Engine.starTexture(), vertexColors: true, transparent: true, toneMapped: false,
      opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    SK.stars.renderOrder = -99;
    SK.stars.frustumCulled = false;
    group.add(SK.stars);

    /* ---------------- shooting stars ---------------- */
    SK.meteors = [];
    for (let i = 0; i < 3; i++) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
      const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
      m.frustumCulled = false;
      group.add(m);
      SK.meteors.push({ mesh: m, life: 0, start: new THREE.Vector3(), dir: new THREE.Vector3() });
    }
    let meteorT = 3;

    /* ---------------- moons & sibling planet ---------------- */
    SK.moonSprites = [];
    for (let i = 0; i < planet.moons.length; i++) {
      const m = planet.moons[i];
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTexture(planet.seedStr + ":moon" + i, m.color), transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
      const size = 340 + m.radius * 20;
      spr.scale.set(size, size, 1);
      group.add(spr);
      SK.moonSprites.push({ spr, speed: 0.02 + i * 0.013, phase: m.phase, tilt: rng.float(0.3, 0.9) });
    }
    const sib = sys.planets[(planet.idx + 1) % sys.planets.length];
    if (sib && sib !== planet) {
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({
        map: moonTexture(sib.seedStr + ":disc", sib.palette.grassHi),
        color: new THREE.Color(sib.palette.skyHorizon).lerp(new THREE.Color("#ffffff"), 0.5),
        transparent: true, opacity: 0.6, depthWrite: false, fog: false,
      }));
      const big = rng.chance(0.35);
      spr.scale.setScalar(big ? 1500 : 560);
      const az = rng.angle(), el = rng.float(0.22, 0.55);
      spr.position.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).multiplyScalar(DOME_R * 0.86);
      group.add(spr);
      SK.sibling = spr;
    }

    /* ---------------- aurora ---------------- */
    if (["frozen", "crystal", "glitch"].indexOf(planet.biomeKey) >= 0 || rng.chance(0.12)) {
      SK.auroras = [];
      const aurCol = lin(planet.biomeKey === "crystal" ? "#c86eff" : planet.biomeKey === "glitch" ? "#0affc8" : rng.pick(["#4aff9e", "#5ad8ff", "#ff6ad8"]));
      for (let i = 0; i < 3; i++) {
        const geo = new THREE.PlaneGeometry(rng.float(3200, 5600), rng.float(800, 1400), 64, 6);
        const au = { uTime: { value: 0 }, uCol: { value: aurCol }, uOp: { value: 0 } };
        const mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, uniforms: au,
          vertexShader: `uniform float uTime; varying vec2 vUv;
            void main(){ vUv = uv; vec3 p = position;
              p.x += sin(uv.y * 6.0 + uTime * 0.7 + uv.x * 9.0) * 100.0;
              p.z += sin(uv.x * 12.0 + uTime * 0.4) * 70.0;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
          fragmentShader: `uniform vec3 uCol; uniform float uOp, uTime; varying vec2 vUv;
            void main(){
              float band = sin(vUv.x * 40.0 + uTime) * 0.2 + 0.8;
              float fade = pow(1.0 - vUv.y, 1.5) * smoothstep(0.0, 0.12, vUv.y);
              gl_FragColor = vec4(uCol * 2.2, fade * band * uOp * 0.55); }`,
        });
        const mesh = new THREE.Mesh(geo, mat);
        const az = rng.angle();
        mesh.position.set(Math.cos(az) * 5400, rng.float(1800, 3200), Math.sin(az) * 5400);
        mesh.lookAt(0, mesh.position.y, 0);
        group.add(mesh);
        SK.auroras.push({ u: au, off: rng.float(0, 9) });
      }
    }

    /* ---------------- per-frame ---------------- */
    const L = {
      sunDir: new THREE.Vector3(), lightColor: new THREE.Color(), fogColor: new THREE.Color(),
      hemiSky: new THREE.Color(), hemiGround: new THREE.Color(pal.grassLo),
      sunWorld: new THREE.Vector3(), night: 0, elev: 0, sunsetF: 0, lightIntensity: 1, ambient: 0.4,
    };
    const _sunC = new THREE.Color(pal.sun), _sunsetC = new THREE.Color(pal.sunset);
    const _fogDayLin = lin(pal.fog), _nightLin = lin(pal.night), _sunsetLin = lin(pal.sunset);
    const _stormLin = new THREE.Color(0.05, 0.055, 0.065);
    const _zenith = new THREE.Color(pal.skyZenith), _night = new THREE.Color(pal.night);
    let elapsed = 0;

    SK.update = function (dt, camPos, stormF) {
      elapsed += dt;
      SK.dayTime = (SK.dayTime + dt / planet.dayLength) % 1;
      SK.storm += ((stormF || 0) - SK.storm) * Math.min(1, dt * 0.5);

      const th = (SK.dayTime - 0.25) * Math.PI * 2;
      L.sunDir.set(Math.cos(th), Math.sin(th), 0.34).normalize();
      const elev = L.sunDir.y;
      const night = Math.min(1, Math.max(0, (0.06 - elev) / 0.24));
      const sunsetF = Math.max(0, 1 - Math.abs(elev) / 0.26);
      L.night = night; L.elev = elev; L.sunsetF = sunsetF * sunsetF * (1 - night * 0.5);

      uniforms.uSunDir.value.copy(L.sunDir);
      uniforms.uNight.value = night;
      uniforms.uSunsetF.value = L.sunsetF;
      uniforms.uStorm.value = SK.storm;
      uniforms.uTime.value = elapsed;

      /* world lighting rig (non-linear colours: three.js light colours) */
      L.lightColor.copy(_sunC).lerp(_sunsetC, L.sunsetF * 0.8);
      L.lightIntensity = Math.pow(Math.max(0, elev), 0.55) * 1.7 * (1 - SK.storm * 0.55) + 0.04;
      L.hemiSky.copy(_zenith).lerp(_night, night);
      L.ambient = 0.42 - night * 0.3 - SK.storm * 0.1;

      /* fog in linear light (the HDR target is linear) — shared with the dome horizon */
      L.fogColor.copy(_fogDayLin).lerp(_sunsetLin, L.sunsetF * 0.4).lerp(_nightLin, night * 0.94);
      if (SK.storm > 0.01) L.fogColor.lerp(_stormLin, SK.storm * 0.55);
      uniforms.uFog.value.copy(L.fogColor);

      const altF = Math.min(1, Math.max(0, (camPos.y - 380) / 480));
      uniforms.uSpace.value = altF * altF * (3 - 2 * altF);
      SK.stars.material.opacity = Math.max(night, uniforms.uSpace.value) * (1 - SK.storm * 0.8) * (0.9 + 0.1 * Math.sin(elapsed * 2.3));

      /* shooting stars */
      meteorT -= dt;
      if (night > 0.6 && meteorT <= 0) {
        meteorT = rng.float(2.5, 9);
        const m = SK.meteors.find((x) => x.life <= 0);
        if (m) {
          const a = Math.random() * Math.PI * 2, el = 0.35 + Math.random() * 0.45;
          m.start.set(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).multiplyScalar(DOME_R * 0.85);
          m.dir.set(Math.random() - 0.5, -0.35 - Math.random() * 0.3, Math.random() - 0.5).normalize();
          m.life = 1;
        }
      }
      for (const m of SK.meteors) {
        if (m.life <= 0) { m.mesh.material.opacity = 0; continue; }
        m.life -= dt * 1.4;
        const prog = 1 - m.life;
        const arr = m.mesh.geometry.attributes.position.array;
        const head = m.start.clone().addScaledVector(m.dir, prog * 2600);
        const tail = head.clone().addScaledVector(m.dir, -500);
        arr[0] = head.x; arr[1] = head.y; arr[2] = head.z; arr[3] = tail.x; arr[4] = tail.y; arr[5] = tail.z;
        m.mesh.geometry.attributes.position.needsUpdate = true;
        m.mesh.material.opacity = Math.sin(Math.max(0, m.life) * Math.PI) * night;
      }

      for (const ms of SK.moonSprites) {
        const a = ms.phase + elapsed * ms.speed * 0.06;
        ms.spr.position.set(Math.cos(a) * Math.cos(ms.tilt), Math.abs(Math.sin(a)) * 0.7 + 0.12, Math.sin(a) * Math.cos(ms.tilt)).multiplyScalar(DOME_R * 0.86);
        ms.spr.material.opacity = (0.4 + night * 0.55) * (1 - SK.storm * 0.7);
      }
      if (SK.sibling) SK.sibling.material.opacity = (0.3 + night * 0.5) * (1 - SK.storm * 0.8);
      if (SK.auroras) for (const a of SK.auroras) { a.u.uTime.value = elapsed + a.off; a.u.uOp.value = night * (1 - SK.storm); }

      group.position.set(camPos.x, camPos.y * 0.15, camPos.z);
      L.sunWorld.copy(camPos).addScaledVector(L.sunDir, DOME_R * 0.8);
      return L;
    };

    SK.dispose = function () { SW.Engine.disposeGroup(group); };
    return SK;
  }

  SW.Sky = { create };
})(window.SW = window.SW || {});
