/* =========================================================================
 *  engine.js — renderer / camera / input bootstrap and shared utilities.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const E = {};

  E.init = function (container) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.35, 120000);
    camera.rotation.order = "YXZ";

    window.addEventListener("resize", () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      if (E.post) E.post.setSize();
    });

    E.renderer = renderer; E.scene = scene; E.camera = camera;
    E.post = SW.PostFX ? SW.PostFX.create(renderer) : null;
    E.clock = new THREE.Clock();
    return E;
  };

  /* ------------------------- input ------------------------------------- */
  const Input = {
    keys: {}, pressedOnce: {},
    mouseDX: 0, mouseDY: 0, wheel: 0,
    lmb: false, rmb: false, locked: false,
    _enabled: true,
  };

  Input.setup = function (canvasContainer) {
    window.addEventListener("keydown", (e) => {
      if (e.repeat) return;
      Input.keys[e.code] = true;
      Input.pressedOnce[e.code] = true;
      if (["Space", "Tab", "KeyE", "F1", "F2", "F3"].indexOf(e.code) >= 0 && Input._enabled) e.preventDefault();
    });
    window.addEventListener("keyup", (e) => { Input.keys[e.code] = false; });
    window.addEventListener("blur", () => { Input.keys = {}; Input.lmb = false; Input.rmb = false; });

    document.addEventListener("mousemove", (e) => {
      if (!Input.locked) return;
      Input.mouseDX += e.movementX || 0;
      Input.mouseDY += e.movementY || 0;
    });
    document.addEventListener("mousedown", (e) => {
      if (e.button === 0) Input.lmb = true;
      if (e.button === 2) Input.rmb = true;
    });
    document.addEventListener("mouseup", (e) => {
      if (e.button === 0) Input.lmb = false;
      if (e.button === 2) Input.rmb = false;
    });
    document.addEventListener("wheel", (e) => { Input.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener("contextmenu", (e) => e.preventDefault());
    document.addEventListener("pointerlockchange", () => {
      Input.locked = document.pointerLockElement === canvasContainer;
    });
    Input.lockTarget = canvasContainer;
  };

  Input.lock = function () {
    if (Input.lockTarget && !Input.locked) { try { Input.lockTarget.requestPointerLock(); } catch (e) {} }
  };
  Input.unlock = function () { if (document.exitPointerLock) document.exitPointerLock(); };
  Input.once = function (code) {
    if (Input.pressedOnce[code]) { Input.pressedOnce[code] = false; return true; }
    return false;
  };
  Input.consumeMouse = function () {
    const d = { x: Input.mouseDX, y: Input.mouseDY, w: Input.wheel };
    Input.mouseDX = 0; Input.mouseDY = 0; Input.wheel = 0;
    return d;
  };
  Input.endFrame = function () { Input.pressedOnce = {}; };

  /* ------------------------- shared helpers ---------------------------- */

  /* soft radial-gradient sprite texture, cached */
  let _softTex = null;
  E.softTexture = function () {
    if (_softTex) return _softTex;
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.6)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    _softTex = t; return t;
  };

  /* hard-edged star dot */
  let _starTex = null;
  E.starTexture = function () {
    if (_starTex) return _starTex;
    const c = document.createElement("canvas"); c.width = c.height = 32;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.2, "rgba(255,255,255,0.9)");
    grad.addColorStop(0.5, "rgba(255,255,255,0.25)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad; g.fillRect(0, 0, 32, 32);
    _starTex = new THREE.CanvasTexture(c);
    return _starTex;
  };

  E.disposeGroup = function (root) {
    root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
  };

  SW.Engine = E;
  SW.Input = Input;
})(window.SW = window.SW || {});
