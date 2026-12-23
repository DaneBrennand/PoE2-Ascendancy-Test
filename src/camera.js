// Third-person orbit camera: smoothed follow, lock-on framing, collision, sprint FOV kick, shake.
import * as THREE from 'three';
import { damp, dampAngle } from './ik.js';

export class CameraRig {
  constructor(camera, world) {
    this.cam = camera; this.world = world;
    this.yaw = Math.PI; this.pitch = 0.22; this.dist = 4.75; this.distCur = 4.75;
    this.pivot = new THREE.Vector3(0, 1.5, 0); this.fov = 55; this.recenterT = 0;
    this.ray = new THREE.Raycaster(); this.tmp = new THREE.Vector3();
    this.shakeOff = new THREE.Vector3(); this.tmp2 = new THREE.Vector3(); this.lockAim = new THREE.Vector3();
    this.anchor = new THREE.Vector3(0, 1.82, 0);   // deadzone-filtered follow target
    this.kF = 0; this.kFv = 0; this.kD = 0; this.kDv = 0; this.kFT = 0;   // cinematic kicks (fov / distance springs)
    this.mode = 'third'; this.isoYaw = Math.PI * 0.75; this.isoDist = 21; this.modeBlend = 0;
  }
  // BOOM: throw the camera back and widen the view, then it springs home
  boom(dist = 1.8, fov = 12) { this.kDv += dist * 17; this.kFv += fov * 17; }
  // hard cut (load, warp, respawn): every follow / smoothing state is placed AT the rest pose behind the player, so the
  // first frame after the cut is already settled - nothing eases in from where the camera was (or from the origin)
  snap(player, yaw = this.yaw, pitch = this.pitch) {
    const p = player.group.position;
    this.yaw = yaw; this.pitch = pitch;
    this.anchor.set(p.x, p.y + 1.82, p.z); this.pivot.copy(this.anchor);
    this.lockAim.set(0, 0, 0); this.bigK = 0; this.recenterT = 0;
    this.kF = this.kFv = this.kD = this.kDv = 0; this.modeBlend = this.mode === 'iso' ? 1 : 0;
    this.distCur = this.mode === 'iso' ? this.isoDist : this.dist; this.fov = this.mode === 'iso' ? 34 : 55;
  }
  // (perf) camera collision: nearest hit of the boom ray against the static world meshes through a 2D triangle grid
  // (world space, built once) - the same answer as Raycaster.intersectObjects (front faces only for FrontSide
  // materials), without testing all ~17k triangles and allocating an intersection per hit every frame (~1 ms CPU)
  buildGrid() {
    const C = 3, cells = new Map(), tris = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const m of this.world.meshes) {
      m.updateWorldMatrix(true, false); const g = m.geometry, P = g.attributes.position, I = g.index, n = I ? I.count : P.count;
      const cull = !Array.isArray(m.material) && m.material.side === THREE.FrontSide;
      for (let i = 0; i < n; i += 3) {
        const i0 = I ? I.getX(i) : i, i1 = I ? I.getX(i + 1) : i + 1, i2 = I ? I.getX(i + 2) : i + 2;
        a.fromBufferAttribute(P, i0).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(P, i1).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(P, i2).applyMatrix4(m.matrixWorld);
        const t = tris.length; tris.push({ a: a.clone(), b: b.clone(), c: c.clone(), cull, stamp: 0 });
        const x0 = Math.floor(Math.min(a.x, b.x, c.x) / C), x1 = Math.floor(Math.max(a.x, b.x, c.x) / C), z0 = Math.floor(Math.min(a.z, b.z, c.z) / C), z1 = Math.floor(Math.max(a.z, b.z, c.z) / C);
        for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const k = x * 100003 + z; let L = cells.get(k); if (!L) cells.set(k, L = []); L.push(t); }
      }
    }
    this.grid = { C, cells, tris, n: this.world.meshes.length, stamp: 0, hit: new THREE.Vector3() };
  }
  castWorld(ray, far) {
    if (!this.grid || this.grid.n !== this.world.meshes.length) this.buildGrid();
    const G = this.grid, C = G.C, o = ray.origin, d = ray.direction, st = ++G.stamp;
    const ex = o.x + d.x * far, ez = o.z + d.z * far;
    const x0 = Math.floor(Math.min(o.x, ex) / C), x1 = Math.floor(Math.max(o.x, ex) / C), z0 = Math.floor(Math.min(o.z, ez) / C), z1 = Math.floor(Math.max(o.z, ez) / C);
    let best = Infinity;
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const L = G.cells.get(x * 100003 + z); if (!L) continue;
      for (const ti of L) { const T = G.tris[ti]; if (T.stamp === st) continue; T.stamp = st;
        if (ray.intersectTriangle(T.a, T.b, T.c, T.cull, G.hit)) { const dd = G.hit.distanceTo(o); if (dd <= far && dd >= this.ray.near && dd < best) best = dd; } } }
    return best;
  }
  toggleIsoZoom() { this.isoZoom = !this.isoZoom; this.isoDist = this.isoZoom ? 12.5 : 21; return this.isoZoom; }   // close / wide isometric framing (eased by the existing distance damping)
  // (user 16:32) entering iso keeps the heading you were looking from (only the pitch / distance ease to iso), never
  // swinging round to a stored angle
  toggleMode() { this.mode = this.mode === 'third' ? 'iso' : 'third'; if (this.mode === 'iso') this.isoYaw = this.yaw; return this.mode; }
  update(dt, player, input, fx) {
    const look = input.look;
    if (input.lookIsRate) { this.yaw -= look.x * 3.2 * dt; this.pitch += look.y * 2.2 * dt; }
    else { this.yaw -= look.x; this.pitch += look.y; }
    if (input.wheel) { if (this.mode === 'iso') this.isoDist = Math.min(34, Math.max(12, this.isoDist + input.wheel * 1.2)); else this.dist = Math.min(7, Math.max(2.2, this.dist + input.wheel * 0.3)); input.wheel = 0; }
    this.pitch = Math.min(1.15, Math.max(-0.55, this.pitch));
    const p = player.group.position;
    // elastic follow: small character movements inside a soft deadzone don't move the camera at all; beyond it the
    // camera is pulled along by a spring (looser in isometric). Vertical has its own small deadzone (steps, bobbing).
    const iso = this.mode === 'iso';
    const dz = player.lock ? 0.08 : iso ? 0.45 : 0.18;
    const ox = p.x - this.anchor.x, oz = p.z - this.anchor.z; const ol = Math.hypot(ox, oz);
    if (ol > dz) { const k = (ol - dz) / ol; this.anchor.x += ox * k; this.anchor.z += oz * k; }
    // the front flip: frame the body itself (pelvis + 0.89 m, the standing head height above it) rather than the root -
    // upside down at the apex the body hangs at the root's height, and the landing squat must not drag the camera into the
    // floor (never below root + 1.3 m); blended in / out by player.camJumpW, no roll (yaw / pitch untouched)
    let fy = p.y + 1.82; const jw = player.camJumpW || 0;
    if (jw > 0.001 && player.b && player.b.hip) { const hy = player.b.hip.getWorldPosition(this.tmp2).y; fy += (Math.max(p.y + 1.3, hy + 0.89) - fy) * jw; }
    const ydz = player.jumpAir ? 0.05 : 0.18; const oy = fy - this.anchor.y; if (Math.abs(oy) > ydz) this.anchor.y += oy - Math.sign(oy) * ydz;
    const fk = iso ? 6.5 : 10;
    this.pivot.x = damp(this.pivot.x, this.anchor.x, fk, dt); this.pivot.z = damp(this.pivot.z, this.anchor.z, fk, dt); this.pivot.y = damp(this.pivot.y, this.anchor.y + (this.assistY || 0), player.jumpAir ? 12 : 7, dt);   // assistY: a soft framing nudge (the ascension's deep hunch)   // a jump: the camera rides up and down with you
    this.modeBlend = damp(this.modeBlend, iso ? 1 : 0, 4, dt);
    if (iso) {
      // isometric: fixed high angle, right stick / mouse rotates around the character
      if (input.lookIsRate) this.isoYaw -= look.x * 2.0 * dt; else this.isoYaw -= look.x;
      // (01:07) keyboard + mouse: a middle-button drag also tilts it (mouse only; the pad keeps the fixed tilt)
      if (!input.lookIsRate && input.cursorMode) this.isoPitch = Math.min(1.25, Math.max(0.3, (this.isoPitch ?? 0.68) + look.y));
      else if (input.lookIsRate && input.padPan) this.isoPitch = Math.min(1.25, Math.max(0.3, (this.isoPitch ?? 0.68) + look.y * 1.4 * dt));   // (01:58) pad camera control: the stick tilts it too
      this.yaw = dampAngle(this.yaw, this.isoYaw, 6, dt); this.pitch = damp(this.pitch, this.isoPitch ?? 0.68, 6, dt);   // iso pitch ~39 deg (was 0.88 ~50 deg: user 13:30 "a little too top down")
    }
    let dist = this.dist;
    if (player.lock && !iso) {
      // Souls-style lock: camera sits behind the player on the target->player line; the player is the pivot and always in frame.
      const t = player.lock.pos; const d = Math.hypot(t.x - p.x, t.z - p.z);
      const want = Math.atan2(p.x - t.x, p.z - t.z);
      // when the target is right on top of us, the line flips wildly: hold the current heading
      const rate = d < 1.2 ? 0 : d < 2.2 ? 4 * (d - 1.2) : 7;
      this.yaw = dampAngle(this.yaw, want, rate, dt);
      // look down slightly more when close, and track target height
      const dy = (t.y - 0.3) - (p.y + 1.82);
      const wantPitch = THREE.MathUtils.clamp(0.2 + Math.max(0, 3.5 - d) * 0.06 - Math.atan2(dy, Math.max(d, 1.5)) * 0.6, -0.2, 0.7);
      this.pitch = damp(this.pitch, wantPitch, 4, dt);
      dist = this.dist + 0.3;
    } else if (!iso && Math.abs(look.x) + Math.abs(look.y) < 1e-4 && player.speed > 3 && input.device === 'pad') {
      // gentle auto-follow behind when running with the pad
      this.recenterT += dt;
      if (this.recenterT > 0.8) this.yaw = dampAngle(this.yaw, player.yaw + Math.PI, 0.9, dt);
    } else this.recenterT = 0;
    // a large foe up close: the boom eases out so a 3-metre angel never fills the lens (souls-style big-boss framing)
    { let want = 0; const B = this.bigFoe; if (B && B.active && !iso) { const d = Math.hypot(B.pos.x - p.x, B.pos.z - p.z); want = THREE.MathUtils.clamp((7.5 - d) * 0.24, 0, 1.4); }
      this.bigK = damp(this.bigK || 0, want, 2.2, dt); dist += this.bigK; }
    const sprintK = player.sprinting ? 1 : 0;
    // cinematic springs: wind-up zoom target (kFT) + boom impulses, critically damped back to rest
    const a = player.action; this.kFT = a && a.mv.transformAt !== undefined && a.mv.clip !== 'calm' && !a.trDone ? -10 * Math.min(1, a.t / a.mv.transformAt) : 0;
    this.kFv += ((this.kFT - this.kF) * 30 - this.kFv * 8) * dt; this.kF += this.kFv * dt;
    this.kDv += ((this.kFT * 0.04 - this.kD) * 26 - this.kDv * 7.5) * dt; this.kD += this.kDv * dt;
    const baseFov = 55 + (34 - 55) * this.modeBlend + this.kF;
    this.fov = damp(this.fov, baseFov + (1 - this.modeBlend) * (sprintK * 7 + (player.action && player.action.charge ? 4 * player.weapons.tier : 0)), 4, dt);
    dist = dist + (this.isoDist - dist) * this.modeBlend + this.kD;
    this.cam.fov = this.fov; this.cam.updateProjectionMatrix();
    dist += sprintK * 0.5;
    const dir = this.tmp.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    // shoulder offset
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const pivot = this.pivot.clone().addScaledVector(right, 0 * (1 - this.modeBlend)); pivot.y -= 0.6 * this.modeBlend;   // centred (no shoulder offset)
    // collision
    this.ray.set(pivot, dir); this.ray.far = dist + 0.3;
    const hitD = this.rayOld ? ((h) => (h.length ? h[0].distance : Infinity))(this.ray.intersectObjects(this.world.meshes, false)) : this.castWorld(this.ray.ray, this.ray.far);   // (rayOld: A/B only)
    let d = dist; if (hitD < Infinity && this.modeBlend < 0.5) d = Math.max(0.6, hitD - 0.3);
    this.distCur = d < this.distCur ? d : damp(this.distCur, d, 4, dt);
    this.cam.position.copy(pivot).addScaledVector(dir, this.distCur);
    // shake
    const s = fx.shake * fx.shake * 0.12; const t = performance.now() / 1000;
    this.shakeOff.set(Math.sin(t * 47) * s, Math.sin(t * 59 + 1) * s, Math.sin(t * 53 + 2) * s);
    this.cam.position.add(this.shakeOff);
    const lookAt = pivot.clone();
    if (player.lock && this.mode !== 'iso') {
      // aim between player and target, but bounded so the player never leaves the frame
      const tp = player.lock.pos; const toT = this.tmp2.set(tp.x - pivot.x, (tp.y - 0.2) - pivot.y, tp.z - pivot.z);
      const len = toT.length(); if (len > 1e-3) toT.multiplyScalar(Math.min(len * 0.3, 1.6) / len);
      this.lockAim.lerp(toT, 1 - Math.exp(-8 * dt));
      lookAt.add(this.lockAim);
    } else this.lockAim.multiplyScalar(Math.exp(-8 * dt)), lookAt.add(this.lockAim);
    this.cam.lookAt(lookAt);
  }
}
