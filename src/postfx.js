/* =========================================================================
 *  postfx.js — cinematic post-processing.
 *  Scene renders into an HDR (half-float, MSAA when available) target in
 *  linear light, then:
 *    bright-pass → two-level gaussian bloom
 *    god rays     (radial blur of the bright pass toward the sun)
 *    lens ghosts  (mirrored bright pass, tinted)
 *    grade        (per-world lift / tint / saturation)
 *    linear → sRGB, chromatic aberration, vignette, film grain
 * ========================================================================= */
(function (SW) {
  "use strict";

  const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

  const BRIGHT = `
    uniform sampler2D tSrc; uniform float uThreshold; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tSrc, vUv).rgb;
      if (!(c.r == c.r) || !(c.g == c.g) || !(c.b == c.b)) c = vec3(0.0);   /* NaN guard */
      c = min(c, vec3(24.0));
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float k = smoothstep(uThreshold, uThreshold + 0.6, l);
      gl_FragColor = vec4(c * k, 1.0);
    }`;

  const BLUR = `
    uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tSrc, vUv).rgb * 0.2270270270;
      c += texture2D(tSrc, vUv + uDir * 1.3846153846).rgb * 0.3162162162;
      c += texture2D(tSrc, vUv - uDir * 1.3846153846).rgb * 0.3162162162;
      c += texture2D(tSrc, vUv + uDir * 3.2307692308).rgb * 0.0702702703;
      c += texture2D(tSrc, vUv - uDir * 3.2307692308).rgb * 0.0702702703;
      gl_FragColor = vec4(c, 1.0);
    }`;

  const COMPOSITE = `
    uniform sampler2D tScene, tBloomA, tBloomB, tBright;
    uniform vec2 uSunUv; uniform float uSunVis, uRays, uBloom, uTime, uGhosts;
    uniform vec3 uTint, uLift; uniform float uSat, uVignette, uGrain, uCA, uExposure, uFlash;
    uniform vec3 uFlashCol;
    varying vec2 vUv;

    vec3 toSRGB(vec3 c){
      c = max(c, 0.0);
      return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c));
    }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

    void main(){
      vec2 uv = vUv;
      vec2 fromC = uv - 0.5;
      float r2 = dot(fromC, fromC);

      /* chromatic aberration grows toward the frame edge */
      vec2 ca = fromC * uCA * r2;
      vec3 col;
      col.r = texture2D(tScene, uv - ca).r;
      col.g = texture2D(tScene, uv).g;
      col.b = texture2D(tScene, uv + ca).b;
      if (!(col.r == col.r) || !(col.g == col.g) || !(col.b == col.b)) col = vec3(0.0);
      col *= uExposure;

      /* bloom */
      col += (texture2D(tBloomA, uv).rgb * 0.9 + texture2D(tBloomB, uv).rgb * 1.3) * uBloom;

      /* god rays: march the bright pass toward the sun */
      if (uSunVis > 0.001 && uRays > 0.001) {
        vec2 d = (uv - uSunUv) * (1.0 / 24.0) * 0.92;
        vec2 p = uv; float w = 1.0; vec3 acc = vec3(0.0);
        for (int i = 0; i < 24; i++) {
          p -= d;
          acc += texture2D(tBright, p).rgb * w;
          w *= 0.94;
        }
        float fall = 1.0 - smoothstep(0.0, 0.9, length(uv - uSunUv));
        col += acc * (1.0 / 24.0) * uRays * uSunVis * (0.35 + fall);
      }

      /* anamorphic-ish lens ghosts */
      if (uGhosts > 0.001) {
        vec2 g = vec2(1.0) - uv;
        vec2 gv = (vec2(0.5) - g);
        vec3 gh = vec3(0.0);
        gh += texture2D(tBright, g + gv * 0.3).rgb * vec3(0.9, 0.6, 1.0);
        gh += texture2D(tBright, g - gv * 0.5).rgb * vec3(0.5, 0.9, 1.0);
        gh += texture2D(tBright, g + gv * 0.9).rgb * vec3(1.0, 0.8, 0.5);
        col += gh * uGhosts * (1.0 - smoothstep(0.1, 0.6, r2 * 2.0));
      }

      /* grade in linear light */
      col = col * uTint + uLift;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat);

      /* full-screen flash (damage / warp) */
      col = mix(col, uFlashCol, uFlash);

      vec3 outc = toSRGB(col);

      /* vignette + grain in display space */
      outc *= 1.0 - uVignette * smoothstep(0.15, 0.85, r2 * 2.2);
      outc += (hash(uv * 1024.0 + uTime) - 0.5) * uGrain;

      gl_FragColor = vec4(outc, 1.0);
    }`;

  function create(renderer) {
    const gl = renderer.getContext();
    const isGL2 = renderer.capabilities.isWebGL2;
    const canHalf = isGL2 && (gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    const type = canHalf ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const opts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type };

    const P = { enabled: true, isHDR: !!canHalf };
    const size = new THREE.Vector2();
    renderer.getDrawingBufferSize(size);

    if (isGL2 && THREE.WebGLMultisampleRenderTarget) {
      P.sceneRT = new THREE.WebGLMultisampleRenderTarget(size.x, size.y, opts);
      P.sceneRT.samples = 4;
    } else {
      P.sceneRT = new THREE.WebGLRenderTarget(size.x, size.y, opts);
    }
    const half = (n) => Math.max(1, Math.floor(n / 2)), quarter = (n) => Math.max(1, Math.floor(n / 4));
    P.brightRT = new THREE.WebGLRenderTarget(half(size.x), half(size.y), opts);
    P.blurA1 = new THREE.WebGLRenderTarget(half(size.x), half(size.y), opts);
    P.blurA2 = new THREE.WebGLRenderTarget(half(size.x), half(size.y), opts);
    P.blurB1 = new THREE.WebGLRenderTarget(quarter(size.x), quarter(size.y), opts);
    P.blurB2 = new THREE.WebGLRenderTarget(quarter(size.x), quarter(size.y), opts);

    const quadGeo = new THREE.PlaneGeometry(2, 2);
    const cam = new THREE.Camera();
    const quadScene = new THREE.Scene();
    const quad = new THREE.Mesh(quadGeo, null);
    quad.frustumCulled = false;
    quadScene.add(quad);

    const mk = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
    const brightMat = mk(BRIGHT, { tSrc: { value: null }, uThreshold: { value: 1.0 } });
    const blurMat = mk(BLUR, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
    const compMat = mk(COMPOSITE, {
      tScene: { value: null }, tBloomA: { value: null }, tBloomB: { value: null }, tBright: { value: null },
      uSunUv: { value: new THREE.Vector2(0.5, 0.5) }, uSunVis: { value: 0 }, uRays: { value: 0.55 },
      uBloom: { value: 0.75 }, uTime: { value: 0 }, uGhosts: { value: 0.06 },
      uTint: { value: new THREE.Vector3(1, 1, 1) }, uLift: { value: new THREE.Vector3(0, 0, 0) },
      uSat: { value: 1.08 }, uVignette: { value: 0.42 }, uGrain: { value: 0.028 }, uCA: { value: 0.012 },
      uExposure: { value: 1.0 }, uFlash: { value: 0 }, uFlashCol: { value: new THREE.Vector3(1, 1, 1) },
    });
    P.uniforms = compMat.uniforms;
    P.brightUniforms = brightMat.uniforms;

    function pass(mat, target) {
      quad.material = mat;
      renderer.setRenderTarget(target);
      renderer.render(quadScene, cam);
    }
    function blur(src, tmp, dst, w, h) {
      blurMat.uniforms.tSrc.value = src.texture;
      blurMat.uniforms.uDir.value.set(1 / w, 0);
      pass(blurMat, tmp);
      blurMat.uniforms.tSrc.value = tmp.texture;
      blurMat.uniforms.uDir.value.set(0, 1 / h);
      pass(blurMat, dst);
    }

    P.setSize = function () {
      renderer.getDrawingBufferSize(size);
      P.sceneRT.setSize(size.x, size.y);
      for (const rt of [P.brightRT, P.blurA1, P.blurA2]) rt.setSize(half(size.x), half(size.y));
      for (const rt of [P.blurB1, P.blurB2]) rt.setSize(quarter(size.x), quarter(size.y));
    };

    /* project a world-space sun direction (or position) to screen UV */
    const _v = new THREE.Vector3(), _f = new THREE.Vector3();
    P.setSun = function (camera, sunWorldPos) {
      camera.getWorldDirection(_f);
      _v.copy(sunWorldPos).sub(camera.position).normalize();
      const facing = _f.dot(_v);
      _v.copy(sunWorldPos).project(camera);
      const onScreen = Math.max(0, 1 - Math.max(0, Math.abs(_v.x) - 1) * 2) * Math.max(0, 1 - Math.max(0, Math.abs(_v.y) - 1) * 2);
      P.uniforms.uSunUv.value.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5);
      P.uniforms.uSunVis.value = facing > 0 ? Math.min(1, facing * 1.5) * onScreen : 0;
    };

    P.render = function (scene, camera, time) {
      if (!P.enabled) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      renderer.setRenderTarget(P.sceneRT);
      renderer.render(scene, camera);

      brightMat.uniforms.tSrc.value = P.sceneRT.texture;
      pass(brightMat, P.brightRT);
      blur(P.brightRT, P.blurA1, P.blurA2, P.brightRT.width, P.brightRT.height);
      blur(P.blurA2, P.blurB1, P.blurB2, P.blurB1.width, P.blurB1.height);
      blur(P.blurB2, P.blurB1, P.blurB2, P.blurB1.width, P.blurB1.height);

      const u = compMat.uniforms;
      u.tScene.value = P.sceneRT.texture;
      u.tBloomA.value = P.blurA2.texture;
      u.tBloomB.value = P.blurB2.texture;
      u.tBright.value = P.brightRT.texture;
      u.uTime.value = (time || 0) % 100;
      pass(compMat, null);
    };

    /* per-world grading presets: tint (gain) + lift + saturation */
    P.grade = function (tint, lift, sat) {
      P.uniforms.uTint.value.set(tint[0], tint[1], tint[2]);
      P.uniforms.uLift.value.set(lift[0], lift[1], lift[2]);
      P.uniforms.uSat.value = sat;
    };

    P.flash = function (rgb, amount) {
      P.uniforms.uFlashCol.value.set(rgb[0], rgb[1], rgb[2]);
      P.uniforms.uFlash.value = Math.max(P.uniforms.uFlash.value, amount);
    };
    P.tick = function (dt) {
      P.uniforms.uFlash.value = Math.max(0, P.uniforms.uFlash.value - dt * 1.6);
    };

    return P;
  }

  SW.PostFX = { create };
})(window.SW = window.SW || {});
