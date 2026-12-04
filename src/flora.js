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


  /* ---- leaf cards ---------------------------------------------------------
   * Real foliage is drawn the way games do it: many small alpha-tested
   * quads carrying a photo of a leaf cluster. Normals point away from the
   * crown centre so the canopy lights like a soft volume.                  */
  const _up = new THREE.Vector3(0, 1, 0);
  function pushQuad(A, p, t, b, nrm, ao, flipV) {
    const base = A.pos.length / 3;
    const c = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]];
    for (let k = 0; k < 4; k++) {
      A.pos.push(p.x + t.x * c[k][0] + b.x * c[k][1], p.y + t.y * c[k][0] + b.y * c[k][1], p.z + t.z * c[k][0] + b.z * c[k][1]);
      A.nor.push(nrm.x, nrm.y, nrm.z);
      A.uv.push(c[k][0] + 0.5, flipV ? 1 - c[k][1] : c[k][1]);
      A.col.push(ao, ao, ao);
    }
    A.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  function quadsGeo(A) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(A.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(A.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(A.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(A.col, 3));
    g.setIndex(A.idx);
    return g;
  }
  /* cluster cards scattered through an ellipsoid crown */
  function crownCards(A, c, rx, ry, rz, count, size, rng) {
    const n = new THREE.Vector3(), f = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const u = rng.float(-0.6, 1), th = rng.angle(), r = Math.sqrt(1 - u * u);
      n.set(r * Math.cos(th), u, r * Math.sin(th));
      const shell = rng.float(0.5, 1.02);
      p.set(c.x + n.x * rx * shell, c.y + n.y * ry * shell, c.z + n.z * rz * shell);
      f.set(rng.float(-1, 1), rng.float(-0.4, 1), rng.float(-1, 1)).normalize().lerp(n, 0.55).normalize();
      t.crossVectors(Math.abs(f.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : _up, f).normalize();
      b.crossVectors(f, t).normalize();
      const roll = rng.angle(), cs = Math.cos(roll), sn = Math.sin(roll);
      const s = size * rng.float(0.75, 1.3);
      const tt = t.clone().multiplyScalar(cs).addScaledVector(b, sn).multiplyScalar(s);
      const bb = b.clone().multiplyScalar(cs).addScaledVector(t, -sn).multiplyScalar(s);
      p.addScaledVector(bb, -0.5);                         /* centre the card on p */
      const nrm = n.clone().addScaledVector(_up, 0.35).normalize();
      const ao = (0.42 + 0.58 * (0.5 + 0.5 * n.y)) * (0.55 + 0.45 * shell);
      pushQuad(A, p, tt, bb, nrm, ao);
    }
  }
  /* a card hinged at `base`, reaching out along `dir`, `width` wide */
  function branchCard(A, base, dir, len, width, ao) {
    const d = dir.clone().normalize();
    const side = new THREE.Vector3().crossVectors(_up, d);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize().multiplyScalar(width);
    const nrm = new THREE.Vector3().crossVectors(d, side).normalize();
    if (nrm.y < 0) nrm.negate();
    nrm.lerp(_up, 0.3).normalize();
    pushQuad(A, base, side, d.multiplyScalar(len), nrm, ao);
  }

  const REALF = { lush: 0.85, paradise: 0.9, megaflora: 0.75, ocean: 0.85, swamp: 0.6, frozen: 0.7, desert: 0.7, toxic: 0.35, irradiated: 0.3 };
  function cardMaterial(tex, sp, glow) {
    const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, roughness: 0.72,
      emissive: glow ? sp.leafColor.clone().convertSRGBToLinear() : 0x000000, emissiveIntensity: glow ? 0.35 : 0 });
    const real = REALF[sp.biome] !== undefined ? REALF[sp.biome] : 0.25;
    m.userData.tint = { value: sp.leafColor.clone().convertSRGBToLinear() };
    m.userData.real = { value: real };
    m.customProgramCacheKey = () => "sw-leafcard";
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTint = m.userData.tint; sh.uniforms.uReal = m.userData.real;
      sh.fragmentShader = "uniform vec3 uTint;\nuniform float uReal;\n" + sh.fragmentShader.replace("#include <map_fragment>",
        "#include <map_fragment>\n" +
        "  { float l = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));\n" +
        "    vec3 alien = uTint * l * 2.4;\n" +
        "    vec3 photo = diffuseColor.rgb * mix(vec3(1.0), uTint / max(dot(uTint, vec3(0.333)), 0.01), 0.3);\n" +
        "    diffuseColor.rgb = mix(alien, photo, uReal); }");
    };
    m.userData.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
    return m;
  }

  /* ---- archetype geometry builders: return [{geo, mat, isFoliage}] ------ */
  function partsFor(sp, rng) {
    const hd = SW.Assets && SW.Assets.ready;
    const trunkMat = new THREE.MeshStandardMaterial({
      color: hd ? sp.trunkColor.clone().lerp(new THREE.Color("#ffffff"), 0.45).convertSRGBToLinear() : sp.trunkColor.clone().convertSRGBToLinear(),
      roughness: 0.92, vertexColors: true,
      map: hd ? SW.Assets.tex.bark.color : null, normalMap: hd ? SW.Assets.tex.bark.normal : null,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: sp.leafColor.clone().convertSRGBToLinear(), roughness: 0.78, flatShading: FACETED[sp.archetype] === true, vertexColors: true,
      emissive: sp.glow ? sp.leafColor.clone().convertSRGBToLinear() : 0x000000, emissiveIntensity: sp.glow ? 0.55 : 0,
    });
    const P = [];
    const h = sp.height;
    const L = hd && SW.Assets.leaf;
    if (L && ["broadleaf", "pine", "palm", "fern"].indexOf(sp.archetype) >= 0) {
      const A = { pos: [], nor: [], uv: [], col: [], idx: [] };
      let tex = L.broad, solid = null;
      if (sp.archetype === "broadleaf") {
        tex = rng.chance(0.5) ? L.broad : L.willow;
        P.push({ geo: new THREE.CylinderGeometry(h * 0.045, h * 0.09, h * 1.05, 8).translate(0, h * 0.52, 0), mat: trunkMat });
        for (const [bx, bz, a] of [[0.16, 0, 0.6], [-0.12, 0.1, 2.2], [0.02, -0.16, 4.1]]) {   /* limbs */
          const limb = new THREE.CylinderGeometry(h * 0.018, h * 0.03, h * 0.42, 6);
          limb.translate(0, h * 0.21, 0); limb.rotateZ(0.7); limb.rotateY(a); limb.translate(bx * h * 0.2, h * 0.7, bz * h * 0.2);
          P.push({ geo: limb, mat: trunkMat });
        }
        const c1 = new THREE.Vector3(0, h * 1.05, 0), c2 = new THREE.Vector3(h * 0.24, h * 0.86, h * 0.1), c3 = new THREE.Vector3(-h * 0.2, h * 0.9, -h * 0.12);
        crownCards(A, c1, h * 0.42, h * 0.32, h * 0.42, 70, h * 0.36, rng);
        crownCards(A, c2, h * 0.28, h * 0.22, h * 0.28, 30, h * 0.3, rng);
        crownCards(A, c3, h * 0.26, h * 0.2, h * 0.26, 26, h * 0.3, rng);
        solid = lumpy(new THREE.IcosahedronGeometry(h * 0.28, 2), 0.15, rng).translate(0, h * 1.0, 0);   /* dark inner mass */
      } else if (sp.archetype === "pine") {
        tex = L.fan;
        P.push({ geo: new THREE.CylinderGeometry(h * 0.03, h * 0.075, h * 1.02, 8).translate(0, h * 0.51, 0), mat: trunkMat });
        const tiers = 7;
        for (let i = 0; i < tiers; i++) {
          const k = i / (tiers - 1);
          const y = h * (0.28 + k * 0.7), reach = h * (0.42 - k * 0.32), n = Math.round(9 - k * 4);
          for (let j = 0; j < n; j++) {
            const a = (j / n) * Math.PI * 2 + rng.float(-0.3, 0.3) + i * 0.7;
            const dir = new THREE.Vector3(Math.cos(a), -0.28 - k * 0.15, Math.sin(a));
            branchCard(A, new THREE.Vector3(Math.cos(a) * h * 0.02, y, Math.sin(a) * h * 0.02), dir, reach * rng.float(0.85, 1.15), reach * 0.75, 0.45 + 0.55 * k);
          }
        }
        solid = new THREE.ConeGeometry(h * 0.16, h * 0.7, 8).translate(0, h * 0.65, 0);
      } else if (sp.archetype === "palm") {
        tex = L.strip;
        P.push({ geo: new THREE.CylinderGeometry(h * 0.035, h * 0.07, h, 8).translate(0, h / 2, 0).rotateZ(0.12), mat: trunkMat });
        const top = new THREE.Vector3(h * 0.06, h * 0.99, 0);
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2 + rng.float(-0.2, 0.2);
          const out = new THREE.Vector3(Math.cos(a), 0.35, Math.sin(a));
          branchCard(A, top, out, h * 0.32, h * 0.11, 0.9);                                  /* rising half */
          const mid = top.clone().addScaledVector(out.normalize(), h * 0.32);
          branchCard(A, mid, new THREE.Vector3(Math.cos(a), -0.75, Math.sin(a)), h * 0.3, h * 0.1, 0.75);  /* drooping half */
        }
      } else {                                                                                 /* fern rosette */
        tex = L.strip;
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + rng.float(-0.3, 0.3);
          branchCard(A, new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.cos(a), rng.float(0.6, 1.2), Math.sin(a)), h * 0.95, h * 0.17, 0.85);
        }
      }
      const cmat = cardMaterial(tex, sp, sp.glow);
      if (solid) {
        const inner = new THREE.MeshStandardMaterial({ color: sp.leafColor.clone().convertSRGBToLinear().multiplyScalar(0.28), roughness: 0.9 });
        P.push({ geo: solid, mat: inner });
      }
      P.push({ geo: quadsGeo(A), mat: cmat, depth: cmat.userData.depth, keepColor: true });
      for (const part of P) {
        if (part.keepColor) continue;
        const g = part.geo, pos = g.attributes.position;
        g.computeBoundingBox();
        const y0 = g.boundingBox.min.y, y1 = g.boundingBox.max.y;
        const col = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) {
          const t = Math.min(1, (pos.getY(i) - y0) / Math.max(1e-4, y1 - y0) * 1.6);
          col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0.45 + 0.55 * t;
        }
        g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      }
      return P;
    }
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
        biome: planet.biomeKey,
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
    if (SW.Assets && SW.Assets.ready) {
      const M = SW.Assets.models;
      const rockTint = new THREE.Color("#ffffff").lerp(new THREE.Color(T.planet.palette.rock), 0.55).convertSRGBToLinear();
      S.rockModels = ["moon_rock_02", "moon_rock_03", "rock_09"].map((n) => {
        const mat = M[n].mat.clone(); mat.color.copy(rockTint);
        return { geo: M[n].geos[0], mat };
      });
      /* ground cover: ferns + sorrel, tinted toward this world's foliage */
      const leaf = (T.planet.floraSpecies && T.planet.floraSpecies[0]) ? T.planet.floraSpecies[0].leafColor.clone() : new THREE.Color(T.planet.palette.grassHi);
      const real = { lush: 0.25, paradise: 0.25, megaflora: 0.35, ocean: 0.3, swamp: 0.45, frozen: 0.5 }[T.planet.biomeKey];
      const leafTint = new THREE.Color("#ffffff").lerp(leaf, real !== undefined ? real : 0.7).convertSRGBToLinear();
      const fernMat = M.fern_02.mat.clone(); fernMat.color.copy(leafTint);
      const sorrelMat = M.shrub_sorrel_01.mat.clone(); sorrelMat.color.copy(leafTint);
      S.cover = [
        { geo: M.fern_02.geos[0], mat: fernMat, scale: [1.2, 2.4], n: 9 },
        { geo: M.fern_02.geos[1], mat: fernMat, scale: [1.2, 2.4], n: 9 },
        { geo: M.shrub_sorrel_01.geos[1], mat: sorrelMat, scale: [9, 18], n: 6 },
        { geo: M.shrub_sorrel_01.geos[4], mat: sorrelMat, scale: [9, 18], n: 6 },
      ];
      for (const r of S.rockModels) T.sharedGeos.add(r.geo);
      for (const c of S.cover) T.sharedGeos.add(c.geo);
    }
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
        if (part.depth) im.customDepthMaterial = part.depth;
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
    if (density >= 2 && planet.biomeKey !== "barren" && !S.cover) {
      const nGrass = Math.round((160 + density * 60) * (S.cover ? 0 : 1));   /* real plants replace the cone grass */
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

    /* ---------- rocks: photoscanned boulders when HD assets are loaded ---------- */
    const nRocks = rng.int(3, 9);
    const rockModels = S.rockModels;
    const groups = rockModels ? rockModels.map(() => []) : [[]];
    for (let i = 0; i < nRocks; i++) {
      const lx = rng.float(-CH / 2, CH / 2), lz = rng.float(-CH / 2, CH / 2);
      const wx = kx * CH + lx, wz = kz * CH + lz;
      const h = field.height(wx, wz);
      const s = rng.float(0.5, 3.2);
      const mi = rockModels ? rng.weighted([[0, 0.45], [1, 0.35], [2, 0.2]]) : 0;   /* lighter scans more often */
      if (rockModels) {
        const k = (s * 2) / rockModels[mi].geo.userData.size;      /* metres → boulder */
        _dummy.position.set(lx, h - s * 0.18, lz);
        _dummy.rotation.set(rng.float(-0.25, 0.25), rng.angle(), rng.float(-0.25, 0.25));
        _dummy.scale.set(k, k * rng.float(0.7, 1.2), k);
      } else {
        _dummy.position.set(lx, h + 0.1, lz);
        _dummy.rotation.set(rng.angle(), rng.angle(), rng.angle());
        _dummy.scale.set(s, s * rng.float(0.6, 1.1), s);
      }
      if (s > 1.3) T.solids.push({ x: wx, z: wz, r: s * 0.85, chunk: key });
      _dummy.updateMatrix();
      groups[mi].push(_dummy.matrix.clone());
    }
    groups.forEach((mats, mi) => {
      if (!mats.length) return;
      const ri = rockModels
        ? new THREE.InstancedMesh(rockModels[mi].geo, rockModels[mi].mat, mats.length)
        : new THREE.InstancedMesh(S.rockGeo, S.rockMat, mats.length);
      mats.forEach((m, i) => ri.setMatrixAt(i, m));
      ri.instanceMatrix.needsUpdate = true;
      ri.castShadow = true; ri.receiveShadow = true;
      grp.add(ri);
    });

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

  /* ground cover is heavy-ish, so only the 3×3 chunks around the player get it;
     terrain.js adds / removes it as the player moves */
  const COVER_BIOMES = { lush: 1, paradise: 1, megaflora: 1, ocean: 1, swamp: 1, toxic: 1, frozen: 0.35 };
  function coverChunk(T, ch) {
    const S = sessionShared(T);
    if (!S.cover || !COVER_BIOMES[T.planet.biomeKey] || T.planet.flora.level < 2) return null;
    const CH = SW.Terrain.CHUNK, field = T.field;
    const rng = SW.RNG(T.planet.seedStr + ":cover" + ch.kx + "," + ch.kz);
    const g = new THREE.Group();
    const dens = COVER_BIOMES[T.planet.biomeKey] * (0.6 + T.planet.flora.level * 0.2);
    for (const c of S.cover) {
      const n = Math.round(c.n * dens * 2.2);
      const im = new THREE.InstancedMesh(c.geo, c.mat, n);
      let placed = 0;
      for (let i = 0; i < n; i++) {
        const lx = rng.float(-CH / 2, CH / 2), lz = rng.float(-CH / 2, CH / 2);
        const wx = ch.kx * CH + lx, wz = ch.kz * CH + lz;
        const h = field.height(wx, wz);
        if (h < field.waterY + 0.8) continue;
        const sl = Math.abs(field.height(wx + 1.5, wz) - h) + Math.abs(field.height(wx, wz + 1.5) - h);
        if (sl > 1.6) continue;
        _dummy.position.set(lx, h - 0.05, lz);
        _dummy.rotation.set(0, rng.angle(), 0);
        _dummy.scale.setScalar(rng.float(c.scale[0], c.scale[1]));
        _dummy.updateMatrix();
        im.setMatrixAt(placed++, _dummy.matrix);
      }
      im.count = placed;
      im.instanceMatrix.needsUpdate = true;
      im.receiveShadow = true;
      g.add(im);
    }
    ch.group.add(g);
    return g;
  }
  function uncoverChunk(ch) { if (ch.cover) { ch.group.remove(ch.cover); ch.cover = null; } }

  SW.Flora = { species, populateChunk, coverChunk, uncoverChunk };
})(window.SW = window.SW || {});
