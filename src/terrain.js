/* =========================================================================
 *  terrain.js — planet surface heightfields + streamed chunk meshes.
 *  Each planet blends named "profiles" (continents, mountains, dunes,
 *  mesas, canyons, islands, craters, spires, hills, blocks) by the weights
 *  rolled in universe.js, so geography differs radically between worlds.
 * ========================================================================= */
(function (SW) {
  "use strict";

  /* ---- height profile library: each returns roughly [-1, 1] ------------- */
  const PROFILES = {
    continents(n, x, z) { return n.warp2(x * 0.004, z * 0.004, 5, 1.6); },
    hills(n, x, z) { return n.fbm2(x * 0.012, z * 0.012, 4) * 0.7; },
    mountains(n, x, z) { return n.ridged2(x * 0.006, z * 0.006, 5) * 2 - 1; },
    dunes(n, x, z) {
      const drift = n.fbm2(x * 0.003, z * 0.003, 2) * 3;
      const s = Math.abs(Math.sin(x * 0.02 + z * 0.008 + drift * 2));
      return (1 - Math.pow(s, 0.7)) * 1.4 - 0.5 + n.fbm2(x * 0.02, z * 0.02, 2) * 0.15;
    },
    mesas(n, x, z) {
      const h = n.fbm2(x * 0.005, z * 0.005, 4) * 0.5 + 0.5;
      const stepped = Math.floor(h * 5) / 5 + Math.pow((h * 5) % 1, 6) / 5;   /* terraces */
      return stepped * 2 - 1;
    },
    canyons(n, x, z) {
      const r = n.ridged2(x * 0.0045, z * 0.0045, 4);
      return (1 - Math.pow(r, 2.2)) * 1.6 - 1;                                 /* carved slots */
    },
    islands(n, x, z) {
      const base = n.warp2(x * 0.006, z * 0.006, 4, 1.8);
      return Math.pow(Math.max(0, base * 0.5 + 0.5), 1.5) * 2.4 - 1;           /* steep isles */
    },
    craters(n, x, z) {
      return n.fbm2(x * 0.008, z * 0.008, 3) * 0.4 + n.craters2(x, z, 130) * 1.1;
    },
    spires(n, x, z) {
      const s = n.fbm2(x * 0.02, z * 0.02, 3);
      const spike = Math.pow(Math.max(0, n.noise2(x * 0.016, z * 0.016)), 5) * 3;
      return s * 0.4 + spike;
    },
    blocks(n, x, z) {                                                            /* glitch worlds */
      const q = 42;
      const gx = Math.floor(x / q) * q, gz = Math.floor(z / q) * q;
      const h = n.fbm2(gx * 0.006, gz * 0.006, 3);
      return Math.floor(h * 6) / 6 * 1.8;
    },
  };

  function createField(planet) {
    const n = SW.Simplex(planet.terrain.seed);
    const weights = [];
    let totalW = 0;
    for (const k in planet.terrain.weights) {
      if (PROFILES[k]) { weights.push([PROFILES[k], planet.terrain.weights[k]]); totalW += planet.terrain.weights[k]; }
    }
    if (!weights.length) { weights.push([PROFILES.hills, 1]); totalW = 1; }
    const amp = planet.terrain.amplitude;
    const rough = planet.terrain.roughness;

    function height(x, z) {
      let h = 0;
      for (let i = 0; i < weights.length; i++) h += weights[i][0](n, x, z) * weights[i][1];
      h /= totalW;
      h += n.fbm2(x * 0.05, z * 0.05, 2) * 0.05 * rough;      /* fine detail */
      return h * amp;
    }

    const waterY = planet.waterLevel >= 0 ? (planet.waterLevel - 0.5) * 1.2 * amp : -1e9;
    return { height, waterY, maxH: amp, noise: n };
  }

  /* ======================================================================
   *  Chunk manager
   * ==================================================================== */
  /* ======================================================================
   *  Streaming surface: near chunks (time-sliced build queue) + a 7 km
   *  far ring that is rebuilt incrementally and sinks itself out of the
   *  way wherever near chunks already exist.
   * ==================================================================== */
  const CHUNK = 110, RES = 40, VIEW = 3;
  const FAR_SEG = 128, FAR_STEP = CHUNK / 2;            /* 7 km, vertices aligned to chunk edges */

  function createSurface(planet, parent) {
    const field = createField(planet);
    const pal = planet.palette;
    const T = {
      planet, field, parent,
      chunks: new Map(), queue: [],
      chunkSize: CHUNK, view: VIEW,
      resources: [], floraColliders: [], solids: [],
      colGrassLo: new THREE.Color(pal.grassLo), colGrassHi: new THREE.Color(pal.grassHi),
      colRock: new THREE.Color(pal.rock), colCliff: new THREE.Color(pal.cliff),
      colSand: new THREE.Color(pal.sand), colSnow: new THREE.Color(pal.snow),
      sharedGeos: new Set(), time: 0, lastCx: null, lastCz: null,
    };
    const hasWater = field.waterY > -1e8;

    /* ---- shared vertex colour ramp ------------------------------------- */
    const _c = new THREE.Color();
    const snowLine = field.maxH * 0.55, sandBand = 2.2;
    function colorAt(x, z, h, slope, out) {
      const t = Math.min(1, Math.max(0, hasWater
        ? (h - field.waterY) / Math.max(1, field.maxH - field.waterY)
        : (h / field.maxH) * 0.5 + 0.5));
      if (hasWater && h < field.waterY + sandBand) _c.copy(T.colSand);
      else if (h > snowLine) _c.copy(T.colSnow);
      else if (t < 0.55) _c.copy(T.colGrassLo).lerp(T.colGrassHi, t / 0.55);
      else _c.copy(T.colGrassHi).lerp(T.colRock, (t - 0.55) / 0.45);
      if (slope > 0.5) _c.lerp(T.colCliff, Math.min(1, (slope - 0.5) * 2.2));
      _c.convertSRGBToLinear();                       /* palette is sRGB, renderer is linear */
      const j = 0.92 + field.noise.noise2(x * 0.11, z * 0.11) * 0.08;
      out[0] = _c.r * j; out[1] = _c.g * j; out[2] = _c.b * j;
    }

    /* ---- ground material ------------------------------------------------
     * With HD assets: photoscanned textures (grass, dirt, sand, snow, and
     * triplanar rock on cliffs) blended by height & slope, normal-mapped up
     * close. The biome palette still drives the hue: uReal sets how much of
     * the photo's own colour shows (Earth-like worlds high, alien worlds low).
     * Without assets: procedural micro-detail noise only.                 */
    const REAL = { lush: 0.7, paradise: 0.7, megaflora: 0.62, ocean: 0.66, frozen: 0.75, desert: 0.6, swamp: 0.55,
      scorched: 0.4, volcanic: 0.35, barren: 0.5, irradiated: 0.3, toxic: 0.3, crystal: 0.12, glitch: 0.05 };
    function groundMaterial(far) {
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0.02 });
      const tex = SW.Assets && SW.Assets.ready ? SW.Assets.tex : null;
      /* three.js caches programs by onBeforeCompile source — give each variant its own key */
      m.customProgramCacheKey = () => "sw-ground-" + (far ? "far" : "near") + (tex ? "-hd" : "");
      m.onBeforeCompile = (sh) => {
        sh.vertexShader = "varying vec3 vWPos;\nvarying vec3 vWNor;\n" + sh.vertexShader
          .replace("#include <project_vertex>", "#include <project_vertex>\n  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vWNor = normalize(mat3(modelMatrix) * objectNormal);");
        let pre = "varying vec3 vWPos;\nvarying vec3 vWNor;\n" + SW.Shaders.NOISE;
        let colorCode =
          "  float dd = length(vWPos - cameraPosition);\n" +
          "  float d1 = swNoise2(vWPos.xz * 0.045);\n" +
          "  float d2 = swNoise2(vWPos.xz * 0.31);\n";
        let normalCode = "";
        if (!tex) {
          colorCode +=
            "  float d3 = mix(swNoise2(vWPos.xz * 1.9), 0.5, smoothstep(35.0, 150.0, dd));\n" +
            "  diffuseColor.rgb *= 0.74 + 0.26 * d1 + 0.18 * d2 + 0.16 * d3;\n";
        } else {
          const U = { tGrassC: tex.grass.color, tDirtC: tex.dirt.color, tSandC: tex.sand.color, tSnowC: tex.snow.color, tRockC: tex.rock.color,
            tGrassN: tex.grass.normal, tDirtN: tex.dirt.normal, tRockN: tex.rock.normal };
          for (const k in U) sh.uniforms[k] = { value: U[k] };
          sh.uniforms.uWaterY = { value: hasWater ? field.waterY : -1e9 };
          sh.uniforms.uSnowLine = { value: snowLine };
          sh.uniforms.uReal = { value: REAL[planet.biomeKey] !== undefined ? REAL[planet.biomeKey] : 0.5 };
          pre += "uniform sampler2D " + Object.keys(U).join(", ") + ";\nuniform float uWaterY, uSnowLine, uReal;\n" +
            "vec3 swTex(sampler2D t, vec2 uv) { return sRGBToLinear(texture2D(t, uv)).rgb; }\n";
          colorCode +=
            "  vec3 wn = normalize(vWNor);\n" +
            "  float slope = 1.0 - wn.y;\n" +
            "  vec2 uvT = vWPos.xz * 0.21;\n" +
            "  float macro = swNoise2(vWPos.xz * 0.018);\n" +
            "  float wRock = smoothstep(0.24, 0.46, slope + (macro - 0.5) * 0.12);\n" +
            "  float wSand = uWaterY > -1e8 ? 1.0 - smoothstep(uWaterY + 1.0, uWaterY + 3.2, vWPos.y + (d2 - 0.5) * 1.5) : 0.0;\n" +
            "  float wSnow = smoothstep(uSnowLine - 4.0, uSnowLine + 3.0, vWPos.y + (macro - 0.5) * 8.0);\n" +
            "  float dn = swNoise2(vWPos.xz * 0.011) * 0.6 + swNoise2(vWPos.xz * 0.045) * 0.3 + d2 * 0.1;\n" +
            "  float wDirt = smoothstep(0.38, 0.8, dn) * (1.0 - smoothstep(180.0, 900.0, dd) * 0.75);\n" +
            "  vec3 base = mix(swTex(tGrassC, uvT), swTex(tDirtC, uvT * 0.9), wDirt);\n" +
            "  base = mix(base, swTex(tSandC, uvT * 0.8), wSand);\n" +
            (far
              ? "  base = mix(base, swTex(tRockC, vWPos.xz * 0.06), wRock);\n"
              : "  vec3 bw = pow(abs(wn), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);\n" +
                "  vec3 rk = swTex(tRockC, vWPos.zy * 0.1) * bw.x + swTex(tRockC, vWPos.xz * 0.1) * bw.y + swTex(tRockC, vWPos.xy * 0.1) * bw.z;\n" +
                "  base = mix(base, rk, wRock);\n") +
            "  base = mix(base, swTex(tSnowC, uvT * 0.7), wSnow * (1.0 - wRock * 0.7));\n" +
            /* break up tiling with large-scale tonal variation */
            "  base *= 0.82 + 0.36 * macro;\n" +
            "  float lumB = dot(base, vec3(0.2126, 0.7152, 0.0722));\n" +
            "  vec3 vc = diffuseColor.rgb;\n" +
            "  float lumV = max(dot(vc, vec3(0.2126, 0.7152, 0.0722)), 0.02);\n" +
            "  vec3 alien = vc * clamp(lumB / 0.16, 0.25, 2.6);\n" +
            "  vec3 photo = base * mix(vec3(1.0), vc / lumV * 0.22 + 0.78, 0.5);\n" +
            "  diffuseColor.rgb = mix(alien, photo, uReal) * (0.9 + 0.2 * d1);\n";
          if (!far) {
            normalCode =
              "  {\n" +
              "    float nk = 0.9 * (1.0 - smoothstep(50.0, 200.0, length(vWPos - cameraPosition)));\n" +
              "    vec3 wn2 = normalize(vWNor);\n" +
              "    vec2 uvN = vWPos.xz * 0.21;\n" +
              "    vec3 tn = mix(texture2D(tGrassN, uvN).xyz, texture2D(tDirtN, uvN * 0.9).xyz, wDirt);\n" +
              "    tn = mix(tn, texture2D(tRockN, vWPos.xz * 0.1).xyz, wRock) * 2.0 - 1.0;\n" +
              "    vec3 nW = normalize(vec3(wn2.x + tn.x * nk, wn2.y, wn2.z + tn.y * nk));\n" +
              "    normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);\n" +
              "  }\n";
          }
        }
        sh.fragmentShader = pre + sh.fragmentShader
          .replace("#include <color_fragment>", "#include <color_fragment>\n" + colorCode)
          .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + normalCode);
      };
      return m;
    }
    T.groundMat = groundMaterial(false);
    T.farMat = groundMaterial(true);

    /* ---- water / lava ----------------------------------------------------- */
    if (hasWater) {
      const wsz = FAR_SEG * FAR_STEP + 1200;
      const wg = new THREE.PlaneGeometry(wsz, wsz, 64, 64);
      T.waterUniforms = { uTime: { value: 0 }, uSky: { value: new THREE.Color(0.5, 0.6, 0.7) } };
      const isLava = planet.lavaWater;
      const wmat = new THREE.MeshStandardMaterial({
        color: isLava ? 0xff5a10 : new THREE.Color(pal.water).offsetHSL(0, 0.1, -0.08).convertSRGBToLinear(),
        emissive: isLava ? 0xff3a08 : 0x000000, emissiveIntensity: isLava ? 1.6 : 0,
        transparent: !isLava, opacity: isLava ? 1 : 0.82, metalness: 0.1, roughness: isLava ? 0.65 : 0.08,
      });
      wmat.customProgramCacheKey = () => (isLava ? "sw-lava" : "sw-water");
      wmat.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = T.waterUniforms.uTime;
        sh.uniforms.uSky = T.waterUniforms.uSky;
        sh.vertexShader = "uniform float uTime;\nvarying vec3 vWPos;\n" + sh.vertexShader
          .replace("#include <begin_vertex>", "#include <begin_vertex>\n  transformed.z += sin(position.x*0.05+uTime*1.3)*0.7 + cos(position.y*0.06+uTime*0.9)*0.6;")
          .replace("#include <project_vertex>", "#include <project_vertex>\n  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
        sh.fragmentShader = "uniform float uTime;\nuniform vec3 uSky;\nvarying vec3 vWPos;\n" + sh.fragmentShader
          .replace("#include <normal_fragment_maps>",
            "#include <normal_fragment_maps>\n" +
            "  vec2 gw = vec2(cos(vWPos.x*0.23+uTime*1.7) + 0.6*cos(vWPos.x*0.57 - vWPos.z*0.33 + uTime*2.4) + 0.3*cos(vWPos.x*1.9+uTime*3.1),\n" +
            "                 cos(vWPos.z*0.19-uTime*1.3) + 0.6*cos(vWPos.z*0.63 + vWPos.x*0.29 + uTime*2.9) + 0.3*cos(vWPos.z*2.1-uTime*3.7));\n" +
            "  normal = normalize(normal + (viewMatrix * vec4(gw.x*" + (isLava ? "0.04" : "0.11") + ", 0.0, gw.y*" + (isLava ? "0.04" : "0.11") + ", 0.0)).xyz);")
          .replace("gl_FragColor = vec4( outgoingLight, diffuseColor.a );",
            "float fres = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 4.0);\n" +
            (isLava
              ? "  float lv = swNoise2(vWPos.xz*0.08 + uTime*0.05) * swNoise2(vWPos.xz*0.21 - uTime*0.04);\n  gl_FragColor = vec4(outgoingLight * (0.55 + lv * 1.6), 1.0);"
              : "  gl_FragColor = vec4(mix(outgoingLight, uSky, fres * 0.75), mix(diffuseColor.a, 1.0, fres));"));
        if (isLava) sh.fragmentShader = SW.Shaders.NOISE + sh.fragmentShader;
      };
      T.water = new THREE.Mesh(wg, wmat);
      T.water.rotation.x = -Math.PI / 2;
      T.water.position.y = field.waterY;
      T.water.renderOrder = 1;
      parent.add(T.water);
    }

    /* ---- near chunk builder ------------------------------------------------ */
    const _col = [0, 0, 0];
    T.buildChunk = function (kx, kz, lod) {
      const grp = new THREE.Group();
      const res = lod ? RES / 2 : RES;
      const ox = kx * CHUNK, oz = kz * CHUNK;
      const geo = new THREE.PlaneGeometry(CHUNK, CHUNK, res, res);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) + ox, z = pos.getZ(i) + oz;
        const h = field.height(x, z);
        pos.setY(i, h);
        const hx = field.height(x + 1.6, z) - h, hz = field.height(x, z + 1.6) - h;
        colorAt(x, z, h, Math.min(1, Math.sqrt(hx * hx + hz * hz) * 0.75), _col);
        colors[i * 3] = _col[0]; colors[i * 3 + 1] = _col[1]; colors[i * 3 + 2] = _col[2];
      }
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const gm = new THREE.Mesh(geo, T.groundMat);
      gm.receiveShadow = true; gm.castShadow = !lod;
      grp.add(gm);
      grp.position.set(ox, 0, oz);
      if (!lod && SW.Flora) SW.Flora.populateChunk(T, grp, kx, kz);
      parent.add(grp);
      return { group: grp, lod, kx, kz };
    };

    T.dropChunk = function (key, ch) {
      parent.remove(ch.group);
      ch.group.traverse((o) => { if (o.geometry && !T.sharedGeos.has(o.geometry)) o.geometry.dispose(); });
      T.chunks.delete(key);
      T.resources = T.resources.filter((r) => r.chunk !== key);
      T.floraColliders = T.floraColliders.filter((r) => r.chunk !== key);
      T.solids = T.solids.filter((r) => r.chunk !== key);
    };

    /* plan which chunks we need; build happens in pump() */
    T.update = function (px, pz, dt, async) {
      T.time += dt || 0;
      if (T.waterUniforms) T.waterUniforms.uTime.value = T.time;
      const cx = Math.round(px / CHUNK), cz = Math.round(pz / CHUNK);
      T.updateFar(px, pz, async);
      if (cx === T.lastCx && cz === T.lastCz) return;
      T.lastCx = cx; T.lastCz = cz;
      const need = new Map();
      for (let dz = -VIEW; dz <= VIEW; dz++)
        for (let dx = -VIEW; dx <= VIEW; dx++) {
          const ring = Math.max(Math.abs(dx), Math.abs(dz));
          need.set((cx + dx) + "," + (cz + dz), { lod: ring >= VIEW ? 1 : 0, ring, kx: cx + dx, kz: cz + dz });
        }
      for (const [key, ch] of T.chunks) if (!need.has(key)) T.dropChunk(key, ch);
      T.queue = [];
      for (const [key, n] of need) {
        const ex = T.chunks.get(key);
        if (ex && ex.lod === n.lod) continue;
        T.queue.push({ key, kx: n.kx, kz: n.kz, lod: n.lod, ring: n.ring });
      }
      T.queue.sort((a, b) => a.ring - b.ring);
      T._coverDirty = true;
      if (T.water) T.water.position.set(cx * CHUNK, field.waterY, cz * CHUNK);
    };

    /* build queued chunks within a time budget (ms); returns remaining */
    T.pump = function (budgetMs, force) {
      const t0 = performance.now();
      let built = 0;
      while (T.queue.length && (force || built === 0 || performance.now() - t0 < budgetMs)) {
        const q = T.queue.shift();
        const ex = T.chunks.get(q.key);
        if (ex) T.dropChunk(q.key, ex);
        T.chunks.set(q.key, T.buildChunk(q.kx, q.kz, q.lod));
        built++;
      }
      /* tell the far ring which square is fully covered by near chunks */
      let ring = -1;
      if (T.lastCx !== null) {
        for (let r = 0; r <= VIEW; r++) {
          let ok = true;
          for (let dz = -r; dz <= r && ok; dz++)
            for (let dx = -r; dx <= r; dx++)
              if (!T.chunks.has((T.lastCx + dx) + "," + (T.lastCz + dz))) { ok = false; break; }
          if (!ok) break;
          ring = r;
        }
      }
      T.setFarHole(T.lastCx, T.lastCz, ring);
      if (built || T._coverDirty) { T._coverDirty = false; T.syncCover(); }
      return T.queue.length;
    };

    /* ---- far ring: rebuilt row-by-row, swapped in when complete ----------- */
    const farN = FAR_SEG + 1;
    T.far = null;
    let farJob = null;
    function startFar(fcx, fcz) {
      farJob = { fcx, fcz, row: 0, pos: new Float32Array(farN * farN * 3), col: new Float32Array(farN * farN * 3) };
    }
    function stepFar(rows) {
      const j = farJob;
      const half = (FAR_SEG / 2) * FAR_STEP;
      for (let r = 0; r < rows && j.row < farN; r++, j.row++) {
        const lz = -half + j.row * FAR_STEP;
        for (let i = 0; i < farN; i++) {
          const lx = -half + i * FAR_STEP;
          const x = j.fcx * CHUNK + lx, z = j.fcz * CHUNK + lz;
          const h = field.height(x, z);
          const hx = field.height(x + 4, z) - h, hz = field.height(x, z + 4) - h;
          colorAt(x, z, h, Math.min(1, Math.sqrt(hx * hx + hz * hz) * 0.19), _col);
          const k = (j.row * farN + i) * 3;
          /* fill shallow puddles in the coarse far ring: at 55 m spacing they
             read as shards of broken glass; real lakes stay */
          const hf = (hasWater && h < field.waterY && h > field.waterY - 4) ? field.waterY + 0.4 : h;
          j.pos[k] = lx; j.pos[k + 1] = hf - 0.05; j.pos[k + 2] = lz;
          j.col[k] = _col[0]; j.col[k + 1] = _col[1]; j.col[k + 2] = _col[2];
        }
      }
      if (j.row >= farN) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(j.pos, 3));
        geo.setAttribute("color", new THREE.BufferAttribute(j.col, 3));
        const idx = [];
        for (let zz = 0; zz < FAR_SEG; zz++)
          for (let xx = 0; xx < FAR_SEG; xx++) {
            const a = zz * farN + xx, b = a + 1, c = a + farN, d = c + 1;
            idx.push(a, c, b, b, c, d);
          }
        geo.setIndex(idx);
        geo.computeVertexNormals();
        j.fullIndex = idx;
        if (!T.far) { T.far = new THREE.Mesh(geo, T.farMat); T.far.frustumCulled = false; parent.add(T.far); }
        else { T.far.geometry.dispose(); T.far.geometry = geo; }
        T.far.position.set(j.fcx * CHUNK, 0, j.fcz * CHUNK);
        T.farCenter = { x: j.fcx, z: j.fcz };
        T.farFullIndex = j.fullIndex;
        T._hole = null;
        farJob = null;
        T.setFarHole(T.lastCx, T.lastCz, T._ring === undefined ? -1 : T._ring);
      }
    }
    T.syncCover = function () {
      if (!SW.Flora || !SW.Flora.coverChunk || T.lastCx === null) return;
      for (const ch of T.chunks.values()) {
        const want = !ch.lod && Math.max(Math.abs(ch.kx - T.lastCx), Math.abs(ch.kz - T.lastCz)) <= 1;
        if (want && ch.cover === undefined) ch.cover = SW.Flora.coverChunk(T, ch);
        else if (!want && ch.cover) { SW.Flora.uncoverChunk(ch); ch.cover = undefined; }
        else if (!want && ch.cover === null) ch.cover = undefined;
      }
    };

    /* drop far-ring quads inside the square already covered by near chunks.
       Far vertices sit on chunk edges, so quads are fully in or fully out. */
    T.setFarHole = function (cx, cz, ring) {
      T._ring = ring;
      if (!T.far || !T.farFullIndex || cx === null) return;
      const key = cx + "," + cz + "," + ring + "," + T.farCenter.x + "," + T.farCenter.z;
      if (T._hole === key) return;
      T._hole = key;
      const half = (FAR_SEG / 2) * FAR_STEP;
      const hx = ring >= 0 ? (ring + 0.5) * CHUNK : -1;
      const ox = T.farCenter.x * CHUNK, oz = T.farCenter.z * CHUNK;
      const minX = cx * CHUNK - hx, maxX = cx * CHUNK + hx, minZ = cz * CHUNK - hx, maxZ = cz * CHUNK + hx;
      const idx = [];
      for (let zz = 0; zz < FAR_SEG; zz++) {
        const z0 = oz - half + zz * FAR_STEP, z1 = z0 + FAR_STEP;
        for (let xx = 0; xx < FAR_SEG; xx++) {
          const x0 = ox - half + xx * FAR_STEP, x1 = x0 + FAR_STEP;
          if (hx > 0 && x0 >= minX - 0.01 && x1 <= maxX + 0.01 && z0 >= minZ - 0.01 && z1 <= maxZ + 0.01) continue;
          const a = zz * farN + xx, b = a + 1, c = a + farN, d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      }
      T.far.geometry.setIndex(idx);
    };

    T.updateFar = function (px, pz, async) {
      const cx = Math.round(px / CHUNK), cz = Math.round(pz / CHUNK);
      if (!farJob && (!T.farCenter || Math.abs(cx - T.farCenter.x) > 5 || Math.abs(cz - T.farCenter.z) > 5)) startFar(cx, cz);
      if (farJob) stepFar(T.far ? 6 : (async ? 10 : farN));   /* sync on first use unless pre-loading */
    };

    T.dispose = function () {
      for (const [key, ch] of T.chunks) T.dropChunk(key, ch);
      if (T.far) { parent.remove(T.far); T.far.geometry.dispose(); }
      if (T.water) { parent.remove(T.water); T.water.geometry.dispose(); T.water.material.dispose(); }
      T.groundMat.dispose(); T.farMat.dispose();
      for (const g of T.sharedGeos) g.dispose();      /* re-uploaded automatically if reused */
      T.sharedGeos.clear();
    };

    return T;
  }

  SW.Terrain = { createField, createSurface, CHUNK, VIEW };
})(window.SW = window.SW || {});
