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

  /* ======================== planet surface shader ========================
   * Lit in object space so bump-mapping and cloud shadows stay locked to the
   * spinning planet. Height = domain-warped fbm + ridged mountains; normals
   * from finite differences; clouds re-evaluated toward the sun for shadows;
   * ring shadow by intersecting the sun ray with the ring plane.          */
  const PLANET_VERT = `
    uniform vec3 uSunPos;
    varying vec3 vObj; varying vec3 vW; varying vec3 vLo; varying vec3 vVo;
    void main(){
      vObj = normalize(position);
      vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
      vec3 Lw = normalize(uSunPos - w.xyz), Vw = normalize(cameraPosition - w.xyz);
      mat3 R = mat3(modelMatrix);
      vLo = vec3(dot(Lw, R[0]), dot(Lw, R[1]), dot(Lw, R[2]));
      vVo = vec3(dot(Vw, R[0]), dot(Vw, R[1]), dot(Vw, R[2]));
      gl_Position = projectionMatrix * viewMatrix * w;
    }`;
  const RING_SHADOW = `
    uniform vec3 uRingN, uCenter; uniform float uRingIn, uRingOut, uRingOp; uniform sampler2D tRing;
    float ringShadow(vec3 P, vec3 L){
      if (uRingOp <= 0.0) return 0.0;
      float dn = dot(L, uRingN);
      if (abs(dn) < 1e-4) return 0.0;
      float t = dot(uCenter - P, uRingN) / dn;
      if (t <= 0.0) return 0.0;
      float d = length(P + L * t - uCenter);
      if (d < uRingIn || d > uRingOut) return 0.0;
      return texture2D(tRing, vec2((d - uRingIn) / (uRingOut - uRingIn), 0.5)).a * uRingOp;
    }`;

  function ringUniforms(planet) {
    return {
      uRingN: { value: new THREE.Vector3(0, 1, 0) }, uCenter: { value: new THREE.Vector3() },
      uRingIn: { value: 0 }, uRingOut: { value: 0 }, uRingOp: { value: 0 }, tRing: { value: null },
    };
  }

  function planetMaterial(planet, seedVec, sunPos) {
    const p = planet.palette;
    return new THREE.ShaderMaterial({
      uniforms: Object.assign({
        uSunPos: { value: sunPos.clone() }, uSeed: { value: seedVec }, uTime: { value: 0 },
        uWater: { value: lin(planet.lavaWater ? "#ff5010" : p.water) }, uSand: { value: lin(p.sand) },
        uLo: { value: lin(p.grassLo) }, uHi: { value: lin(p.grassHi) }, uRock: { value: lin(p.rock) },
        uSnow: { value: lin(p.snow) }, uAtmo: { value: lin(p.skyHorizon) },
        uWaterLevel: { value: planet.waterLevel >= 0 ? 0.36 + planet.waterLevel * 0.3 : -1.0 },
        uLava: { value: planet.lavaWater ? 1 : 0 },
        uPolar: { value: planet.atmoDensity > 0.3 && !planet.lavaWater ? 1 : 0 },
        uAtmoStr: { value: planet.atmoDensity },
        uCover: { value: planet.cloudCover > 0.04 && planet.atmoDensity > 0.2 ? planet.cloudCover : 0 },
        uCrater: { value: planet.atmoDensity < 0.3 ? 1 : 0 },
      }, ringUniforms(planet)),
      vertexShader: PLANET_VERT,
      fragmentShader: N() + RING_SHADOW + `
        uniform vec3 uSunPos, uSeed, uWater, uSand, uLo, uHi, uRock, uSnow, uAtmo;
        uniform float uTime, uWaterLevel, uLava, uPolar, uAtmoStr, uCover, uCrater;
        varying vec3 vObj; varying vec3 vW; varying vec3 vLo; varying vec3 vVo;

        float heightAt(vec3 p, int oct){
          vec3 q = p * 2.1 + uSeed;
          vec3 w = vec3(swFbm3(q * 0.6, 3), swFbm3(q * 0.6 + 5.2, 3), swFbm3(q * 0.6 + 9.1, 3));
          float h = swFbm3(q + (w - 0.5) * 1.7, oct);
          float rg = 1.0 - abs(swNoise3(q * 3.1) * 2.0 - 1.0);
          h += (rg * rg - 0.45) * 0.1 * smoothstep(0.48, 0.68, h);
          if (uCrater > 0.5) {                        /* airless worlds: craters */
            float c = swNoise3(p * 9.0 + uSeed);
            h -= smoothstep(0.72, 0.9, c) * 0.07;
            h += smoothstep(0.66, 0.72, c) * smoothstep(0.78, 0.72, c) * 0.06;
          }
          if (oct > 4) h += (swFbm3(p * 16.0 + uSeed, 3) - 0.5) * 0.05;
          return h;
        }
        float cloudAt(vec3 p){
          vec3 q = p * 3.2 + uSeed * 3.1 + vec3(uTime * 0.012, 0.0, uTime * 0.007);
          float c = swFbm3(q + swFbm3(q * 0.7, 3) * 1.6, 5);
          float th = 1.0 - uCover * 0.9;
          return smoothstep(th - 0.06, th + 0.12, c);
        }
        void main(){
          vec3 n0 = normalize(vObj);
          vec3 L = normalize(vLo), V = normalize(vVo);
          float h = heightAt(n0, 6);
          float h4 = heightAt(n0, 4);
          bool wet = uWaterLevel > 0.0 && h < uWaterLevel;

          /* bump normal from height differences */
          vec3 t1 = normalize(cross(n0, abs(n0.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
          vec3 t2 = cross(n0, t1);
          vec3 Nn = n0;
          if (!wet) {
            float e = 0.0035;
            float hx = heightAt(normalize(n0 + t1 * e), 4), hy = heightAt(normalize(n0 + t2 * e), 4);
            Nn = normalize(n0 - (t1 * (hx - h4) + t2 * (hy - h4)) / e * 0.055);
          }

          vec3 col;
          if (wet) {
            float d = h / uWaterLevel;
            col = mix(uWater * 0.14, uWater * 0.9, smoothstep(0.25, 1.0, d));
            /* turquoise shallows over the continental shelf instead of a sand outline */
            float shelf = smoothstep(uWaterLevel - 0.05, uWaterLevel, h);
            col = mix(col, uWater * 1.25 + vec3(0.0, 0.05, 0.045), shelf * 0.55);
          } else {
            float t = uWaterLevel > 0.0 ? (h - uWaterLevel) / (1.0 - uWaterLevel) : h;
            t = clamp(t * 1.5, 0.0, 1.0);
            col = mix(uLo, uHi, smoothstep(0.0, 0.45, t));
            /* climate: moist vs dry regions, drier toward the equator band */
            float moist = swFbm3(n0 * 3.2 + uSeed * 1.3, 4);
            float dry = smoothstep(0.55, 0.78, moist + (0.25 - abs(n0.y)) * 0.35);
            col = mix(col, uLo * 0.8, smoothstep(0.35, 0.15, moist) * 0.45);
            col = mix(col, mix(uSand, uRock, 0.45) * 0.85, dry * 0.5);
            /* only a whisper of beach, blended into the land colour */
            if (uWaterLevel > 0.0) col = mix(mix(uSand, col, 0.6), col, smoothstep(0.0, 0.018, t));
            col = mix(col, uRock, smoothstep(0.42, 0.82, t));
            col = mix(col, uSnow * 0.8, smoothstep(0.86, 0.98, t) * 0.85);
            col *= 0.85 + 0.3 * swNoise3(n0 * 40.0 + uSeed);
          }
          col = mix(col, uSnow * 0.8, smoothstep(0.76, 0.9, abs(n0.y) + (h - 0.5) * 0.25) * uPolar);
          col = min(col, vec3(0.72));

          float nl = dot(Nn, L);
          float diff = smoothstep(-0.1, 0.6, nl);
          float shade = 1.0;
          if (uCover > 0.0) shade *= 1.0 - cloudAt(n0 + L * 0.018) * 0.6;
          shade *= 1.0 - ringShadow(vW, normalize(uSunPos - vW)) * 0.75;
          vec3 Hh = normalize(L + V);
          float spec = (wet && uLava < 0.5) ? pow(max(dot(n0, Hh), 0.0), 90.0) * 2.6 * step(0.0, nl) : 0.0;
          vec3 lit = col * (0.008 + diff * 1.0 * shade) + vec3(1.0, 0.93, 0.8) * spec * shade;
          lit += uAtmo * exp(-abs(dot(n0, L)) * 7.0) * 0.2 * uAtmoStr;
          if (uLava > 0.5 && wet) lit += uWater * (1.5 + 0.7 * swNoise3(n0 * 30.0 + uTime * 0.2)) * (1.0 - diff * 0.6);
          float rim = pow(1.0 - max(dot(n0, V), 0.0), 3.0);
          lit += uAtmo * rim * (0.04 + smoothstep(-0.2, 0.6, dot(n0, L)) * 0.55) * uAtmoStr;
          gl_FragColor = vec4(lit, 1.0);
        }`,
    });
  }

  /* gas giant: latitude bands, turbulence, a great storm, ring shadows */
  function gasMaterial(planet, seedVec, sunPos) {
    const b = planet.bands.map((c) => lin(c));
    const st = planet.storm;
    return new THREE.ShaderMaterial({
      uniforms: Object.assign({
        uSunPos: { value: sunPos.clone() }, uSeed: { value: seedVec }, uTime: { value: 0 },
        uC0: { value: b[0] }, uC1: { value: b[1] }, uC2: { value: b[2] }, uC3: { value: b[3] }, uC4: { value: b[4] },
        uStorm: { value: new THREE.Vector3(st.lat, st.lon, st.size) }, uAtmo: { value: b[4] },
      }, ringUniforms(planet)),
      vertexShader: PLANET_VERT,
      fragmentShader: N() + RING_SHADOW + `
        uniform vec3 uSunPos, uSeed, uC0, uC1, uC2, uC3, uC4, uStorm, uAtmo; uniform float uTime;
        varying vec3 vObj; varying vec3 vW; varying vec3 vLo; varying vec3 vVo;
        void main(){
          vec3 p = normalize(vObj);
          float lat = p.y, lon = atan(p.z, p.x);
          /* great storm: swirl the sampling space around a point */
          float dl = atan(sin(lon - uStorm.y), cos(lon - uStorm.y));
          vec2 sd = vec2(dl * 0.55, (asin(clamp(lat, -1.0, 1.0)) - uStorm.x) * 1.4) / uStorm.z;
          float sr = length(sd);
          float swirl = exp(-sr * sr * 1.2) * 4.0;
          float ca = cos(swirl), sa = sin(swirl);
          vec3 q = vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca);
          float turb = swFbm3(q * vec3(2.6, 11.0, 2.6) + uSeed + vec3(uTime * 0.003, 0.0, 0.0), 6);
          float band = sin(lat * 15.0 + turb * 3.2 + swFbm3(q * 2.0 + uSeed, 3) * 2.4);
          vec3 col = mix(uC1, uC0, smoothstep(-0.7, 0.7, band));
          col = mix(col, uC2, smoothstep(0.55, 0.95, sin(lat * 36.0 + turb * 6.0)) * 0.55);
          col = mix(col, uC3, smoothstep(0.62, 0.9, turb) * 0.4);
          float stormMask = smoothstep(1.0, 0.55, sr);
          col = mix(col, uC4 * 1.1, stormMask * (0.6 + 0.4 * sin(sr * 14.0 - swirl * 2.0)));
          vec3 L = normalize(vLo), V = normalize(vVo);
          float nl = dot(p, L);
          float diff = smoothstep(-0.15, 0.7, nl);
          diff *= 1.0 - ringShadow(vW, normalize(uSunPos - vW)) * 0.8;
          vec3 lit = col * (0.006 + diff * 1.0);
          float rim = pow(1.0 - max(dot(p, V), 0.0), 2.6);
          lit += uAtmo * rim * (0.05 + smoothstep(-0.25, 0.6, nl)) * 0.7;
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
      vertexShader: PLANET_VERT,
      fragmentShader: N() + `
        uniform vec3 uSunPos, uSeed, uCol; uniform float uTime, uCover;
        varying vec3 vObj; varying vec3 vW; varying vec3 vLo; varying vec3 vVo;
        void main(){
          vec3 n0 = normalize(vObj);
          vec3 q = n0 * 3.2 + uSeed * 3.1 + vec3(uTime * 0.012, 0.0, uTime * 0.007);
          float c = swFbm3(q + swFbm3(q * 0.7, 3) * 1.6, 5);
          float th = 1.0 - uCover * 0.9;
          float a = smoothstep(th - 0.06, th + 0.12, c);
          float nl = dot(n0, normalize(vLo));
          float diff = smoothstep(-0.15, 0.5, nl);
          vec3 col = min(uCol, vec3(0.8)) * (0.012 + diff * 0.95) + uCol * pow(max(0.0, 1.0 - abs(nl) * 3.0), 2.0) * 0.2;
          gl_FragColor = vec4(col, a * 0.92);
        }`,
    });
  }

  function atmosphereMaterial(planet, sunPos) {
    return new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false,
      uniforms: {
        uSunPos: { value: sunPos.clone() }, uCol: { value: lin(planet.palette.skyHorizon) },
        uSunset: { value: lin(planet.palette.sunset) }, uStr: { value: planet.atmoDensity },
        uRp: { value: planet.radius }, uRs: { value: planet.radius * 1.07 },
      },
      vertexShader: `
        varying vec3 vW; varying vec3 vC;
        void main(){
          vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
          vC = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        uniform vec3 uSunPos, uCol, uSunset; uniform float uStr, uRp, uRs;
        varying vec3 vW; varying vec3 vC;
        void main(){
          vec3 rd = normalize(vW - cameraPosition);
          vec3 oc = vC - cameraPosition;
          float tca = dot(oc, rd);
          float d = length(oc - rd * tca);                 /* closest approach of the view ray */
          float hitsPlanet = step(d, uRp) * step(0.0, tca);
          float h = clamp((uRs - d) / (uRs - uRp), 0.0, 1.0);
          float a = (1.0 - hitsPlanet) * pow(h, 2.6) + hitsPlanet * pow(clamp(d / uRp, 0.0, 1.0), 7.0) * 0.55;
          vec3 n = normalize(cameraPosition + rd * max(tca, 0.0) - vC);
          vec3 L = normalize(uSunPos - vC);
          float lit = smoothstep(-0.35, 0.5, dot(n, L));
          float edge = exp(-abs(dot(n, L)) * 5.0);
          vec3 c = mix(uCol, uSunset, edge * 0.8);
          float fwd = pow(max(dot(rd, L), 0.0), 8.0);
          gl_FragColor = vec4(c * a * uStr * (0.04 + lit * 0.95 + fwd * 1.6), 1.0);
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
    const tex = ringTexture(rng);
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false,
      uniforms: { tRing: { value: tex }, uCol: { value: lin(planet.rings.color) }, uOp: { value: planet.rings.opacity },
        uCenter: { value: new THREE.Vector3() }, uRadius: { value: planet.radius }, uSunPos: { value: new THREE.Vector3() } },
      vertexShader: `varying vec2 vUv; varying vec3 vW;
        void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform sampler2D tRing; uniform vec3 uCol, uCenter, uSunPos; uniform float uOp, uRadius;
        varying vec2 vUv; varying vec3 vW;
        void main(){
          vec4 t = texture2D(tRing, vUv);
          vec3 L = normalize(uSunPos - vW);
          /* is this bit of ring inside the planet's shadow? (ray-sphere) */
          vec3 oc = vW - uCenter;
          float b = dot(oc, L), c = dot(oc, oc) - uRadius * uRadius;
          float shadow = (b < 0.0 && b * b - c > 0.0) ? 1.0 : 0.0;
          vec3 V = normalize(cameraPosition - vW);
          float fwd = pow(max(dot(-V, L), 0.0), 6.0);
          vec3 col = uCol * t.rgb * (0.05 + (1.0 - shadow) * (1.0 + fwd * 2.5));
          gl_FragColor = vec4(col, t.a * uOp);
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = Math.PI / 2 + planet.rings.tilt;
    mesh.userData.tex = tex;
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
    const sunR = 1500 * sys.star.size;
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
    S.rays = new THREE.Mesh(new THREE.PlaneGeometry(sunR * 9, sunR * 9), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uCol: { value: lin(sys.star.color) }, uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: N() + `uniform vec3 uCol; uniform float uTime; varying vec2 vUv;
        void main(){
          float r = length(vUv), a = atan(vUv.y, vUv.x);
          float streak = swNoise3(vec3(cos(a) * 3.0, sin(a) * 3.0, uTime * 0.05)) * 0.6 + swNoise3(vec3(cos(a) * 11.0, sin(a) * 11.0, uTime * 0.12)) * 0.4;
          float body = smoothstep(1.0, 0.22, r) * pow(max(0.0, 1.0 - r), 2.0);
          float flare = smoothstep(0.45, 1.0, streak) * smoothstep(1.0, 0.25, r) * smoothstep(0.2, 0.3, r);
          gl_FragColor = vec4(uCol * (body * 1.6 + flare * 2.2), 1.0);
        }`,
    }));
    sunGroup.add(S.rays);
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
      const pmat = planet.gas ? gasMaterial(planet, seedVec, sunPos) : planetMaterial(planet, seedVec, sunPos);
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
      if (planet.rings) {
        const ring = buildRings(planet, rng);
        pg.add(ring);
        ring.material.uniforms.uCenter.value.copy(pg.position);
        ring.material.uniforms.uSunPos.value.copy(sunPos);
        /* let the planet shader know where the ring is (for ring shadows) */
        const u = pmat.uniforms;
        u.uRingN.value.set(0, 0, 1).applyEuler(ring.rotation).normalize();
        u.uCenter.value.copy(pg.position);
        u.uRingIn.value = planet.radius * planet.rings.inner; u.uRingOut.value = planet.radius * planet.rings.outer;
        u.uRingOp.value = planet.rings.opacity; u.tRing.value = ring.userData.tex;
      }

      const moonMeshes = [];
      for (const m of planet.moons) {
        const mm = new THREE.Mesh(
          new THREE.SphereGeometry(m.radius, 40, 28),
          planetMaterial({ palette: { water: m.color, sand: m.color, grassLo: m.color, grassHi: m.color, rock: m.color, snow: "#d8d8d8", skyHorizon: "#000000" },
            lavaWater: false, waterLevel: -1, atmoDensity: 0.05, cloudCover: 0 }, new THREE.Vector3(rng.float(0, 60), rng.float(0, 60), rng.float(0, 60)), sunPos)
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
      const rr = beltR + rng.gauss() * 1300;
      const x = Math.cos(th) * rr, z = Math.sin(th) * rr, y = rng.gauss() * 480;
      const s = rng.float(6, 55);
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

    /* --- distant spiral galaxies ----------------------------------------------------- */
    const galTex = (() => {
      const cv = document.createElement("canvas"); cv.width = cv.height = 256;
      const g = cv.getContext("2d"), img = g.createImageData(256, 256), d = img.data;
      const arms = rng.int(2, 3), twist = rng.float(3.5, 5.5);
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const dx = (x - 128) / 128, dy = (y - 128) / 128, r = Math.sqrt(dx * dx + dy * dy);
        const a = Math.atan2(dy, dx);
        const arm = Math.pow(Math.max(0, Math.cos(arms * (a - Math.log(r + 0.05) * twist))), 3);
        const core = Math.exp(-r * r * 40);
        const v = Math.max(0, (arm * Math.exp(-r * 3.2) * 0.9 + core * 1.4) * (1 - r)) * (0.75 + Math.random() * 0.25);
        const i = (y * 256 + x) * 4;
        d[i] = 255 * Math.min(1, v * 1.05); d[i + 1] = 255 * Math.min(1, v * 0.95); d[i + 2] = 255 * Math.min(1, v * 1.1); d[i + 3] = 255 * Math.min(1, v * 1.4);
      }
      g.putImageData(img, 0, 0);
      return new THREE.CanvasTexture(cv);
    })();
    S.galaxies = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
        map: galTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
        color: new THREE.Color().setHSL(rng.float(0, 1), 0.35, 0.6).multiplyScalar(rng.float(0.5, 1.1)),
      }));
      const u = rng.float(-0.8, 0.8), th = rng.angle(), r = Math.sqrt(1 - u * u);
      m.position.set(r * Math.cos(th), u, r * Math.sin(th)).multiplyScalar(85000);
      m.lookAt(0, 0, 0);
      m.rotateZ(rng.angle()); m.rotateX(rng.float(-1.1, 1.1));
      m.scale.setScalar(rng.float(2500, 7000));
      S.galaxies.add(m);
    }
    S.galaxies.renderOrder = -998;
    group.add(S.galaxies);

    /* --- comets: glowing head, blue ion tail and curved dust tail, always pointing away from the sun --- */
    S.comets = [];
    const tailMat = (col, curve) => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uCol: { value: col }, uTime: { value: 0 }, uCurve: { value: curve } },
      vertexShader: `uniform float uCurve; varying vec2 vUv;
        void main(){ vUv = uv; vec3 p = position; p.x += pow(uv.y, 2.0) * uCurve;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: N() + `uniform vec3 uCol; uniform float uTime; varying vec2 vUv;
        void main(){
          float along = vUv.y;
          float streak = 0.55 + 0.45 * swNoise3(vec3(vUv.x * 18.0, along * 3.0 - uTime * 0.2, 1.0));
          float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
          float a = pow(1.0 - along, 1.6) * edge * streak;
          gl_FragColor = vec4(uCol * a, 1.0);
        }`,
    });
    const nComets = rng.int(1, 2);
    for (let i = 0; i < nComets; i++) {
      const c = new THREE.Group();
      const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: SW.Engine.softTexture(), color: new THREE.Color(2.5, 3, 3.4), transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      head.scale.setScalar(380);
      c.add(head);
      const len = rng.float(6000, 11000);
      for (const [w, col, curve] of [[220, new THREE.Color(0.35, 0.7, 1.6), 0], [520, new THREE.Color(1.3, 1.05, 0.7), len * 0.18]]) {
        const geo = new THREE.PlaneGeometry(w, len, 8, 32);
        geo.translate(0, len / 2, 0);
        const tail = new THREE.Mesh(geo, tailMat(col, curve));
        tail.userData.flat = true;
        c.add(tail);
      }
      group.add(c);
      S.comets.push({ g: c, a: rng.angle(), r: rng.float(12000, 26000), y: rng.float(-4000, 4000), speed: rng.float(0.004, 0.009) * rng.sign() });
    }

    /* --- space dust: faint motes drifting past the cockpit (sense of motion at any speed) --- */
    const dustN = 500, dpos = new Float32Array(dustN * 3);
    for (let i = 0; i < dustN * 3; i++) dpos[i] = rng.float(0, 240);
    const dgeo = new THREE.BufferGeometry();
    dgeo.setAttribute("position", new THREE.BufferAttribute(dpos, 3));
    S.dust = new THREE.Points(dgeo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uCam: { value: new THREE.Vector3() } },
      vertexShader: `uniform vec3 uCam; varying float vA;
        void main(){
          vec3 rel = mod(position - uCam, 240.0) - 120.0;
          vec4 mv = viewMatrix * vec4(uCam + rel, 1.0);
          float d = -mv.z;
          vA = smoothstep(120.0, 30.0, length(rel)) * smoothstep(1.0, 8.0, d);
          gl_PointSize = clamp(260.0 / d, 1.0, 6.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(c)) * vA;
        gl_FragColor = vec4(vec3(0.75, 0.82, 0.95) * a * 0.55, 1.0); }`,
    }));
    S.dust.frustumCulled = false;
    group.add(S.dust);

    /* --- per-frame update ---------------------------------------------------------- */
    S.update = function (dt, elapsed, camPos) {
      S.time += dt;
      if (camPos) { sky.position.copy(camPos); S.stars.position.copy(camPos); }
      S.sunMat.uniforms.uTime.value = S.time;
      S.rays.material.uniforms.uTime.value = S.time;
      if (camPos) {
        S.rays.lookAt(camPos);
        S.dust.material.uniforms.uCam.value.copy(camPos);
        S.galaxies.position.copy(camPos);
      }
      for (const c of S.comets) {
        c.a += c.speed * dt * 0.05;
        c.g.position.set(Math.cos(c.a) * c.r, c.y, Math.sin(c.a) * c.r);
        /* tails point straight away from the sun; billboard them around that axis */
        const away = c.g.position.clone().normalize();
        for (const ch of c.g.children) {
          if (!ch.userData.flat) continue;
          ch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), away);
          if (camPos) {
            const toCam = camPos.clone().sub(c.g.position);
            const side = new THREE.Vector3(1, 0, 0).applyQuaternion(ch.quaternion);
            const want = new THREE.Vector3().crossVectors(away, toCam).normalize();
            const ang = Math.atan2(new THREE.Vector3().crossVectors(side, want).dot(away), side.dot(want));
            ch.rotateOnWorldAxis(away, ang);
          }
          ch.material.uniforms.uTime.value = S.time;
        }
      }
      for (let i = 0; i < S.corona.length; i++) S.corona[i].material.rotation = S.time * 0.01 * (i + 1);
      for (const P of S.planets) {
        P.mesh.rotation.y += P.planet.spinSpeed * dt * 6;
        if (P.clouds) {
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
