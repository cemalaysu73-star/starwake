/* =========================================================================
 *  main.js — boot: animated title screen, seed selection, save detection.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const $ = (id) => document.getElementById(id);
  let menuAnim = 0;

  /* drifting parallax starfield behind the title */
  function menuStars() {
    const cv = $("menu-stars"), g = cv.getContext("2d");
    const stars = [];
    const resize = () => { cv.width = innerWidth; cv.height = innerHeight; };
    resize(); addEventListener("resize", resize);
    for (let i = 0; i < 420; i++) stars.push({ x: Math.random(), y: Math.random(), z: Math.random() * 0.9 + 0.1, t: Math.random() * 6 });
    const draw = (ts) => {
      g.clearRect(0, 0, cv.width, cv.height);
      for (const s of stars) {
        s.x -= s.z * 0.00012;
        if (s.x < 0) s.x += 1;
        const a = 0.35 + 0.65 * Math.abs(Math.sin(ts * 0.001 * s.z + s.t));
        g.fillStyle = "rgba(220,240,255," + (a * s.z).toFixed(3) + ")";
        const r = s.z * 1.6;
        g.fillRect(s.x * cv.width, s.y * cv.height, r, r);
      }
      menuAnim = requestAnimationFrame(draw);
    };
    menuAnim = requestAnimationFrame(draw);
  }

  function start(seed, saved) {
    cancelAnimationFrame(menuAnim);
    $("menu").style.display = "none";
    SW.Game.init(seed, saved);
    setTimeout(() => { const f = $("fade"); f.style.opacity = "0"; f.style.pointerEvents = "none"; }, 400);
  }

  window.addEventListener("DOMContentLoaded", () => {
    menuStars();
    const f = $("fade"); f.style.opacity = "0";

    const saved = SW.Save.load();
    const btnC = $("btn-continue"), btnN = $("btn-new");
    btnN.disabled = true;
    const msg = $("menu-msg");
    /* photoscanned assets load while you read the title screen */
    SW.Assets.load((n, total) => { msg.textContent = "Loading photoscanned assets… " + Math.min(n, total) + " / " + total; })
      .then((ok) => {
        btnN.disabled = false;
        if (saved) btnC.disabled = false;
        msg.textContent = (ok ? "" : "HD assets unavailable (serve the folder over http) — using procedural look. ") +
          (saved ? "Saved journey found — seed \"" + saved.galaxySeed + "\", " +
            Object.keys((saved.discoveries && saved.discoveries.planets) || {}).length + " worlds charted." : "");
      });
    /* shareable seeds: index.html?seed=anything */
    const qs = new URLSearchParams(location.search).get("seed");
    if (qs) $("seed-input").value = qs.slice(0, 40);

    $("btn-new").onclick = () => {
      let seed = $("seed-input").value.trim();
      if (!seed) {
        const words = ["HORIZON", "ECHO", "DRIFT", "NOVA", "AURORA", "ZENITH", "EMBER", "TIDE", "LUMEN", "HALCYON"];
        seed = words[Math.floor(Math.random() * words.length)] + "-" + Math.floor(Math.random() * 9999);
      }
      if (saved && !confirm("Start a new journey? Your saved progress will be replaced.")) return;
      SW.Save.clear();
      SW.Audio.play("open");
      start(seed, null);
    };
    btnC.onclick = () => { if (saved) { SW.Audio.play("open"); start(saved.galaxySeed, saved); } };
    $("seed-input").addEventListener("keydown", (e) => { if (e.key === "Enter") $("btn-new").click(); e.stopPropagation(); });
  });
})(window.SW = window.SW || {});
