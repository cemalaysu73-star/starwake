/* =========================================================================
 *  player.js — first-person on-foot controller: walk / sprint / jump /
 *  jetpack / swim, with terrain collision and head-bob.
 * ========================================================================= */
(function (SW) {
  "use strict";

  const EYE = 1.7, GRAV = 24;

  function createState() {
    return {
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      yaw: 0, pitch: 0,
      onGround: false,
      jetpack: 100, stamina: 100,
      bobT: 0,
    };
  }

  const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _move = new THREE.Vector3();

  function update(P, dt, opts) {
    const I = SW.Input;
    const md = I.consumeMouse();
    P.yaw -= md.x * 0.0021;
    P.pitch -= md.y * 0.0021;
    P.pitch = Math.max(-1.45, Math.min(1.45, P.pitch));

    const heightAt = opts.heightAt;
    const gh = heightAt(P.pos.x, P.pos.z);
    const waterY = opts.waterY !== undefined ? opts.waterY : -1e9;
    const headY = P.pos.y + EYE;
    const swimming = waterY > -1e8 && headY < waterY + 0.35;
    const underwater = waterY > -1e8 && headY < waterY - 0.25;

    /* movement basis from yaw */
    _f.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
    _r.set(-_f.z, 0, _f.x);
    _move.set(0, 0, 0);
    if (I.keys["KeyW"]) _move.add(_f);
    if (I.keys["KeyS"]) _move.sub(_f);
    if (I.keys["KeyD"]) _move.add(_r);
    if (I.keys["KeyA"]) _move.sub(_r);
    if (_move.lengthSq() > 0) _move.normalize();

    const wantSprint = (I.keys["ShiftLeft"] || I.keys["ShiftRight"]) && _move.lengthSq() > 0 && !swimming;
    const sprinting = wantSprint && P.stamina > 1;
    if (sprinting) P.stamina = Math.max(0, P.stamina - dt * 16 / (opts.sprintMul || 1));
    else P.stamina = Math.min(100, P.stamina + dt * 12);

    let speed = swimming ? 4.2 : sprinting ? 10.5 : 6;

    /* horizontal velocity with grounding-dependent responsiveness */
    const accel = P.onGround || swimming ? 10 : 3;
    P.vel.x += (_move.x * speed - P.vel.x) * Math.min(1, dt * accel);
    P.vel.z += (_move.z * speed - P.vel.z) * Math.min(1, dt * accel);

    /* vertical: swim / jetpack / jump / gravity */
    if (swimming) {
      P.vel.y *= 1 - Math.min(1, dt * 3);
      P.vel.y -= 2 * dt;                                   /* soft sink */
      if (I.keys["Space"]) P.vel.y += 14 * dt;
      if (I.keys["ControlLeft"]) P.vel.y -= 10 * dt;
      P.jetpack = Math.min(100, P.jetpack + dt * 20);
    } else {
      P.vel.y -= GRAV * dt;
      if (I.keys["Space"]) {
        if (P.onGround) { P.vel.y = 8.5; P.onGround = false; }
        else if (P.jetpack > 0.5) {                        /* jetpack burn */
          P.vel.y += 34 * dt;
          if (P.vel.y > 9) P.vel.y = 9;
          P.jetpack = Math.max(0, P.jetpack - dt * 26 / (opts.jetpackMul || 1));
          P.jetting = true;
        }
      } else P.jetting = false;
      if (P.onGround) P.jetpack = Math.min(100, P.jetpack + dt * 24);
    }

    P.pos.addScaledVector(P.vel, dt);

    /* trees & boulders: push out horizontally */
    if (opts.solids) {
      const sol = opts.solids;
      for (let i = 0; i < sol.length; i++) {
        const o = sol[i];
        if (o.r <= 0) continue;
        const dx = P.pos.x - o.x, dz = P.pos.z - o.z;
        const rr = o.r + 0.45;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-6) {
          const d = Math.sqrt(d2), push = (rr - d) / d;
          P.pos.x += dx * push; P.pos.z += dz * push;
        }
      }
    }

    /* terrain collision */
    const newGh = heightAt(P.pos.x, P.pos.z);
    if (P.pos.y < newGh) {
      P.pos.y = newGh;
      P.vel.y = 0;
      P.onGround = true;
    } else if (P.pos.y > newGh + 0.15) {
      P.onGround = false;
    }
    /* steep-slope pushback (can't walk up cliffs) */
    const rise = newGh - gh;
    if (rise > 1.4 && P.onGround) {
      P.pos.x -= P.vel.x * dt * 1.5;
      P.pos.z -= P.vel.z * dt * 1.5;
    }

    /* camera */
    const cam = opts.camera;
    const hSpeed = Math.sqrt(P.vel.x * P.vel.x + P.vel.z * P.vel.z);
    if (P.onGround && hSpeed > 0.5) P.bobT += dt * hSpeed * 1.4;
    const bob = Math.sin(P.bobT) * 0.05 * Math.min(1, hSpeed / 6);
    cam.position.set(P.pos.x, P.pos.y + EYE + bob, P.pos.z);
    cam.rotation.set(P.pitch, P.yaw, 0, "YXZ");

    return { speed: hSpeed, swimming, underwater, sprinting };
  }

  SW.Player = { createState, update, EYE };
})(window.SW = window.SW || {});
