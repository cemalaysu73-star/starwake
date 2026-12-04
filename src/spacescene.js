/* =========================================================================
 *  spacescene.js — the space view of a star system, fully GPU-procedural:
 *   · nebula + galactic-band skybox shader, twinkling starfield
 *   · animated HDR sun with corona
 *   · planets rendered by a procedural surface shader (oceans with sun
 *     glint, ice caps, lava seas), drifting cloud shells, lit atmospheres,
 *     rings and moons
 *   · space station, asteroid belt, NPC traffic, velocity streaks
 * ========================================================================= */
(function (SW) {
  "use strict";

  const N = () => SW.Shaders.NOISE;
  const lin = (c) => SW.Shaders.lin(c);

  /* ======================== planet surface shader ======================== */
  function planetMaterial(planet, seedVec, sunPos) {
    const p = planet.palette;
    return new THREE.ShaderMaterial({
      uniforms: {
        uSunPos: { value: sunPos.clone() }, uSeed: { value: seedVec }, uTime: { value: 0 },
        uWater: { value: lin(planet.lavaWater ? "#ff5010" : p.water) }, uSand: { value: lin(p.sand) },
        uLo: { value: lin(p.grassLo) }, uHi: { value: lin(p.grassHi) }, uRock: { value: lin(p.rock) },
        uSnow: { value: lin(p.snow) }, uAtmo: { value: lin(p.skyHorizon) },
        uWaterLevel: { value: planet.waterLevel >= 0 ? 0.36 + planet.waterLevel * 0.3 : -1.0 },
        uLava: { value: planet.lavaWater ? 1 : 0 },
        uPolar: { value: planet.atmoDensity > 0.3 && !planet.lavaWater ? 1 : 0 },
        uAtmoStr: { value: planet.atmoDensity },
      },
      vertexShader: `
        varying vec3 vObj; varying vec3 vN; varying vec3 vW;
        void main(){
          vObj = normalize(position);
          vN = normalize(mat3(modelMatrix) * normal);
          vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: N() + `
        uniform vec3 uSunPos, uSeed, uWater, uSand, uLo, uHi, uRock, uSnow, uAtmo;
        uniform float uTime, uWaterLevel, uLava, uPolar, uAtmoStr;
        varying vec3 vObj; varying vec3 vN; varying vec3 vW;
        void main(){
          float h = swFbm3(vObj * 2.1 + uSeed, 6);
          h += (swFbm3(vObj * 9.0 + uSeed * 1.7, 3) - 0.5) * 0.12;
          vec3 L = normalize(uSunPos - vW);
          vec3 V = normalize(cameraPosition - vW);
          vec3 Nn = normalize(vN);
          vec3 col; float wet = 0.0;
          if (uWaterLevel > 0.0 && h < uWaterLevel) {
            float d = h / uWaterLevel;
            col = mix(uWater * 0.25, uWater, smoothstep(0.2, 1.0, d));
            col = mix(col, uSand * 0.8, smoothstep(uWaterLevel - 0.012, uWaterLevel, h) * 0.6);
            wet = 1.0;
          } else {
            float t = uWaterLevel > 0.0 ? (h - uWaterLevel) / (1.0 - uWaterLevel) : h;
            t = clamp(t * 1.5, 0.0, 1.0);
            col = mix(uLo, uHi, smoothstep(0.0, 0.45, t));
            if (uWaterLevel > 0.0) col = mix(uSand, col, smoothstep(0.0, 0.06, t));
            col = mix(col, uRock, smoothstep(0.45, 0.85, t));
            col = mix(col, uSnow, smoothstep(0.86, 0.98, t) * 0.85);
          }
          float lat = abs(vObj.y);
          col = mix(col, uSnow, smoothstep(0.76, 0.9, lat + (h - 0.5) * 0.25) * uPolar);
          float nl = dot(Nn, L);
          float diff = smoothstep(-0.12, 0.55, nl);
          vec3 Hh = normalize(L + V);
          float spec = wet * (1.0 - uLava) * pow(max(dot(Nn, Hh), 0.0), 70.0) * 2.2 * step(0.0, nl);
          vec3 lit = col * (0.012 + diff * 1.35) + vec3(1.0, 0.93, 0.8) * spec;
          lit += uAtmo * exp(-abs(nl) * 7.0) * 0.18 * uAtmoStr;            /* terminator glow */
          if (uLava > 0.5 && wet > 0.5) lit += uWater * (1.4 + 0.6 * swNoise3(vObj * 30.0 + uTime * 0.2)) * (1.0 - diff * 0.6);
          float rim = pow(1.0 - max(dot(Nn, V), 0.0), 3.0);
          lit += uAtmo * rim * (0.08 + diff * 0.9) * uAtmoStr;
          gl_FragColor = vec4(lit, 1.0);
        }`,
    });
  }

  function cloudMaterial(planet, seedVec, sunPos) {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        uSunPos: { value: sunPos.clone() }, uSeed: { value: seedVec }, uTime: { value: 0 },
        uCover: { value: planet.cloudCover }, uCol: { value: lin(planet.palette.clouds) },
      },
      vertexShader: `
        varying vec3 vObj; varying vec3 vN; varying vec3 vW;
        void main(){
          vObj = normalize(position);
          vN = normalize(mat3(modelMatrix) * normal);
          vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: N() + `
        uniform vec3 uSunPos, uSeed, uCol; uniform float uTime, uCover;
        varying vec3 vObj; varying vec3 vN; varying vec3 vW;
        void main(){
          vec3 q = vObj * 3.2 + uSeed * 3.1 + vec3(uTime * 0.012, 0.0, uTime * 0.007);
          float warp = swFbm3(q * 0.7, 3);
          float c = swFbm3(q + warp * 1.6, 5);
          float th = 1.0 - uCover * 0.9;
          float a = smoothstep(th - 0.06, th + 0.12, c);
          vec3 L = normalize(uSunPos - vW);
          float diff = smoothstep(-0.15, 0.5, dot(normalize(vN), L));
          gl_FragColor = vec4(uCol * (0.02 + diff * 1.3), a * 0.92);
        }`,
    });
  }

  function atmosphereMaterial(planet, sunPos) {
    return new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false,
      uniforms: {
        uSunPos: { value: sunPos.clone() }, uCol: { value: lin(planet.palette.skyHorizon) },
        uSunset: { value: lin(planet.palette.sunset) }, uStr: { value: planet.atmoDensity },
      },
      vertexShader: `
        varying vec3 vW; varying vec3 vC;
        void main(){
          vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
          vC = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        uniform vec3 uSunPos, uCol, uSunset; uniform float uStr;
        varying vec3 vW; varying vec3 vC;
        void main(){
          vec3 Nn = normalize(vW - vC);
          vec3 V = normalize(cameraPosition - vW);
          vec3 L = normalize(uSunPos - vC);
          float rim = pow(1.0 - abs(dot(Nn, V)), 2.6);
          float lit = smoothstep(-0.45, 0.6, dot(Nn, L));
          float edge = exp(-abs(dot(Nn, L)) * 6.0);
          vec3 c = mix(uCol, uSunset, edge * 0.7);
          gl_FragColor = vec4(c * rim * uStr * (0.08 + lit * 1.6), 1.0);
        }`,
    });
  }

  /* ======================== skybox (nebula + galaxy band) ================ */
  function skyboxMaterial(rng) {
    const hA = rng.float(0, 1), hB = (hA + rng.float(0.15, 0.45)) % 1;
    const colA = new THREE.Color().setHSL(hA, 0.75, 0.42).convertSRGBToLinear();
    const colB = new THREE.Color().setHSL(hB, 0.8, 0.5).convertSRGBToLinear();
    const band = new THREE.Color().setHSL(rng.float(0.05, 0.15), 0.35, 0.75).convertSRGBToLinear();
    const axis = new THREE.Vector3(rng.float(-0.4, 0.4), 1, rng.float(-0.4, 0.4)).normalize();
    return new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uColA: { value: colA }, uColB: { value: colB }, uBand: { value: band }, uAxis: { value: axis },
        uSeed: { value: new THREE.Vector3(rng.float(0, 50), rng.float(0, 50), rng.float(0, 50)) },
        uStr: { value: rng.float(0.35, 0.8) },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: N() + `
        uniform vec3 uColA, uColB, uBand, uAxis, uSeed; uniform float uStr;
        varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float n = swFbm3(d * 2.2 + uSeed, 6);
          float n2 = swFbm3(d * 4.6 + uSeed * 2.0 + n * 1.8, 5);
          float dens = smoothstep(0.42, 0.82, n2) * smoothstep(0.3, 0.72, n);
          vec3 neb = mix(uColA, uColB, smoothstep(0.35, 0.75, n)) * dens * dens * uStr * 0.9;
          float bd = dot(d, uAxis) * 3.4; float bandF = exp(-bd * bd);
          float dust = smoothstep(0.48, 0.72, swFbm3(d * 7.0 + uSeed * 0.5, 4));
          vec3 gal = uBand * bandF * (0.4 + 0.6 * n) * (1.0 - dust * 0.75) * 0.16;
          float glow = pow(max(0.0, swFbm3(d * 1.3 + uSeed * 0.3, 3) - 0.35), 2.0) * 0.25;
          gl_FragColor = vec4(neb + gal + uColB * glow * 0.2, 1.0);
        }`,
    });
  }

  /* ======================== sun ========================================== */
  function sunMaterial(colorHex) {
    return new THREE.ShaderMaterial({
      uniforms: { uCol: { value: lin(colorHex) }, uTime: { value: 0 } },
      vertexShader: `varying vec3 vObj; varying vec3 vN; varying vec3 vW;
        void main(){ vObj = normalize(position); vN = normalize(mat3(modelMatrix) * normal);
          vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: N() + `
        uniform vec3 uCol; uniform float uTime;
        varying vec3 vObj; varying vec3 vN; varying vec3 vW;
        void main(){
          float g = swFbm3(vObj * 7.0 + vec3(uTime * 0.06, uTime * 0.04, 0.0), 5);
          float g2 = swFbm3(vObj * 22.0 - vec3(0.0, uTime * 0.1, 0.0), 3);
          float mu = max(dot(normalize(vN), normalize(cameraPosition - vW)), 0.0);
          vec3 c = uCol * (3.2 + g * 3.0 + g2 * 1.2) * (0.5 + 0.5 * pow(mu, 0.45));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
  }

  /* ======================== rings ========================================= */
  function ringTexture(rng) {
    const cv = document.createElement("canvas"); cv.width = 512; cv.height = 4;
    const g = cv.getContext("2d");
    for (let x = 0; x < 512; x++) {
      const band = Math.sin(x * 0.11 + rng.float(0, 6)) * 0.3 + Math.sin(x * 0.37) * 0.2 + 0.5;
      const gap = (x > 180 && x < 196) || (x > 340 && x < 348) ? 0.08 : 1;
      const a = Math.max(0, Math.min(1, band)) * gap * (x < 16 || x > 496 ? 0.25 : 1);
      g.fillStyle = "rgba(255,255,255," + a.toFixed(3) + ")";
      g.fillRect(x, 0, 1, 4);
    }
    return new THREE.CanvasTexture(cv);
  }

  function buildRings(planet, rng) {
    const inner = planet.radius * planet.rings.inner, outer = planet.radius * planet.rings.outer;
    const geo = new THREE.RingGeometry(inner, outer, 128, 1);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const len = Math.sqrt(pos.getX(i) ** 2 + pos.getY(i) ** 2);
      uv.setXY(i, (len - inner) / (outer - inner), 0.5);
    }
    const mat = new THREE.MeshBasicMaterial({
      map: ringTexture(rng), color: planet.rings.color, side: THREE.DoubleSide,
      transparent: true, opacity: planet.rings.opacity, depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = Math.PI / 2 + planet.rings.tilt;
    return mesh;
  }

  /* ======================== station ======================================= */
  function buildStation(sys, rng) {
    const grp = new THREE.Group();
    const hull = new THREE.MeshStandardMaterial({ color: 0x8a93a2, metalness: 0.75, roughness: 0.38 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x232a38, metalness: 0.6, roughness: 0.6 });
    const glowC = new THREE.Color(sys.star.color).multiplyScalar(2.2);
    const glow = new THREE.MeshBasicMaterial({ color: glowC, toneMapped: false });

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(90, 110, 260, 10), hull);
    hub.rotation.z = Math.PI / 2; grp.add(hub);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(170, 14, 10, 48), dark);
    ring.rotation.y = Math.PI / 2; grp.add(ring);
    const ringLights = new THREE.Mesh(new THREE.TorusGeometry(170, 3, 6, 48), glow);
    ringLights.rotation.y = Math.PI / 2; ringLights.scale.set(1.09, 1.09, 1); grp.add(ringLights);
    for (let i = 0; i < 6; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(6, 150, 10), dark);
      spoke.rotation.x = (i / 6) * Math.PI * 2;
      spoke.position.set(0, Math.cos((i / 6) * Math.PI * 2) * 85, Math.sin((i / 6) * Math.PI * 2) * 85);
      grp.add(spoke);
    }
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 560, 8), dark);
    spine.rotation.z = Math.PI / 2; grp.add(spine);
    for (const s of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.SphereGeometry(56, 16, 12), hull);
      pod.position.x = 310 * s; grp.add(pod);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(10, 190, 70), dark);
      fin.position.x = 220 * s; grp.add(fin);
      for (let k = 0; k < 8; k++) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(6, 4, 2), glow);
        const a = (k / 8) * Math.PI * 2;
        win.position.set(310 * s, Math.cos(a) * 52, Math.sin(a) * 52);
        win.lookAt(win.position.x, 0, 0);
        grp.add(win);
      }
    }
    /* docking maw: glowing portal on -Z */
    const maw = new THREE.Mesh(new THREE.BoxGeometry(70, 50, 4), new THREE.MeshBasicMaterial({ color: glowC.clone().multiplyScalar(1.6), toneMapped: false }));
    maw.position.set(0, 0, -112); grp.add(maw);
    const mawFrame = new THREE.Mesh(new THREE.BoxGeometry(92, 70, 16), dark);
    mawFrame.position.set(0, 0, -105); grp.add(mawFrame);
    /* guidance lights leading into the dock */
    const beacons = [];
    for (let i = 0; i < 8; i++) {
      const b = new THREE.Sprite(new THREE.SpriteMaterial({
        map: SW.Engine.softTexture(), color: i % 2 ? 0xff5a4a : 0x54e6ff,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }));
      b.scale.set(30, 30, 1);
      b.position.set(i % 2 ? 46 : -46, 0, -140 - Math.floor(i / 2) * 70);
      grp.add(b); beacons.push(b);
    }
    grp.userData.beacons = beacons;
    grp.userData.ring = ring; grp.userData.ringLights = ringLights;
    return grp;
  }

  /* ======================== NPC / pirate ship mesh ======================== */
  function buildNPCShip(rng, hostile) {
    const grp = new THREE.Group();
    const hue = hostile ? rng.float(0.97, 1.03) % 1 : rng.float(0, 1);
    const body = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(hue, hostile ? 0.6 : 0.35, hostile ? 0.35 : 0.6), metalness: 0.7, roughness: 0.4 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x24262e, metalness: 0.5, roughness: 0.6 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(6, 3.6, 14), body); grp.add(hull);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(3, 8, 4), dark);
    nose.rotation.x = -Math.PI / 2; nose.position.z = -10; grp.add(nose);
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(hostile ? 13 : 10, 0.7, hostile ? 4 : 6), hostile ? body : dark);
      wing.position.set(7.5 * s, 0, 2); wing.rotation.z = hostile ? 0.35 * s : 0; grp.add(wing);
    }
    const engine = new THREE.Sprite(new THREE.SpriteMaterial({
      map: SW.Engine.softTexture(), color: hostile ? 0xff4a3a : 0x54c8ff, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    engine.scale.set(8, 8, 1); engine.position.z = 8.5; grp.add(engine);
    grp.userData.engine = engine;
    return grp;
  }

  /* ======================================================================= */
  function build(sys) {
    const rng = SW.RNG(sys.seed + ":space");
    const group = new THREE.Group();
    const S = { group, sys, planets: [], npcs: [], time: 0 };

    /* --- skybox ------------------------------------------------------------ */
    const sky = new THREE.Mesh(new THREE.SphereGeometry(100000, 48, 24), skyboxMaterial(rng));
    sky.renderOrder = -1000;
    sky.frustumCulled = false;
    group.add(sky);
    S.skybox = sky;

    /* --- stars ---------------------------------------------------------------- */
    const starN = 6500, sp = new Float32Array(starN * 3), sc = new Float32Array(starN * 3);
    for (let i = 0; i < starN; i++) {
      const u = rng.float(-1, 1), th = rng.angle(), r = Math.sqrt(1 - u * u), R = 90000;
      sp[i * 3] = r * Math.cos(th) * R; sp[i * 3 + 1] = u * R; sp[i * 3 + 2] = r * Math.sin(th) * R;
      const t = Math.pow(rng.float(0.2, 1), 2.2) * 1.6;
      const k = rng.next();
      const tint = k < 0.2 ? [1, 0.75, 0.55] : k < 0.45 ? [0.7, 0.82, 1.15] : [1, 0.97, 0.92];
      sc[i * 3] = tint[0] * t; sc[i * 3 + 1] = tint[1] * t; sc[i * 3 + 2] = tint[2] * t;
    }
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
    sgeo.setAttribute("color", new THREE.Float32BufferAttribute(sc, 3));
    S.stars = new THREE.Points(sgeo, new THREE.PointsMaterial({
      size: 150, map: SW.Engine.starTexture(), vertexColors: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    }));
    S.stars.frustumCulled = false;
    S.stars.renderOrder = -999;
    group.add(S.stars);

    /* --- sun ---------------------------------------------------------------- */
    const sunGroup = new THREE.Group();
    const sunCol = new THREE.Color(sys.star.color);
    const sunR = 900 * sys.star.size;
    S.sunMat = sunMaterial(sys.star.color);
    sunGroup.add(new THREE.Mesh(new THREE.SphereGeometry(sunR, 48, 32), S.sunMat));
    S.corona = [];
    for (const [scale, op] of [[2.6, 0.7], [5.5, 0.32], [12, 0.12], [26, 0.05]]) {
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: SW.Engine.softTexture(), color: sunCol, transparent: true, toneMapped: false,
        opacity: op, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      halo.scale.set(sunR * scale, sunR * scale, 1);
      sunGroup.add(halo); S.corona.push(halo);
    }
    group.add(sunGroup);
    S.sun = sunGroup;
    S.sunRadius = sunR;
    const sunLight = new THREE.PointLight(sunCol, 1.6, 0, 0);
    group.add(sunLight);
    group.add(new THREE.AmbientLight(0x223, 0.6));

    /* --- planets ------------------------------------------------------------- */
    const sunPos = sunGroup.position;
    for (const planet of sys.planets) {
      const pg = new THREE.Group();
      const a = planet.orbitAngle;
      pg.position.set(Math.cos(a) * planet.orbitDist, planet.orbitY, Math.sin(a) * planet.orbitDist);
      planet.worldPos = pg.position.clone();
      const prng = SW.RNG(planet.seedStr + ":gpu");
      const seedVec = new THREE.Vector3(prng.float(0, 60), prng.float(0, 60), prng.float(0, 60));

      const spin = new THREE.Group();
      spin.rotation.z = prng.float(-0.4, 0.4);
      pg.add(spin);
      const pmat = planetMaterial(planet, seedVec, sunPos);
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(planet.radius, 96, 64), pmat);
      spin.add(mesh);
      let clouds = null;
      if (planet.cloudCover > 0.04 && planet.atmoDensity > 0.2) {
        clouds = new THREE.Mesh(new THREE.SphereGeometry(planet.radius * 1.012, 80, 56), cloudMaterial(planet, seedVec, sunPos));
        spin.add(clouds);
      }
      let atmo = null;
      if (planet.atmoDensity > 0.12) {
        atmo = new THREE.Mesh(new THREE.SphereGeometry(planet.radius * 1.07, 64, 40), atmosphereMaterial(planet, sunPos));
        pg.add(atmo);
      }
      if (planet.rings) pg.add(buildRings(planet, rng));

      const moonMeshes = [];
      for (const m of planet.moons) {
        const mm = new THREE.Mesh(
          new THREE.IcosahedronGeometry(m.radius, 3),
          new THREE.MeshStandardMaterial({ color: m.color, roughness: 1, flatShading: true })
        );
        pg.add(mm); moonMeshes.push(mm);
      }
      group.add(pg);
      S.planets.push({ planet, group: pg, mesh, spin, clouds, atmo, moonMeshes, mat: pmat });
    }

    /* --- station --------------------------------------------------------------- */
    const st = buildStation(sys, rng);
    const p0 = sys.planets[0];
    st.position.set(p0.worldPos.x + p0.radius * 4.2, p0.worldPos.y + p0.radius * 1.4, p0.worldPos.z + p0.radius * 3.2);
    st.lookAt(sunGroup.position);
    group.add(st);
    S.station = st;
    S.stationDock = new THREE.Vector3(0, 0, -170).applyQuaternion(st.quaternion).add(st.position);

    /* --- asteroid belt ---------------------------------------------------------- */
    const astN = 900;
    const astGeo = new THREE.IcosahedronGeometry(1, 1);
    const ap = astGeo.attributes.position;
    for (let i = 0; i < ap.count; i++) {                  /* lumpy rocks */
      const f = 0.75 + Math.abs(Math.sin(ap.getX(i) * 7.1 + ap.getY(i) * 3.3 + ap.getZ(i) * 5.7)) * 0.4;
      ap.setXYZ(i, ap.getX(i) * f, ap.getY(i) * f, ap.getZ(i) * f);
    }
    astGeo.computeVertexNormals();
    const astMat = new THREE.MeshStandardMaterial({ color: 0x7a6e60, roughness: 0.92, metalness: 0.12, flatShading: true });
    const belt = new THREE.InstancedMesh(astGeo, astMat, astN);
    const beltR = sys.planets.length > 1 ? (sys.planets[0].orbitDist + sys.planets[1].orbitDist) / 2 : sys.planets[0].orbitDist * 1.6;
    const dummy = new THREE.Object3D();
    S.asteroids = [];
    for (let i = 0; i < astN; i++) {
      const th = rng.angle();
      const rr = beltR + rng.gauss() * 460;
      const x = Math.cos(th) * rr, z = Math.sin(th) * rr, y = rng.gauss() * 190;
      const s = rng.float(4, 30);
      dummy.position.set(x, y, z);
      dummy.rotation.set(rng.angle(), rng.angle(), rng.angle());
      dummy.scale.set(s, s * rng.float(0.6, 1), s * rng.float(0.7, 1.1));
      dummy.updateMatrix();
      belt.setMatrixAt(i, dummy.matrix);
      if (i % 4 === 0) S.asteroids.push({ pos: new THREE.Vector3(x, y, z), r: s, alive: true, idx: i });
    }
    belt.instanceMatrix.needsUpdate = true;
    group.add(belt);
    S.belt = belt;
    S.beltRadius = beltR;

    /* --- NPC traffic ------------------------------------------------------------- */
    const nNpc = 3 + Math.min(4, sys.economy.tier + 1);
    for (let i = 0; i < nNpc; i++) {
      const ship = buildNPCShip(rng, false);
      const from = S.stationDock.clone().add(new THREE.Vector3(rng.float(-600, 600), rng.float(-300, 300), rng.float(-600, 600)));
      const target = rng.pick(sys.planets).worldPos.clone().add(new THREE.Vector3(rng.gauss() * 300, rng.gauss() * 200, rng.gauss() * 300));
      group.add(ship);
      S.npcs.push({ mesh: ship, from, to: target, t: rng.float(0, 1), speed: rng.float(0.006, 0.016) });
    }

    /* --- velocity streaks (sense of speed) ---------------------------------------- */
    const STREAKS = 260;
    const stPos = new Float32Array(STREAKS * 6);
    const stGeo = new THREE.BufferGeometry();
    stGeo.setAttribute("position", new THREE.BufferAttribute(stPos, 3));
    S.streakMat = new THREE.LineBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    S.streaks = new THREE.LineSegments(stGeo, S.streakMat);
    S.streaks.frustumCulled = false;
    group.add(S.streaks);
    const seeds = [];
    for (let i = 0; i < STREAKS; i++) seeds.push(new THREE.Vector3(rng.float(-1, 1), rng.float(-1, 1), rng.float(-1, 1)).multiplyScalar(260));

    const _dir = new THREE.Vector3(), _p = new THREE.Vector3();
    S.updateStreaks = function (camPos, vel) {
      const speed = vel.length();
      const k = Math.max(0, Math.min(1, (speed - 120) / 900));
      S.streakMat.opacity = k * 0.55;
      if (k <= 0.001) return;
      _dir.copy(vel).normalize();
      const len = 6 + k * 140;
      const arr = stGeo.attributes.position.array;
      for (let i = 0; i < STREAKS; i++) {
        const s = seeds[i];
        /* move seeds backward through a box around the camera */
        s.addScaledVector(_dir, -speed * 0.016);
        if (s.dot(_dir) < -260) s.addScaledVector(_dir, 520);
        if (s.lengthSq() > 260 * 260 * 3) s.set((Math.random() - 0.5) * 520, (Math.random() - 0.5) * 520, (Math.random() - 0.5) * 520);
        _p.copy(camPos).add(s);
        arr[i * 6] = _p.x; arr[i * 6 + 1] = _p.y; arr[i * 6 + 2] = _p.z;
        arr[i * 6 + 3] = _p.x - _dir.x * len; arr[i * 6 + 4] = _p.y - _dir.y * len; arr[i * 6 + 5] = _p.z - _dir.z * len;
      }
      stGeo.attributes.position.needsUpdate = true;
    };

    /* --- per-frame update ---------------------------------------------------------- */
    S.update = function (dt, elapsed, camPos) {
      S.time += dt;
      if (camPos) { sky.position.copy(camPos); S.stars.position.copy(camPos); }
      S.sunMat.uniforms.uTime.value = S.time;
      for (let i = 0; i < S.corona.length; i++) S.corona[i].material.rotation = S.time * 0.01 * (i + 1);
      for (const P of S.planets) {
        P.mesh.rotation.y += P.planet.spinSpeed * dt * 6;
        if (P.clouds) {
          P.clouds.rotation.y += P.planet.spinSpeed * dt * 8;
          P.clouds.material.uniforms.uTime.value = S.time;
        }
        P.mat.uniforms.uTime.value = S.time;
        for (let i = 0; i < P.moonMeshes.length; i++) {
          const m = P.planet.moons[i];
          const ang = m.phase + elapsed * m.speed;
          P.moonMeshes[i].position.set(Math.cos(ang) * P.planet.radius * m.dist, Math.sin(ang * 0.7) * P.planet.radius * 0.3, Math.sin(ang) * P.planet.radius * m.dist);
        }
      }
      st.userData.ring.rotation.x += dt * 0.05;
      st.userData.ringLights.rotation.x += dt * 0.05;
      const bs = st.userData.beacons;
      for (let i = 0; i < bs.length; i++) bs[i].material.opacity = 0.3 + 0.7 * Math.max(0, Math.sin(elapsed * 4 - Math.floor(i / 2) * 0.8));
      for (const n of S.npcs) {
        n.t += n.speed * dt;
        if (n.t >= 1) { n.t = 0; const tmp = n.from; n.from = n.to; n.to = tmp; }
        const e = n.t < 0.5 ? 2 * n.t * n.t : 1 - Math.pow(-2 * n.t + 2, 2) / 2;
        n.mesh.position.lerpVectors(n.from, n.to, e);
        n.mesh.lookAt(n.mesh.position.x * 2 - n.to.x, n.mesh.position.y * 2 - n.to.y, n.mesh.position.z * 2 - n.to.z);  /* nose is −Z */
      }
    };

    S.dispose = function () { SW.Engine.disposeGroup(group); };
    return S;
  }

  SW.Space = { build, buildNPCShip };
})(window.SW = window.SW || {});
