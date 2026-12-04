/* =========================================================================
 *  shaders.js — shared GLSL snippets (hash / value noise / fbm) and colour
 *  helpers. Everything is written in linear light for the HDR pipeline.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const NOISE = `
    float swHash3(vec3 p){
      p = fract(p * 0.3183099 + 0.1);
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }
    float swNoise3(vec3 x){
      vec3 i = floor(x); vec3 f = fract(x);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(swHash3(i + vec3(0,0,0)), swHash3(i + vec3(1,0,0)), f.x),
                     mix(swHash3(i + vec3(0,1,0)), swHash3(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(swHash3(i + vec3(0,0,1)), swHash3(i + vec3(1,0,1)), f.x),
                     mix(swHash3(i + vec3(0,1,1)), swHash3(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    float swFbm3(vec3 p, int oct){
      float a = 0.0, amp = 0.5, norm = 0.0;
      for (int i = 0; i < 7; i++) {
        if (i >= oct) break;
        a += swNoise3(p) * amp; norm += amp;
        p = p * 2.03 + vec3(1.7, 9.2, 4.1);
        amp *= 0.5;
      }
      return a / norm;
    }
    float swHash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float swNoise2(vec2 x){
      vec2 i = floor(x); vec2 f = fract(x);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(swHash2(i), swHash2(i + vec2(1,0)), f.x),
                 mix(swHash2(i + vec2(0,1)), swHash2(i + vec2(1,1)), f.x), f.y);
    }
  `;

  /* hex / Color → linear-light THREE.Color (for ShaderMaterial uniforms) */
  function lin(c) { return new THREE.Color(c).convertSRGBToLinear(); }

  SW.Shaders = { NOISE, lin };
})(window.SW = window.SW || {});
