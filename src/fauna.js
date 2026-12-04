/* =========================================================================
 *  fauna.js — procedural creatures: per-planet species tables, assembled
 *  body plans (quadruped / biped / hexapod / flyer / swimmer), walk-cycle
 *  animation and living behaviours (graze, flee, hunt, school, soar).
 * ========================================================================= */
(function (SW) {
  "use strict";

  const ROLES = { grazer: "Grazer", skittish: "Prey", predator: "Predator" };

  /* ---- per-planet species table ------------------------------------------ */
  function species(planet) {
    if (planet.faunaSpecies) return planet.faunaSpecies;
    const B = SW.Biomes.get(planet.biomeKey);
    const rng = SW.RNG(planet.seedStr + ":fauna");
    const n = Math.max(0, Math.min(6, planet.fauna.level + rng.int(0, 1)));
    const list = [];
    /* shared per-planet hue family so the ecosystem looks related */
    const familyHue = rng.float(0, 1);
    for (let i = 0; i < n; i++) {
      const plan = rng.weighted(B.fauna.plans);
      const mega = planet.fauna.mega && i === 0 && (plan === "quadruped" || plan === "biped");
      const rarity = i === n - 1 && n > 2 ? "rare" : i >= n - 2 && n > 3 ? "uncommon" : "common";
      const role = plan === "swimmer" ? "grazer"
        : rng.weighted([["grazer", 4], ["skittish", 3], ["predator", planet.fauna.level > 1 ? 2 : 0.4]]);
      const hue = (familyHue + rng.float(-0.09, 0.09) + 1) % 1;
      list.push({
        id: planet.seedStr + ":cs" + i,
        name: SW.Names.creature(rng),
        plan, role, rarity, mega,
        size: rng.float(0.5, 1.9) * (mega ? rng.float(3.2, 5) : 1) * (plan === "flyer" ? 0.6 : 1),
        colorA: new THREE.Color().setHSL(hue, rng.float(0.22, 0.52), rng.float(0.26, 0.48)),
        pattern: rng.weighted([[0, 2], [1, 3], [2, 3]]), patScale: rng.float(3, 7),
        colorB: new THREE.Color().setHSL((hue + rng.float(0.04, 0.12)) % 1, rng.float(0.25, 0.55), rng.float(0.4, 0.62)),
        speed: rng.float(2.2, 5) * (role === "predator" ? 1.5 : 1),
        horns: rng.chance(0.45), ears: rng.chance(0.5), beak: plan === "flyer" || rng.chance(0.2),
        weight: rarity === "common" ? 6 : rarity === "uncommon" ? 2 : 0.5,
        temperament: role === "predator" ? "Hostile when close" : role === "skittish" ? "Timid" : "Docile",
        diet: role === "predator" ? "Carnivore" : rng.pick(["Herbivore", "Grazing flora", "Insect-eater", "Absorbed nutrients"]),
      });
    }
    planet.faunaSpecies = list;
    return list;
  }

  /* ---- organic skin: smooth shading + procedural spots / stripes / mottling,
   *      soft rim light and a lighter underbelly (all in one shared program) */
  function skin(base, accent, sp, rough) {
    const m = new THREE.MeshStandardMaterial({ color: base.clone().convertSRGBToLinear(), roughness: rough });
    m.userData.u = {
      uAccent: { value: accent.clone().convertSRGBToLinear() },
      uPat: { value: sp.pattern || 0 }, uScale: { value: sp.patScale || 4 },
    };
    m.customProgramCacheKey = () => "sw-skin";
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, m.userData.u);
      sh.vertexShader = "varying vec3 vObjP;\nvarying vec3 vObjN;\n" + sh.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\n  vObjP = position; vObjN = normal;");
      sh.fragmentShader = "varying vec3 vObjP;\nvarying vec3 vObjN;\nuniform vec3 uAccent;\nuniform float uPat, uScale;\n" + SW.Shaders.NOISE +
        sh.fragmentShader.replace("#include <color_fragment>",
          "#include <color_fragment>\n" +
          "  { vec3 q = vObjP * uScale;\n" +
          "    float n = swFbm3(q, 4);\n" +
          "    float pat = uPat < 0.5 ? smoothstep(0.55, 0.62, n)\n" +
          "              : uPat < 1.5 ? smoothstep(0.62, 0.7, swNoise3(q * 1.7))\n" +
          "              : smoothstep(0.35, 0.65, sin(q.z * 3.0 + n * 6.0) * 0.5 + 0.5);\n" +
          "    diffuseColor.rgb = mix(diffuseColor.rgb, uAccent * 0.55, pat * 0.7);\n" +
          "    diffuseColor.rgb *= 0.85 + 0.3 * n;\n" +
          "    diffuseColor.rgb = mix(diffuseColor.rgb, uAccent * 1.1, smoothstep(0.1, -0.6, normalize(vObjN).y) * 0.5); }");
    };
    return m;
  }

  /* ---- creature mesh assembly ---------------------------------------------- */
  function buildMesh(sp) {
    const g = new THREE.Group();
    const matA = skin(sp.colorA, sp.colorB, sp, 0.78);
    const matB = skin(sp.colorB, sp.colorA, sp, 0.7);
    const dark = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.6 });
    const s = sp.size;
    const anim = { legs: [], wings: [], tail: null, head: null, plan: sp.plan };

    /* body */
    const body = new THREE.Mesh(new THREE.SphereGeometry(s * 0.55, 24, 18), matA);
    body.scale.set(1, 0.85, sp.plan === "swimmer" ? 1.9 : 1.5);
    const bodyY = sp.plan === "flyer" ? s * 2.2 : sp.plan === "swimmer" ? 0 : s * 0.9;
    body.position.y = bodyY;
    g.add(body);
    anim.body = body; anim.bodyY = bodyY;

    /* head */
    const head = new THREE.Mesh(new THREE.SphereGeometry(s * 0.32, 20, 14), matB);
    head.position.set(0, bodyY + s * 0.28, -s * 0.85);
    g.add(head); anim.head = head;
    for (const e of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(s * 0.07, 12, 8), dark);
      eye.position.set(e * s * 0.16, bodyY + s * 0.36, -s * 1.05);
      g.add(eye);
    }
    if (sp.beak) {
      const beak = new THREE.Mesh(new THREE.ConeGeometry(s * 0.1, s * 0.35, 4), dark);
      beak.rotation.x = -Math.PI / 2;
      beak.position.set(0, bodyY + s * 0.24, -s * 1.2);
      g.add(beak);
    }
    if (sp.horns) for (const e of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(s * 0.06, s * 0.4, 4), matB);
      horn.position.set(e * s * 0.18, bodyY + s * 0.6, -s * 0.85);
      horn.rotation.z = -e * 0.35;
      g.add(horn);
    }
    if (sp.ears) for (const e of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(s * 0.08, s * 0.25, 4), matA);
      ear.position.set(e * s * 0.22, bodyY + s * 0.55, -s * 0.75);
      g.add(ear);
    }

    /* legs */
    const legCount = sp.plan === "quadruped" ? 4 : sp.plan === "biped" ? 2 : sp.plan === "hexapod" ? 6 : 0;
    const legLen = s * (sp.plan === "biped" ? 1.0 : 0.9);
    for (let i = 0; i < legCount; i++) {
      const row = legCount === 2 ? 0 : Math.floor(i / 2) - (legCount === 6 ? 1 : 0.5);
      const side = i % 2 === 0 ? -1 : 1;
      const hip = new THREE.Group();
      hip.position.set(side * s * 0.4, bodyY - s * 0.15, row * s * 0.55);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.08, s * 0.05, legLen, 5), matB);
      leg.position.y = -legLen / 2;
      hip.add(leg);
      g.add(hip);
      anim.legs.push({ hip, phase: (i % 2) * Math.PI + Math.floor(i / 2) * 0.9 });
    }

    /* tail */
    const tail = new THREE.Mesh(new THREE.ConeGeometry(s * 0.14, s * 1.1, 5), matA);
    tail.rotation.x = Math.PI / 2 + 0.5;
    tail.position.set(0, bodyY + s * 0.1, s * 0.95);
    g.add(tail); anim.tail = tail;

    /* wings / fins */
    if (sp.plan === "flyer") {
      for (const e of [-1, 1]) {
        const wing = new THREE.Group();
        wing.position.set(e * s * 0.3, bodyY + s * 0.15, 0);
        const w = new THREE.Mesh(new THREE.BoxGeometry(s * 1.6, s * 0.05, s * 0.65), matB);
        w.position.x = e * s * 0.8;
        wing.add(w);
        g.add(wing);
        anim.wings.push({ wing, side: e });
      }
    } else if (sp.plan === "swimmer") {
      for (const e of [-1, 1]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(s * 0.7, s * 0.04, s * 0.4), matB);
        fin.position.set(e * s * 0.55, 0, -s * 0.2);
        fin.rotation.z = e * 0.4;
        g.add(fin);
      }
      const tf = new THREE.Mesh(new THREE.BoxGeometry(s * 0.06, s * 0.6, s * 0.5), matB);
      tf.position.set(0, 0, s * 1.15);
      g.add(tf); anim.tailFin = tf;
    }

    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.userData.anim = anim;
    g.userData.groundOffset = legCount ? legLen + s * 0.05 : 0;
    return g;
  }

  /* ---- spawner + behaviours -------------------------------------------------- */
  function createManager(T, parent) {
    const planet = T.planet;
    const list = species(planet);
    const M = { creatures: [], parent, T, planet, schoolDrift: new THREE.Vector3(1, 0, 0) };
    const maxAlive = planet.fauna.level === 0 ? 0 : 4 + planet.fauna.level * 2.5;

    M.spawnOne = function (center, rng) {
      if (!list.length) return;
      const sp = rng.weighted(list.map((s) => [s, s.weight]));
      const a = rng.angle(), d = rng.float(35, 95);
      const x = center.x + Math.cos(a) * d, z = center.z + Math.sin(a) * d;
      const h = T.field.height(x, z);
      if (sp.plan === "swimmer" && T.field.waterY < h + 1) return;     /* needs water */
      if (sp.plan !== "swimmer" && sp.plan !== "flyer" && h < T.field.waterY) return;
      const mesh = buildMesh(sp);
      const y = sp.plan === "swimmer"
        ? Math.min(T.field.waterY - 1.5, h + 2)
        : sp.plan === "flyer" ? h + rng.float(8, 20) : h + mesh.userData.groundOffset;
      mesh.position.set(x, y, z);
      parent.add(mesh);
      M.creatures.push({
        mesh, sp, vel: new THREE.Vector3(), heading: rng.angle(),
        state: "wander", stateT: rng.float(0, 3), animT: rng.float(0, 9),
        scanned: false,
      });
    };

    const _v = new THREE.Vector3();

    M.update = function (dt, playerPos, rng, hooks) {
      /* population upkeep */
      if (M.creatures.length < maxAlive && rng.chance(0.04)) M.spawnOne(playerPos, rng);
      for (let ci = M.creatures.length - 1; ci >= 0; ci--) {
        const c = M.creatures[ci];
        const m = c.mesh, sp = c.sp;
        const distP = m.position.distanceTo(playerPos);
        if (distP > 150) {                                 /* despawn far away */
          parent.remove(m); SW.Engine.disposeGroup(m);
          M.creatures.splice(ci, 1);
          continue;
        }
        c.animT += dt; c.stateT -= dt;

        /* -------- decide state -------- */
        if (sp.role === "skittish" && distP < 14) { c.state = "flee"; c.stateT = 2; }
        else if (sp.role === "predator") {
          if (distP < 16) { c.state = "attack"; }
          else if (c.state !== "hunt" || c.stateT < 0) {
            /* hunt nearest grazer */
            let best = null, bd = 60;
            for (const o of M.creatures) {
              if (o === c || o.sp.role === "predator" || o.sp.plan === "swimmer" || o.sp.plan === "flyer") continue;
              const d = m.position.distanceTo(o.mesh.position);
              if (d < bd) { bd = d; best = o; }
            }
            if (best) { c.state = "hunt"; c.target = best; c.stateT = 4; }
            else { c.state = "wander"; c.stateT = 3; }
          }
        } else if (c.stateT < 0) {
          c.state = rng.chance(0.35) && sp.role === "grazer" ? "graze" : "wander";
          c.stateT = rng.float(2, 6);
          c.heading += rng.float(-1.4, 1.4);
        }

        /* -------- move by state -------- */
        let speed = sp.speed;
        if (c.state === "graze") speed = 0;
        else if (c.state === "flee") {
          c.heading = Math.atan2(m.position.x - playerPos.x, m.position.z - playerPos.z);
          speed = sp.speed * 2.1;
        } else if (c.state === "hunt" && c.target) {
          const t = c.target.mesh.position;
          c.heading = Math.atan2(t.x - m.position.x, t.z - m.position.z);
          speed = sp.speed * 1.7;
          if (m.position.distanceTo(t) < sp.size * 1.4) { c.state = "wander"; c.stateT = 4; }
        } else if (c.state === "attack") {
          c.heading = Math.atan2(playerPos.x - m.position.x, playerPos.z - m.position.z);
          speed = sp.speed * 2;
          if (distP < sp.size * 1.6 + 1.2 && hooks && hooks.onPredatorHit) {
            hooks.onPredatorHit(sp, dt);
          }
        }

        const dx = Math.sin(c.heading) * speed * dt;
        const dz = Math.cos(c.heading) * speed * dt;
        m.position.x += dx; m.position.z += dz;

        /* -------- altitude per plan -------- */
        const gh = T.field.height(m.position.x, m.position.z);
        if (sp.plan === "flyer") {
          const targetY = gh + 12 + Math.sin(c.animT * 0.6) * 5;
          m.position.y += (targetY - m.position.y) * dt;
        } else if (sp.plan === "swimmer") {
          /* stay underwater; gentle schooling drift */
          if (c.animT % 6 < 0.02) M.schoolDrift.set(rng.float(-1, 1), 0, rng.float(-1, 1)).normalize();
          m.position.x += M.schoolDrift.x * dt * 2;
          m.position.z += M.schoolDrift.z * dt * 2;
          const ceilY = T.field.waterY - 1.2;
          const floorY = T.field.height(m.position.x, m.position.z) + 1;
          m.position.y = Math.max(Math.min(m.position.y + Math.sin(c.animT) * dt, ceilY), Math.min(floorY, ceilY));
          if (floorY > ceilY) { m.position.x -= dx * 2; m.position.z -= dz * 2; } /* beached — back up */
        } else {
          const gy = gh + m.userData.groundOffset;
          if (gh < T.field.waterY) { m.position.x -= dx * 2; m.position.z -= dz * 2; c.heading += Math.PI * 0.5; }
          else m.position.y += (gy - m.position.y) * Math.min(1, dt * 8);
        }
        m.rotation.y = c.heading + Math.PI;

        /* -------- animation -------- */
        const anim = m.userData.anim;
        const gait = speed > 0.1 ? c.animT * (4 + speed * 0.8) : 0;
        for (const l of anim.legs) l.hip.rotation.x = speed > 0.1 ? Math.sin(gait + l.phase) * 0.55 : 0;
        if (anim.body) anim.body.position.y = anim.bodyY + (speed > 0.1 ? Math.abs(Math.sin(gait)) * sp.size * 0.06 : 0);
        if (anim.tail) anim.tail.rotation.y = Math.sin(c.animT * 2) * 0.25;
        if (anim.head) anim.head.rotation.x = c.state === "graze" ? 0.6 + Math.sin(c.animT * 1.5) * 0.1 : 0;
        for (const w of anim.wings) w.wing.rotation.z = Math.sin(c.animT * 9) * 0.6 * w.side;
        if (anim.tailFin) anim.tailFin.rotation.y = Math.sin(c.animT * 5) * 0.5;
      }
    };

    M.dispose = function () {
      for (const c of M.creatures) { parent.remove(c.mesh); SW.Engine.disposeGroup(c.mesh); }
      M.creatures.length = 0;
    };
    return M;
  }

  SW.Fauna = { species, buildMesh, createManager, ROLES };
})(window.SW = window.SW || {});
