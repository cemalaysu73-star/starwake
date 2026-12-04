/* =========================================================================
 *  flora.js — per-planet plant species and instanced vegetation scatter.
 *  Every planet rolls its own species table (names, shapes, colours,
 *  rarity, harvest yields); chunks are populated with InstancedMeshes.
 * ========================================================================= */
(function (SW) {
  "use strict";


  /* crystals & glitch blocks stay faceted; everything organic is smooth */
  const FACETED = { crystal: true, glitch: true };

  /* displace a sphere-ish geometry with low-frequency lumps → organic canopy */
  function lumpy(geo, amt, rng) {
    const p = geo.attributes.position;
    const a = rng.float(0, 6), b = rng.float(0, 6);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const r = Math.sqrt(x * x + y * y + z * z) || 1;
      const k = 1 + amt * (Math.sin(x / r * 3.1 + a) * Math.cos(z / r * 2.7 + b) + 0.5 * Math.sin(y / r * 5.3 + a * b));
      p.setXYZ(i, x * k, y * k * 0.85, z * k);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /* ---- archetype geometry builders: return [{geo, mat, isFoliage}] ------ */
  function partsFor(sp, rng) {
    const trunkMat = new THREE.MeshStandardMaterial({ color: sp.trunkColor.clone().convertSRGBToLinear(), roughness: 0.92, vertexColors: true });
    const leafMat = new THREE.MeshStandardMaterial({
      color: sp.leafColor.clone().convertSRGBToLinear(), roughness: 0.78, flatShading: FACETED[sp.archetype] === true, vertexColors: true,
      emissive: sp.glow ? sp.leafColor.clone().convertSRGBToLinear() : 0x000000, emissiveIntensity: sp.glow ? 0.55 : 0,
    });
    const P = [];
    const h = sp.height;
    switch (sp.archetype) {
      case "broadleaf": {
        P.push({ geo: new THREE.CylinderGeometry(h * 0.05, h * 0.09, h, 6).translate(0, h / 2, 0), mat: trunkMat });
        const blob = lumpy(new THREE.IcosahedronGeometry(h * 0.38, 3), 0.18, rng);
        P.push({ geo: blob.translate(0, h * 1.02, 0), mat: leafMat });
        P.push({ geo: lumpy(new THREE.IcosahedronGeometry(h * 0.27, 2), 0.2, rng).translate(h * 0.24, h * 0.8, h * 0.1), mat: leafMat });
        break;
      }
      case "pine": {
        P.push({ geo: new THREE.CylinderGeometry(h * 0.04, h * 0.08, h * 0.9, 6).translate(0, h * 0.45, 0), mat: trunkMat });
        for (let i = 0; i < 3; i++) {
          const r = h * (0.34 - i * 0.09), y = h * (0.45 + i * 0.24);
          P.push({ geo: new THREE.ConeGeometry(r, h * 0.42, 7).translate(0, y, 0), mat: leafMat });
        }
        break;
      }
      case "palm": {
        P.push({ geo: new THREE.CylinderGeometry(h * 0.035, h * 0.07, h, 6).translate(0, h / 2, 0).rotateZ(0.12), mat: trunkMat });
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const frond = new THREE.BoxGeometry(h * 0.55, h * 0.02, h * 0.14);
          frond.translate(h * 0.28, 0, 0);
          frond.rotateZ(-0.45);
          frond.rotateY(a);
          frond.translate(h * 0.06, h, 0);
          P.push({ geo: frond, mat: leafMat });
        }
        break;
      }
      case "cactus": {
        P.push({ geo: new THREE.CylinderGeometry(h * 0.13, h * 0.16, h, 8).translate(0, h / 2, 0), mat: leafMat });
        P.push({ geo: new THREE.CylinderGeometry(h * 0.08, h * 0.09, h * 0.45, 6).rotateZ(Math.PI / 2.4).translate(h * 0.22, h * 0.6, 0), mat: leafMat });
        P.push({ geo: new THREE.CylinderGeometry(h * 0.07, h * 0.08, h * 0.38, 6).rotateZ(-Math.PI / 2.4).translate(-h * 0.2, h * 0.42, 0), mat: leafMat });
        break;
      }
      case "fungal": {
        P.push({ geo: new THREE.CylinderGeometry(h * 0.09, h * 0.13, h * 0.7, 7).translate(0, h * 0.35, 0), mat: trunkMat });
        const cap = new THREE.SphereGeometry(h * 0.42, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
        P.push({ geo: cap.translate(0, h * 0.68, 0), mat: leafMat });
        break;
      }
      case "fern": {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const leaf = new THREE.ConeGeometry(h * 0.1, h * 0.9, 4);
          leaf.translate(0, h * 0.45, 0);
          leaf.rotateX(0.7);
          leaf.rotateY(a);
          P.push({ geo: leaf, mat: leafMat });
        }
        break;
      }
      case "bulb": {
        P.push({ geo: new THREE.CylinderGeometry(h * 0.04, h * 0.06, h * 0.6, 5).translate(0, h * 0.3, 0), mat: trunkMat });
        P.push({ geo: new THREE.SphereGeometry(h * 0.24, 16, 10).translate(0, h * 0.72, 0), mat: leafMat });
        break;
      }
      case "crystal": {
        for (let i = 0; i < 4; i++) {
          const g = new THREE.OctahedronGeometry(h * rng.float(0.14, 0.3), 0);
          g.scale(1, rng.float(1.8, 3.2), 1);
          g.rotateZ(rng.float(-0.5, 0.5)); g.rotateX(rng.float(-0.3, 0.3));
          g.translate(rng.float(-h * 0.18, h * 0.18), h * rng.float(0.25, 0.5), rng.float(-h * 0.18, h * 0.18));
          P.push({ geo: g, mat: leafMat });
        }
        break;
      }
      case "tentacle": {
        for (let i = 0; i < 4; i++) {
          const g = new THREE.ConeGeometry(h * 0.07, h * rng.float(0.7, 1.1), 5);
          g.translate(0, h * 0.45, 0);
          g.rotateX(rng.float(-0.5, 0.5)); g.rotateZ(rng.float(-0.5, 0.5));
          P.push({ geo: g, mat: leafMat });
        }
        break;
      }
      case "reed": {
        for (let i = 0; i < 5; i++) {
          const g = new THREE.CylinderGeometry(h * 0.015, h * 0.03, h * rng.float(0.7, 1.15), 4);
          g.translate(rng.float(-h * 0.12, h * 0.12), h * 0.45, rng.float(-h * 0.12, h * 0.12));
          P.push({ geo: g, mat: leafMat });
        }
        break;
      }
      case "glitch": {
        for (let i = 0; i < 4; i++) {
          const s = h * (0.3 - i * 0.05);
          const g = new THREE.BoxGeometry(s, s, s);
          g.rotateY(i * 0.6);
          g.translate(0, h * (0.15 + i * 0.24), 0);
          P.push({ geo: g, mat: leafMat });
        }
        break;
      }
      default:
        P.push({ geo: new THREE.ConeGeometry(h * 0.2, h, 6).translate(0, h / 2, 0), mat: leafMat });
    }
    for (const part of P) {
      const g = part.geo, pos = g.attributes.position;
      g.computeBoundingBox();
      const y0 = g.boundingBox.min.y, y1 = g.boundingBox.max.y;
      const leaf = part.mat === leafMat;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        let t = (pos.getY(i) - y0) / Math.max(1e-4, y1 - y0);
        t = t * t * (3 - 2 * t);
        const v = leaf ? 0.42 + 0.58 * t : 0.45 + 0.55 * Math.min(1, t * 1.6);
        col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
      }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    }
    return P;
  }

  /* ---- per-planet species table ----------------------------------------- */
  function species(planet) {
    if (planet.floraSpecies) return planet.floraSpecies;
    const B = SW.Biomes.get(planet.biomeKey);
    const rng = SW.RNG(planet.seedStr + ":flora");
    const n = Math.max(1, Math.min(7, 2 + planet.flora.level));
    const list = [];
    const yields = ["carbon", "carbon", "ionite", "oxygen", "carbon"];
    const biomeYield = { desert: "pulp", frozen: "icebloom", swamp: "sporemat", toxic: "sporemat", paradise: "glowberry", lush: "glowberry", scorched: "sunroot", megaflora: "denseCarbon" }[planet.biomeKey];
    for (let i = 0; i < n; i++) {
      const arch = rng.weighted(B.flora.archetypes);
      const hue = rng.float(B.flora.hues[0], B.flora.hues[1]) % 1;
      const mega = planet.flora.mega && i === 0;
      const rarity = i === n - 1 && n > 2 ? "rare" : i >= n - 3 && n > 4 ? "uncommon" : "common";
      const sp = {
        id: planet.seedStr + ":fs" + i,
        name: SW.Names.plant(rng),
        archetype: arch,
        height: rng.float(2.2, 5.5) * (mega ? rng.float(5, 9) : 1) * (arch === "fern" || arch === "reed" ? 0.4 : 1),
        trunkColor: new THREE.Color(planet.palette.rock).lerp(new THREE.Color("#3a2a1e"), 0.55).offsetHSL(rng.float(-0.03, 0.03), 0.05, rng.float(-0.06, 0.04)),
        leafColor: new THREE.Color().setHSL(hue, rng.float(0.32, 0.62), rng.float(0.3, 0.46)),
        glow: arch === "bulb" || arch === "crystal" || arch === "glitch" || rng.chance(0.08),
        rarity, mega,
        yield: rarity === "rare" ? (biomeYield || rng.pick(yields)) : rng.pick(yields),
        yieldAmt: rng.int(8, 22) * (mega ? 4 : 1),
        weight: rarity === "common" ? 6 : rarity === "uncommon" ? 2 : 0.6,
        parts: null,
      };
      list.push(sp);
    }
    planet.floraSpecies = list;
    return list;
  }

  /* rock + mineral deposit shared resources (per surface session) */
  function sessionShared(T) {
    if (T._floraShared) return T._floraShared;
    const rng = SW.RNG(T.planet.seedStr + ":scatter");
    const S = {
      rockGeo: new THREE.DodecahedronGeometry(1, 0),
      rockMat: new THREE.MeshStandardMaterial({ color: new THREE.Color(T.planet.palette.rock).convertSRGBToLinear(), roughness: 1, flatShading: true }),
      grassGeo: (function () {
        const g = new THREE.ConeGeometry(0.06, 0.85, 3);
        g.translate(0, 0.4, 0);
        return g;
      })(),
      grassMat: new THREE.MeshStandardMaterial({
        color: new THREE.Color(T.planet.palette.grassHi).offsetHSL(0, 0.08, 0.04).convertSRGBToLinear(),
        roughness: 1, flatShading: true,
      }),
      oreGeo: new THREE.OctahedronGeometry(0.8, 0),
      rng,
    };
    T.sharedGeos.add(S.rockGeo); T.sharedGeos.add(S.grassGeo); T.sharedGeos.add(S.oreGeo);
    /* wind sway on grass */
    T.grassUniforms = { uTime: { value: 0 } };
    S.grassMat.customProgramCacheKey = () => "sw-grass";
    S.grassMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = T.grassUniforms.uTime;
      sh.vertexShader = "uniform float uTime;\n" + sh.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n  float gp = instanceMatrix[3].x * 0.5 + instanceMatrix[3].z * 0.4;\n" +
        "  transformed.x += sin(uTime * 2.1 + gp) * position.y * 0.22;"
      );
    };
    T._floraShared = S;
    return S;
  }

  /* ---- chunk population --------------------------------------------------- */
  const _dummy = new THREE.Object3D();
  /* trunk radius as a fraction of plant height — what the player bumps into */
  const SOLID = { broadleaf: 0.08, pine: 0.07, palm: 0.06, cactus: 0.15, fungal: 0.12, crystal: 0.16, glitch: 0.14 };

  function populateChunk(T, grp, kx, kz) {
    const planet = T.planet, field = T.field;
    const rng = SW.RNG(planet.seedStr + ":ch" + kx + "," + kz);
    const S = sessionShared(T);
    const CH = SW.Terrain.CHUNK;
    const list = species(planet);
    const key = kx + "," + kz;

    /* ensure geometry built once per species */
    for (const sp of list) {
      if (!sp.parts) {
        sp.parts = partsFor(sp, SW.RNG(sp.id));
        for (const p of sp.parts) T.sharedGeos.add(p.geo);
      }
    }

    /* ---------- trees / plants ---------- */
    const density = planet.flora.level;
    const nPlants = Math.round(rng.float(0.6, 1.4) * (density * 9)) + (density > 0 ? 2 : 0);
    const placements = new Map();
    const tints = new Map();     /* species → per-plant colour */   /* species → matrices[] */
    for (let i = 0; i < nPlants; i++) {
      const sp = rng.weighted(list.map((s) => [s, s.weight]));
      const lx = rng.float(-CH / 2, CH / 2), lz = rng.float(-CH / 2, CH / 2);
      const wx = kx * CH + lx, wz = kz * CH + lz;
      const h = field.height(wx, wz);
      if (h < field.waterY + 1 && sp.archetype !== "reed") continue;
      const sl = Math.abs(field.height(wx + 2, wz) - h) + Math.abs(field.height(wx, wz + 2) - h);
      if (sl > 3.2) continue;
      const scale = rng.float(0.7, 1.5);
      _dummy.position.set(lx, h, lz);
      _dummy.rotation.set(0, rng.angle(), 0);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      if (!placements.has(sp)) placements.set(sp, []);
      placements.get(sp).push(_dummy.matrix.clone());
      if (!tints.has(sp)) tints.set(sp, []);
      const v = rng.float(0.78, 1.15), w = rng.float(-0.07, 0.07);
      tints.get(sp).push(new THREE.Color(v * (1 + w), v, v * (1 - w)));
      const col = {
        pos: new THREE.Vector3(wx, h, wz), r: Math.max(1.2, sp.height * scale * 0.3),
        species: sp, chunk: key, harvested: false, entries: [],
        top: h + sp.height * scale, solid: null,
      };
      if (SOLID[sp.archetype]) {
        col.solid = { x: wx, z: wz, r: Math.max(0.35, sp.height * scale * SOLID[sp.archetype]), chunk: key };
        T.solids.push(col.solid);
      }
      T.floraColliders.push(col);
    }
    for (const [sp, mats] of placements) {
      for (const part of sp.parts) {
        const im = new THREE.InstancedMesh(part.geo, part.mat, mats.length);
        const tl = tints.get(sp);
        for (let i = 0; i < mats.length; i++) { im.setMatrixAt(i, mats[i]); im.setColorAt(i, tl[i]); }
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.castShadow = true; im.receiveShadow = true;
        im.userData.floraSpecies = sp;
        grp.add(im);
        /* link collider entries → instance so harvesting can hide them */
        let ci = 0;
        for (const col of T.floraColliders) {
          if (col.chunk !== key || col.species !== sp) continue;
          col.entries.push({ im, idx: ci });
          ci++;
        }
      }
    }

    /* ---------- grass carpet ---------- */
    if (density >= 2 && planet.biomeKey !== "barren") {
      const nGrass = 160 + density * 60;
      const gi = new THREE.InstancedMesh(S.grassGeo, S.grassMat, nGrass);
      let placed = 0;
      for (let i = 0; i < nGrass; i++) {
        const lx = rng.float(-CH / 2, CH / 2), lz = rng.float(-CH / 2, CH / 2);
        const wx = kx * CH + lx, wz = kz * CH + lz;
        const h = field.height(wx, wz);
        if (h < field.waterY + 0.6 || h > field.maxH * 0.5) continue;
        _dummy.position.set(lx, h, lz);
        _dummy.rotation.set(0, rng.angle(), 0);
        _dummy.scale.setScalar(rng.float(0.8, 2.1));
        _dummy.updateMatrix();
        gi.setMatrixAt(placed++, _dummy.matrix);
      }
      gi.count = placed;
      gi.instanceMatrix.needsUpdate = true;
      gi.receiveShadow = true;
      grp.add(gi);
    }

    /* ---------- rocks ---------- */
    const nRocks = rng.int(3, 9);
    const ri = new THREE.InstancedMesh(S.rockGeo, S.rockMat, nRocks);
    for (let i = 0; i < nRocks; i++) {
      const lx = rng.float(-CH / 2, CH / 2), lz = rng.float(-CH / 2, CH / 2);
      const wx = kx * CH + lx, wz = kz * CH + lz;
      const h = field.height(wx, wz);
      _dummy.position.set(lx, h + 0.1, lz);
      _dummy.rotation.set(rng.angle(), rng.angle(), rng.angle());
      const s = rng.float(0.5, 3.2);
      _dummy.scale.set(s, s * rng.float(0.6, 1.1), s);
      if (s > 1.3) T.solids.push({ x: wx, z: wz, r: s * 0.85, chunk: key });
      _dummy.updateMatrix();
      ri.setMatrixAt(i, _dummy.matrix);
    }
    ri.instanceMatrix.needsUpdate = true;
    ri.castShadow = true; ri.receiveShadow = true;
    grp.add(ri);

    /* ---------- mineral deposits (mineable, element-bearing) ---------- */
    if (rng.chance(0.55)) {
      const pools = [["common", 0.62], ["uncommon", 0.3], ["rare", 0.08]];
      const pool = rng.weighted(pools);
      const el = rng.pick(planet.resources[pool]);
      const item = SW.Items.get(el);
      if (item) {
        const lx = rng.float(-CH / 2, CH / 2), lz = rng.float(-CH / 2, CH / 2);
        const wx = kx * CH + lx, wz = kz * CH + lz;
        const h = field.height(wx, wz);
        if (h > field.waterY + 0.5) {
          const mat = new THREE.MeshStandardMaterial({
            color: item.color, emissive: item.color, emissiveIntensity: 0.5,
            roughness: 0.4, flatShading: true,
          });
          const cluster = new THREE.Group();
          const crng = SW.RNG(planet.seedStr + key + el);
          for (let i = 0; i < crng.int(3, 6); i++) {
            const m = new THREE.Mesh(S.oreGeo, mat);
            m.position.set(crng.float(-1.6, 1.6), 0.3, crng.float(-1.6, 1.6));
            m.scale.setScalar(crng.float(0.6, 1.7));
            m.scale.y *= crng.float(1.5, 2.6);
            m.rotation.set(crng.float(-0.3, 0.3), crng.angle(), crng.float(-0.3, 0.3));
            cluster.add(m);
          }
          cluster.position.set(lx, h, lz);
          grp.add(cluster);
          T.resources.push({
            mesh: cluster, element: el, amount: crng.int(30, 90) * (pool === "rare" ? 2 : 1),
            pos: new THREE.Vector3(wx, h + 1, wz), chunk: key, rarity: pool,
          });
        }
      }
    }
  }

  SW.Flora = { species, populateChunk };
})(window.SW = window.SW || {});
