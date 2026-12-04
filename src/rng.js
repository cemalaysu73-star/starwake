/* =========================================================================
 *  rng.js — deterministic seeded randomness for the whole universe.
 *  Every star, planet, creature and blade of grass flows from string seeds.
 * ========================================================================= */
(function (SW) {
  "use strict";

  /* xmur3 string hash → 32-bit seed */
  function hash(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }

  /* mulberry32 PRNG */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* RNG("some:seed") → object with convenience samplers */
  function RNG(seed) {
    const next = mulberry32(typeof seed === "number" ? seed >>> 0 : hash(String(seed)));
    const r = {
      next,
      float(a, b) { if (a === undefined) return next(); if (b === undefined) { b = a; a = 0; } return a + next() * (b - a); },
      int(a, b) { return Math.floor(r.float(a, b + 1)); },
      pick(arr) { return arr[Math.floor(next() * arr.length)]; },
      /* weighted pick: [[item, weight], ...] */
      weighted(pairs) {
        let total = 0;
        for (let i = 0; i < pairs.length; i++) total += pairs[i][1];
        let x = next() * total;
        for (let i = 0; i < pairs.length; i++) { x -= pairs[i][1]; if (x <= 0) return pairs[i][0]; }
        return pairs[pairs.length - 1][0];
      },
      chance(p) { return next() < p; },
      sign() { return next() < 0.5 ? -1 : 1; },
      angle() { return next() * Math.PI * 2; },
      gauss() { // Box–Muller, clamped-ish
        const u = Math.max(1e-9, next()), v = next();
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(Math.PI * 2 * v);
      },
      shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
        }
        return arr;
      },
    };
    return r;
  }

  SW.hash = hash;
  SW.RNG = RNG;
})(window.SW = window.SW || {});
