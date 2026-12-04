/* =========================================================================
 *  weather.js — precipitation particles (rain / snow / dust / ash / spores /
 *  motes) that follow the camera, plus the storm scheduler.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const STYLE = {
    rain:  { color: 0x9fc8e8, size: 0.35, fall: 26, drift: 2, count: 900, op: 0.5 },
    snow:  { color: 0xffffff, size: 0.5,  fall: 3.5, drift: 3.5, count: 700, op: 0.75 },
    dust:  { color: 0xd8b878, size: 0.6,  fall: 0.6, drift: 14, count: 500, op: 0.4 },
    ash:   { color: 0x8a8078, size: 0.55, fall: 1.6, drift: 6, count: 500, op: 0.5 },
    spore: { color: 0xc8e06e, size: 0.5,  fall: 0.9, drift: 4, count: 400, op: 0.5 },
    motes: { color: 0xc8a8ff, size: 0.45, fall: -0.4, drift: 2.5, count: 350, op: 0.6 },
    none:  null,
  };
  const RANGE = 42, HEIGHT = 30;

  function create(planet, parent) {
    const rng = SW.RNG(planet.seedStr + ":wx");
    const type = planet.weather.types[0] || "none";
    const st = STYLE[type];
    const W = {
      type, planet, storm: 0, stormTarget: 0, nextRoll: rng.float(30, 80),
      stormT: 0, rng, intensity: 0.25,
    };

    if (st) {
      const n = st.count;
      const pos = new Float32Array(n * 3);
      const vel = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        pos[i * 3] = rng.float(-RANGE, RANGE);
        pos[i * 3 + 1] = rng.float(0, HEIGHT);
        pos[i * 3 + 2] = rng.float(-RANGE, RANGE);
        vel[i] = rng.float(0.7, 1.3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      W.vel = vel;
      W.mat = new THREE.PointsMaterial({
        color: st.color, size: st.size, map: SW.Engine.softTexture(),
        transparent: true, opacity: 0, depthWrite: false,
      });
      W.points = new THREE.Points(geo, W.mat);
      W.points.frustumCulled = false;
      parent.add(W.points);
      W.st = st;
    }

    W.update = function (dt, camPos, elapsed) {
      /* ---- storm scheduler ---- */
      W.nextRoll -= dt;
      if (W.nextRoll <= 0) {
        W.nextRoll = W.rng.float(60, 150);
        if (W.rng.chance(planet.weather.stormChance)) {
          W.stormTarget = 1;
          W.stormT = W.rng.float(24, 48);        /* storm duration */
        }
      }
      if (W.stormTarget > 0) {
        W.stormT -= dt;
        if (W.stormT <= 0) W.stormTarget = 0;
      }
      W.storm += (W.stormTarget - W.storm) * Math.min(1, dt * 0.25);

      if (!W.points) return;
      const arr = W.points.geometry.attributes.position.array;
      const st = W.st;
      const fall = st.fall * (1 + W.storm * 1.6);
      const drift = st.drift * (1 + W.storm * 2.2);
      const n = arr.length / 3;
      for (let i = 0; i < n; i++) {
        arr[i * 3 + 1] -= fall * W.vel[i] * dt;
        arr[i * 3] += Math.sin(elapsed * 0.8 + i) * drift * dt * 0.3 + drift * dt * 0.25;
        if (arr[i * 3 + 1] < -2) { arr[i * 3 + 1] = HEIGHT; arr[i * 3] = W.rng.float(-RANGE, RANGE); arr[i * 3 + 2] = W.rng.float(-RANGE, RANGE); }
        if (arr[i * 3] > RANGE) arr[i * 3] = -RANGE;
      }
      W.points.geometry.attributes.position.needsUpdate = true;
      W.points.position.set(camPos.x, Math.max(camPos.y - HEIGHT / 2, 0), camPos.z);
      W.mat.opacity = st.op * (W.intensity + W.storm * (1 - W.intensity));
    };

    W.dispose = function () {
      if (W.points) { parent.remove(W.points); W.points.geometry.dispose(); W.mat.dispose(); }
    };
    return W;
  }

  SW.Weather = { create };
})(window.SW = window.SW || {});
