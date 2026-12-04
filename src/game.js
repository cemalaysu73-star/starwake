/* =========================================================================
 *  game.js — the orchestrator. Owns game state, the mode machine
 *  (FOOT ⇄ ATMO ⇄ SPACE, STATION, DEAD, + photo mode), transitions,
 *  combat/warden/beacon hooks, the journey, saving and the frame loop.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const G = {
    mode: "SPACE", galaxySeed: "starwake", sysIndex: 0,
    units: 2500, elapsed: 0, dead: false, photo: null,
    upgrades: { owned: {} }, visited: {}, looted: {},
    stats: { warps: 0, planetfalls: 0, kills: 0, beacons: 0, wardens: 0 },
    surf: null, lastSaveT: 0, noPause: false, started: false, lampOn: false,
  };
  SW.Game = G;

  const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const lin = (c) => SW.Shaders.lin(c);
  const gameplayModes = { FOOT: 1, ATMO: 1, SPACE: 1 };
  const shieldMax = () => 100 * (G.upgrades.armor || 1);

  /* ======================= INIT ======================= */
  G.init = function (seed, saved) {
    const E = SW.Engine.init(document.getElementById("game"));
    SW.Input.setup(E.renderer.domElement);
    const tryLock = () => { if (!SW.HUD.openPanel && G.mode !== "STATION" && !G.dead) SW.Input.lock(); };
    E.renderer.domElement.addEventListener("click", tryLock);
    document.getElementById("pause").addEventListener("click", tryLock);

    G.galaxySeed = seed || "starwake";
    G.suit = SW.Survival.createSuit();
    G.playerState = SW.Player.createState();
    G.inv = SW.Inventory.create(24);
    G.shipInv = SW.Inventory.create(15);
    G.discoveries = SW.Scanner.createRegistry();
    G.upgrades = { jetpack: 1, hazard: 1, shield: 1, sprint: 1, mining: 1, scan: 1, engine: 1, pulse: 1, guns: 1, armor: 1, slots: 0, owned: {} };
    G.ship = SW.Ship.createState(G.galaxySeed);
    G.ship.shieldS = 100; G.ship.hull = 100; G.ship.lastHit = -99;

    if (saved) {
      G.sysIndex = saved.sysIndex || 0;
      G.units = saved.units || 2500;
      G.discoveries = Object.assign(SW.Scanner.createRegistry(), saved.discoveries);
      G.visited = saved.visited || {};
      G.stats = Object.assign(G.stats, saved.stats || {});
      G.looted = saved.looted || {};
      for (const uid of saved.upgradesOwned || []) {
        const u = SW.Items.UPGRADES[uid];
        if (u) { G.upgrades.owned[uid] = true; u.apply(G); }
      }
      G.inv = SW.Inventory.create(Math.max(24, saved.invSize || 24));
      (saved.inv || []).forEach((s, i) => { if (s && i < G.inv.size && SW.Items.get(s.id)) G.inv.slots[i] = s; });
      (saved.shipInv || []).forEach((s, i) => { if (s && i < G.shipInv.size && SW.Items.get(s.id)) G.shipInv.slots[i] = s; });
      if (saved.ship) { G.ship.launchFuel = saved.ship.lift; G.ship.shieldS = saved.ship.shield; G.ship.hull = saved.ship.hull; }
    } else {
      /* stranded: no lift charge in the thrusters — the first goal is to make one */
      SW.Inventory.add(G.inv, "carbon", 15);
      SW.Inventory.add(G.inv, "oxygen", 45);
      SW.Inventory.add(G.inv, "ionite", 30);
      SW.Inventory.add(G.inv, "ration", 1);
      SW.Inventory.add(G.shipInv, "deuterium", 30);
      G.ship.launchFuel = 0;
    }

    /* world lights (persist across scenes so shaders never recompile mid-game) */
    G.dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
    G.dirLight.castShadow = true;
    G.dirLight.shadow.mapSize.set(2048, 2048);
    Object.assign(G.dirLight.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 1, far: 1200 });
    G.dirLight.shadow.bias = -0.0004;
    G.dirLight.shadow.normalBias = 0.5;
    G.dirTarget = new THREE.Object3D();
    G.dirLight.target = G.dirTarget;
    G.hemi = new THREE.HemisphereLight(0x8899cc, 0x334, 0.5);
    G.ambient = new THREE.AmbientLight(0xffffff, 0.3);
    G.lamp = new THREE.SpotLight(0xfff0dc, 0, 75, 0.55, 0.55, 1.2);
    G.lampTarget = new THREE.Object3D();
    G.lamp.target = G.lampTarget;
    E.scene.add(G.dirLight, G.dirTarget, G.hemi, G.ambient, G.lamp, G.lampTarget);

    /* ship laser beams (two, from the wing roots) */
    G.beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.4, 3.2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    G.beams = [0, 1].map(() => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 1, 6, 1, true), G.beamMat);
      b.visible = false; E.scene.add(b); return b;
    });

    G.trails = SW.Ship.createTrails(E.scene);
    G.shake = 0;
    SW.HUD.init(G);
    SW.Objectives.init(saved && saved.objectives, (o) => {
      G.units += o.reward;
      SW.HUD.discovery({ kind: o.kind, name: o.title, reward: o.reward, sub: o.next ? "NEXT · " + o.next.title.toUpperCase() : null });
      G.saveNow();
    });

    loadSystem(G.sysIndex, true);
    const start = saved
      ? (saved.landedPlanet >= 0 ? G.sys.planets[saved.landedPlanet] : null)
      : pickStartPlanet(G.sys);
    if (start) startOnPlanet(start, !saved);
    else { G.mode = "SPACE"; SW.HUD.setMode("SPACE"); }

    SW.HUD.setUnits(G.units);
    {
      const vis = G.space.group.visible;
      G.space.group.visible = true;
      try { E.renderer.compile(E.scene, E.camera); } catch (err) { /* best effort */ }
      G.space.group.visible = vis;
    }
    G.running = true;
    G._step = loop;
    requestAnimationFrame(loop);
  };

  function pickStartPlanet(sys) {
    let best = sys.planets[0], bs = -1e9;
    for (const p of sys.planets) {
      if (p.gas) continue;
      const s = -Math.max(p.hazard.day, p.hazard.night) * 2 + p.flora.level * 0.6 + p.fauna.level * 0.6 - p.sentinel.level * 0.4 + (p.waterLevel >= 0 ? 0.5 : 0);
      if (s > bs) { bs = s; best = p; }
    }
    return best;
  }

  /* point the ship's nose (−Z) at a target; Object3D.lookAt aims +Z */
  function faceShip(target) {
    const m = G.ship.mesh;
    m.lookAt(_v3.copy(m.position).multiplyScalar(2).sub(target));
  }

  /* ======================= SYSTEMS ======================= */
  function loadSystem(index, first) {
    const E = SW.Engine;
    if (G.preSurf) { disposeSurface(G.preSurf); G.preSurf = null; }
    if (G.space) { E.scene.remove(G.space.group); G.space.dispose(); }
    if (G.combat) G.combat.dispose();
    G.sysIndex = index;
    G.sys = SW.Universe.system(G.galaxySeed, index);
    G.space = SW.Space.build(G.sys);
    E.scene.add(G.space.group);
    G.combat = SW.Combat.create(E.scene, G.sys);
    G.visited[index] = true;
    G.stationStock = SW.Trade.stock(G.sys);

    const p0 = G.sys.planets[0];
    _v1.copy(p0.worldPos).normalize();
    G.ship.mesh.position.copy(p0.worldPos).addScaledVector(_v1, -(p0.radius * 3.4));
    G.ship.mesh.position.y += p0.radius * 0.6;
    faceShip(p0.worldPos);
    G.ship.vel.set(0, 0, 0);
    G.ship.landed = false;
    if (!G.ship.mesh.parent) E.scene.add(G.ship.mesh);

    E.scene.fog = null;
    const d = SW.Scanner.register(G.discoveries, "systems", G.sys.seed, { name: G.sys.name, kind: "systems" });
    if (d && !first) { d.reward = 1500; G.units += 1500; SW.HUD.discovery(d); }
    if (!first) SW.HUD.banner(G.sys.name, G.sys.star.label + " · " + G.sys.faction.name + " space");
    updateChaseCamera(1, true);
  }

  G.warpTo = function (target) {
    if (G.mode !== "SPACE") { SW.HUD.toast("You can only jump from open space", "bad"); SW.Audio.play("denied"); return; }
    const has = SW.Inventory.remove(G.shipInv, "jumpCore", 1) || SW.Inventory.remove(G.inv, "jumpCore", 1);
    if (!has) { SW.HUD.toast("A Jump Core is required", "bad"); SW.Audio.play("denied"); return; }
    SW.HUD.closePanels();
    SW.Audio.play("warp");
    G.stats.warps++;
    G.transition = true;
    if (SW.Engine.post) SW.Engine.post.flash([1.4, 1.2, 1.6], 1);
    SW.HUD.fade(() => {
      loadSystem(target);
      G.transition = false;
      SW.Objectives.event({ type: "warp" }, G);
      G.saveNow();
    }, 900);
  };

  /* ======================= SURFACE SESSIONS ======================= */
  /* build a surface session; hidden surfaces are pre-loaded while you approach */
  function makeSurface(planet) {
    const E = SW.Engine;
    const root = new THREE.Group();
    root.visible = false;
    E.scene.add(root);
    const T = SW.Terrain.createSurface(planet, root);
    const sky = SW.Sky.create(planet, G.sys);
    root.add(sky.group);
    return {
      root, T, sky, planet,
      weather: SW.Weather.create(planet, root),
      fauna: SW.Fauna.createManager(T, root),
      mining: SW.Mining.create(root),
      scanner: SW.Scanner.create(root),
      wardens: SW.Wardens.create(T, root, planet),
      poi: SW.POI.create(T, root, planet, G.looted),
      fx: SW.Combat.createFX(root),
      heightAt: T.field.height,
      rng: SW.RNG(planet.seedStr + ":live"),
      lastAlert: 0,
    };
  }

  function activateSurface(surf) {
    const E = SW.Engine, planet = surf.planet;
    G.surf = surf;
    surf.root.visible = true;
    G.planet = planet;
    G.planetIdx = planet.idx;
    G.space.group.visible = false;
    G.combat.clear();
    E.scene.fog = new THREE.FogExp2(lin(planet.palette.fog), 0.0006);
    if (E.post) {
      const f = lin(planet.palette.fog), avg = (f.r + f.g + f.b) / 3 || 1;
      const k = planet.biomeKey === "glitch" ? 0.3 : 0.12;
      E.post.grade([1 + (f.r / avg - 1) * k, 1 + (f.g / avg - 1) * k, 1 + (f.b / avg - 1) * k], [0.004, 0.004, 0.008], planet.biomeKey === "glitch" ? 1.35 : 1.14);
    }
  }

  /* hide the active surface but keep it loaded (fast return from orbit) */
  function deactivateSurface() {
    const E = SW.Engine, s = G.surf;
    if (!s) return;
    s.root.visible = false;
    s.mining.beam.visible = false; s.mining.impact.visible = false;
    E.scene.fog = null;
    G.surf = null;
    G.space.group.visible = true;
    G.lamp.intensity = 0;
    if (E.post) E.post.grade([1, 1, 1.02], [0, 0, 0.004], 1.1);
    if (G.preSurf && G.preSurf !== s) disposeSurface(G.preSurf);
    G.preSurf = s;
  }

  function disposeSurface(s) {
    if (!s) return;
    s.T.dispose(); s.sky.dispose(); s.weather.dispose(); s.fauna.dispose();
    s.mining.dispose(); s.scanner.clearMarkers(); s.wardens.dispose(); s.poi.dispose(); s.fx.dispose();
    SW.Engine.scene.remove(s.root);
    SW.Engine.disposeGroup(s.root);
  }

  function buildSurface(planet) { activateSurface(makeSurface(planet)); }

  function destroySurface() {
    const s = G.surf;
    deactivateSurface();
    if (G.preSurf === s) G.preSurf = null;
    disposeSurface(s);
  }

  /* build the near field before the first frame so we never see a void */
  function primeTerrain(x, z) {
    const T = G.surf.T;
    T.update(x, z, 0);
    while (T.queue.length > 24) T.pump(1);
  }

  function registerPlanet(planet) {
    const d = SW.Scanner.register(G.discoveries, "planets", planet.seedStr, {
      name: planet.name, type: planet.typeLabel, system: G.sys.name, kind: "planets",
    });
    if (d) {
      d.reward = Math.round(2200 * G.upgrades.scan);
      G.units += d.reward;
      setTimeout(() => SW.HUD.discovery(d), 1600);
    }
  }

  /* find flat dry ground near (x,z) */
  function findLandingSpot(x0, z0, surf) {
    const s = surf || G.surf, sol = s.T.solids, fl = s.T.floraColliders;
    const clear = (x, z) => {
      for (const o of sol) if (o.r > 0 && Math.hypot(o.x - x, o.z - z) < o.r + 9) return false;
      for (const f of fl) if (f.species.mega && Math.hypot(f.pos.x - x, f.pos.z - z) < f.r + 18) return false;
      return true;
    };
    for (let pass = 0; pass < 2; pass++)
      for (let r = 0; r < 300; r += 12)
        for (let a = 0; a < Math.PI * 2; a += 0.35) {
          const x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r;
          const h = s.heightAt(x, z);
          if (h < s.T.field.waterY + 1.5) continue;
          const sl = Math.abs(s.heightAt(x + 4, z) - h) + Math.abs(s.heightAt(x, z + 4) - h);
          if (sl < 2.2 && (pass === 1 || clear(x, z))) return { x, z, h };
        }
    return { x: x0, z: z0, h: Math.max(s.heightAt(x0, z0), s.T.field.waterY + 1) };
  }

  /* begin (or resume) the game standing next to the landed ship */
  function startOnPlanet(planet, fresh) {
    buildSurface(planet);
    primeTerrain(0, 0);
    while (G.surf.T.queue.length) G.surf.T.pump(50);
    const spot = findLandingSpot(0, 0);
    primeTerrain(spot.x, spot.z);
    const m = G.ship.mesh;
    m.position.set(spot.x, spot.h + 2.4, spot.z);
    m.rotation.set(0, 0.6, 0);
    G.ship.vel.set(0, 0, 0); G.ship.throttle = 0; G.ship.landed = true;
    placePlayerBesideShip();
    G.mode = "FOOT";
    SW.HUD.setMode("FOOT");
    registerPlanet(planet);
    SW.HUD.banner(planet.name, planet.typeLabel + " · " + planet.hazard.label + " · " + planet.weather.word);
    if (fresh) setTimeout(() => SW.HUD.toast("Your ship's lift thrusters are empty. Follow the Journey (top-left) to get airborne."), 2600);
  }

  function placePlayerBesideShip() {
    const s = G.surf, m = G.ship.mesh;
    _v1.set(1, 0, 0).applyQuaternion(m.quaternion);
    const px = m.position.x + _v1.x * 6, pz = m.position.z + _v1.z * 6;
    G.playerState.pos.set(px, s.heightAt(px, pz), pz);
    G.playerState.vel.set(0, 0, 0);
    G.playerState.yaw = Math.atan2(-(m.position.x - px), -(m.position.z - pz)) + 0.5;
    G.playerState.pitch = 0.05;
    G.lastLand = { pos: G.playerState.pos.clone() };
  }

  /* ---- seamless planetfall ---------------------------------------------
   * The surface is pre-loaded while you approach. Diving in, you punch
   * through a bright cloud layer: at its densest the space scene is swapped
   * for the surface and you keep flying — same heading, same speed — then
   * the clouds thin out below you. Climbing out reverses it: the sky goes
   * black, stars come out, and you break into orbit.                     */
  const _qa = new THREE.Quaternion(), _yAxis = new THREE.Vector3(0, 1, 0);

  function preloadSurface(planet, dt) {
    if (G.preSurf && G.preSurf.planet !== planet && !G.entry) { disposeSurface(G.preSurf); G.preSurf = null; }
    if (planet && !G.preSurf) G.preSurf = makeSurface(planet);
    if (G.preSurf && G.preSurf.planet === planet) {
      const S = G.preSurf;
      if (!S.spot) S.spot = quickSpot(S);
      S.T.update(S.spot.x, S.spot.z, 0, true);
      S.T.pump(2.5);
      S.warmT = (S.warmT || 0) + (dt || 0);
      if (S.warmT > 0.25) { S.warmT = 0; warmSurface(S); }
    }
  }

  /* draw the hidden surface into a tiny offscreen target so its geometry and
     shader variants reach the GPU during the approach, not on the swap frame */
  function warmSurface(S) {
    const E = SW.Engine;
    if (!G.warmRT) {
      G.warmRT = new THREE.WebGLRenderTarget(4, 4);
      G.warmCam = new THREE.PerspectiveCamera(120, 1, 1, 20000);
    }
    const cam = G.warmCam;
    cam.position.set(S.spot.x, Math.max(S.spot.h, S.T.field.waterY) + 650, S.spot.z);
    cam.lookAt(S.spot.x, S.spot.h, S.spot.z - 300);
    const spaceVis = G.space.group.visible, fog = E.scene.fog;
    if (!S.warmFog) S.warmFog = new THREE.FogExp2(lin(S.planet.palette.fog), 0.0006);
    G.space.group.visible = false; S.root.visible = true; E.scene.fog = S.warmFog;
    const prev = E.renderer.getRenderTarget();
    E.renderer.setRenderTarget(G.warmRT);
    E.renderer.render(E.scene, cam);
    E.renderer.setRenderTarget(prev);
    S.root.visible = false; G.space.group.visible = spaceVis; E.scene.fog = fog;
  }

  /* a flat, dry landing site found from heights alone (no chunks needed) */
  function quickSpot(S) {
    for (let r = 0; r < 900; r += 30)
      for (let a = 0; a < Math.PI * 2; a += 0.5) {
        const x = Math.cos(a) * r, z = Math.sin(a) * r, h = S.heightAt(x, z);
        if (h < S.T.field.waterY + 2) continue;
        if (Math.abs(S.heightAt(x + 6, z) - h) + Math.abs(S.heightAt(x, z + 6) - h) < 3) return { x, z, h };
      }
    return { x: 0, z: 0, h: Math.max(S.heightAt(0, 0), S.T.field.waterY + 1) };
  }

  function enterAtmosphere(planet) {
    if (G.entry || G.exit) return;
    G.entry = { planet, t: 0, swapped: false, color: lin(planet.palette.skyHorizon).lerp(new THREE.Color(1, 1, 1), 0.35) };
    SW.Audio.play("land");
  }

  function swapIntoSurface(e) {
    const planet = e.planet;
    if (!G.preSurf || G.preSurf.planet !== planet) { if (G.preSurf) disposeSurface(G.preSurf); G.preSurf = makeSurface(planet); }
    const surf = G.preSurf;
    G.preSurf = null;
    const T = surf.T;
    const spot = surf.spot || (surf.spot = quickSpot(surf));
    T.update(spot.x, spot.z, 0, false);          /* builds the far ring only if pre-loading never got that far */
    T.pump(8);
    /* keep pitch & heading relative to the planet's local "up" */
    const m = G.ship.mesh;
    const up = _v1.copy(m.position).sub(planet.worldPos).normalize();
    _qa.setFromUnitVectors(up, _yAxis);
    m.quaternion.premultiply(_qa);
    _v2.set(0, 0, -1).applyQuaternion(m.quaternion);
    const pitch = Math.max(-0.55, Math.min(0.2, Math.asin(Math.max(-1, Math.min(1, _v2.y)))));
    const yaw = Math.atan2(-_v2.x, -_v2.z);
    m.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, "YXZ"));
    const speed = Math.min(Math.max(G.ship.vel.length(), 120), 260);
    _v2.set(0, 0, -1).applyQuaternion(m.quaternion);
    m.position.set(spot.x, Math.max(spot.h, T.field.waterY) + 640, spot.z);   /* right over the streamed-in area */
    G.ship.vel.copy(_v2).multiplyScalar(speed);
    if (G.ship.ang) { G.ship.ang.p = G.ship.ang.y = G.ship.ang.r = 0; }
    G.ship.landed = false;
    activateSurface(surf);
    surf.T.update(m.position.x, m.position.z, 0, false);
    G.trails.clear();
    G.mode = "ATMO";
    SW.HUD.setMode("ATMO");
    SW.HUD.approach(null);
    G.stats.planetfalls++;
    SW.HUD.banner(planet.name, planet.typeLabel + " · " + planet.hazard.label + " · " + planet.weather.word);
    registerPlanet(planet);
    G.saveNow();
  }

  function leaveAtmosphere() {
    if (G.exit || G.entry) return;
    G.exit = { t: 0, swapped: false, color: lin(G.planet.palette.skyHorizon).multiplyScalar(0.6) };
  }

  function swapIntoSpace(e) {
    const planet = G.planet;
    const m = G.ship.mesh;
    /* emerge over the day side, heading preserved relative to "up" */
    const up = _v1.copy(G.space.sun.position).sub(planet.worldPos).normalize()
      .applyAxisAngle(_yAxis, 0.6).add(new THREE.Vector3(0, 0.35, 0)).normalize();
    deactivateSurface();
    _qa.setFromUnitVectors(_yAxis, up);
    m.quaternion.premultiply(_qa);
    m.position.copy(planet.worldPos).addScaledVector(up, planet.radius * 1.7);   /* well above the entry trigger */
    _v2.set(0, 0, -1).applyQuaternion(m.quaternion);
    if (_v2.dot(up) < 0.25) {                 /* make sure we're actually climbing away */
      _v2.addScaledVector(up, 0.6).normalize();
      faceShip(_v3.copy(m.position).add(_v2));
    }
    G.ship.vel.copy(_v2).multiplyScalar(Math.max(160, G.ship.vel.length()));
    G.trails.clear();
    G.mode = "SPACE";
    SW.HUD.setMode("SPACE");
    G.planet = null; G.planetIdx = -1;
    SW.Objectives.event({ type: "orbit" }, G);
    G.saveNow();
  }

  /* drives both transitions; runs every frame */
  function tickTransitions(dt) {
    const post = SW.Engine.post;
    const e = G.entry || G.exit;
    if (!e) return;
    e.t += dt;
    const IN = G.entry ? 0.75 : 0.55, OUT = G.entry ? 1.25 : 0.9;
    let w;
    if (e.t < IN) w = Math.pow(e.t / IN, 1.6);
    else {
      if (!e.swapped) { e.swapped = true; if (G.entry) swapIntoSurface(e); else swapIntoSpace(e); }
      w = Math.max(0, 1 - (e.t - IN) / OUT);
    }
    G.cloudFog = G.entry ? w : 0;
    G.shake = Math.max(G.shake, w * (G.entry ? 0.9 : 0.4));
    if (post) { post.uniforms.uFlashCol.value.set(e.color.r * 1.4, e.color.g * 1.4, e.color.b * 1.4); post.uniforms.uFlash.value = w * 0.96; }
    if (e.t >= IN + OUT) { G.entry = null; G.exit = null; G.cloudFog = 0; }
  }

  function landShip() {
    const s = G.surf, m = G.ship.mesh;
    const gh = s.heightAt(m.position.x, m.position.z);
    if (gh < s.T.field.waterY + 1) { SW.HUD.toast("Can't land on liquid", "bad"); SW.Audio.play("denied"); return; }
    m.position.y = gh + 2.4;
    _v1.set(0, 0, -1).applyQuaternion(m.quaternion);
    m.rotation.set(0, Math.atan2(-_v1.x, -_v1.z), 0);
    G.ship.vel.set(0, 0, 0); G.ship.throttle = 0; G.ship.landed = true;
    SW.Audio.play("land");
    placePlayerBesideShip();
    G.mode = "FOOT";
    SW.HUD.setMode("FOOT");
    G.saveNow();
  }

  function boardShip() {
    if (G.ship.launchFuel < 25) {
      if (G.useItem("liftCharge") || G.useItem("liftCharge", true)) { /* consumed one */ }
      else {
        SW.HUD.toast("Lift thrusters empty — fabricate a <b>Lift Charge</b> (30 Ferrox + 40 Carbon) in the inventory <kbd>I</kbd>", "bad");
        SW.Audio.play("denied");
        return;
      }
    }
    G.ship.launchFuel -= 25;
    G.ship.landed = false;
    G.ship.vel.set(0, 45, 0);
    G.ship.mesh.position.y += 3;
    G.ship.throttle = 0.4;
    G.mode = "ATMO";
    SW.HUD.setMode("ATMO");
    SW.Audio.play("launch");
  }

  /* ======================= ITEMS ======================= */
  G.useItem = function (id, fromShip) {
    const inv = fromShip ? G.shipInv : G.inv;
    const p = SW.Items.PRODUCTS[id];
    const take = (n) => SW.Inventory.remove(inv, id, n || 1);
    if (id === "oxygen") {
      if (G.suit.lifeSupport > 95 || !take(15)) return false;
      G.suit.lifeSupport = 100; SW.HUD.toast("Life support recharged"); SW.Audio.play("yield"); return true;
    }
    if (id === "ionite") {
      if (G.suit.hazard > 95 || !take(12)) return false;
      G.suit.hazard = 100; SW.HUD.toast("Hazard lining recharged"); SW.Audio.play("yield"); return true;
    }
    if (!p || !p.use) return false;
    if (p.use === "lift") { if (G.ship.launchFuel >= 100 || !take()) return false; G.ship.launchFuel = 100; SW.HUD.toast("Lift thrusters fuelled"); }
    else if (p.use === "heal") { if (G.suit.health >= 100 || !take()) return false; G.suit.health = Math.min(100, G.suit.health + 45); SW.HUD.toast("+45 health"); }
    else if (p.use === "gel") { if (!take()) return false; G.suit.hazard = 100; G.suit.shield = 100 * G.upgrades.shield; SW.HUD.toast("Suit shielding restored"); }
    else if (p.use === "shipShield") { if (!take()) return false; G.ship.shieldS = shieldMax(); SW.HUD.toast("Ship shields restored"); }
    else if (p.use === "hull") { if (G.ship.hull >= 100 * G.upgrades.armor || !take()) return false; G.ship.hull = Math.min(100 * G.upgrades.armor, G.ship.hull + 35); SW.HUD.toast("Hull repaired +35"); }
    else return false;
    SW.Audio.play("yield");
    return true;
  };
  G.onCraft = function () { /* journey polls inventory; nothing extra needed */ };

  function giveItem(id, qty, quiet) {
    let left = SW.Inventory.add(G.inv, id, qty);
    if (left > 0) left = SW.Inventory.add(G.shipInv, id, left);
    const got = qty - left;
    const item = SW.Items.get(id);
    if (got > 0 && !quiet) { SW.HUD.toast("+" + got + " " + item.name); SW.Audio.play("yield"); }
    if (left > 0 && (!G._fullT || G.elapsed - G._fullT > 4)) { G._fullT = G.elapsed; SW.HUD.toast("Inventory full — sell or move items", "bad"); }
    return got;
  }

  /* ======================= STATION ======================= */
  function dock() {
    if (G.transition) return;
    G.transition = true;
    SW.Audio.play("dock");
    SW.HUD.fade(() => {
      G.mode = "STATION";
      G.ship.vel.set(0, 0, 0); G.ship.throttle = 0;
      G.combat.clear();
      SW.HUD.setMode("STATION");
      SW.HUD.approach(null);
      SW.HUD.interact(null);
      SW.Input.unlock();
      renderStation();
      SW.HUD.togglePanel("station");
      SW.Objectives.event({ type: "dock" }, G);
      G.saveNow();
      G.transition = false;
    }, 400);
  }

  const repairCost = () => Math.round(Math.max(0, 100 * G.upgrades.armor - G.ship.hull) * 45 + Math.max(0, shieldMax() - G.ship.shieldS) * 8 + Math.max(0, 100 - G.ship.launchFuel) * 10);

  function stationExit() {
    SW.HUD.closePanels();
    SW.HUD.fade(() => {
      _v1.set(0, 0, -1).applyQuaternion(G.space.station.quaternion);
      G.ship.mesh.position.copy(G.space.stationDock).addScaledVector(_v1, 260);
      faceShip(_v2.copy(G.ship.mesh.position).addScaledVector(_v1, 500));
      G.ship.vel.copy(_v1).multiplyScalar(70);
      G.mode = "SPACE";
      SW.HUD.setMode("SPACE");
      updateChaseCamera(1, true);
      SW.Input.lock();
    }, 300);
  }

  function renderStation() {
    SW.HUD.renderStation(G, {
      buy(offer) {
        if (G.units < offer.price) return SW.Audio.play("denied");
        if (giveItem(offer.id, 1, true) < 1) return SW.Audio.play("denied");
        G.units -= offer.price; offer.qty--;
        SW.Audio.play("buy"); renderStation();
      },
      sell(inv, id, total, price) {
        SW.Inventory.remove(inv, id, total);
        G.units += price * total;
        SW.Audio.play("buy");
        SW.HUD.toast("+" + SW.HUD.CR(price * total));
        renderStation();
      },
      upgrade(uid, u) {
        if (G.units < u.cost || G.upgrades.owned[uid]) return SW.Audio.play("denied");
        G.units -= u.cost;
        G.upgrades.owned[uid] = true;
        u.apply(G);
        if (uid === "cargo2") {
          const bigger = SW.Inventory.create(G.inv.size + 8);
          G.inv.slots.forEach((s, i) => { bigger.slots[i] = s; });
          G.inv = bigger;
        }
        SW.Audio.play("buy");
        SW.HUD.toast(u.name + " installed");
        renderStation();
        G.saveNow();
      },
      repairCost,
      repair() {
        const c = repairCost();
        if (G.units < c) return SW.Audio.play("denied");
        G.units -= c;
        G.ship.hull = 100 * G.upgrades.armor; G.ship.shieldS = shieldMax(); G.ship.launchFuel = 100;
        SW.Audio.play("buy"); SW.HUD.toast("Ship fully serviced"); renderStation();
      },
      exit: stationExit,
    });
  }

  /* ======================= CAMERA ======================= */
  function updateChaseCamera(dt, snap) {
    const E = SW.Engine, m = G.ship.mesh, ship = G.ship;
    const boost = ship.boost || 0, pulse = ship.pulse.active ? 1 : 0;
    const ang = ship.ang || { p: 0, y: 0, r: 0 };
    /* the camera swings outside the turn and drops back under acceleration */
    _v1.set(ang.y * 4.5, 6.5 - ang.p * 3, 22 + boost * 7 + pulse * 14).applyQuaternion(m.quaternion).add(m.position);
    if (snap) E.camera.position.copy(_v1);
    else E.camera.position.lerp(_v1, 1 - Math.exp(-dt * (pulse ? 10 : 6)));
    _v2.set(-ang.y * 6, 2, -40).applyQuaternion(m.quaternion).add(m.position);
    E.camera.up.set(0, 1, 0).applyQuaternion(m.quaternion);
    E.camera.lookAt(_v2);
    /* shake: boost rumble, surge drive, hits, re-entry */
    G.shake = Math.max(G.shake * Math.exp(-dt * 4), boost * 0.12 + pulse * 0.35 + (G.entryHeat || 0) * 0.9);
    if (G.shake > 0.01 && !snap) {
      const t = G.elapsed * 37;
      E.camera.position.x += Math.sin(t * 1.3) * G.shake * 0.6;
      E.camera.position.y += Math.sin(t * 1.7 + 1) * G.shake * 0.5;
      E.camera.rotation.z += Math.sin(t * 0.9 + 2) * G.shake * 0.006;
    }
    const targetFov = 72 + boost * 8 + pulse * 26;
    E.camera.fov += (targetFov - E.camera.fov) * Math.min(1, dt * 3);
    E.camera.updateProjectionMatrix();
  }

  function setFov(f) {
    const cam = SW.Engine.camera;
    if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); }
  }

  /* ======================= SPACE ======================= */
  function updateSpace(dt) {
    const E = SW.Engine, ship = G.ship;
    /* surge drive is blocked near gravity wells, the station, and in combat */
    let pulseBlocked = G.combat.pirates.length > 0;
    let nearest = null, nd = 1e12;
    for (const p of G.sys.planets) {
      const d = ship.mesh.position.distanceTo(p.worldPos) - p.radius;
      if (d < nd) { nd = d; nearest = p; }
    }
    if (nearest && nd < nearest.radius * 1.8) pulseBlocked = true;
    const sd = ship.mesh.position.distanceTo(G.space.stationDock);
    if (sd < 900) pulseBlocked = true;
    /* stream the surface in while we approach a landable world */
    preloadSurface(nearest && !nearest.gas && nd < nearest.radius * 1.9 ? nearest : null, dt);
    if (pulseBlocked && SW.Input.keys["Space"] && ship.throttle > 0.3 && (!G._pbT || G.elapsed - G._pbT > 3)) {
      G._pbT = G.elapsed;
      SW.HUD.toast(G.combat.pirates.length ? "Surge drive jammed by hostile ships" : "Surge drive blocked — too close to a mass", "bad");
    }

    const info = SW.Ship.update(ship, dt, { mode: "space", engineMul: G.upgrades.engine, pulseMul: G.upgrades.pulse, pulseBlocked });
    /* re-entry: plasma builds on the nose as you dive into an atmosphere */
    let heat = 0;
    if (nearest && !nearest.gas && nd < nearest.radius * 1.4) {
      _v1.copy(nearest.worldPos).sub(ship.mesh.position).normalize();
      const closing = ship.vel.dot(_v1);
      if (closing > 60) heat = Math.min(1, (1 - nd / (nearest.radius * 1.4)) * 1.6) * Math.min(1, closing / 300) * nearest.atmoDensity;
    }
    G.entryHeat = (G.entryHeat || 0) + (heat - (G.entryHeat || 0)) * Math.min(1, dt * 3);
    ship.mesh.userData.heat.material.opacity = G.entryHeat * 0.95;
    ship.mesh.userData.heat.scale.setScalar(10 + G.entryHeat * 18 + Math.random() * 3 * G.entryHeat);
    updateChaseCamera(dt);
    G.trails.update(ship, E.camera.position, dt, true);
    if (E.post) {
      E.post.uniforms.uCA.value = 0.012 + ship.pulse.charge * 0.045 + G.entryHeat * 0.03;
      if (G.entryHeat > 0.05) E.post.flash([1.6, 0.6, 0.2], G.entryHeat * 0.12);
    }
    SW.Audio.setLoop("engine", true, 0.04 + ship.throttle * 0.12 + (ship.pulse.active ? 0.2 : 0));
    SW.Audio.setLoop("wind", false, 0);
    G.space.update(dt, G.elapsed, E.camera.position);
    G.space.updateStreaks(E.camera.position, ship.vel);

    G.dirLight.color.set(G.sys.star.color);
    G.dirLight.intensity = 1.5;
    _v1.copy(G.space.sun.position).sub(ship.mesh.position).normalize();
    G.dirLight.position.copy(ship.mesh.position).addScaledVector(_v1, 200);
    G.dirTarget.position.copy(ship.mesh.position);
    G.hemi.intensity = 0.18; G.ambient.intensity = 0.22; G.lamp.intensity = 0;
    if (E.post) {
      E.post.setSun(E.camera, G.space.sun.position);
      E.post.uniforms.uRays.value = 0.85; E.post.uniforms.uGhosts.value = 0.16; E.post.uniforms.uBloom.value = 0.9;
    }

    if (nearest && nd < nearest.radius * 2.6) {
      SW.HUD.approach(nearest, nd);
      if (nearest.gas) {
        /* scan from orbit: gas giants count as discoveries */
        if (nd < nearest.radius * 1.2) {
          const d = SW.Scanner.register(G.discoveries, "planets", nearest.seedStr, { name: nearest.name, type: "Gas Giant", system: G.sys.name, kind: "planets" });
          if (d) { d.reward = Math.round(3500 * G.upgrades.scan); G.units += d.reward; SW.HUD.discovery(d); SW.Audio.play("scan"); }
        }
        /* no surface: crushing pressure shoves you back out */
        if (nd < nearest.radius * 0.05) {
          _v1.copy(ship.mesh.position).sub(nearest.worldPos).normalize();
          ship.mesh.position.copy(nearest.worldPos).addScaledVector(_v1, nearest.radius * 1.05);
          ship.vel.copy(_v1).multiplyScalar(220);
          damageShip(12);
          G.shake = 1.2;
          if (!G._gasT || G.elapsed - G._gasT > 4) { G._gasT = G.elapsed; SW.HUD.toast("⚠ Crushing pressure — gas giants have no surface to land on", "bad"); }
        }
      } else if (nd < nearest.radius * 0.6) {
        /* only when actually descending toward the surface */
        _v1.copy(nearest.worldPos).sub(ship.mesh.position).normalize();
        if (ship.vel.dot(_v1) > 20) enterAtmosphere(nearest);
      }
    } else SW.HUD.approach(null);

    if (sd < 340) {
      SW.HUD.interact("Dock at " + G.sys.stationName);
      if (SW.Input.once("KeyE")) dock();
    } else SW.HUD.interact(null);

    updateShipGuns(dt);

    /* combat */
    const safe = sd < 1400;
    G.combat.update(dt, ship, {
      onAmbush(n) { SW.HUD.toast("⚠ " + n + " raider" + (n > 1 ? "s" : "") + " dropping out of surge — weapons free!", "bad"); SW.Audio.play("alarm"); },
      onFire() { if (!G._boltT || G.elapsed - G._boltT > 0.15) { G._boltT = G.elapsed; SW.Audio.play("bolt"); } },
      onShipHit: (dmg) => damageShip(dmg),
      onKill(p) {
        G.units += p.bounty; G.stats.kills++;
        SW.HUD.toast("Raider destroyed · bounty +" + SW.HUD.CR(p.bounty));
        SW.Audio.play("explode");
        giveItem(SW.RNG(G.elapsed + "loot").pick(["silver", "gold", "deuterium", "cobalt"]), 15, false);
      },
    }, safe);
    SW.HUD.raidAlert(G.combat.pirates.length);

    if (G.elapsed - ship.lastHit > 6) ship.shieldS = Math.min(shieldMax(), ship.shieldS + dt * 9);

    SW.HUD.updateShip({ speed: info.speed, throttle: ship.throttle, pulse: ship.pulse.charge, fuel: ship.launchFuel, shield: (ship.shieldS / shieldMax()) * 100, hull: (ship.hull / (100 * G.upgrades.armor)) * 100 });
    SW.HUD.setLoc(G.sys.name, "", "Deep space · " + G.sys.faction.name);
    _v1.set(0, 0, -1).applyQuaternion(ship.mesh.quaternion);
    const marks = [{ x: G.space.stationDock.x, z: G.space.stationDock.z, color: 0x6ef0ff, icon: "⌂" }];
    for (const p of G.sys.planets) marks.push({ x: p.worldPos.x, z: p.worldPos.z, color: 0xffd27a, icon: "●" });
    SW.HUD.compass(Math.atan2(-_v1.x, -_v1.z), ship.mesh.position, marks);
  }

  function updateShipGuns(dt) {
    const ship = G.ship;
    const firing = SW.Input.lmb && SW.Input.locked && G.elapsed > (G.fireBlockUntil || 0);
    if (!firing) { G.beams[0].visible = G.beams[1].visible = false; return; }
    _v1.set(0, 0, -1).applyQuaternion(ship.mesh.quaternion);
    const origin = ship.mesh.position;
    let hit = G.combat.playerFire(origin, _v1, dt, G.upgrades.guns, {
      onKill(p) {
        G.units += p.bounty; G.stats.kills++;
        SW.HUD.toast("Raider destroyed · bounty +" + SW.HUD.CR(p.bounty));
        SW.Audio.play("explode");
        giveItem(SW.RNG(G.elapsed + "loot").pick(["silver", "gold", "deuterium", "cobalt"]), 15, false);
      },
    });
    if (!hit) {
      let best = null, bd = 1000;
      for (const a of G.space.asteroids) {
        if (!a.alive) continue;
        _v2.copy(a.pos).sub(origin);
        const along = _v2.dot(_v1);
        if (along < 10 || along > 1000) continue;
        const perp = Math.sqrt(Math.max(0, _v2.lengthSq() - along * along));
        if (perp < a.r + 14 && along < bd) { bd = along; best = a; }
      }
      if (best) {
        hit = best.pos;
        best.hp = (best.hp === undefined ? best.r * 2 : best.hp) - dt * 32 * G.upgrades.guns;
        if (best.hp <= 0) {
          best.alive = false;
          G.space.belt.setMatrixAt(best.idx, new THREE.Matrix4().makeScale(0, 0, 0));
          G.space.belt.instanceMatrix.needsUpdate = true;
          G.combat.fx.explode(best.pos, best.r * 3, 0xffc890);
          SW.Audio.play("hit");
          const rng = SW.RNG(G.elapsed + ":ast");
          giveItem("deuterium", rng.int(14, 30));
          if (rng.chance(0.55)) giveItem("silver", rng.int(6, 14));
          if (rng.chance(0.3)) giveItem("gold", rng.int(3, 8));
        }
      }
    }
    const end = hit ? _v3.copy(hit) : _v3.copy(origin).addScaledVector(_v1, 1000);
    for (let i = 0; i < 2; i++) {
      const b = G.beams[i];
      _v2.set(i ? 2 : -2, -0.3, -4).applyQuaternion(ship.mesh.quaternion).add(origin);
      b.position.copy(_v2).add(end).multiplyScalar(0.5);
      b.scale.set(1, _v2.distanceTo(end), 1);
      b.quaternion.setFromUnitVectors(_up, end.clone().sub(_v2).normalize());
      b.visible = true;
    }
    G.beamMat.opacity = 0.6 + Math.random() * 0.4;
    if (!G._zapT || G.elapsed - G._zapT > 0.09) { G._zapT = G.elapsed; SW.Audio.play("zap"); }
  }

  function damageShip(dmg) {
    const ship = G.ship;
    ship.lastHit = G.elapsed;
    if (ship.shieldS > 0) { ship.shieldS = Math.max(0, ship.shieldS - dmg * 1.4); }
    else ship.hull -= dmg;
    SW.Audio.play("hit");
    if (SW.Engine.post) SW.Engine.post.flash([1.2, 0.2, 0.1], ship.shieldS > 0 ? 0.12 : 0.3);
    if (ship.hull <= 0 && !G.dead) shipDestroyed();
  }

  function shipDestroyed() {
    G.dead = true;
    G.combat.fx.explode(G.ship.mesh.position, 120, 0xffa040);
    SW.Audio.play("explode");
    G.mode = "DEAD";
    SW.HUD.setMode("DEAD");
    const lost = Math.round(G.units * 0.1);
    SW.HUD.death(true, "HULL BREACH", "Your ship broke apart. A station tug recovered you — cargo lost, ₡" + lost.toLocaleString() + " salvage fee.", () => {
      G.units -= lost;
      G.shipInv = SW.Inventory.create(G.shipInv.size);
      G.ship.hull = 60; G.ship.shieldS = shieldMax();
      G.combat.clear();
      _v1.set(0, 0, -1).applyQuaternion(G.space.station.quaternion);
      G.ship.mesh.position.copy(G.space.stationDock).addScaledVector(_v1, 300);
      G.ship.vel.set(0, 0, 0);
      G.dead = false; G.mode = "SPACE";
      SW.HUD.death(false);
      SW.HUD.setMode("SPACE");
      updateChaseCamera(1, true);
      SW.Input.lock();
    });
  }

  /* ======================= SURFACE (shared) ======================= */
  function updateSurfaceCommon(dt, focus, budgetMs) {
    const E = SW.Engine, s = G.surf;
    s.weather.update(dt, E.camera.position, G.elapsed);
    const L = s.sky.update(dt, E.camera.position, s.weather.storm);
    s.L = L;

    G.dirLight.color.copy(L.lightColor);
    G.dirLight.intensity = L.lightIntensity;
    const tex = 150 / 2048;
    _v3.set(Math.round(focus.x / tex) * tex, Math.round(focus.y / tex) * tex, Math.round(focus.z / tex) * tex);
    G.dirLight.position.copy(_v3).addScaledVector(L.sunDir.y > 0.02 ? L.sunDir : _v1.set(L.sunDir.x, 0.02, L.sunDir.z).normalize(), 500);
    G.dirTarget.position.copy(_v3);
    G.hemi.color.copy(L.hemiSky);
    G.hemi.groundColor.copy(L.hemiGround);
    G.hemi.intensity = Math.max(0.2, 0.55 - L.night * 0.3);
    G.ambient.intensity = Math.max(0.14, L.ambient);

    const under = E.camera.position.y < s.T.field.waterY - 0.2;
    if (under) {
      E.scene.fog.color.copy(lin(G.planet.lavaWater ? "#ff5a10" : G.planet.palette.water)).multiplyScalar(0.6);
      E.scene.fog.density = 0.05;
    } else {
      E.scene.fog.color.copy(L.fogColor);
      E.scene.fog.density = 0.00042 * (0.55 + G.planet.atmoDensity) * (1 + s.weather.storm * 3) * (1 + L.night * 0.25) * (1 + (G.cloudFog || 0) * 30);
    }
    if (s.T.waterUniforms) s.T.waterUniforms.uSky.value.copy(L.fogColor);

    s.T.update(focus.x, focus.z, dt);
    s.T.pump(budgetMs || 4);
    if (s.T.grassUniforms) s.T.grassUniforms.uTime.value = s.T.time;
    s.scanner.update(dt);
    s.poi.update(dt, focus);
    s.fx.update(dt);

    if (E.post) {
      E.post.setSun(E.camera, L.sunWorld);
      const day = 1 - L.night;
      E.post.uniforms.uRays.value = 0.5 * day * (1 - s.weather.storm * 0.85) * (under ? 0 : 1);
      E.post.uniforms.uGhosts.value = 0.035 * day;
      E.post.uniforms.uBloom.value = 0.8;
      E.post.uniforms.uVignette.value = under ? 0.75 : 0.42;
    }

    const tod = s.sky.dayTime;
    const todWord = tod < 0.2 ? "Night" : tod < 0.3 ? "Dawn" : tod < 0.7 ? "Day" : tod < 0.8 ? "Dusk" : "Night";
    SW.HUD.setLoc(G.sys.name, G.planet.name, todWord + " · " + G.planet.weather.word + (s.weather.storm > 0.4 ? " · ⚠ STORM" : ""));

    if (s.weather.storm > 0.5 && !G._stormWarned) {
      G._stormWarned = true;
      SW.HUD.toast("⚠ Severe weather incoming — hazards intensify", "bad");
      SW.Audio.play("alarm");
    } else if (s.weather.storm < 0.2) G._stormWarned = false;
  }

  function faunaHooks() {
    return {
      onPredatorHit: (sp, hdt) => {
        if (G.mode !== "FOOT") return;
        SW.Survival.damage(G.suit, hdt * 14, G.elapsed);
        if (!G._hitToastT || G.elapsed - G._hitToastT > 3) {
          G._hitToastT = G.elapsed;
          SW.HUD.toast("⚠ " + sp.name + " is attacking!", "bad");
          SW.Audio.play("damage");
          if (SW.Engine.post) SW.Engine.post.flash([1, 0.1, 0.05], 0.2);
        }
      },
    };
  }

  /* ======================= ATMOSPHERE FLIGHT ======================= */
  const CEILING = 900;
  function updateAtmo(dt) {
    const s = G.surf;
    const info = SW.Ship.update(G.ship, dt, { mode: "atmo", heightAt: s.heightAt, ceiling: CEILING, engineMul: G.upgrades.engine });
    G.entryHeat = Math.max(0, (G.entryHeat || 0) - dt * 0.5);
    G.ship.mesh.userData.heat.material.opacity = G.entryHeat * 0.9;
    updateChaseCamera(dt);
    G.trails.update(G.ship, SW.Engine.camera.position, dt, true);
    if (SW.Engine.post) SW.Engine.post.uniforms.uCA.value = 0.012;
    updateSurfaceCommon(dt, G.ship.mesh.position, 6);
    s.fauna.update(dt, G.ship.mesh.position, s.rng, faunaHooks());
    s.wardens.update(dt, G.ship.mesh.position, false, null);
    G.lamp.intensity = 0;
    SW.Audio.setLoop("engine", true, 0.06 + G.ship.throttle * 0.14);
    SW.Audio.setLoop("wind", true, 0.04 + Math.min(0.2, info.speed / 800));
    SW.HUD.alert(0);

    const alt = G.ship.altitude !== undefined ? G.ship.altitude : 999;
    SW.HUD.updateShip({ speed: info.speed, alt, throttle: G.ship.throttle, pulse: 0, fuel: G.ship.launchFuel, shield: (G.ship.shieldS / shieldMax()) * 100, hull: (G.ship.hull / (100 * G.upgrades.armor)) * 100, orbitIn: CEILING - G.ship.mesh.position.y });
    if (alt < 50 && info.speed < 80) {
      SW.HUD.interact("Land");
      if (SW.Input.once("KeyE")) landShip();
    } else SW.HUD.interact(null);
    _v1.set(0, 0, -1).applyQuaternion(G.ship.mesh.quaternion);
    SW.HUD.compass(Math.atan2(-_v1.x, -_v1.z), G.ship.mesh.position, s.poi.markers());
    if (G.ship.mesh.position.y > CEILING - 60) leaveAtmosphere();
  }

  /* ======================= ON FOOT ======================= */
  function updateFoot(dt) {
    const E = SW.Engine, s = G.surf, P = G.playerState;
    const panelOpen = !!SW.HUD.openPanel;
    setFov(74);
    G.trails.clear();
    G.ship.mesh.userData.heat.material.opacity = 0;

    let res = { speed: 0, swimming: false, underwater: false, sprinting: false };
    if (!panelOpen) {
      res = SW.Player.update(P, dt, {
        heightAt: s.heightAt, waterY: s.T.field.waterY, camera: E.camera, solids: s.T.solids,
        jetpackMul: G.upgrades.jetpack, sprintMul: G.upgrades.sprint,
      });
    } else SW.Input.consumeMouse();
    E.camera.up.set(0, 1, 0);

    updateSurfaceCommon(dt, P.pos, 4);
    s.fauna.update(dt, P.pos, s.rng, faunaHooks());
    SW.Audio.setLoop("engine", false, 0);
    SW.Audio.setLoop("wind", true, 0.05 + s.weather.storm * 0.28 + (res.sprinting ? 0.04 : 0));

    /* headlamp: toggle with T, suggested automatically at nightfall */
    if (SW.Input.once("KeyT")) { G.lampOn = !G.lampOn; SW.Audio.play("lamp"); }
    if (s.L.night > 0.7 && !G._lampHinted) { G._lampHinted = true; if (!G.lampOn) { G.lampOn = true; SW.HUD.toast("Night falls — headlamp on <kbd>T</kbd>"); } }
    E.camera.getWorldDirection(_v1);
    G.lamp.position.copy(E.camera.position).addScaledVector(_v1, -0.3).add(_v2.set(0, -0.25, 0));
    G.lampTarget.position.copy(E.camera.position).addScaledVector(_v1, 12);
    G.lamp.intensity = G.lampOn ? 2.4 : 0;

    /* wardens */
    s.wardens.update(dt, P.pos, true, {
      onShoot(dmg) {
        SW.Survival.damage(G.suit, dmg, G.elapsed);
        SW.Audio.play("zap");
        if (E.post) E.post.flash([1.2, 0.15, 0.1], 0.22);
      },
    });
    const lvl = s.wardens.alertLevel();
    if (lvl > 0 && s.lastAlert === 0) { SW.HUD.toast("⚠ The Wardens have noticed you", "bad"); SW.Audio.play("alarm"); }
    s.lastAlert = lvl;
    SW.HUD.alert(lvl);

    /* survival */
    const haz = SW.Survival.hazardLevel(G.planet, s.L.night, s.weather.storm, res.underwater);
    SW.Survival.update(G.suit, dt, {
      planet: G.planet, night: s.L.night, storm: s.weather.storm, underwater: res.underwater,
      sprinting: res.sprinting, jetting: P.jetting, now: G.elapsed, game: G, indoors: false,
    });
    SW.HUD.updateSuit(G.suit, P, haz, s.weather.storm);
    if (G.suit.dead && !G.dead) return die();
    if (G.suit.lifeSupport < 15 && (!G._lsWarnT || G.elapsed - G._lsWarnT > 14)) {
      G._lsWarnT = G.elapsed;
      SW.HUD.toast("Life support low — press <kbd>O</kbd> to refill with Oxygen (harvest plants)", "bad");
    }
    if (G.suit.hazard < 20 && haz.level > 0.05 && (!G._hzWarnT || G.elapsed - G._hzWarnT > 14)) {
      G._hzWarnT = G.elapsed;
      SW.HUD.toast("Hazard lining failing — press <kbd>H</kbd> to recharge with Ionite", "bad");
    }

    /* survey lens (hold F) */
    const visorOn = !panelOpen && !!SW.Input.keys["KeyF"];
    SW.HUD.visor(visorOn);
    const vres = s.scanner.updateVisor(dt, { T: s.T, fauna: s.fauna, camera: E.camera, active: visorOn, registry: G.discoveries, planet: G.planet, scanMul: G.upgrades.scan });
    if (visorOn) SW.HUD.updateVisor(vres, G.discoveries);
    if (vres.discovery) {
      G.units += vres.discovery.reward || 0;
      SW.HUD.discovery(vres.discovery);
      SW.Objectives.event({ type: "discover", kind: vres.discovery.kind }, G);
    }

    if (!panelOpen && SW.Input.once("KeyC")) {
      const n = s.scanner.pulse(s.T, s.fauna, P.pos, G.discoveries);
      SW.Audio.play("scan");
      SW.HUD.toast(s.scanner.pulseCooldown > 7.9 ? (n > 0 ? n + " signals detected nearby" : "No new signals in range") : "Scanner recharging…");
    }

    /* field tool */
    const firing = !panelOpen && !visorOn && SW.Input.lmb && SW.Input.locked && G.elapsed > (G.fireBlockUntil || 0);
    const evts = s.mining.update(dt, { T: s.T, fauna: s.fauna, camera: E.camera, firing, miningMul: G.upgrades.mining, game: G, wardens: s.wardens });
    SW.Audio.setLoop("mine", firing && !s.mining.overheated, 0.12);
    if (s.mining.overheated && firing && !G._ohT) { G._ohT = true; SW.Audio.play("overheat"); SW.HUD.toast("Field tool overheated", "bad"); }
    if (!s.mining.overheated) G._ohT = false;
    SW.HUD.beamHeat(s.mining.heat, s.mining.overheated, true);
    for (const ev of evts) {
      if (ev.type === "yield") giveItem(ev.id, ev.qty);
      else if (ev.type === "heat") s.wardens.addHeat(ev.amount);
      else if (ev.type === "kill") SW.HUD.toast(ev.name + " brought down");
      else if (ev.type === "hitWarden") {
        s.wardens.hit(ev.ref, ev.dmg * G.upgrades.mining, {
          onDestroyed(pos) {
            s.fx.explode(pos, 14, 0xff8a4a);
            SW.Audio.play("explode");
            G.stats.wardens++;
            giveItem("salvage", 1);
            SW.HUD.toast("Warden destroyed — expect reinforcements", "bad");
          },
        });
      }
    }

    if (SW.Input.once("KeyO")) { if (!G.useItem("oxygen")) { SW.HUD.toast(G.suit.lifeSupport > 95 ? "Life support already full" : "Need 15 Oxygen — harvest plants", "bad"); SW.Audio.play("denied"); } }
    if (SW.Input.once("KeyH")) { if (!G.useItem("ionite")) { SW.HUD.toast(G.suit.hazard > 95 ? "Hazard lining already full" : "Need 12 Ionite — harvest flowering plants", "bad"); SW.Audio.play("denied"); } }

    /* interaction: ship first, then beacons */
    const shipD = Math.hypot(P.pos.x - G.ship.mesh.position.x, P.pos.z - G.ship.mesh.position.z);
    const site = s.poi.nearest(P.pos, 9);
    if (!panelOpen && shipD < 9) {
      SW.HUD.interact("Board ship" + (G.ship.launchFuel < 25 ? " <span class='lack'>(lift thrusters empty)</span>" : ""));
      if (SW.Input.once("KeyE")) boardShip();
    } else if (!panelOpen && site) {
      SW.HUD.interact("Investigate " + SW.POI.TYPES[site.type].label);
      if (SW.Input.once("KeyE")) openSite(site);
    } else SW.HUD.interact(null);

    const marks = s.poi.markers();
    marks.push({ x: G.ship.mesh.position.x, z: G.ship.mesh.position.z, color: 0xffffff, icon: "▲" });
    SW.HUD.compass(P.yaw, P.pos, marks);
  }

  function openSite(site) {
    const r = G.surf.poi.open(site);
    G.stats.beacons++;
    G.units += r.credits;
    for (const [id, q] of r.items) giveItem(id, q, true);
    if (r.slots) {
      const bigger = SW.Inventory.create(G.inv.size + r.slots);
      G.inv.slots.forEach((s, i) => { bigger.slots[i] = s; });
      G.inv = bigger;
    }
    const sub = [r.credits ? SW.HUD.CR(r.credits) : null, r.slots ? "+" + r.slots + " suit slots" : null,
      r.items.length ? r.items.map(([id, q]) => q + " " + SW.Items.get(id).name).join(", ") : null].filter(Boolean).join(" · ");
    SW.HUD.discovery({ kind: "poi", name: r.label, sub });
    if (r.lore) SW.HUD.lore(r.label, r.lore);
    SW.Audio.play("beacon");
    SW.Objectives.event({ type: "poi" }, G);
    G.saveNow();
  }

  /* ======================= PHOTO MODE ======================= */
  function togglePhoto() {
    const E = SW.Engine;
    if (G.photo) {
      G.photo = null;
      document.body.classList.remove("photo");
      SW.HUD.setMode(G.mode);
      SW.Audio.play("photo");
      return;
    }
    if (!gameplayModes[G.mode]) return;
    const cam = E.camera;
    const dir = cam.getWorldDirection(new THREE.Vector3());
    G.photo = { pos: cam.position.clone(), yaw: Math.atan2(-dir.x, -dir.z), pitch: Math.asin(Math.max(-1, Math.min(1, dir.y))) };
    document.body.classList.add("photo");
    SW.HUD.setMode("PHOTO");
    SW.Audio.play("photo");
  }

  function updatePhoto(dt) {
    const E = SW.Engine, I = SW.Input, ph = G.photo, cam = E.camera;
    const md = I.consumeMouse();
    ph.yaw -= md.x * 0.002; ph.pitch = Math.max(-1.5, Math.min(1.5, ph.pitch - md.y * 0.002));
    const sp = (I.keys["ShiftLeft"] ? 80 : 14) * dt;
    _v1.set(-Math.sin(ph.yaw) * Math.cos(ph.pitch), Math.sin(ph.pitch), -Math.cos(ph.yaw) * Math.cos(ph.pitch));
    _v2.set(Math.cos(ph.yaw), 0, -Math.sin(ph.yaw));
    if (I.keys["KeyW"]) ph.pos.addScaledVector(_v1, sp);
    if (I.keys["KeyS"]) ph.pos.addScaledVector(_v1, -sp);
    if (I.keys["KeyD"]) ph.pos.addScaledVector(_v2, sp);
    if (I.keys["KeyA"]) ph.pos.addScaledVector(_v2, -sp);
    if (I.keys["KeyE"]) ph.pos.y += sp;
    if (I.keys["KeyQ"]) ph.pos.y -= sp;
    if (G.surf) {
      const gh = G.surf.heightAt(ph.pos.x, ph.pos.z) + 0.6;
      if (ph.pos.y < gh) ph.pos.y = gh;
      if (md.w) G.surf.sky.dayTime = (G.surf.sky.dayTime + md.w * 0.008 + 1) % 1;
    }
    cam.position.copy(ph.pos);
    cam.up.set(0, 1, 0);
    cam.rotation.set(ph.pitch, ph.yaw, 0, "YXZ");
    if (G.surf) {
      updateSurfaceCommon(dt, ph.pos, 4);
      G.surf.fauna.update(dt, G.mode === "FOOT" ? G.playerState.pos : ph.pos, G.surf.rng, null);
    } else {
      G.space.update(dt, G.elapsed, cam.position);
      if (SW.Engine.post) SW.Engine.post.setSun(cam, G.space.sun.position);
    }
  }

  /* ======================= DEATH ======================= */
  function die() {
    G.dead = true;
    G.mode = "DEAD";
    SW.Audio.play("death");
    SW.HUD.setMode("DEAD");
    SW.HUD.death(true, "SIGNAL LOST", "Your suit failed. An emergency beacon pulled you back to your ship.", () => {
      G.suit = SW.Survival.createSuit();
      G.dead = false;
      if (G.surf) { placePlayerBesideShip(); G.mode = "FOOT"; G.surf.wardens.heat = 0; }
      else G.mode = "SPACE";
      SW.HUD.death(false);
      SW.HUD.setMode(G.mode);
      SW.Input.lock();
    });
  }

  /* ======================= SAVE ======================= */
  G.saveNow = function () {
    if (SW.Save.save(G)) {
      const el = document.getElementById("save-flash");
      el.classList.add("show");
      setTimeout(() => el.classList.remove("show"), 1500);
    }
  };

  /* ======================= MAIN LOOP ======================= */
  function isPaused() {
    return !G.noPause && !G.photo && !SW.Input.locked && !SW.HUD.openPanel && !!gameplayModes[G.mode] && !G.transition && !G.dead;
  }

  function loop() {
    if (!G.running) return;
    requestAnimationFrame(loop);
    const E = SW.Engine, I = SW.Input;
    const dt = Math.min(0.05, E.clock.getDelta());
    G.elapsed += dt;

    /* swallow the click that grabs the pointer so it doesn't fire weapons */
    if (I.locked && !G._wasLocked) { G.fireBlockUntil = G.elapsed + 0.3; G.started = true; }
    G._wasLocked = I.locked;

    if (I.once("Escape")) {
      if (G.photo) togglePhoto();
      else if (G.mode === "STATION") stationExit();
      else SW.HUD.closePanels();
    }
    const paused = isPaused();
    SW.HUD.pause(paused);

    if (!paused && !G.transition) {
      if (gameplayModes[G.mode] && !SW.HUD.openPanel) {
        if (I.once("KeyP")) togglePhoto();
      }
      if (!G.photo && gameplayModes[G.mode]) {
        if (I.once("KeyI")) { if (SW.HUD.togglePanel("inventory")) SW.HUD.renderInventory(G); }
        if (I.once("KeyJ")) { if (SW.HUD.togglePanel("journal")) SW.HUD.renderJournal(G); }
        if (I.once("KeyM")) { if (SW.HUD.togglePanel("map")) SW.HUD.renderMap(G, G.warpTo); }
      }
    }
    if (I.once("F2")) SW.HUD.toast(SW.Audio.toggleMute() ? "Audio muted" : "Audio on");
    if (I.once("F3")) {
      G.lowQuality = !G.lowQuality;
      G.dirLight.castShadow = !G.lowQuality;
      E.scene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; }); });
      if (E.post) E.post.uniforms.uRays.value = 0;
      E.renderer.setPixelRatio(G.lowQuality ? 1 : Math.min(devicePixelRatio, 1.75));
      E.renderer.setSize(innerWidth, innerHeight);
      if (E.post) E.post.setSize();
      SW.HUD.toast("Graphics: " + (G.lowQuality ? "PERFORMANCE (no shadows, 1× resolution)" : "QUALITY (shadows, full resolution)"));
    }

    if (G.photo) updatePhoto(dt);
    else if (!paused) {
      switch (G.mode) {
        case "SPACE": if (!SW.HUD.openPanel) updateSpace(dt); else { I.consumeMouse(); G.space.update(dt, G.elapsed, E.camera.position); } break;
        case "ATMO": updateAtmo(dt); break;
        case "FOOT": updateFoot(dt); break;
        case "STATION": G.space.update(dt, G.elapsed, E.camera.position); break;
      }
    } else I.consumeMouse();

    if (!paused) tickTransitions(dt);
    if (G.mode !== "SPACE" || paused) { G.beams[0].visible = G.beams[1].visible = false; }
    if (G.mode !== "FOOT" && G.surf) SW.Audio.setLoop("mine", false, 0);
    if (G.surf) G.surf.mining.beam.visible = G.surf.mining.beam.visible && G.mode === "FOOT" && !paused;

    SW.Objectives.tick(dt, G);
    G._objT = (G._objT || 0) - dt;
    if (G._objT <= 0) { G._objT = 0.25; SW.HUD.objective(SW.Objectives.tracker(G)); }
    SW.HUD.setUnits(G.units);

    if (G.elapsed - G.lastSaveT > 90) { G.lastSaveT = G.elapsed; G.saveNow(); }

    if (E.post) { E.post.tick(dt); E.post.render(E.scene, E.camera, G.elapsed); }
    else E.renderer.render(E.scene, E.camera);
    I.endFrame();
  }
})(window.SW = window.SW || {});
