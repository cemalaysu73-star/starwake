/* =========================================================================
 *  noise.js — simplex noise (2D/3D) + fractal combinators.
 *  Independent instances can be created with different seeds so terrain,
 *  clouds and textures never correlate.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  const F3 = 1 / 3, G3 = 1 / 6;
  const grad3 = [
    [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
    [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
    [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
  ];

  function Simplex(seed) {
    const rng = SW.RNG("noise:" + seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    rng.shuffle(p);
    const perm = new Uint8Array(512), permMod12 = new Uint8Array(512);
    for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; permMod12[i] = perm[i] % 12; }

    function noise2(xin, yin) {
      let n0 = 0, n1 = 0, n2 = 0;
      const s = (xin + yin) * F2;
      const i = Math.floor(xin + s), j = Math.floor(yin + s);
      const t = (i + j) * G2;
      const x0 = xin - (i - t), y0 = yin - (j - t);
      let i1, j1;
      if (x0 > y0) { i1 = 1; j1 = 0; } else { i1 = 0; j1 = 1; }
      const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2;
      const x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
      const ii = i & 255, jj = j & 255;
      let t0 = 0.5 - x0 * x0 - y0 * y0;
      if (t0 >= 0) { const gi = permMod12[ii + perm[jj]]; t0 *= t0; n0 = t0 * t0 * (grad3[gi][0] * x0 + grad3[gi][1] * y0); }
      let t1 = 0.5 - x1 * x1 - y1 * y1;
      if (t1 >= 0) { const gi = permMod12[ii + i1 + perm[jj + j1]]; t1 *= t1; n1 = t1 * t1 * (grad3[gi][0] * x1 + grad3[gi][1] * y1); }
      let t2 = 0.5 - x2 * x2 - y2 * y2;
      if (t2 >= 0) { const gi = permMod12[ii + 1 + perm[jj + 1]]; t2 *= t2; n2 = t2 * t2 * (grad3[gi][0] * x2 + grad3[gi][1] * y2); }
      return 70 * (n0 + n1 + n2); // ≈ [-1, 1]
    }

    function noise3(xin, yin, zin) {
      let n0 = 0, n1 = 0, n2 = 0, n3 = 0;
      const s = (xin + yin + zin) * F3;
      const i = Math.floor(xin + s), j = Math.floor(yin + s), k = Math.floor(zin + s);
      const t = (i + j + k) * G3;
      const x0 = xin - (i - t), y0 = yin - (j - t), z0 = zin - (k - t);
      let i1, j1, k1, i2, j2, k2;
      if (x0 >= y0) {
        if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
        else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
        else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
      } else {
        if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
        else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
        else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      }
      const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
      const x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3;
      const x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3;
      const ii = i & 255, jj = j & 255, kk = k & 255;
      let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
      if (t0 >= 0) { const gi = permMod12[ii + perm[jj + perm[kk]]]; t0 *= t0; n0 = t0 * t0 * (grad3[gi][0] * x0 + grad3[gi][1] * y0 + grad3[gi][2] * z0); }
      let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
      if (t1 >= 0) { const gi = permMod12[ii + i1 + perm[jj + j1 + perm[kk + k1]]]; t1 *= t1; n1 = t1 * t1 * (grad3[gi][0] * x1 + grad3[gi][1] * y1 + grad3[gi][2] * z1); }
      let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
      if (t2 >= 0) { const gi = permMod12[ii + i2 + perm[jj + j2 + perm[kk + k2]]]; t2 *= t2; n2 = t2 * t2 * (grad3[gi][0] * x2 + grad3[gi][1] * y2 + grad3[gi][2] * z2); }
      let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
      if (t3 >= 0) { const gi = permMod12[ii + 1 + perm[jj + 1 + perm[kk + 1]]]; t3 *= t3; n3 = t3 * t3 * (grad3[gi][0] * x3 + grad3[gi][1] * y3 + grad3[gi][2] * z3); }
      return 32 * (n0 + n1 + n2 + n3);
    }

    const api = {
      noise2, noise3,
      /* fractal brownian motion, output ~[-1,1] */
      fbm2(x, y, oct, lac, gain) {
        oct = oct || 4; lac = lac || 2; gain = gain || 0.5;
        let a = 0, amp = 1, f = 1, norm = 0;
        for (let o = 0; o < oct; o++) { a += noise2(x * f, y * f) * amp; norm += amp; amp *= gain; f *= lac; }
        return a / norm;
      },
      fbm3(x, y, z, oct, lac, gain) {
        oct = oct || 4; lac = lac || 2; gain = gain || 0.5;
        let a = 0, amp = 1, f = 1, norm = 0;
        for (let o = 0; o < oct; o++) { a += noise3(x * f, y * f, z * f) * amp; norm += amp; amp *= gain; f *= lac; }
        return a / norm;
      },
      /* ridged multifractal, output ~[0,1] — sharp mountain crests */
      ridged2(x, y, oct, lac, gain) {
        oct = oct || 4; lac = lac || 2; gain = gain || 0.5;
        let a = 0, amp = 0.5, f = 1, norm = 0;
        for (let o = 0; o < oct; o++) {
          const n = 1 - Math.abs(noise2(x * f, y * f));
          a += n * n * amp; norm += amp; amp *= gain; f *= lac;
        }
        return a / norm;
      },
      /* domain-warped fbm — organic, flowing landmasses */
      warp2(x, y, oct, str) {
        str = str || 1.4;
        const qx = api.fbm2(x + 5.2, y + 1.3, 3);
        const qy = api.fbm2(x + 9.7, y + 4.6, 3);
        return api.fbm2(x + str * qx, y + str * qy, oct || 4);
      },
      /* cellular-ish crater field: returns [0,1] pit depth */
      craters2(x, y, scale) {
        const cx = Math.floor(x / scale), cy = Math.floor(y / scale);
        let best = 1e9;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const gx = cx + dx, gy = cy + dy;
            const h = SW.hash(gx + "c" + gy + "r");
            const px = (gx + ((h & 255) / 255)) * scale;
            const py = (gy + (((h >> 8) & 255) / 255)) * scale;
            const d = Math.sqrt((x - px) * (x - px) + (y - py) * (y - py)) / (scale * (0.25 + ((h >> 16) & 127) / 400));
            if (d < best) best = d;
          }
        if (best > 1) return 0;
        const rim = Math.sin(Math.min(1, best) * Math.PI);
        return best < 0.75 ? -(1 - best / 0.75) : rim * 0.35; // pit then rim
      },
    };
    return api;
  }

  SW.Simplex = Simplex;
})(window.SW = window.SW || {});
