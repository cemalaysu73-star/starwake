/* =========================================================================
 *  audio.js — procedural WebAudio: UI blips, mining beam, scanner chirps,
 *  discovery chimes, engine hum, planetary wind. No audio files needed.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const A = { ctx: null, master: null, muted: false, loops: {} };

  function ctx() {
    if (!A.ctx) {
      A.ctx = new (window.AudioContext || window.webkitAudioContext)();
      A.master = A.ctx.createGain();
      A.master.gain.value = 0.5;
      A.master.connect(A.ctx.destination);
    }
    if (A.ctx.state === "suspended") A.ctx.resume();
    return A.ctx;
  }

  function env(node, t0, a, peak, d) {
    node.gain.setValueAtTime(0.0001, t0);
    node.gain.exponentialRampToValueAtTime(peak, t0 + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }

  function beep(freq, dur, type, vol, slide) {
    if (A.muted) return;
    const c = ctx(), t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    env(g, t, 0.01, vol || 0.18, dur);
    o.connect(g); g.connect(A.master);
    o.start(t); o.stop(t + dur + 0.1);
  }

  function noiseBuffer(c) {
    if (A._nb) return A._nb;
    const b = c.createBuffer(1, c.sampleRate * 1.5, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    A._nb = b;
    return b;
  }

  /* filtered noise burst — explosions, impacts, shutter */
  function noiseBurst(dur, vol, cutoff) {
    if (A.muted) return;
    const c = ctx(), t = c.currentTime;
    const src = c.createBufferSource(); src.buffer = noiseBuffer(c);
    const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(cutoff, t);
    f.frequency.exponentialRampToValueAtTime(60, t + dur);
    const g = c.createGain(); env(g, t, 0.005, vol, dur);
    src.connect(f); f.connect(g); g.connect(A.master);
    src.start(t); src.stop(t + dur + 0.05);
  }

  const SFX = {
    ui() { beep(880, 0.06, "square", 0.06); },
    open() { beep(520, 0.09, "sine", 0.1, 760); },
    close() { beep(760, 0.09, "sine", 0.1, 520); },
    scan() { beep(420, 0.5, "sine", 0.12, 1600); },
    discovery() {
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.22, "sine", 0.14), i * 110));
    },
    yield() { beep(660, 0.05, "triangle", 0.1, 700); },
    damage() { beep(120, 0.25, "sawtooth", 0.22, 60); },
    death() { beep(220, 1.4, "sawtooth", 0.2, 40); },
    land() { beep(320, 0.3, "sine", 0.14, 180); },
    launch() { beep(180, 0.7, "sawtooth", 0.12, 420); },
    warp() { beep(160, 1.6, "sawtooth", 0.16, 1400); },
    dock() { beep(440, 0.12, "sine", 0.1); setTimeout(() => beep(660, 0.16, "sine", 0.1), 140); },
    buy() { beep(980, 0.07, "square", 0.08); setTimeout(() => beep(1240, 0.09, "square", 0.08), 80); },
    denied() { beep(220, 0.15, "square", 0.1, 180); },
    overheat() { beep(300, 0.4, "sawtooth", 0.14, 90); },
    zap() { beep(1400, 0.07, "sawtooth", 0.05, 500); },
    bolt() { beep(700, 0.12, "square", 0.05, 220); },
    explode() { noiseBurst(0.9, 0.35, 900); beep(90, 0.8, "sawtooth", 0.18, 30); },
    hit() { noiseBurst(0.18, 0.2, 2400); },
    alarm() { [0, 220, 440].forEach((d) => setTimeout(() => beep(880, 0.16, "square", 0.08, 660), d)); },
    beacon() { [392, 523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.4, "sine", 0.1), i * 140)); },
    lamp() { beep(1200, 0.04, "square", 0.05); },
    photo() { noiseBurst(0.08, 0.15, 5000); },
  };

  /* looping layers: engine hum / wind / mining — call setLoop each frame */
  function setLoop(name, on, intensity, freqBase) {
    if (A.muted) on = false;
    let L = A.loops[name];
    if (on && !L) {
      const c = ctx();
      const g = c.createGain(); g.gain.value = 0; g.connect(A.master);
      let src;
      if (name === "wind" || name === "mine") {
        src = c.createBufferSource();
        src.buffer = noiseBuffer(c); src.loop = true;
        const f = c.createBiquadFilter();
        f.type = name === "wind" ? "bandpass" : "lowpass";
        f.frequency.value = name === "wind" ? 500 : 900;
        src.connect(f); f.connect(g);
        L = { g, src, f };
      } else {
        src = c.createOscillator();
        src.type = "sawtooth";
        src.frequency.value = freqBase || 55;
        const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 240;
        src.connect(f); f.connect(g);
        L = { g, src, f };
      }
      src.start();
      A.loops[name] = L;
    }
    if (L) {
      const target = on ? Math.min(0.4, intensity || 0.1) : 0;
      L.g.gain.setTargetAtTime(target, A.ctx.currentTime, 0.15);
      if (name === "engine" && L.src.frequency) L.src.frequency.setTargetAtTime(45 + (intensity || 0) * 260, A.ctx.currentTime, 0.1);
      if (name === "wind" && L.f) L.f.frequency.setTargetAtTime(300 + (intensity || 0) * 900, A.ctx.currentTime, 0.3);
      if (!on && target === 0) { /* keep node alive; cheap */ }
    }
  }

  function toggleMute() {
    A.muted = !A.muted;
    if (A.master) A.master.gain.value = A.muted ? 0 : 0.5;
    return A.muted;
  }

  SW.Audio = { play(n) { if (SFX[n]) SFX[n](); }, setLoop, toggleMute, get muted() { return A.muted; } };
})(window.SW = window.SW || {});
