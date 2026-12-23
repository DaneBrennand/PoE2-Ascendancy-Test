// Player: locomotion blending, procedural lean/inertia, foot IK + planting, action/combat state machine.
import { BZ_LANCE } from './lunge.js';
import { splitterCooldown } from './corruption.js';
import * as THREE from 'three';
import { Pose, PoseAccum, blendPose, applyPose } from './anim.js';
import { buildSwingPath, swingTip } from './swingsmooth.js';
// out = A -> B at c (c > 1 extrapolates past B: overshoot). Rotations by extrapolated slerp, translations linearly.
const _mq0 = new THREE.Quaternion(), _mq1 = new THREE.Quaternion(), _md = new THREE.Quaternion();
function morphPose(out, A, B, c) {
  for (let j = 0; j < out.n; j++) {
    const o = j * 4; _mq0.fromArray(A.q, o); _mq1.fromArray(B.q, o); if (_mq0.dot(_mq1) < 0) _mq1.set(-_mq1.x, -_mq1.y, -_mq1.z, -_mq1.w);
    _md.copy(_mq0).invert().multiply(_mq1); const w = Math.min(1, Math.max(-1, _md.w)), ang = 2 * Math.acos(w), sn = Math.sqrt(1 - w * w);
    if (sn > 1e-5) { const k = ang * c; const f = Math.sin(k / 2) / sn; _md.set(_md.x * f, _md.y * f, _md.z * f, Math.cos(k / 2)); } else _md.set(0, 0, 0, 1);
    _mq0.multiply(_md).normalize(); _mq0.toArray(out.q, o);
    const t3 = j * 3; for (let i = 0; i < 3; i++) out.t[t3 + i] = A.t[t3 + i] + (B.t[t3 + i] - A.t[t3 + i]) * c;
  }
}
import { MOVES, SKILLS, STANCE_MOVES, EVADE_MOVES } from './moves.js';
import { BUFF_DURATION } from './bladebuff.js';
import { solveTwoBone, rotateBoneWorld, setBoneWorldQuat, worldPos, damp, dampAngle, angleDiff, Spring } from './ik.js';
// (?swingraw: the light attacks' blades exactly as authored, A/B)
const SWING_RAW = typeof location !== 'undefined' && /[?&]swingraw\b/.test(location.search), SWING_L = 0.83;
const _ssH = new THREE.Vector3(), _ssS = new THREE.Vector3(), _ssT = new THREE.Vector3(), _ssA = new THREE.Vector3(), _ssB = new THREE.Vector3(), _ssQ = new THREE.Quaternion(), _ssC = new THREE.Quaternion(), _ssL = new THREE.Quaternion(), _ssR = new THREE.Quaternion();

const UP = new THREE.Vector3(0, 1, 0);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// outSoft: decelerates but keeps ~35% of its speed at the end, so a roll flows into running instead of stopping dead
// (20:29) the front flip's landing (clip 'jump' f29-46) is authored with the body still carrying forward over the planted
// foot, but the clip is in place - so its planted foot slid ~0.66 m BACK under the root and the planter re-stepped the feet
// back, then forward again. This is that drift (the planted right foot's clip position, PC trace bzfix_jump_1, clip time
// 0.967-1.53 s normalised): jump_land travels the root along it, so the clip foot stays on its touchdown spot.
const LAND_FLIP = [[0, 0], [0.039, 0.018], [0.08, 0.035], [0.139, 0.116], [0.18, 0.187], [0.219, 0.256], [0.298, 0.381], [0.378, 0.498], [0.479, 0.63], [0.559, 0.728], [0.637, 0.817], [0.739, 0.906], [0.819, 0.948], [0.918, 0.988], [1, 1]];
const tabEase = (T, t) => { if (t <= 0) return 0; if (t >= 1) return 1; let i = 1; while (T[i][0] < t) i++; const a = T[i - 1], b = T[i]; return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]); };
const EASE = { out: (t) => 1 - (1 - t) * (1 - t), inout: (t) => t * t * (3 - 2 * t), lin: (t) => t, outSoft: (t) => 0.65 * (1 - (1 - t) * (1 - t)) + 0.35 * t, landFlip: (t) => tabEase(LAND_FLIP, t) };

// gait design speeds (m/s) and the clip used at each anchor
const FREE_GAITS = [[0, 'idle'], [1.6, 'walk_f'], [3.1, 'jog_f'], [4.5, 'run'], [6.6, 'sprint']];
const STRAFE_GAITS = [[0, 'idle'], [1.6, 'walk'], [3.1, 'jog']];
const DIRS = ['f', 'l', 'bl', 'b', 'br', 'r'];

const _hv0 = new THREE.Vector3(0, -0.085, 0), _fdA = new THREE.Vector3(), _fdB = new THREE.Vector3(), _fdC = new THREE.Vector3(), _fqY = new THREE.Quaternion();
// idle stance draw-in (fraction of the authored lateral spread removed): 0.45 -> 0.21 with the leg bind fix (character.js),
// so the idle stance sits midway between the old human and bone looks (user 14:58)
const IDLE_IN = 0.29;
const _lftV = new THREE.Vector3();
const _jhV = new THREE.Vector3();   // (scratch: hip height in the air)
export class Player {
  constructor({ char, lib, world, input, fx, weapons, scene, hud }) {
    Object.assign(this, { char, lib, world, input, fx, weapons, scene, hud });
    this.human = false;   // human base form (vanilla physical attacks, no Berserk); false = ascended (bone / Berserk)
    this.group = new THREE.Group(); this.group.add(char.root); scene.add(this.group);
    const names = char.meta.joints; this.J = (n) => char.bones[names.indexOf(n)];
    this.bones = char.bones; this.nj = lib.nj;
    this.b = {
      root: this.J('root_jntBnd'), hip: this.J('hip_jntBnd'), spine1: this.J('spine_1_jntBnd'), spine2: this.J('spine_2_jntBnd'), chest: this.J('chest_jntBnd'),
      neck: this.J('neck_jntBnd'), head: this.J('head_jntBnd'),
      L: { thigh: this.J('L_thigh_jntBnd'), knee: this.J('L_knee_jntBnd'), ankle: this.J('L_ankle_jntBnd'), toe: this.J('L_toe_jntBnd') },
      R: { thigh: this.J('R_thigh_jntBnd'), knee: this.J('R_knee_jntBnd'), ankle: this.J('R_ankle_jntBnd'), toe: this.J('R_toe_jntBnd') },
      wR: this.J('aux_R_Weapon_attachment_jntBnd'), wL: this.J('aux_L_Weapon_attachment_jntBnd'),
    };
    // masks
    const lowerSet = new Set(['root_jntBnd', 'hip_jntBnd', 'L_thigh_jntBnd', 'L_knee_jntBnd', 'L_ankle_jntBnd', 'L_foot_jntBnd', 'L_toe_jntBnd', 'aux_L_foot_attachment', 'L_knee_attachment_jntBnd',
      'R_thigh_jntBnd', 'R_knee_jntBnd', 'R_ankle_jntBnd', 'R_foot_jntBnd', 'R_toe_jntBnd', 'aux_R_foot_attachment', 'R_knee_attachment_jntBnd']);
    this.lowerMask = new Float32Array(this.nj); lib.joints.forEach((n, i) => { this.lowerMask[i] = lowerSet.has(n) ? 1 : 0; });
    this.hipIdx = lib.joints.indexOf('hip_jntBnd'); this.sp1Idx = lib.joints.indexOf('spine_1_jntBnd');
    this.twistIdx = ['spine_1_jntBnd', 'spine_2_jntBnd', 'chest_jntBnd'].map((n) => lib.joints.indexOf(n)).filter((i) => i >= 0);
    // poses
    const P = () => new Pose(this.nj);
    this.P = { loco: P(), act: P(), tmp: P(), tmp2: P(), out: P(), snap: P(), last: P() };
    this.acc = new PoseAccum(this.nj);
    // state
    this.pos = new THREE.Vector3(0, 0, 0); this.vel = new THREE.Vector3(); this.yaw = 0; this.yawRate = 0;
    this.visualY = 0; this.vy = 0; this.grounded = true;
    this.stance = 'dual'; this.phase = 0; this.idleT = 0; this.speed = 0; this.sprinting = false; this.sprintT = 0; this.lastSprintEnd = -9;
    this.locoVel = new THREE.Vector3(); this.locoSpeed = 0; this.travelFrame = new THREE.Vector3(); this.legW = 0;
    this.lock = null; this.action = null; this.combo = 0; this.lastActionKey = null; this.lastActionEnd = -9; this.time = 0;
    this.xf = { w: 0, dur: 0.1 }; this.stamina = 100; this.staminaDelay = 0; this.walkMode = false;
    this.lean = { bank: new Spring(90, 16), pitch: new Spring(80, 15) }; this.prevVel = new THREE.Vector3();
    this.hipDrop = 0; this.strideK = 1; this.planterW = 0;
    this.feet = { L: this.makeFoot(), R: this.makeFoot() };
    this.debug = { ik: true, planter: true, lean: true, warp: true };
    this.modifier = false; // skill palette
    this.events = [];
    this.weapons.setStance(this.stance, false);
    this.tmpv = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.ground = { y: 0, nx: 0, ny: 1, nz: 0 };
  }
  makeFoot() { return { lock: false, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), step: null, w: 0, target: new THREE.Vector3(), contact: 0 }; }
  clip(name, stance = this.stance) { return this.lib.clips[stance + '/' + name]; }

  // ------------------------------------------------------------------ input helpers
  moveWorld(cam) {
    const i = this.input.move; const f = this.tmpv[0]; cam.getWorldDirection(f); f.y = 0; f.normalize();
    const r = this.tmpv[1].crossVectors(f, UP).normalize();
    return new THREE.Vector3().addScaledVector(f, i.y).addScaledVector(r, i.x);
  }
  facingVec(out = new THREE.Vector3()) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  snapshot(dur) { // crossfade from the last output pose
    this.P.snap.copy(this.P.last); this.xf.w = 1; this.xf.dur = Math.max(0.01, dur);
  }
  // ---- foot-phase matching: transitions start the new clip at the point where its legs are where yours are now,
  // so a crossfade never swaps the front and back foot (no leg darting across)
  footMetric(pose) {
    if (!this._fk) {
      const B = this.bones, par = B.map((b) => B.indexOf(b.parent));
      let top = this.b.root; while (top.parent && B.includes(top.parent)) top = top.parent;
      this.group.updateMatrixWorld(true);
      const M = new THREE.Matrix4().copy(this.group.matrixWorld).invert().multiply(top.parent.matrixWorld);
      this._fk = { par, M, iL: B.indexOf(this.b.L.ankle), iR: B.indexOf(this.b.R.ankle), v: new THREE.Vector3(), q: new THREE.Quaternion() };
    }
    const F = this._fk; const pos = (i) => {
      const v = new THREE.Vector3(pose.t[i * 3], pose.t[i * 3 + 1], pose.t[i * 3 + 2]);
      for (let j = F.par[i]; j >= 0; j = F.par[j]) { F.q.set(pose.q[j * 4], pose.q[j * 4 + 1], pose.q[j * 4 + 2], pose.q[j * 4 + 3]); v.applyQuaternion(F.q); v.x += pose.t[j * 3]; v.y += pose.t[j * 3 + 1]; v.z += pose.t[j * 3 + 2]; }
      return v.applyMatrix4(F.M);
    };
    const L = pos(F.iL), R = pos(F.iR);
    return { dz: L.z - R.z, dh: L.y - R.y };   // forward split between the feet, and which one is lifted
  }
  // full joint transform in character (group) space from a pose (FK with rotations)
  // (user 20:56 / 21:00) the light attacks' authored wrists flick between keys - a wavy blade path in slow motion. Each
  // hand's blade is turned (at the wrist) toward its swing path smoothed in polar form (swingsmooth.js); the sweep's
  // timing and extent stay as authored. ?swingraw: the clip as authored.
  smoothSwing(clip, t, pose) {
    const W = this.weapons, cache = clip._swingS || (clip._swingS = {});
    for (const [side, att] of [['r', W.handR], ['l', W.handL]]) {
      const ia = this.bones.indexOf(att), ih = this.bones.indexOf(att.parent); if (ia < 0 || ih < 0) continue;
      let S = cache[side];
      if (S === undefined) {
        const tmp = this.P.tmp2, tips = [];
        for (let f = 0; f < clip.frames; f++) { clip.sample(f / 30, tmp); this.fkMatrix(tmp, ia).decompose(_ssH, _ssQ, _ssS); tips.push(new THREE.Vector3(0, SWING_L, 0).applyQuaternion(_ssQ).add(_ssH)); }
        S = cache[side] = buildSwingPath(tips, { sigma: 1.0 });
      }
      if (!S) continue;
      const w = swingTip(S, t, _ssT); if (w < 1e-3) continue;
      this.fkMatrix(pose, ia).decompose(_ssH, _ssQ, _ssS);
      const d0 = _ssA.set(0, 1, 0).applyQuaternion(_ssQ), d1 = _ssB.subVectors(_ssT, _ssH).normalize();
      d1.lerp(d0, 1 - w).normalize();
      const qc = _ssC.setFromUnitVectors(d0, d1);
      // hand local' = parentWorld^-1 * qc * parentWorld * hand local (character space)
      const ip = this._fk.par[ih]; this.fkMatrix(pose, ip).decompose(_ssH, _ssQ, _ssS);
      const qp = _ssQ, ql = _ssL.fromArray(pose.q, ih * 4);
      const r = _ssR.copy(qp).invert().multiply(qc).multiply(qp).multiply(ql).normalize();
      r.toArray(pose.q, ih * 4);
    }
  }
  fkMatrix(pose, idx) {
    if (!this._fk) this.footMetric(pose);
    const F = this._fk, M = new THREE.Matrix4(), L = new THREE.Matrix4(), q = new THREE.Quaternion(), t = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const chain = []; for (let j = idx; j >= 0; j = F.par[j]) chain.push(j);
    M.copy(F.M);
    for (let k = chain.length - 1; k >= 0; k--) { const j = chain[k]; t.set(pose.t[j * 3], pose.t[j * 3 + 1], pose.t[j * 3 + 2]); q.set(pose.q[j * 4], pose.q[j * 4 + 1], pose.q[j * 4 + 2], pose.q[j * 4 + 3]); L.compose(t, q, one); M.multiply(L); }
    return M;
  }
  // which blades actually swing during hit window i of a move, decided from the authored clip itself: each blade tip's
  // path length through the window in character space. Cached per move + window. Returns { r, l, gs }.
  swingMask(a, i) {
    const mv = a.mv; mv._swing = mv._swing || {}; const key = this.stance + ':' + i;
    if (mv._swing[key]) return mv._swing[key];
    const h = mv.hits[i]; const B = this.bones; const iR = B.indexOf(this.weapons.handR), iL = B.indexOf(this.weapons.handL);
    const tmp = this.P.tmp2; const tipLen = this.stance === 'gs' ? 1.42 : 1.16;
    const len = { r: 0, l: 0 }; let prev = null;
    for (let k = 0; k <= 14; k++) {
      const t = h[0] - 0.04 + (h[1] - h[0] + 0.08) * k / 14; a.clip.sample(Math.max(0, t), tmp);
      const tip = (ix) => new THREE.Vector3(0, tipLen, 0).applyMatrix4(this.fkMatrix(tmp, ix));
      const cur = { r: tip(iR), l: tip(iL) };
      if (prev) { len.r += cur.r.distanceTo(prev.r); len.l += cur.l.distanceTo(prev.l); }
      prev = cur;
    }
    const mx = Math.max(len.r, len.l);
    const res = this.stance === 'gs' ? { gs: true, r: true, l: false } : { r: len.r >= mx * 0.6 && len.r > 0.25, l: len.l >= mx * 0.6 && len.l > 0.25 };
    mv._swing[key] = res; return res;
  }
  footTable(clip, n = 48) {   // cached foot metric over a clip (normalised time)
    clip._ft = clip._ft || {};
    if (!clip._ft[n]) { const T = []; const tmp = this.P.tmp2; for (let i = 0; i < n; i++) { clip.sample((i / n) * clip.dur, tmp); T.push(this.footMetric(tmp)); } clip._ft[n] = T; }
    return clip._ft[n];
  }
  // Foot tables are baked to assets/foot_tables.json (keyed by clip name + duration) and loaded at startup; only a
  // clip whose length changed since the bake is recomputed. window.__bakeFeet() regenerates the file's contents.
  precomputeFeet(baked = null) {
    for (const [k, c] of Object.entries(this.lib.clips || {})) {
      if (!(c.loop || /sprint_end/.test(k))) continue;
      const e = baked && baked[k];
      if (e && Math.abs(e.dur - c.dur) < 1e-4) { c._ft = c._ft || {}; c._ft[48] = e.t; } else this.footTable(c);
    }
  }
  bakeFeet() { const out = {}; for (const [k, c] of Object.entries(this.lib.clips || {})) if (c.loop || /sprint_end/.test(k)) out[k] = { dur: c.dur, t: this.footTable(c) }; return out; }
  bestMatch(clip, cur, from = 0, to = 1) {   // normalised time in [from, to) whose legs best match `cur`
    const T = this.footTable(clip); let best = from, bd = 1e9;
    for (let i = 0; i < T.length; i++) { const u = i / T.length; if (u < from || u >= to) continue;
      const d = Math.abs(T[i].dz - cur.dz) + 0.6 * Math.abs(T[i].dh - cur.dh); if (d < bd) { bd = d; best = u; } }
    return best;
  }

  // ------------------------------------------------------------------ actions
  // ------------------------------------------------------------------ actions
  startAction(key, opts = {}) {
    const mv = MOVES[key];
    if (!mv) return false;
    if (mv.gsOnly && this.stance !== 'gs') return false;
    if (mv.splitter && (this.splitCd || 0) > 0) return false;   // World Splitter cooldown (22:04): refused until the last one has faded out
    const clip = this.clip(mv.clip);
    if (!clip) return false;
    const prev = this.action;
    if (prev && prev.hswap) this.finishHumanSwap(prev);   // a human swap cut short still completes (weapons glide to place)
    if (prev && prev.swapAt !== undefined && !prev.swapDone) { prev.swapDone = true; this.weapons.setStance(prev.mv.morphSwap.to, true, this, true); this.fx.swapJoin(this, prev.mv.morphSwap.to); }   // swap interrupted: finish it now
    if (prev && prev.charge && !prev.charge.done) this.weapons.collapseTiers(0.4);
    this.snapshot(Math.max(0.1, opts.blendIn ?? mv.blendIn ?? 0.12));   // never a hard cut: every transition crossfades at least 0.1 s
    if ((mv.stop || mv.pivot || mv.matchFeet) && !opts.t0) {   // enter the clip on the matching foot
      opts = { ...opts, t0: this.bestMatch(clip, this.footMetric(this.P.last), 0, 0.3) * clip.dur };
    }
    // no direction given: an evasive move still travels its own way (a backstep / back dash goes BACK, a side dash goes
    // to its side) - before, every caller that left dir out (tests, chained moves) sent a backstep forwards and a side
    // dash forwards while its strafe clip stepped sideways (a crab-slide)
    let dir;
    if (opts.dir) dir = opts.dir.clone().setY(0).normalize();
    else { const f = this.facingVec(); dir = mv.sideStep ? (key.endsWith('l') ? new THREE.Vector3(f.z, 0, -f.x) : new THREE.Vector3(-f.z, 0, f.x)) : mv.backstep ? f.negate() : f; }
    this.action = { key, mv, clip, t: opts.t0 || 0, el: 0, dir, btn: opts.btn || null, travelP: (mv.travel || []).map(() => 0), hitDone: new Set(),
      seg: 0, queued: false, charge: mv.charge ? { time: 0, tier: 0, released: false, done: false } : null, impactDone: false, landDone: false };
    if (opts.faceDir) {
      const ny = Math.atan2(dir.x, dir.z), dy = angleDiff(this.yaw, ny);
      // cursor mode: the body was twisted toward the cursor - the snapshot is turned back by the snap, so the crossfade
      // whips the body round over ~0.1 s instead of the whole character jumping to the new heading in one frame
      if (this.aimOn && Math.abs(dy) > 0.02) this.yawHips(this.P.snap, -dy, 0);
      this.yaw = ny;
    }
    // started while running/walking: the attack is layered on the upper body and locomotion keeps the legs, speed and
    // steering (seamless running attacks). From a standstill it keeps its full-body lunge and planted footwork.
    // Berserk greatsword (2nd phase at rest): World Splitter starts already at the 2nd phase, skipping the first stage
    if (mv.chop && this.action.charge && this.weapons.baseTier >= 1) { this.action.t = mv.chop.tierT[0] + 0.02; this.action.charge.tier = 1; this.action.charge.time = 1.2; }
    // (dashes and lunges are NOT layered: their travel IS the move - e.g. Readied Dash must still cover its distance on the run)
    const lunge = mv.streak || (mv.travel && mv.travel.some((tr) => tr[2] > 2.5));
    if (mv.hits && !lunge && !mv.charge && !mv.chop && !mv.roll && !mv.backstep && !mv.stanceHold && !mv.skill && Math.hypot(this.vel.x, this.vel.z) > 1.0) this.action.moving = true;
    if (!mv.upperOnly) this.sprinting = false;   // a weapon swap never interrupts your movement
    this.events.push({ type: 'action', key });
    return true;
  }
  endAction() {
    { const a0 = this.action; if (a0 && a0.hswap) this.finishHumanSwap(a0); }
    { const a0 = this.action; if (a0 && a0.swapAt !== undefined && !a0.swapDone) { a0.swapDone = true; this.weapons.setStance(a0.mv.morphSwap.to, true, this, true); this.fx.swapJoin(this, a0.mv.morphSwap.to); } }   // a cancelled swap still completes
    const a = this.action; if (!a) return;
    if (a.charge) this.weapons.collapseTiers(a.charge.done ? 0.05 : 0.35);
    this.snapshot(a.mv.blendOut ?? 0.25);
    this._phaseSync = true;   // locomotion resumes on the foot the action finished on
    this.lastActionKey = a.key; this.lastActionEnd = this.time; this.action = null;
  }
  // chained arts (press-per-swing): the stick can't cancel while a follow-up is queued, while the current swing's
  // follow-up window is still open, or before the current swing's own hit has finished (cancel times are absolute
  // on the clip, so after jumping to the 2nd swing they'd otherwise end it instantly)
  segmentHoldsMove(a) {
    const mv = a.mv; if (!mv.segments) return false;
    if (a.queued) return true;
    if (a.seg < mv.segments.length - 1 && a.t < mv.segments[a.seg]) return true;
    const s0 = a.seg > 0 ? mv.segments[a.seg - 1] : 0, s1 = mv.segments[a.seg];
    const hits = (mv.hits || []).filter((h) => h[0] >= s0 - 0.05 && h[0] < s1);
    const hitEnd = hits.length ? hits[hits.length - 1][1] : s0;
    return a.t < hitEnd + 0.15;
  }
  rateAt(mv, t) {
    let r = 1; if (mv.warp) for (const [t0, rr] of mv.warp) if (t >= t0) r = rr;
    return r * (mv.rate || 1);
  }
  // ------------------------------------------------------------------ cursor mode (00:37)
  // main.js sets this.aim (the ground point under the arrow cursor) in keyboard + mouse isometric play, else null.
  get aimOn() { return !!this.aim && !this.lock && !this.jumpAir; }
  aimDir() { return this.aimOn ? new THREE.Vector3(Math.sin(this.aimYaw), 0, Math.cos(this.aimYaw)) : null; }
  updateAim() {
    if (!this.aim) { this.aimYaw = this.yaw; return; }
    // a cursor right on the character has no direction: the heading is held until it is 0.9 m clear again
    const dx = this.aim.x - this.pos.x, dz = this.aim.z - this.pos.z;
    if (this.aimYaw === undefined) this.aimYaw = this.yaw;
    if (dx * dx + dz * dz > 0.81) this.aimYaw = Math.atan2(dx, dz);
  }
  // Facing the cursor. Moving: the body turns onto it like lock-on (and walks / strafes). Standing still the turn is
  // layered (the twist itself is in evaluatePose: head first, then the chest, then the hips), and only once the cursor
  // has gone past what that can reach (~100 deg: head ~53, chest ~29, hips ~18 of it) does the body pivot round on its feet - a turn with angular momentum,
  // the feet re-placed in quick shuffle steps as it goes (standing planter, see this.aimT.piv) - until it faces it again.
  aimTurn(dt, idle) {
    const T = this.aimT || (this.aimT = { piv: false, rate: 0, w: 0, head: 0, spine: 0, hip: 0 });
    const r = angleDiff(this.yaw, this.aimYaw);
    if (!idle) { T.piv = false; T.rate = 0; this.yaw = dampAngle(this.yaw, this.aimYaw, 10, dt); return; }
    // (01:19) a pivot only starts once the body has settled from walking (the head / chest / hips can already look)
    T.still = this.speed < 0.06 && (this.gaitSp ?? 0) < 0.12 ? (T.still || 0) + dt : 0;
    if (!T.piv && Math.abs(r) > 1.75 && T.still > 0.12) T.piv = true;   // (01:03) only once the hips have joined in
    let want = 0;
    if (T.piv) { want = Math.sign(r) * Math.min(6.2, Math.abs(r) * 8 + 0.8); if (Math.abs(r) < 0.05) T.piv = false; }
    const acc = 42 * dt; T.rate += Math.max(-acc, Math.min(acc, want - T.rate));
    let step = T.rate * dt; if (T.piv && Math.abs(step) > Math.abs(r)) { step = r; T.rate = 0; T.piv = false; }   // lands on it, no overshoot
    if (!T.piv && Math.abs(T.rate) < 0.05) T.rate = 0;
    this.yaw += step;
  }
  // the layered twist toward the cursor at rest: each layer takes what the one before it cannot reach, the head fastest,
  // the hips slowest (so the head looks first, the chest follows, then the hips): world-up turns down the hip -> head chain
  aimTwist(out, dt) {
    const T = this.aimT || (this.aimT = { piv: false, rate: 0, w: 0, head: 0, spine: 0, hip: 0 });
    const a = this.action;
    const wT = this.aimOn && (!a || a.mv.upperOnly) && !this.sprinting ? 1 - smooth(0.4, 1.6, this.speed) : 0;
    T.w = damp(T.w, wT, wT > T.w ? 6 : 10, dt);
    const r = this.aimOn ? angleDiff(this.yaw, this.aimYaw) : 0;
    const cl = (x, m) => Math.max(-m, Math.min(m, x));
    const h = cl(r, 0.92), s1 = cl(r - h, 0.5), hp = cl(r - h - s1, 0.4);   // (01:03) head alone to ~53 deg, chest to ~81, hips to ~104
    // (01:03) clearly separated: in front of the eyes only the head turns (the chest takes a sliver so it isn't a neck-only
    // pivot), the chest only past the head's reach, the hips only past the chest's; each layer quick to follow
    T.head = damp(T.head, h * 0.96, 24, dt); T.spine = damp(T.spine, s1 + h * 0.04, 16, dt); T.hip = damp(T.hip, hp, 12, dt);
    // (01:50) sprinting in cursor mode: the legs run where you steer, but the body still follows the cursor in the same
    // staggered way - the head furthest (~46 deg), the chest after it (~23), the hips only a touch (~8, the run's hip
    // swing leans into it) - and the body leans into the side the cursor is on. Past ~105 deg (the cursor behind you)
    // the look eases back to the front: a runner doesn't stare backwards.
    const sT = this.aimOn && this.sprinting && !(a && !a.mv.upperOnly) ? 1 : 0;
    T.sw = damp(T.sw || 0, sT, sT > (T.sw || 0) ? 5 : 8, dt);
    const back = 1 - smooth(1.85, 2.5, Math.abs(r)), rs = r * back;
    const sh = cl(rs, 0.8), ss = cl(rs - sh, 0.4), sp2 = cl(rs - sh - ss, 0.14);
    T.sHead = damp(T.sHead || 0, sh, 14, dt); T.sSpine = damp(T.sSpine || 0, ss + sh * 0.15, 9, dt); T.sHip = damp(T.sHip || 0, sp2 + ss * 0.2, 6, dt);
    this.aimLean = -0.13 * Math.max(-1, Math.min(1, (T.sSpine + T.sHead * 0.5) / 0.8)) * T.sw;   // (read by the lean in applyProcedural)
    if (T.w < 1e-3 && T.sw < 1e-3) return;
    if (!this.aimChain) {
      const ch = []; for (let o = this.b.head; o && o !== this.b.hip; o = o.parent) ch.unshift(o);
      this.aimChain = [this.hipIdx, ...ch.map((o) => this.bones.indexOf(o)).filter((i) => i >= 0)];
      const nm = this.aimChain.map((i) => this.lib.joints[i]);
      this.aimShare = nm.map((n) => (/spine_1/.test(n) ? 0.3 : /spine_2/.test(n) ? 0.33 : /chest/.test(n) ? 0.37 : 0));
      this.aimHead = nm.map((n) => (/neck/.test(n) ? 0.4 : /head/.test(n) ? 0.6 : 0));
    }
    const w = T.w * T.w * (3 - 2 * T.w), sw = T.sw * T.sw * (3 - 2 * T.sw);
    const ang = this.aimChain.map((_, i) => ((i === 0 ? T.hip : 0) + T.spine * this.aimShare[i] + T.head * this.aimHead[i]) * w
      + ((i === 0 ? T.sHip : 0) + T.sSpine * this.aimShare[i] + T.sHead * this.aimHead[i]) * sw);
    this.yawChain(out, this.aimChain, ang);
  }
  // world-up turns down a parent -> child joint chain starting at the hips (each joint by its own angle; the children
  // inherit it, as in yawHips)
  yawChain(pose, idx, ang) {
    const ri = this.rootIdx ?? (this.rootIdx = this.lib.joints.indexOf('root_jntBnd'));
    const pq = this.b.root.parent ? this.b.root.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
    const upL = UP.clone().applyQuaternion(pq.multiply(new THREE.Quaternion().fromArray(pose.q, ri * 4)).invert()).normalize();
    const M = new THREE.Quaternion(), R = new THREE.Quaternion(), q = new THREE.Quaternion(), Mi = new THREE.Quaternion();
    for (let i = 0; i < idx.length; i++) {
      const j = idx[i] * 4; q.fromArray(pose.q, j);
      if (Math.abs(ang[i]) > 1e-5) { R.setFromAxisAngle(upL, ang[i]); Mi.copy(M).invert(); q.premultiply(M).premultiply(R).premultiply(Mi); q.toArray(pose.q, j); }
      M.multiply(q);
    }
  }
  inputDir(moveDir) { return moveDir.lengthSq() > 0.04 ? moveDir.clone().normalize() : null; }

  // locked on, stick sideways: a SIDE dodge that keeps you facing the target (moves.js SIDE: strafe-dash, no lateral clip exists)
  sideAngle(d) { const f = this.facingVec(); return Math.atan2(f.x * d.z - f.z * d.x, f.x * d.x + f.z * d.z); }   // facing -> stick, CCW from above
  startSide(prefix, d) {   // side dodge/dash toward d, facing kept (no faceDir): left or right strafe-dash clip
    const f = this.facingVec(); const left = f.z * d.x - f.x * d.z > 0;   // body-left = (f.z, 0, -f.x)
    return this.startAction(prefix + (left ? 'l' : 'r'), { dir: d, blendIn: 0.06 });
  }
  tryDodge(moveDir) {
    const d = this.inputDir(moveDir);
    // (00:23) bone form dodges like Berserk: the slashing dashes (forward / back / locked-on side dash), in its own
    // ghostflame look (the afterimages stay Berserk's alone)
    if (this.berserk || !this.human) return this.tryBzDash(d);
    // (22:51) locked on, stick sideways: a real side ROLL - the forward roll taken toward the side (the body turns into
    // it), the lock pulls the facing back onto the target as the roll comes up (the old strafe-jog dash read as a slide)
    if (d && this.lock) { const ang = this.sideAngle(d); if (Math.abs(ang) > 0.8 && Math.abs(ang) < 2.35) { const ok = this.startAction('dodge_f', { dir: d, faceDir: true, blendIn: 0.05 }); if (ok && this.action) this.action.sideRoll = true; return ok; } }
    if (!d) return this.startAction('dodge_b', { dir: this.facingVec().negate(), blendIn: 0.06 });
    // locked on and pulling back -> back roll while keeping the target in front
    if (this.lock && d.dot(this.facingVec()) < -0.55) return this.startAction('dodge_b', { dir: d, blendIn: 0.06 });
    return this.startAction('dodge_f', { dir: d, faceDir: true, blendIn: 0.05 });
  }
  // Berserk dash: forward / back, and when locked on a strafe dash (forward dash with the hips yawed into the travel
  // direction, torso twisted back to the target, facing kept on the target)
  tryBzDash(d) {
    const f = this.facingVec(), S = this.stance, F = S + '/bz_dash_f', B = S + '/bz_dash_b';
    if (!d) return this.startAction(B, { dir: f.clone().negate(), blendIn: 0.06, t0: MOVES[B].t0 });
    if (!this.lock) return this.startAction(F, { dir: d, faceDir: true, blendIn: 0.06, t0: MOVES[F].t0 });
    const ang = this.sideAngle(d);
    if (Math.abs(ang) > 2.35) return this.startAction(B, { dir: d, blendIn: 0.06, t0: MOVES[B].t0 });
    if (Math.abs(ang) > 0.8) return this.startSide('bz_side_', d);   // side dash, facing kept
    return this.startAction(F, { dir: d, blendIn: 0.06, t0: MOVES[F].t0 });
  }
  // human swap hand-offs (timed on the clips: release at the end of the reversed outgoing draw, grab at the first
  // frame of the incoming draw; both weapons glide hand <-> socket during the short pose blend between them)
  // Scabbards (weapons.js): the outgoing blades go home along their scabbard axis over the last TS of the reversed draw
  // (seated as the hands reach the clip's first frame), the incoming blades slide out along theirs from the incoming
  // draw's first frame (TD; the hand's own pull drives the slide where it is faster).
  humanSwapTiming(a) {
    const hs = a.mv.humanSwap, out = this.clip('swap', hs.from), inc = this.clip('swap', hs.to);
    const D1 = out.dur / hs.r1, D2 = inc.dur / hs.r2; return { hs, out, inc, D1, D2, X: hs.x, TS: hs.ts ?? 0.22, TD: hs.td ?? 0.24 };
  }
  updateHumanSwap(a) {
    const T = this.humanSwapTiming(a), h = a.hswap, W = this.weapons;
    if (!h.released && a.el >= T.D1 - T.TS) { h.released = true; for (const k of (T.hs.from === 'dual' ? ['R1', 'L1'] : ['GS0'])) W.humanStow(k, true, T.TS); }
    if (!h.grabbed && a.el >= T.D1 + T.X) { h.grabbed = true; W.setStance(T.hs.to, false); W.humanStance(T.hs.to, T.TD); }
  }
  finishHumanSwap(a) { const h = a.hswap; if (!h || h.grabbed) return; h.grabbed = h.released = true; const to = a.mv.humanSwap.to; this.weapons.setStance(to, false); this.weapons.humanStance(to, 0.2); }
  trySwap() {
    const to = this.stance === 'dual' ? 'gs' : 'dual';
    this.stance = to;
    if (this.human) {   // standard character: stow / draw with the real swap clips (moves.js */hswap), no blade morphing
      if (!this.startAction(to + '/hswap', { blendIn: 0.12 })) return false;
      this.action.hswap = { released: false, grabbed: false };
      this.input.rumble(0.35, 0.2, 90);
      return true;
    }
    this.startAction(to + '/swap', { blendIn: 0.04 });
    // the weapons change at the instant of the tear / the join (updateAction), not on the button press
    if (this.action) this.action.swapAt = to === 'dual' ? 0.06 : 0.14;   // snap: the instant the hands reach the grip
    this.input.rumble(0.6, 0.3, 140);
    return true;
  }
  launch(key, btn, moveDir) {
    const d = this.aimDir() || this.inputDir(moveDir);   // cursor mode: attacks go where the cursor points
    const mv = MOVES[key] || {};
    // from a run/sprint, lunges skip most of their standing wind-up and blend in longer, so the motion flows
    const fast = Math.hypot(this.vel.x, this.vel.z) > 3.5 && mv.runSkip;
    return this.startAction(key, { dir: d || this.facingVec(), faceDir: !!d && !this.lock, btn, t0: fast ? mv.runSkip : 0, blendIn: fast ? 0.2 : undefined });
  }
  tryAttack(kind, moveDir) {
    const S = this.stance; const now = this.time; const a = this.action;
    if (this.modifier) { const k = SKILLS[S][kind]; return k ? this.launch(k, kind, moveDir) : false; }
    // evasion follow-ups: during a roll/backstep, or within a short grace window after it ends
    const ev = a && EVADE_MOVES[a.key] ? a.key : (!a && EVADE_MOVES[this.lastActionKey] && now - this.lastActionEnd < 0.35 ? this.lastActionKey : null);
    if (ev) return this.launch(S + '/' + EVADE_MOVES[ev][kind], kind, moveDir);
    if (this.sprinting || now - this.lastSprintEnd < 0.25) return this.launch(S + (kind === 'light' ? '/sprint_attack' : '/sprint_heavy'), kind, moveDir);
    if (kind === 'light') {
      let next = S + '/light_a';
      if (a && a.mv.next && a.key.startsWith(S)) next = a.mv.next;
      else if (!a && this.lastActionKey && MOVES[this.lastActionKey] && MOVES[this.lastActionKey].next && now - this.lastActionEnd < 0.45 && this.lastActionKey.startsWith(S)) next = MOVES[this.lastActionKey].next;
      return this.launch(next, 'light', moveDir);
    }
    if (kind === 'heavy') return this.launch(S + '/dash_skill', 'heavy', moveDir);
    return false;
  }
  trySkill(slot, moveDir) {
    const k = SKILLS[this.stance][slot]; if (!k) { this.hud && this.hud.toast('Greatsword only'); return false; }
    return this.launch(k, slot, moveDir);
  }

  // ------------------------------------------------------------------ jump (A / X key)
  // Standing / walking: the standing leap (crouch, spring, tuck, land). From a run (> 3 m/s): the running take-off
  // (one-foot plant) and the run's momentum carries through the arc. The flight is real physics (gravity, momentum, a
  // little air control); the clip's flight frames are played by vertical phase and its own body lift is swapped for the
  // physics height, so the feet leave and meet the ground exactly when the body does - on the floor, a step or a ledge.
  tryJump(moveDir, mag) {
    if (this.jumpAir || !this.grounded) return false;
    const sp = Math.hypot(this.vel.x, this.vel.z), run = sp > 3.0;
    const key = this.stance + (run ? '/jump_run' : '/jump'), mv = MOVES[key];
    const d = this.inputDir(moveDir);
    const dir = run ? this.vel.clone().setY(0).normalize() : (d || this.facingVec());
    if (!this.startAction(key, { dir, faceDir: !this.lock && (run || !!d), t0: mv.t0, blendIn: mv.blendIn })) return false;
    // launch speed (horizontal): the run's own speed, or a hop toward the stick from a stand / walk
    if (!run) { this.vel.x = 0; this.vel.z = 0; }   // a standing / walking jump plants for its crouch (the launch speed is applied at take-off)
    this.planterW = 1;   // the crouch plants the feet where they are at once (no ramp-in under a moving body)
    // A foot on the ground locks right now, pinned by the part of it that is actually touching: the ball if it is down
    // (mid-stride the back foot is already on its toes; pinning the ankle instead swung the ball ~5 cm as the crouch
    // rolled the foot), else the heel. It stays on that spot until it genuinely pushes off at take-off. A foot that is
    // mid-swing (or mid re-placing step) at the press never comes down: it carries on through the crouch clear of the
    // ground into the flight pose (a one-foot take-off from the planted foot) - no shuffle, no pop.
    for (const side of ['L', 'R']) {
      const F = this.feet[side], leg = this.b[side], A = worldPos(leg.ankle, new THREE.Vector3()), T = worldPos(leg.toe, new THREE.Vector3());
      const gy = this.world.groundAt(A.x, A.z, A.y + 0.3).y, gt = this.world.groundAt(T.x, T.z, T.y + 0.3).y;
      const q = leg.ankle.getWorldQuaternion(new THREE.Quaternion()), H = (F.hv ? F.hv.clone() : new THREE.Vector3(0, -0.085, 0)).applyQuaternion(q).add(A);
      const ballDown = T.y - gt < 0.045, heelDown = H.y - this.world.groundAt(H.x, H.z, H.y + 0.3).y < 0.035;
      F.jSwing = false; F.jAnc = null;
      if (ballDown || heelDown || A.y - gy < 0.1) {
        F.lock = true; F.w = 1; F.step = null; F.rstep = null; F.phase = null; F.pos.set(A.x, A.y, A.z); F.quat.copy(q);
        F.jAnc = ballDown ? { k: 'toe', p: T.clone() } : { k: 'heel', p: H.clone() };
        F.jFlat = ballDown && heelDown ? 1 : 0; F.jQ = (F.jQ || new THREE.Quaternion()).copy(q); F.jAH = null;   // flat on the floor: the whole boot holds until the clip lifts the heel
      } else { F.jSwing = true; F.lock = false; F.step = null; F.rstep = null; F.phase = null; F.jH0 = A.y - gy; }
      F.dir0 = new THREE.Vector3(T.x - A.x, 0, T.z - A.z); if (F.dir0.lengthSq() < 1e-6) this.facingVec(F.dir0); F.dir0.normalize();
    }
    this.jTorso0 = this.torsoYaw();   // the upper body keeps this heading (relative to the facing) through the jump
    this.action.launch = run ? null : (d ? d.clone().multiplyScalar(Math.max(sp, 2.6 * Math.min(1, mag / 0.55))) : new THREE.Vector3());
    this.input.rumble(0.2, 0.2, 60);
    return true;
  }
  // shoulder line heading relative to the facing (rad)
  torsoYaw() {
    const L = this._shL || (this._shL = this.J('L_shoulder_jntBnd')), R = this._shR || (this._shR = this.J('R_shoulder_jntBnd'));
    if (!L || !R) return 0;
    const v = worldPos(L, _fdA).sub(worldPos(R, _fdB)); const yw = Math.atan2(v.x, v.z) - this.yaw;
    return Math.atan2(Math.sin(yw), Math.cos(yw));
  }
  jumpSteer(a, dt, moveDir, mag) {
    const J = a.mv.jump;
    if (!a.air) {   // crouch: a run keeps its pace into the take-off, a standing jump settles
      if (!J.run) this.vel.multiplyScalar(Math.exp(-dt * 7));
      this.yawRate = damp(this.yawRate, 0, 8, dt); return;
    }
    // air control: a gentle pull toward the stick (momentum dominates), speed capped at the launch speed
    if (mag > 0.05) {
      const cap = a.vcap, tv = this.tmpv[3].copy(moveDir).setY(0).normalize().multiplyScalar(cap * Math.min(1, mag / 0.55));
      const dv = tv.sub(this.vel).setY(0), mx = 4.5 * dt; if (dv.length() > mx) dv.setLength(mx);
      this.vel.add(dv);
      const s = Math.hypot(this.vel.x, this.vel.z); if (s > cap) this.vel.multiplyScalar(cap / s);
    }
    const prev = this.yaw, sp = Math.hypot(this.vel.x, this.vel.z);
    if (this.lock) this.yaw = dampAngle(this.yaw, Math.atan2(this.lock.pos.x - this.pos.x, this.lock.pos.z - this.pos.z), 4, dt);
    else if (sp > 0.8) this.yaw = dampAngle(this.yaw, Math.atan2(this.vel.x, this.vel.z), 3, dt);
    this.yawRate = damp(this.yawRate, angleDiff(prev, this.yaw) / Math.max(dt, 1e-4), 12, dt);
  }
  updateJump(a, dt, rate) {
    const J = a.mv.jump, clip = a.clip;
    if (!a.air) {
      a.t += dt * rate;
      if (a.t >= J.to) {   // take-off: the feet leave the ground on the authored frame
        a.t = J.to; a.air = true; this.jumpAir = true; this.grounded = false; this.vy = J.v0; this.jumpG = J.g; a.airT = 0;
        const swingSide = this.feet.L.jSwing && !this.feet.R.jSwing ? 'L' : this.feet.R.jSwing && !this.feet.L.jSwing ? 'R' : null;
        for (const sd of ['L', 'R']) { this.feet[sd].jAnc = null; this.feet[sd].jSwing = false; }   // the crouch pins / swing hold end at push-off
        // each foot's spot at take-off, relative to the pelvis in the facing frame: the legs leave from where they were and
        // converge under the body; the BACK foot (pushing off last) leaves a beat later and swings further
        { const f = this.facingVec(new THREE.Vector3()), hw = worldPos(this.b.hip, new THREE.Vector3()); a.foot0 = {};
          for (const sd of ['L', 'R']) { const A = worldPos(this.b[sd].ankle, new THREE.Vector3()); const dx = A.x - hw.x, dz = A.z - hw.z;
            a.foot0[sd] = { f: dx * f.x + dz * f.z, l: dx * f.z - dz * f.x, x: A.x, z: A.z, y: A.y }; }
          for (const sd of ['L', 'R']) this.b[sd].ankle.getWorldQuaternion(this.feet[sd].quatTO || (this.feet[sd].quatTO = new THREE.Quaternion()));   // the boots keep their take-off heading in the air
          const d = a.foot0.L.f - a.foot0.R.f;
          // the legs always work asymmetrically: the BACK foot (behind, or the one still planted while the other was swinging)
          // pushes off last; feet side by side (standing): the right foot pushes, the left leads
          a.backSide = swingSide ? (swingSide === 'L' ? 'R' : 'L') : Math.abs(d) < 0.03 ? 'R' : (d < 0 ? 'L' : 'R'); }
        if (a.launch) { this.vel.x = a.launch.x; this.vel.z = a.launch.z; }
        a.vcap = Math.max(2.6, Math.hypot(this.vel.x, this.vel.z)); this.jumpTop = this.pos.y;
        this.events.push({ type: 'jump' });
      }
    } else {
      a.airT += dt;
      // flight frames by vertical phase: rising half -> apex -> falling half; past the take-off level (dropping off a
      // ledge) it holds the reach-down just before touchdown until the ground is actually there
      const u = Math.min(1, Math.max(0, (J.v0 - this.vy) / (2 * J.v0)));
      a.t = J.to + (J.td - 1 / 30 - J.to) * u;
    }
    a.airW = a.air ? smooth(0, 0.12, a.airT) : 0;
    // the authored body lift is replaced by physics: on the ground (crouch / landing) the clip's own foot lift is taken out
    // of the pelvis; in the air the pelvis is held at J.hipAir above the physics position (the legs are posed by the tuck IK)
    const tc = Math.min(a.t, clip.dur), sole = clip.sole ? clip.curveAt(clip.sole, tc) : 0, hipY = clip.hipY ? clip.curveAt(clip.hipY, tc) : 0.93;
    this.jumpArc = J.clipLegs ? sole : sole * (1 - a.airW) + (hipY - (a.mv.jump.hipAir || 0.95)) * a.airW;   // clip legs: the clip's own foot lift is swapped for the physics height all the way (its legs, tuck and pelvis-over-feet as authored)
    // knee tuck over the flight (0 at take-off / touchdown, most around the apex): both feet drawn up under the body
    if (a.air) { const J = a.mv.jump, u = Math.min(1, Math.max(0, (J.v0 - this.vy) / (2 * J.v0))); this.jumpTuck = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.06)), 0.8); }
    else this.jumpTuck = 0;
  }
  jumpFall(dt) {
    this.vy -= (this.jumpG || 20) * dt; this.pos.y += this.vy * dt; this.jumpTop = Math.max(this.jumpTop ?? this.pos.y, this.pos.y);
    const g = this.world.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.3, this.ground);
    if (this.vy <= 0 && this.pos.y <= g.y) { this.pos.y = g.y; this.jumpLand(); }
  }
  jumpVisual(dt) {
    const a = this.action;
    if (!(a && a.mv.jump) && this.jumpArc > 0) { this.jumpArc = damp(this.jumpArc, 0, 12, dt); if (this.jumpArc < 1e-3) this.jumpArc = 0; }   // interrupted mid-air
    // the character root (and so the camera, which follows it) rides the physics arc exactly; the clip's own authored lift
    // is taken out of the pelvis instead (applyProcedural: hipLift)
    if (this.arcHold > 0) {   // just landed: the lift still in the pose fades out exactly with the landing crossfade
      const w = this.xf.w, k = w * w * (3 - 2 * w); this.hipLift = this.arcHold * k; if (w <= 0) this.arcHold = 0;
    } else this.hipLift = this.jumpArc || 0;
    this.visualY = this.pos.y;
  }
  jumpLand() {
    const a = this.action; const sp = Math.hypot(this.vel.x, this.vel.z);
    this.jumpAir = false; this.grounded = true; this.vy = 0;
    this.arcHold = this.jumpArc || 0; this.jumpArc = 0;
    this.planterW = 1;   // touchdown: the feet plant on the landing frame (the planter weight must not ramp in under a moving body)
    const drop = Math.max(0, (this.jumpTop ?? this.pos.y) - this.pos.y);
    this.fx.landDust(this.pos, 0.6);
    this.input.rumble(Math.min(1, 0.3 + drop * 0.25), 0.5, 110);
    this.events.push({ type: 'land', drop });
    if (a && a.mv.jump) {
      const moving = sp > 3.0 && this.input.move.mag > 0.3;   // a running landing goes straight back into the gait; anything slower lands planted and the legs soak up the drift
      if (!moving) { this.vel.x = 0; this.vel.z = 0; }   // planted landing: the legs absorb what little drift there was (no skid under planted feet)
      const key = this.stance + (moving ? '/jump_land_run' : '/jump_land'), mv = MOVES[key];
      this.startAction(key, { dir: this.facingVec(), t0: mv.t0, blendIn: mv.blendIn });
      if (moving && this.action) { this._phaseSync = true; this.legW = 1; }   // legs straight back into the gait (phase-matched to the landing stance) - never planted under a body still moving at run speed
      // touchdown: both feet are planted exactly where they are on this frame and stay there through the landing blend
      // (the legs re-pose under the IK, the feet don't travel); the gait / landing recovery lifts them again normally
      for (const side of ['L', 'R']) {
        const F = this.feet[side], A = worldPos(this.b[side].ankle, new THREE.Vector3());
        const gy = this.world.groundAt(A.x, A.z, A.y + 0.3).y;
        F.lock = true; F.w = 1; F.step = null; F.rstep = null; F.phase = null; F.armed = false; F.relToe = false;
        F.pos.set(A.x, gy + 0.085, A.z); this.b[side].ankle.getWorldQuaternion(F.quat); F.gy = gy;
        F.drop = null;
        // (20:29) the trailing foot still in the air: NOT locked at its touchdown xy (it was dropped straight down there while the
        // clip set it down ~0.35 m further on, then re-stepped to it) - it follows the clip down and plants where the clip puts it
        F.landAir = !moving && A.y - gy > 0.13; F.landPlant = !moving;
        if (F.landAir) { F.lock = false; F.w = 0; }
        else if (A.y - gy > 0.13) { F.drop = { t: 0, y0: A.y, y1: gy + 0.085 }; F.pos.y = A.y; }   // (running landing: as before - the gait's heel-strike takes it)
      }
      this.landLockT = this.time;
    }
  }
  // ------------------------------------------------------------------ X skill (pad X / key R): see xskill.js (the old blade coat, bladebuff.js, is no longer cast)
  tryBuff() { const k = this.stance + '/buff'; return this.startAction(k, { blendIn: MOVES[k] ? MOVES[k].blendIn : 0.15 }); }
  // main.js calls these on the 'jump' (pad A / key X) and 'buff' (pad X / key R) presses. Same gating as the other
  // actions: allowed from free movement or once the current move's dodge (jump) / attack (buff) cancel window is open.
  canCancelNow(what) { const a = this.action; return !a || (a.mv.cancel && a.t >= (a.mv.cancel[what] ?? 1e9) && !a.charge && !a.mv.loop); }
  jump() { if (!this.canCancelNow('dodge') || this.jumpAir || (this.action && this.action.mv.jump)) return false; return this.tryJump(this._cam ? this.moveWorld(this._cam) : new THREE.Vector3(), this._cam ? this.input.move.mag : 0); }
  buff() { if (!this.canCancelNow('attack') || this.jumpAir || (this.xSkill && !this.xSkill.ready())) return false; return this.tryBuff(); }   // human: War Cry; bone / Berserk: the small nova (cooldown in xskill.js)
  get buffActive() { return !!(this.bladeBuff && this.bladeBuff.active); }
  get buffT() { return this.bladeBuff ? this.bladeBuff.t : 0; }
  get buffMax() { return BUFF_DURATION; }

  // ------------------------------------------------------------------ main update
  update(dt, cam) {
    this.time += dt; this._cam = cam;
    this.updateAim();
    if (this.splitCd > 0) this.splitCd = Math.max(0, this.splitCd - dt);
    const inp = this.input;
    const moveDir = this.moveWorld(cam); const mag = Math.min(1, moveDir.length());
    this.moveMag = mag;   // (14:17) read by the foot planter (a roll steered into a run hands its feet straight to the gait)
    this.modifier = inp.down('skill');
    const act0 = this.action;
    const inSegments = act0 && act0.mv.segments;
    const canCancel = (what) => !this.action || (this.action.mv.cancel && this.action.t >= (this.action.mv.cancel[what] ?? 1e9));
    // dodge button: tap = roll (on release), hold = sprint
    const dodgeHeld = inp.down('dodge');   // holding the Sword Arts modifier must not drop you out of a sprint
    if (dodgeHeld) this.dodgeHoldT = (this.dodgeHoldT || 0) + dt;
    if (inp.released('dodge') && (this.dodgeHoldT || 0) < 0.26) this.dodgeQueued = this.time;
    if (!inp.down('dodge')) this.dodgeHoldT = 0;
    const wantSprint = ((dodgeHeld && this.dodgeHoldT >= 0.26) || inp.down('sprintKey')) && mag > 0.3;
    // press-per-swing: presses of the starting button during a segmented move queue the next swing
    if (inSegments && act0.btn && inp.peek(act0.btn)) { inp.consume(act0.btn); act0.queued = true; }
    const intents = [];
    if (this.dodgeQueued && this.time - this.dodgeQueued < 0.35) intents.push('dodge');
    if (inp.peek('light')) intents.push('light');
    if (inp.peek('heavy')) intents.push('heavy');
    if (inp.peek('swap')) intents.push('swap');
    for (const s of ['s1', 's3', 's4']) if (inp.peek(s)) inp.consume(s);   // face buttons no longer hold skills
    // Ready Stance (hold L1 / Q): enter, and follow-up attacks from it
    const inStance = this.action && this.action.mv.stanceHold;
    if (inStance) {
      for (const b of ['light', 'heavy']) if (inp.peek(b)) { inp.consume(b); const k = this.stance + '/' + STANCE_MOVES[b]; if (this.launch(k, b, moveDir)) { intents.length = 0; } break; }
    } else if (inp.peek('guard') && !this.modifier && (canCancel('attack') || (this.action && this.action.mv.toStance && this.action.t > (this.action.mv.cancel.attack - 0.3)))) {
      inp.consume('guard'); this.startAction(this.stance + '/stance', { btn: 'guard' }); intents.length = 0;
    }
    if (inp.peek('s2') && !this.modifier) inp.consume('s2');
    for (const it of intents) {
      if (it === 'dodge') { if (canCancel('dodge') || (this.action && this.action.mv.loop)) { if (this.tryDodge(moveDir)) this.dodgeQueued = 0; } break; }
      if (this.action && (this.action.charge || this.action.mv.loop)) break;
      if ((it === 'light' || it === 'heavy') && canCancel('attack')) { inp.consume(it); if (this.tryAttack(it, moveDir)) break; }
      if (it === 'swap' && canCancel('swap')) { inp.consume('swap'); this.trySwap(); break; }
      if (it[0] === 's' && canCancel('attack')) { inp.consume(it); if (this.trySkill(it, moveDir)) break; }
    }
    if (inp.pressed('lock')) this.toggleLock(cam);   // (R3 is always lock-on; the iso zoom is a hold on the camera button)
    if (this.lock) {
      if (this.lock.pos.distanceTo(this.pos) > 25) this.lock = null;
      else {   // souls-style target switch: flick the right stick / mouse sideways
        const lx = inp.lookIsRate ? inp.look.x : inp.look.x * 40;
        this.switchCd = Math.max(0, (this.switchCd || 0) - dt);
        if (Math.abs(lx) > 0.75 && !this.switchCd) { this.switchLock(cam, Math.sign(lx)); this.switchCd = 0.35; }
      }
    }

    const hadAct = this.action;
    if (this.action) this.updateAction(dt, moveDir, mag);
    if (this.action && !this.action.mv.loop && !this.action.charge && this.action.mv.cancel && this.action.t >= (this.action.mv.cancel.move ?? 1e9) && mag > 0.25 && !this.segmentHoldsMove(this.action)) {
      const carry = this.action.mv.carry;
      this.endAction();
      if (carry) {   // roll / backstep flows straight into the gait: keep moving at the exit speed, then accelerate naturally
        const v0 = 2.4;
        this.vel.copy(moveDir).setY(0).normalize().multiplyScalar(v0); this.speed = v0; this.locoSpeed = v0; this.locoVel.copy(this.vel);
        this.phase = this.phase || 0;
      }
    }

    // any action that just finished while the stick is held hands straight over to the requested gait (no idle frame)
    if (hadAct && !this.action && mag > 0.25 && Math.hypot(this.vel.x, this.vel.z) < 1.2) {
      const run = (inp.down('dodge') || inp.down('sprintKey')) ? 6.6 : (inp.device === 'pad' && mag < 0.55 ? 1.6 : 4.5);
      const v0 = Math.min(run, hadAct.mv.roll || hadAct.mv.backstep ? run : run * 0.7);
      this.vel.copy(moveDir).setY(0).normalize().multiplyScalar(v0); this.speed = v0; this.locoVel.copy(this.vel); this.locoSpeed = v0;
    }
    const act = this.action && !this.action.mv.upperOnly && !this.action.moving ? this.action : null;   // upper-body-only actions (weapon swap, attacks on the move) never touch movement
    const mobile = !act || (act.mv.lower && !(act.mv.chop && act.charge && act.charge.released)) || act.mv.legs;
    let maxSpeed = 0;
    if (mobile) {
      const walkCap = mag < 0.55 ? 1.6 : 4.5;
      maxSpeed = act ? (act.mv.landing && act.mv.legs ? (wantSprint ? 6.6 : walkCap) : act.mv.slowWalk || (act.mv.legs ? 1.5 : 1.6)) : (wantSprint ? 6.6 : walkCap);   // landing on the run: back into the gait at speed
      if ((this.lock || this.aimOn) && !wantSprint && !act) maxSpeed = Math.min(maxSpeed, 3.1);
    }
    const sprintingNow = !act && wantSprint;
    if (this.sprinting && !sprintingNow) this.lastSprintEnd = this.time;
    if (sprintingNow && !this.sprinting) { this.sprintStartT = this.time; this.sprintFromAim = !!(this.aimOn || this.lock); }
    this.sprinting = sprintingNow;
    const targetVel = this.tmpv[2].set(0, 0, 0);
    if (mag > 0.05 && mobile) {
      const analog = inp.device === 'pad' ? (mag < 0.55 ? Math.max(0.35, mag / 0.55) : 1) : 1;
      targetVel.copy(moveDir).normalize().multiplyScalar(maxSpeed * analog);
    }
    const curSpeed = Math.hypot(this.vel.x, this.vel.z);
    // (01:19) cursor mode coming out of a sprint: faster than the strafe gaits it still faces where it is going (and
    // brakes with the normal run stop); it turns to the cursor once it has slowed or settled - never swung round mid-slide
    this.aimCoast = this.aimOn && !this.sprinting && curSpeed > 3.4 && (this.aimCoast || this.time - this.lastSprintEnd < 0.1);
    const freeFacing = !(this.lock || this.aimOn) || this.sprinting || this.aimCoast;
    if (!this.action && freeFacing && curSpeed > 3.4) {
      const tSpeed = targetVel.length();
      if (tSpeed < 0.3) { this.startAction(curSpeed > 5.4 ? 'stop' : 'stop_run', { dir: this.vel.clone().normalize() }); this.action.stopSpeed = curSpeed; }
      else if (Math.abs(angleDiff(Math.atan2(this.vel.x, this.vel.z), Math.atan2(targetVel.x, targetVel.z))) > 2.1) {
        this.startAction('pivot', { dir: this.vel.clone().normalize() }); this.action.pivotYaw = Math.atan2(targetVel.x, targetVel.z); this.action.stopSpeed = curSpeed;
      }
    }
    const a2 = this.action && !this.action.mv.upperOnly && !this.action.moving ? this.action : null;
    if (a2 && a2.mv.jump) this.jumpSteer(a2, dt, moveDir, mag);
    else if (!a2 || (a2.mv.lower && !(a2.mv.chop && a2.charge && a2.charge.released)) || a2.mv.legs) {
      const accel = targetVel.lengthSq() > curSpeed * curSpeed ? (this.sprinting ? 7 : 11) : (curSpeed < 2.2 ? 4.2 : 9);   // ease out of walks: the stride settles instead of stopping dead
      // heading and speed have separate budgets: steering through a curve keeps your speed (no slow-motion circles);
      // only near-reversals (handled by the pivot) fall back to braking through the vector difference
      const tSp = Math.hypot(targetVel.x, targetVel.z);
      const h0 = Math.atan2(this.vel.x, this.vel.z), h1 = Math.atan2(targetVel.x, targetVel.z);
      const dHead = angleDiff(h0, h1);
      if (curSpeed > 0.6 && tSp > 0.6 && Math.abs(dHead) < 2.3 && (!a2 || a2.mv.legs || a2.mv.turn)) {
        const maxTurn = (this.sprinting ? 6.5 : curSpeed > 3 ? 9 : 12) * dt;
        let nh = h0 + Math.max(-maxTurn, Math.min(maxTurn, dHead));
        // (01:54) keyboard sprint: a new WASD direction is a 45 / 90 deg step in the wanted heading - instead of snapping
        // round at the full rate, the course bends over to it with angular momentum (turn speed builds and eases off
        // again on arrival: a smooth arc, the body banking into it through the lean)
        if (this.sprinting && inp.device !== 'pad') {
          const want = Math.sign(dHead) * Math.min(3.6, Math.abs(dHead) * 8 + 0.5), acc = 20 * dt;   // (45 deg in ~0.4 s, 90 in ~0.6)
          this.sprintTurnW = (this.sprintTurnW || 0) + Math.max(-acc, Math.min(acc, want - (this.sprintTurnW || 0)));
          let st = this.sprintTurnW * dt; if (Math.abs(st) > Math.abs(dHead)) { st = dHead; this.sprintTurnW = 0; }
          nh = h0 + st;
        } else this.sprintTurnW = 0;
        const ns = curSpeed + Math.max(-accel * dt, Math.min(accel * dt, tSp - curSpeed));
        this.vel.x = Math.sin(nh) * ns; this.vel.z = Math.cos(nh) * ns;
      } else {
        const dv = this.tmpv[3].subVectors(targetVel, this.vel); const maxDv = accel * dt; if (dv.length() > maxDv) dv.setLength(maxDv);
        this.vel.add(dv);
      }
      const prevYaw = this.yaw;
      if (this.aimOn && !this.lock && !this.sprinting && !this.aimCoast && !a2) this.aimTurn(dt, targetVel.lengthSq() < 0.01 && curSpeed < 0.6);   // cursor mode: see aimTurn
      else if (this.lock && !this.sprinting && !(a2 && a2.sideRoll && a2.t < (a2.mv.cancel ? a2.mv.cancel.move : 1.2) - 0.25)) {
        this.yaw = dampAngle(this.yaw, Math.atan2(this.lock.pos.x - this.pos.x, this.lock.pos.z - this.pos.z), a2 ? (a2.sideRoll ? 9 : 6) : 10, dt);
      } else if (targetVel.lengthSq() > 0.01 && (!a2 || a2.mv.turn)) {
        const sp = Math.hypot(this.vel.x, this.vel.z);
        const turnRate = a2 ? 7 : sp < 0.5 ? 14 : sp < 2 ? 12 : sp < 4.8 ? 11 : 8;
        const headTo = sp > 1.2 && !a2 ? Math.atan2(this.vel.x, this.vel.z) : Math.atan2(targetVel.x, targetVel.z);   // face where you are actually travelling
        {
          const y0 = this.yaw; let ny = dampAngle(this.yaw, headTo, turnRate, dt);
          // (01:33) a sprint started while facing the cursor / target: the body swings round onto the run with angular
          // momentum (the turn speed builds over ~0.3 s) instead of whipping 30 deg in its first frame
          const st = this.time - (this.sprintStartT ?? -9);
          if (this.sprinting && this.sprintFromAim && st < 0.6) { const m = Math.min(12, 2.5 + st * 32) * dt, d = angleDiff(y0, ny); if (Math.abs(d) > m) ny = y0 + Math.sign(d) * m; }
          this.yaw = ny;
        }
        const steer = a2 || (this.sprinting && inp.device !== 'pad') ? 0 : smooth(2.2, 5, sp);   // (01:54: the keyboard sprint's arc is already smoothed - pulling the travel back onto the lagging facing slowed the end of every course change to a crawl)
        if (steer > 0) { const fv = this.facingVec(this.tmpv[3]).multiplyScalar(sp); this.vel.lerp(fv, steer * Math.min(1, dt * 10)); }
      }
      this.yawRate = damp(this.yawRate, angleDiff(prevYaw, this.yaw) / Math.max(dt, 1e-4), 12, dt);
    } else {
      // momentum carries into the action and bleeds off over ~0.3s instead of stopping dead (no stutter out of a run)
      const early = a2 && a2.el < 0.35 && !a2.mv.roll && !a2.mv.backstep && !a2.mv.landing;
      this.vel.multiplyScalar(Math.exp(-dt * (a2 && a2.mv.landing ? 14 : early ? 3.2 : 9)));   // a planted landing soaks up the momentum at once (no skid) this.yawRate = damp(this.yawRate, 0, 8, dt);
    }
    this.moveBy(this.vel.x * dt, this.vel.z * dt, this.jumpAir ? 0.25 : 0.48);   // airborne: only low lips are cleared (walls stop you; you land on what you clear)
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    // velocity the legs should express: player velocity + any root-motion burst from the current action
    const trv = this.travelFrame || this.tmpv[4].set(0, 0, 0);
    this.locoVel.x = damp(this.locoVel.x, this.vel.x + trv.x / Math.max(dt, 1e-4), 14, dt);
    this.locoVel.z = damp(this.locoVel.z, this.vel.z + trv.z / Math.max(dt, 1e-4), 14, dt);
    if (this.travelFrame) this.travelFrame.set(0, 0, 0);
    this.locoSpeed = Math.hypot(this.locoVel.x, this.locoVel.z);
    this.stamina = 100;
    this.updateGround(dt);
    this.evaluatePose(dt);
    this.group.position.set(this.pos.x, this.visualY, this.pos.z);
    this.group.rotation.set(0, this.yaw, 0);
    this.group.updateMatrixWorld(true);
    this.applyProcedural(dt);
    this.updateEffectsAfterPose();
  }

  moveBy(dx, dz, stepH = 0.48) {
    const [x, z] = this.world.collideCircle(this.pos.x + dx, this.pos.z + dz, 0.34, this.pos.y, this.pos.y + 1.8, stepH);
    this.pos.x = x; this.pos.z = z;
  }
  updateGround(dt) {
    if (this.jumpAir) this.jumpFall(dt);
    else {
      const g = this.world.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.5, this.ground);
      if (g.y >= this.pos.y - 0.55 && this.vy <= 0.01) { // grounded (step down up to 55cm)
        this.pos.y = g.y; this.vy = 0; this.grounded = true;
      } else {
        this.grounded = false; this.vy -= 22 * dt; this.pos.y += this.vy * dt;
        if (this.pos.y < g.y) { this.pos.y = g.y; this.vy = 0; this.grounded = true; this.fx.landDust(this.pos, 0.6); }
      }
    }
    // jump: the root follows the physics exactly, minus the lift still in the pose (see updateJump / jumpLand)
    if (this.jumpAir || this.arcHold > 0 || this.jumpArc > 0) { this.jumpVisual(dt); return; }
    // visual smoothing for steps (fast up, slightly slower down)
    const k = this.pos.y > this.visualY ? 16 : 11;
    this.visualY = damp(this.visualY, this.pos.y, k, dt);
    if (Math.abs(this.visualY - this.pos.y) > 1.2) this.visualY = this.pos.y;
  }

  switchLock(cam, side) {
    const r = new THREE.Vector3(); cam.getWorldDirection(r); r.set(-r.z, 0, r.x).normalize();  // camera right
    const cur = this.lock; let best = null, bs = 1e9;
    for (const d of this.world.dummies) {
      if (d === cur || d.pos.distanceTo(this.pos) > 22) continue;
      const lat = d.pos.clone().sub(cur.pos).dot(r) * side; if (lat <= 0.2) continue;
      if (lat < bs) { bs = lat; best = d; }
    }
    if (best) this.lock = best;
  }
  toggleLock(cam) {
    if (this.lock) { this.lock = null; return; }
    let best = null, bs = 1e9; const f = new THREE.Vector3(); cam.getWorldDirection(f);
    for (const d of this.world.dummies) {
      const to = d.pos.clone().sub(this.pos); const dist = to.length(); if (dist > 22) continue;
      to.normalize(); const sc = dist * (1.6 - to.dot(f));
      if (sc < bs) { bs = sc; best = d; }
    }
    this.lock = best;
  }

  updateAction(dt, moveDir, mag) {
    { const a0 = this.action;
      if (a0 && a0.swapAt !== undefined && !a0.swapDone && a0.el >= a0.swapAt) {
        a0.swapDone = true; const to = a0.mv.morphSwap.to;
        this.weapons.setStance(to, true, this, true);   // fast: the blades come out of / go into the greatsword in a blink
        this.fx.swapJoin(this, to);
      } }
    this._dt = dt;
    const a = this.action; const mv = a.mv; const inp = this.input;
    a.el += dt;
    if (a.hswap) this.updateHumanSwap(a);
    let rate = this.rateAt(mv, a.t);
    // ---- World Splitter (charged_chop start -> hold loop -> end chop): the charge animation plays while the
    // button is held, tiers materialise on the authored pulses, release cuts to the downward chop.
    if (mv.chop && a.charge && !a.charge.released) {
      const C = mv.chop; const held = a.btn ? inp.down(a.btn) : false;
      a.charge.time += dt;
      for (let i = 0; i < C.tierT.length; i++) if (a.t >= C.tierT[i] && a.charge.tier < i + 1) {
        const tier = i + 1; if (this.onChargeTier && !this.onChargeTier(tier, a)) { a.charge.dry = true; break; }   // (user 10:51) each World Splitter charge costs mana (combat.js); dry = released below
        a.charge.tier = tier; this.weapons.setTier(tier); this.fx.tierUp(this, tier); inp.rumble(0.4 + tier * 0.25, 0.6, 160); this.events.push({ type: 'tier', tier });
      }
      if (!this.human) {   // (human form: no glow pulse, no darkening world - a plain, heavy wind-up)
        this.weapons.chargeGlow(a.charge.time);
        this.fx.post.dark = Math.max(this.fx.post.dark || 0, Math.min(1, a.charge.time / C.max) * 0.55);   // the world dims and hardens as the power builds
      }
      if (a.t >= C.loop[1]) a.t = C.loop[0] + ((a.t - C.loop[1]) % (C.loop[1] - C.loop[0]));
      if ((!held && a.el > 0.15) || a.charge.time > C.max || a.charge.dry) {
        a.charge.released = true; this.events.push({ type: 'release', tier: a.charge.tier });
        this.snapshot(a.t < 1.0 ? 0.2 : 0.14); a.t = C.endAt; a.dir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); rate = this.rateAt(mv, a.t);
      }
    }
    // ---- charge (generic): hold at the raise while the starting button is held
    if (!mv.chop && a.charge && !a.charge.released) {
      const held = a.btn ? inp.down(a.btn) : false;
      if (a.t >= mv.charge.holdAt) {
        if (held && a.charge.time < mv.charge.max) {
          rate = 0; a.t = mv.charge.holdAt; a.charge.time += dt;
          const tier = a.charge.time >= mv.charge.tiers[1] ? 2 : a.charge.time >= mv.charge.tiers[0] ? 1 : 0;
          if (tier > a.charge.tier && this.onChargeTier && !this.onChargeTier(tier, a)) a.charge.time = mv.charge.max;   // out of mana: release
          else if (tier > a.charge.tier) { a.charge.tier = tier; this.weapons.setTier(tier); this.fx.tierUp(this, tier); inp.rumble(0.4 + tier * 0.25, 0.6, 160); this.events.push({ type: 'tier', tier }); }
          if (!this.human) this.weapons.chargeGlow(a.charge.time);
        } else { a.charge.released = true; this.events.push({ type: 'release', tier: a.charge.tier }); }
      } else if (!held && a.el > 0.12) a.charge.releasedEarly = true;
      if (a.charge.releasedEarly && a.t >= mv.charge.holdAt) a.charge.released = true;
    }
    // ---- channel loop (Ready Stance): loops while held, release -> unleash
    if (mv.stanceHold) {
      const held = inp.down('guard');
      if (held) a.grace = false;
      if ((!held && !a.grace && a.el > 0.1) || (a.grace && a.el > 0.8 && !held)) { this.endAction(); return; }
      a.t += dt; return;
    }
    if (mv.loop) {
      const held = a.btn ? inp.down(a.btn) : false;
      if ((!held && a.el > 0.15) || a.el > (mv.maxHold || 4)) {
        const dir = this.lock ? new THREE.Vector3(this.lock.pos.x - this.pos.x, 0, this.lock.pos.z - this.pos.z).normalize() : (this.aimDir() || this.inputDir(moveDir) || this.facingVec());
        this.startAction(mv.release, { dir, faceDir: true, blendIn: 0.06 });
        return;
      }
      a.t += dt; return;
    }
    if (mv.jump) { this.updateJump(a, dt, rate); return; }
    if (mv.buffAt !== undefined && !a.buffDone && a.t >= mv.buffAt) { a.buffDone = true; if (this.xSkill) this.xSkill.cast(this); }   // X: the nova / War Cry leaves as the arms fling open
    a.t += dt * rate * (this.clipDrag ?? 1);   // clipDrag (contact.js): the swing drags for a moment where the blade bit into stone
    // ---- press-per-swing segments
    if (mv.segments) {
      const segEnd = mv.segments[a.seg];
      if (a.t >= segEnd && a.seg < mv.segments.length - 1) {
        if (a.queued) {
          a.seg++; a.queued = false;
          const j = mv.segJump && mv.segJump[a.seg - 1];   // skip authored fidgets between swings: blend straight into the next wind-up
          if (j) { this.snapshot(0.14); a.t = j; }
        }
        else { this.endAction(); return; }
      }
    }
    // ---- travel (forward bursts / rolls / leaps)
    if (mv.travel && !a.moving) {
      mv.travel.forEach((seg, i) => {
        const [t0, t1, dist, e] = seg; const p = EASE[e || 'lin'](Math.min(1, Math.max(0, (a.t - t0) / (t1 - t0))));
        const dp = p - a.travelP[i]; a.travelP[i] = p;
        if (dp !== 0) {
          let d = dist * (this.human && mv.humanTravel ? mv.humanTravel : 1);   // (01:01) human Readied Dash: half the distance
          // locked on: the dash ends in striking range of the target. (user 17:03) measured ONCE when the segment starts
          // (re-measuring every frame from the shrinking gap made the dash crawl and stop short - the strike missed)
          if (this.lock && dist > 2 && !mv.roll && !mv.backstep) {
            const TD = a.travD || (a.travD = []);
            if (TD[i] === undefined) { const td = Math.hypot(this.lock.pos.x - this.pos.x, this.lock.pos.z - this.pos.z) - 1.0 - (this.lock.radius || 0.5) * 0.4; TD[i] = Math.min(d, Math.max(0.3, td / Math.max(0.05, 1 - (p - dp)))); }
            d = TD[i]; }
          this.moveBy(a.dir.x * d * dp, a.dir.z * d * dp);
          this.travelFrame.x += a.dir.x * d * dp; this.travelFrame.z += a.dir.z * d * dp;
        }
      });
      a.travelling = mv.travel.some(([t0, t1]) => a.t > t0 && a.t < t1);
      if (mv.streak && a.travelling && this.fx.dashStreak) this.fx.dashStreak(this, a.dir, dt, !mv.noShake);   // teleport-dash body streak
    }
    // ---- stop / pivot momentum
    if (mv.stop || mv.pivot) {
      const k = Math.max(0, 1 - a.t / (mv.pivot ? 0.32 : mv.end < 1 ? 0.45 : 0.55));
      const sp = (a.stopSpeed || 0) * k * k; this.moveBy(a.dir.x * sp * dt, a.dir.z * sp * dt);
      if (mv.pivot && a.pivotYaw !== undefined && a.t > 0.12) {
        const prev = this.yaw; this.yaw = dampAngle(this.yaw, a.pivotYaw, 16, dt); this.yawRate = angleDiff(prev, this.yaw) / dt * 0.4;
        if (a.t > 0.3) this.vel.copy(this.facingVec()).multiplyScalar(Math.min(3.5, (a.t - 0.3) * 18));
      }
      if (mv.stop && mag > 0.3 && a.t > 0.25) this.endAction();
    }
    // ---- steering
    // tracking window: the move's own window, and for press-per-swing moves, each swing re-aims from its
    // segment start until that swing's strike begins (so the stick steers every swing, not just the first)
    let trackOn = mv.track && a.t >= mv.track[0] && a.t <= mv.track[1];
    if (mv.track && mv.segments && a.seg > 0) {
      const s0 = mv.segments[a.seg - 1]; const nh = mv.hits ? mv.hits.find((h) => h[0] >= s0 - 0.02) : null;
      trackOn = a.t >= s0 && a.t <= Math.max(s0 + 0.15, nh ? nh[0] : s0 + mv.track[1]);
    }
    if (mv.retrack && mv.retrack.some(([t0, t1]) => a.t >= t0 && a.t <= t1)) trackOn = true;
    if (mv.track && trackOn && !mv.roll && !mv.backstep) {
      let want = null;
      if (this.lock) want = Math.atan2(this.lock.pos.x - this.pos.x, this.lock.pos.z - this.pos.z);
      else if (this.aimOn) want = this.aimYaw;   // cursor mode: swings re-aim at the cursor
      else if (mag > 0.2) want = Math.atan2(moveDir.x, moveDir.z);
      if (want !== null) {
        const d = angleDiff(this.yaw, want); const maxStep = mv.track[2] * Math.PI / 180 * dt;
        this.yaw += Math.max(-maxStep, Math.min(maxStep, d)); a.dir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      }
    }
    else if (mv.legs && !this.lock && !this.aimOn && mag > 0.2 && !a.travelling) {   // outside the aim window the body still drifts toward the stick
      const d = angleDiff(this.yaw, Math.atan2(moveDir.x, moveDir.z)); const maxStep = 2.2 * dt;
      this.yaw += Math.max(-maxStep, Math.min(maxStep, d)); a.dir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    }
    // ---- end
    if (!this.action) return;
    // still holding Ready Stance once an attack reaches its recovery: flow straight back into the stance
    if (!mv.stanceHold && !mv.loop && mv.hits && inp.down('guard') && !(mv.segments && a.queued) && !(a.charge && !a.charge.done) &&
        a.t >= Math.max(mv.hits[mv.hits.length - 1][1] + 0.05, mv.cancel ? (mv.cancel.attack ?? 0) : 0)) {
      this.startAction(this.stance + '/stance', { btn: 'guard', blendIn: 0.28 }); return;
    }
    if (a.t >= (mv.end ?? a.clip.dur)) {
      if (mv.toStance) { const g = !inp.down('guard'); this.startAction(this.stance + '/stance', { btn: 'guard', blendIn: 0.18 }); if (this.action) this.action.grace = g; }
      else this.endAction();
    }
  }

  // blade-driven events that need the final pose (hits, trails, ground impacts at the actual blade contact)
  updateEffectsAfterPose() {
    const a = this.action; if (!a) return; const mv = a.mv;
    const hits = mv.hits;
    a.trail = hits ? hits.some((h) => a.t >= h[0] - 0.02 && a.t <= h[1] + 0.03) : false;
    // only the blade(s) the animation actually swings in this hit window may carry trails/effects
    a.swing = null;
    if (hits) for (let i = 0; i < hits.length; i++) { const h = hits[i]; if (a.t >= h[0] - 0.02 && a.t <= h[1] + 0.03) { a.swing = this.swingMask(a, i); break; } }
    if (hits) hits.forEach((h, i) => { if (a.t >= h[0] && a.t <= h[1] + 0.02) this.checkHits(a, i); });
    if (a.trail && this.bladeBuff && this.bladeBuff.active) this.bladeBuff.markGround(this, this.world);   // coated blade touching the ground: a small frost / burn mark there
    // World Splitter: the impact fires on the frame the blade actually meets the ground (measured from the posed blade
    // against the floor, not a fixed clip time), at the point it touches, aimed along the blade's own line
    if (mv.splitter && !a.impactDone && a.charge && a.charge.released && a.t >= mv.impactAt - 0.25) {
      const b = this.weapons.bladeSamples(9)[0], pts = b.pts, n = pts.length;
      const dys = pts.map((p) => p.y - this.world.groundAt(p.x, p.z, p.y + 0.3).y);
      const tip = pts[n - 1], tipDy = dys[n - 1];
      const prev = a.splitPrev; const moved = !prev || a.t > prev.t + 1e-4;   // (frames that don't advance the clip - hitstop, a paused frame - prove nothing)
      if (moved) a.splitPrev = { tip: tip.clone(), dy: tipDy, t: a.t };
      const touched = Math.min(...dys) <= 0.02;
      const bottomed = prev && moved && a.t >= mv.impactAt - 0.04 && tipDy > prev.dy + 0.01;   // a blade that never reaches the floor: rising again
      if (touched || bottomed || a.t >= mv.impactAt + 0.12) {
        a.impactDone = true; a.charge.done = true; if (this.onSplitImpact) this.onSplitImpact(a.charge.tier);
        const tier = a.charge.tier; a.splitLen = this.weapons.gsLen(this.weapons.tier);
        // the touch point: where the tip crossed the floor between the last frame and this one
        const contact = prev && prev.dy > 0 && tipDy < prev.dy ? prev.tip.clone().lerp(tip, Math.min(1, prev.dy / Math.max(prev.dy - tipDy, 1e-4))) : tip.clone();
        contact.y = this.world.groundAt(contact.x, contact.z, contact.y + 0.5).y;
        // the blade's line on the ground (hilt -> tip, flattened); the facing only if the blade is near vertical / off to the side
        const face = this.facingVec(new THREE.Vector3());
        const fwd = tip.clone().sub(pts[0]).setY(0); const fl = fwd.length();
        if (fl > 0.25) fwd.divideScalar(fl); if (fl <= 0.25 || fwd.dot(face) < 0.77) fwd.copy(face);
        this.fx.bladeImpact(this, contact, tier, true);
        if (this.human) {   // vanilla: the ground splits - a physical crater + a fissure torn along the floor (rubble, dust), no energy
          this.fx.van.impact(contact.clone().setY(contact.y + 0.2), 0.6 + tier * 0.4, this, tier);
          a.splitFissure = this.fx.van.fissure(this, contact, fwd, tier, 1.2 + tier * 0.6);
          this.fx.wind.blast(contact, fwd, tier, a.splitLen, this.world);   // the wind blast tearing out along the cut (scaled by tier)
        } else {
        this.fx.cx.release(contact.clone().setY(contact.y + 0.2), 0.6 + tier * 0.4, this);
        const sc = 1.3 + tier * 0.55;
        const full = tier >= 2;   // full charge: the rend - travels to the horizon, grinding through everything
        a.splitWave = this.fx.cx.wave(this, { scale: full ? sc * 1.25 : sc, power: 1.2 + tier * 0.6, speed: full ? 24 : 18, range: full ? 160 : 10 + tier * 5, dir: fwd, along: new THREE.Vector3(0, 1, 0),
          origin: contact.clone().setY(contact.y + (full ? sc * 1.25 : sc) * 0.9), groundRun: true, rend: full });
        }
        this.splitCd = this.splitCdMax = splitterCooldown(this.human, !!this.berserk, tier);   // derived from its effect lifetimes (corruption.js SPLIT_FX + ghost arm timing)
        this.weapons.collapseTiers(0.05);
        this.events.push({ type: 'impact', tier }); this.input.rumble(1, 1, 220 + 120 * tier);
      }
    }
    // the blade sinks on after the touch: where it enters the floor slides back toward the hilt - the cut follows it
    if (mv.splitter && a.splitWave && a.t <= mv.impactAt + 0.25) {
      const pts = this.weapons.bladeSamples(9, a.splitLen)[0].pts;   // the blade it struck with (the big tiers dissolve from here)
      for (let i = 0; i < pts.length - 1; i++) {
        const p = pts[i], q = pts[i + 1];
        const dp = p.y - this.world.groundAt(p.x, p.z, p.y + 0.3).y, dq = q.y - this.world.groundAt(q.x, q.z, q.y + 0.3).y;
        if (dp > 0 && dq <= 0) { this.fx.cx.extendCut(a.splitWave, p.clone().lerp(q, dp / (dp - dq))); break; }
      }
    }
    if (mv.wave && !a.waveDone && a.t >= mv.wave && this.human) { a.waveDone = true; this.input.rumble(0.5, 0.4, 120); }   // vanilla: the air of the swing, no projectile
    if (mv.wave && !a.waveDone && a.t >= mv.wave) { a.waveDone = true; if (this.stance === 'dual') { this.fx.waveSlash(this, 1.0, { power: 1.2, blade: 0 }); this.fx.waveSlash(this, 1.0, { power: 1.2, blade: 1 }); } else this.fx.waveSlash(this, 1.35, { power: 1.2 }); this.input.rumble(0.7, 0.6, 160); }
    if (mv.transformAt !== undefined && !a.trDone && a.t >= mv.transformAt) { a.trDone = true; if (this.fx.cx.endSwirl) this.fx.cx.endSwirl(); if (this.onTransform) this.onTransform(); }
    this.morphEarly = !!(mv.transformAt !== undefined && mv.clip !== 'calm' && a.t >= mv.transformAt - 0.16);   // greatsword morphs as the arm rises, landing on the flash
    if (mv.transformAt !== undefined && mv.clip !== 'calm' && !a.trDone && a.t > 0.12) {   // power gathering: energy pulled in from all around
      const c = new THREE.Vector3(); this.b.chest.getWorldPosition(c);
      const prog = Math.min(1, a.t / mv.transformAt);
      this.fx.cx.gather(c, 3.2, 0.25 + prog * 0.9, this._dt || 0.016);
      this.fx.cx.gatherSwirl(c, prog, this._dt || 0.016);   // red + dark streams spiralling in from across the arena
    }
    if (mv.charge && a.charge && !a.charge.released && a.t > 0.6 && !this.human) {   // World Splitter charge draws power into the blade
      this.fx.cx.gatherToBlades(this.weapons, 0.6 + a.charge.tier * 0.5, this._dt || 0.016);   // energy streams onto the blades
    }
    if (mv.waves) {   // [time, scale, power] - energy waves released on specific swings
      a.wavesDone = a.wavesDone || new Set();
      mv.waves.forEach(([t, sc, pw, bi, only], i) => {
        if (a.wavesDone.has(i) || a.t < t) return;
        if (only === 'bz' && !this.berserk) return;   // (a Berserk-only release)
        if (mv.segments && mv.segments.findIndex((e) => t < e) > a.seg) return;   // that swing wasn't pressed
        a.wavesDone.add(i);
        if (this.human) { /* (user 13:34: no swing-gust wind particles on ordinary human swings - wind only on the big blast attacks) */ this.input.rumble(0.45, 0.35, 110); return; }   // vanilla: no energy wave
        if (this.stance === 'dual' && bi === undefined) { this.fx.waveSlash(this, sc, { power: pw, blade: 0 }); this.fx.waveSlash(this, sc, { power: pw, blade: 1 }); }   // twin blades: one wave per blade
        else this.fx.waveSlash(this, sc * (this.stance === 'gs' ? 1.25 * (1 + 0.3 * this.weapons.tier) : 1), { power: pw * (1 + 0.25 * (this.stance === 'gs' ? this.weapons.tier : 0)), blade: bi || 0 }); this.input.rumble(0.6, 0.5, 140);
      });
    }
    // every swing (a hit window opening) is reported: in bone form it builds toward Berserk, in Berserk it sustains it
    if (mv.hits && this.onSwing) {
      a.swCount = a.swCount || new Set();
      mv.hits.forEach((h, i) => {
        if (a.swCount.has(i) || a.t < h[0]) return;
        if (mv.segments && mv.segments.findIndex((e) => h[0] < e) > a.seg) return;
        a.swCount.add(i); this.onSwing();
      });
    }
    // Berserk: every swing releases its own wave slice, from the blade that is actually swinging
    // (22:06) bone form: the running light attack of both stances (*/sprint_attack) releases one the same way
    if ((this.berserk || /\/sprint_attack$/.test(a.key)) && !this.human && !mv.waves && !mv.wave && !mv.splitter && !mv.chop && mv.hits && !BZ_LANCE.has(a.key)) {   // (twin-blade Lunging Strike + greatsword running heavy: their red beam is the release - lunge.js)
      a.bzWaves = a.bzWaves || new Set();
      mv.hits.forEach((h, i) => {
        const t = h[0] + (h[1] - h[0]) * 0.45;
        if (a.bzWaves.has(i) || a.t < t) return;
        if (mv.segments && mv.segments.findIndex((e) => t < e) > a.seg) return;
        a.bzWaves.add(i);
        const bl = this.weapons.bladeSamples(2); let bi = 0;
        if (bl.length > 1 && this.fx.trails) { const t0 = this.fx.trails[bl[0].key], t1 = this.fx.trails[bl[1].key]; if (t0 && t1 && (t1.env || 0) > (t0.env || 0)) bi = 1; }
        this.fx.waveSlash(this, this.stance === 'gs' ? 1.1 * (1 + 0.3 * this.weapons.tier) : 0.85, { power: 0.9, blade: bi });
      });
    }
  }

  checkHits(a, wi) {
    const key = wi; const segs = this.weapons.bladeSegments(this);
    const tipsNow = segs.map((sg) => sg[1].clone());
    for (const d of this.world.dummies) {
      if (a.hitDone.has(key + ':' + this.world.dummies.indexOf(d))) continue;
      for (const [p0, p1] of segs) {
        // distance from dummy axis (vertical segment) to blade segment, approximate by sampling
        let hit = false;
        for (let s = 0; s <= 6; s++) {
          const p = p0.clone().lerp(p1, s / 6);
          const dx = p.x - d.pos.x, dz = p.z - d.pos.z; const yIn = p.y > d.pos.y - 1.05 && p.y < d.pos.y + 0.85 + (d.extraH || 0);
          if (yIn && dx * dx + dz * dz < (d.radius + 0.06) ** 2) { hit = true; break; }
        }
        if (hit) {
          a.hitDone.add(key + ':' + this.world.dummies.indexOf(d));
          const dmg = a.mv.dmg || 1;
          const push = new THREE.Vector2(d.pos.x - this.pos.x, d.pos.z - this.pos.z).normalize();
          const local = push.clone().rotateAround(new THREE.Vector2(), 0);
          // swing direction from the blade tip's motion this frame
          const ti = segs.indexOf(segs.find((sg) => sg[1] === p1));
          const prevTip = this._tipPrev && this._tipPrev[ti];
          const swing = prevTip ? p1.clone().sub(prevTip) : this.facingVec(new THREE.Vector3());
          if (swing.lengthSq() < 1e-6) swing.copy(this.facingVec(new THREE.Vector3()));
          const sw2 = new THREE.Vector2(swing.x, swing.z); if (sw2.lengthSq() > 1e-6) sw2.normalize();
          d.wobV.x += (local.x * 2.0 + sw2.x * 1.6) * dmg; d.wobV.y += (local.y * 2.0 + sw2.y * 1.6) * dmg; d.flash = 1.2;
          // (the clamp is floor-relative: the old absolute 0.5..2.0 m only fit the sanctum floor at y = 0 - on the terrace (6.4 m lower) every dummy hit was placed ~7 m up in the air)
          const hp = new THREE.Vector3(d.pos.x, THREE.MathUtils.clamp(p1.clone().lerp(p0, 0.35).y, (d.training ? d.group.position.y : 0) + 0.5, (d.training ? d.group.position.y : 0) + 2.0), d.pos.z).addScaledVector(new THREE.Vector3(-push.x, 0, -push.y), d.radius * 0.8);
          this.fx.hitSpark(hp, dmg, this, swing, d);
          this.events.push({ type: 'hit', dmg }); const tierK = a.mv.splitter && a.charge ? [1, 1.8, 3.5][Math.min(2, a.charge.tier | 0)] : 1;   // World Splitter scales hard with charge: full charge is the biggest hit in the kit
          const base = dmg * 45 * tierK * (this.berserk ? 1.8 : 1);
          this.world.hitTarget(d, base + (this.bladeBuff ? this.bladeBuff.onHit(hp, base) : 0), hp, 'melee', this);   // blade coat: +20% elemental
          this.input.rumble(0.35 + 0.15 * dmg, 0.5, 90);
          break;
        }
      }
    }
    this._tipPrev = tipsNow;
  }

  // ------------------------------------------------------------------ pose evaluation
  evaluateLoco(dt, out) {
    const legsMove = this.action && this.action.mv.legs && !this.action.moving;   // running attacks keep the plain running gait
    const rawSp = legsMove ? this.locoSpeed : this.speed;
    // the gait blend follows a smoothed speed: slowing down finishes the current step rather than snapping to idle
    this.gaitSp = damp(this.gaitSp ?? rawSp, rawSp, rawSp < (this.gaitSp ?? 0) ? 3.5 : 9, dt);
    if ((this.prevGaitSp ?? 0) > 0.35 && this.gaitSp <= 0.35 && !this.action) this.snapshot(0.35);   // coming to rest: crossfade
    // (01:19) setting off into a strafe / backpedal: its clips carry the hips turned to the side, which the gait blend reached
    // in ~4 frames (25 deg a frame) - eased in over 0.2 s instead
    else if ((this.prevGaitSp ?? 0) <= 0.03 && this.gaitSp > 0.03 && !this.action && (this.lock || this.aimOn) && !this.sprinting) this.snapshot(0.2);
    this.prevGaitSp = this.gaitSp;
    const S = this.stance; const sp = this.gaitSp;
    const strafe = ((this.lock || this.aimOn) && !this.sprinting && !this.aimCoast) || legsMove || !!this.locoYawOff;   // (cursor mode walks / strafes like lock-on)   // attacking / stance: legs step in any direction relative to the hips
    // (01:33) switching between the strafe and the free gait sets (a sprint started - or ended - while facing the cursor
    // or a lock-on target): the legs went from the side-step clips to the run in one frame. Crossfaded instead.
    if (this._strafePrev !== undefined && strafe !== this._strafePrev && !this.action && sp > 0.3) this.snapshot(0.28);
    this._strafePrev = strafe;
    const acc = this.acc; acc.begin();
    // local velocity direction (character space, or pelvis space in Ready Stance)
    const lv = this.tmpv[0].copy(legsMove ? this.locoVel : this.vel).setY(0).applyAxisAngle(UP, -this.yaw - (this.locoYawOff || 0));
    const gaits = strafe ? STRAFE_GAITS : FREE_GAITS;
    // weights between gait anchors
    const ws = gaits.map(() => 0);
    if (sp <= 0) ws[0] = 1;
    else if (sp < gaits[1][0]) {
      // below walk speed: never cross-blend idle with walk (that shrinks the stride and makes feet skate).
      // Play the full walk at a slower cadence instead; idle only takes over right at a standstill.
      ws[0] = 1 - smooth(0.04, 0.3, sp); ws[1] = 1 - ws[0];
    }
    else if (sp >= gaits[gaits.length - 1][0]) ws[gaits.length - 1] = 1;
    else for (let i = 0; i < gaits.length - 1; i++) {
      if (sp >= gaits[i][0] && sp <= gaits[i + 1][0]) { const t = (sp - gaits[i][0]) / (gaits[i + 1][0] - gaits[i][0]); const tt = t; ws[i] = 1 - tt; ws[i + 1] = tt; }
    }
    // directional weights for strafe sets
    let dirW = null;
    if (strafe) {
      // 0=fwd, +90=left(+x). (01:19) Below 0.15 m/s the travel direction is noise - and at a dead stop atan2(0, 0) read
      // as 'forward': a strafe / backpedal coming to rest swapped its fading side / back clip for the forward one in a
      // single frame (the hips snapped ~60 deg). The last real direction is held instead.
      const lvL = Math.hypot(lv.x, lv.z);
      if (lvL > 0.15 || this.strafeAng === undefined) this.strafeAng = lvL > 1e-4 ? Math.atan2(lv.x, lv.z) : (this.strafeAng ?? 0);
      const ang = this.strafeAng;
      const clipDirs = DIRS.map((d) => { const c = this.clip('walk_' + d); return Math.atan2(c.loco.dir[0], c.loco.dir[1]); });
      dirW = DIRS.map(() => 0);
      // find bracketing pair
      let best = 0, bd = 9; clipDirs.forEach((cd, i) => { const d = Math.abs(angleDiff(cd, ang)); if (d < bd) { bd = d; best = i; } });
      const d0 = angleDiff(clipDirs[best], ang);
      let other = -1, od = 9; clipDirs.forEach((cd, i) => { if (i === best) return; const dd = angleDiff(clipDirs[best], cd); if (Math.sign(dd) === Math.sign(d0) || d0 === 0) { if (Math.abs(dd) < od) { od = Math.abs(dd); other = i; } } });
      if (other < 0 || Math.abs(d0) < 1e-3) dirW[best] = 1; else { const t = Math.min(1, Math.abs(d0) / od); dirW[best] = 1 - t; dirW[other] = t; }
    }
    // natural speed of the moving blend, stride/rate split
    let natural = 0, freq = 0, wm = 0;
    const clipsUsed = [];
    gaits.forEach(([gs, name], gi) => {
      const w = ws[gi]; if (w <= 1e-3) return;
      if (name === 'idle') { clipsUsed.push([this.clip('idle'), w, 'idle']); return; }
      if (strafe) {
        DIRS.forEach((d, di) => { const ww = w * dirW[di]; if (ww > 1e-3) { const c = this.clip(name + '_' + d); clipsUsed.push([c, ww, 'move']); natural += c.loco.speed * ww; freq += ww / c.dur; wm += ww; } });
      } else { const c = this.clip(name); clipsUsed.push([c, w, 'move']); natural += c.loco.speed * w; freq += w / c.dur; wm += w; }
    });
    if (wm > 0) { natural /= wm; freq /= wm; }
    const S_ = natural > 0 ? sp / natural : 1;
    // stride stays close to the authored length (speed comes from cadence, not overreaching legs), and shortens in
    // tight turns: quicker, narrower steps when circling
    const turnK = 1 / (1 + Math.min(4, Math.abs(this.yawRate || 0)) * 0.11);
    const k = this.debug.warp ? Math.min(1.08 + 0.2 * smooth(4.5, 6.6, sp), Math.max(0.8, Math.sqrt(Math.max(S_, 0.01)))) * Math.max(0.72, turnK) : 1;
    this.strideK = damp(this.strideK, wm > 0.05 ? k : 1, 10, dt);
    // cadence follows the ACTUAL ground speed (the gait blend above follows the smoothed speed, so slowing down still
    // finishes the stride shape): with the smoothed speed driving the cadence, a slowing body left the stance foot
    // travelling backwards under it - up to 20 cm per step when easing from a run into a walk, which the plant could
    // only hold by stretching the leg and then let go with a skid. Foot speed under the body = natural * rate * strideK,
    // so this keeps a planted foot still on the ground at any speed change. (Tiny floor: the legs never freeze dead in the
    // last instant of a stop - below 0.3 m/s the standing planter holds the feet anyway.)
    const rateSp = Math.max(rawSp, Math.min(sp, 0.45));
    const rate = natural > 0 ? rateSp / natural / Math.max(this.strideK, 0.5) : 1;
    // phase sync: when locomotion (re)starts - out of an action, or from a standstill - pick the gait phase whose
    // foot placement matches the pose we're actually in. Only while the gait isn't visible yet / under a crossfade.
    const main = clipsUsed.filter((c) => c[2] === 'move').sort((x, y) => y[1] - x[1])[0];
    if (main && main[0].loop && ((this._phaseSync && (!this.action || (this.legW ?? 0) < 0.15)) || ((this._prevWm ?? 0) < 0.05 && wm >= 0.05 && !this.action))) {
      const u = this.bestMatch(main[0], this.footMetric(this.P.last));
      this.phase = u - main[0].phaseOffset; this._phaseSync = false;
    } else if (!this.action) this._phaseSync = false;
    this._prevWm = wm;
    this.phase += dt * freq * rate;
    this.idleT += dt;
    for (const [c, w, kind] of clipsUsed) {
      if (kind === 'idle') c.sample(this.idleT, this.P.tmp); else c.samplePhase(this.phase, this.P.tmp);
      acc.add(this.P.tmp, w);
    }
    acc.finish(out);
    this.locoMoveW = wm;
    // contacts for planter (idle uses 1)
    this.locoClips = clipsUsed;
    return out;
  }

  evaluatePose(dt) {
    const P = this.P; const a = this.action;
    // Ready Stance on the move: the stance holds the pelvis side-on, so the legs walk in the pelvis frame (strafe
    // blend chosen relative to the hips) and the whole leg layer is turned to match - forward travel then steps
    // forward with side-on hips instead of twisting the legs back to the front
    const stanceMove = a && a.mv.stanceHold;
    this.locoYawOff = 0;
    if (stanceMove) {
      const key = a.clip; if (this._stanceYawFor !== key) {
        a.clip.sample(0, P.tmp); const q1 = new THREE.Quaternion().fromArray(P.tmp.q, this.hipIdx * 4);
        this.clip('idle').sample(0, P.tmp); const q0 = new THREE.Quaternion().fromArray(P.tmp.q, this.hipIdx * 4);
        const f1 = new THREE.Vector3(0, 0, 1).applyQuaternion(q1), f0 = new THREE.Vector3(0, 0, 1).applyQuaternion(q0);
        this._stanceYaw = Math.atan2(f1.x, f1.z) - Math.atan2(f0.x, f0.z); this._stanceYawFor = key;
      }
      this.locoYawOff = this._stanceYaw;
    }
    this.evaluateLoco(dt, P.loco);
    if (stanceMove && Math.abs(this.locoYawOff) > 1e-3) {
      const h = this.hipIdx * 4; const q = new THREE.Quaternion().fromArray(P.loco.q, h);
      q.premultiply(new THREE.Quaternion().setFromAxisAngle(UP, this.locoYawOff)); q.toArray(P.loco.q, h);
    }
    let out = P.out;
    if (a) {
      const t = Math.min(a.t, a.clip.dur);
      a.clip.sample(a.mv.loop ? a.t : t, P.act);
      if (!SWING_RAW && this.stance === 'dual' && /^dual\/light/.test(a.key)) this.smoothSwing(a.clip, t, P.act);
      if (a.mv.humanSwap) {
        // phase 1: outgoing draw clip reversed (stow) / pose blend between the two grips / phase 2: incoming draw clip
        const T = this.humanSwapTiming(a), e = a.el;
        if (e < T.D1) T.out.sample(Math.max(0, T.out.dur - e * T.hs.r1), P.act);
        else if (e < T.D1 + T.X) { const B = P.swA || (P.swA = new Pose(P.act.n)); T.out.sample(0, B); T.inc.sample(0, P.act); const u = (e - T.D1) / T.X; blendPose(P.act, B, P.act, u * u * (3 - 2 * u)); }
        else T.inc.sample(Math.min(T.inc.dur, (e - T.D1 - T.X) * T.hs.r2), P.act);
      }
      if (a.mv.morphSwap) {
        // procedural swap: from-stance grip -> to-stance grip with a punchy curve (rip: tear outward with overshoot;
        // snap: accelerate in and clap together with a small overshoot), extrapolated slerp gives the overshoot
        const ms = a.mv.morphSwap, e = a.el;
        const A = P.swA || (P.swA = new Pose(P.act.n)); this.clip('idle', ms.from).sample(0, A); this.clip('idle', ms.to).sample(0, P.act);
        let c;
        if (ms.kind === 'rip') c = e < 0.16 ? 1.32 * (1 - Math.pow(1 - e / 0.16, 3)) : 1.32 - 0.32 * smooth(0.16, 0.4, e);
        else c = e < 0.15 ? 1.08 * Math.pow(e / 0.15, 2.2) : 1.08 - 0.08 * smooth(0.15, 0.36, e);
        morphPose(P.act, A, P.act, c);
      }
      if (a.sideYaw) {   // side dodge: lower body yawed into the dodge, spine + chest counter-twist so the torso stays on the target
        const end = a.mv.end || a.clip.dur;
        const k = smooth(0, 0.12, a.el) * (1 - smooth(end - 0.55, end - 0.1, a.t));
        this.yawHips(P.act, a.sideYaw * k, -a.sideYaw * k * 0.95);
      }
      if (a.mv.upperCalm !== undefined) {
        // legs-driven move (jump): hips + legs from the clip, the upper body keeps the stance's weapon-ready idle with only
        // a little of the clip's own arm / torso motion (upperCalm = how much of it shows)
        const I = P.calm || (P.calm = new Pose(P.act.n)); this.clip('idle').sample(this.idleT, I);
        if (!this._upperMask) { this._upperMask = new Float32Array(this.nj); for (let j = 0; j < this.nj; j++) this._upperMask[j] = 1 - this.lowerMask[j]; }
        blendPose(P.act, P.act, I, 1 - a.mv.upperCalm, this._upperMask);
        // the clip's hips are turned (bow stance): counter-twist the spine so the idle torso faces forward
      }
      let lowerW;
      if (a.moving) { lowerW = 1; this.legW = 1; }   // running attack: legs are pure locomotion
      else if (a.mv.legs) {
        // legs are the master: locomotion drives them whenever the body is actually moving (stick or attack burst)
        const want = smooth(0.12, 0.7, this.locoSpeed);
        this.legW = damp(this.legW, want, want > this.legW ? 12 : 6, dt);
        lowerW = this.legW;
      } else { lowerW = a.mv.upperOnly ? 1 : ((a.mv.lower && !(a.mv.chop && a.charge && a.charge.released)) || (a.mv.charge && a.mv.charge.lowerWalk)) ? smooth(0.15, 0.8, this.speed) : 0; this.legW = lowerW; }
      if (lowerW > 0.001) {
        blendPose(out, P.act, P.loco, lowerW, this.lowerMask);
        this.fixUpperAfterLowerBlend(out, P.act);
      } else out.copy(P.act);
    } else { out.copy(P.loco); this.legW = 1; }
    // turning: the upper body leads, the pelvis and legs follow - instead of the whole body pivoting as one block.
    // The hips lag a little behind the facing (by the turn rate), and the spine/chest twist the other way, past the
    // facing, so the chest and head look into the turn first.
    {
      const tk = (!a || a.moving || a.mv.upperOnly) ? smooth(0.8, 2.5, this.speed) : 0;
      const yr = Math.max(-4, Math.min(4, this.yawRate || 0));
      this.turnLag = damp(this.turnLag ?? 0, tk * yr, 10, dt);
      if (Math.abs(this.turnLag) > 1e-3) {
        const lag = -Math.max(-0.26, Math.min(0.26, this.turnLag * 0.075)), lead = Math.max(-0.18, Math.min(0.18, this.turnLag * 0.05));
        this.yawHips(out, lag, -lag + lead);
      }
    }
    this.aimTwist(out, dt);   // cursor mode at rest: head -> chest -> hips turn toward the cursor
    // crossfade from snapshot
    if (this.xf.w > 0) {
      this.xf.w = Math.max(0, this.xf.w - dt / this.xf.dur);
      const w = this.xf.w * this.xf.w * (3 - 2 * this.xf.w);
      blendPose(P.tmp2, out, P.snap, w); out = P.tmp2;
    }
    P.last.copy(out);
    applyPose(out, this.bones);
  }
  // yaw the hips (and so the legs) by hipYaw about world-up, and spread spineYaw over the spine/chest joints (relative to
  // the hips). The root joint is not Y-up, so world-up is expressed in each parent's frame.
  yawHips(pose, hipYaw, spineYaw) {
    const h = this.hipIdx * 4;
    const ri = this.rootIdx ?? (this.rootIdx = this.lib.joints.indexOf('root_jntBnd'));
    const pq = this.b.root.parent ? this.b.root.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
    const upL = UP.clone().applyQuaternion(pq.multiply(new THREE.Quaternion().fromArray(pose.q, ri * 4)).invert()).normalize();
    const M = new THREE.Quaternion().fromArray(pose.q, h).premultiply(new THREE.Quaternion().setFromAxisAngle(upL, hipYaw)); M.toArray(pose.q, h);
    const tw = new THREE.Quaternion().setFromAxisAngle(upL, spineYaw / this.twistIdx.length), q = new THREE.Quaternion();
    for (const j of this.twistIdx) {
      q.fromArray(pose.q, j * 4);
      const loc = M.clone().invert().multiply(tw).multiply(M).multiply(q); loc.toArray(pose.q, j * 4);
      M.multiply(loc);
    }
  }
  // keep the upper body's model-space orientation from the action when hips come from locomotion
  fixUpperAfterLowerBlend(out, act) {
    const h = this.hipIdx * 4, s = this.sp1Idx * 4;
    const qHipOut = new THREE.Quaternion(out.q[h], out.q[h + 1], out.q[h + 2], out.q[h + 3]);
    const qHipAct = new THREE.Quaternion(act.q[h], act.q[h + 1], act.q[h + 2], act.q[h + 3]);
    const qSp = new THREE.Quaternion(act.q[s], act.q[s + 1], act.q[s + 2], act.q[s + 3]);
    const q = qHipOut.invert().multiply(qHipAct).multiply(qSp);
    out.q[s] = q.x; out.q[s + 1] = q.y; out.q[s + 2] = q.z; out.q[s + 3] = q.w;
  }

  // ------------------------------------------------------------------ procedural layer: lean, stride warp, foot IK/planting
  applyProcedural(dt) {
    const b = this.b; const a = this.action;
    // ---- lean (bank into turns, pitch with acceleration)
    const accel = this.tmpv[0].subVectors(this.vel, this.prevVel).divideScalar(Math.max(dt, 1e-4)); this.prevVel.copy(this.vel);
    const fwd = this.facingVec(this.tmpv[1]);
    const fwdAcc = accel.dot(fwd);
    const moving = !a || a.moving || a.mv.lower || a.mv.legs;
    let bankT = 0, pitchT = 0;
    if (this.debug.lean && moving) {
      bankT = Math.max(-0.32, Math.min(0.32, -this.yawRate * this.speed * 0.038));
      pitchT = Math.max(-0.2, Math.min(0.16, fwdAcc * 0.022 + this.speed * 0.012));
    }
    if (this.aimLean) bankT = Math.max(-0.36, Math.min(0.36, bankT + this.aimLean));   // (01:50) sprinting: lean toward the cursor's side
    if (a && (a.mv.stop)) pitchT = -0.14 * Math.max(0, 1 - a.t / 0.5);
    if (a && a.mv.pivot) { pitchT = -0.12; bankT = 0; }
    const bank = this.lean.bank.update(bankT, dt), pitch = this.lean.pitch.update(pitchT, dt);
    // The lean is NOT applied at the skeleton root: the root sits on the ground under the character, so tilting it swung
    // the hips (and the whole body) up to ~33 cm sideways over the planted feet in a weave - the body slid from side to
    // side and the feet couldn't stay planted. Instead the bank/pitch tilts the pelvis and spine about the hip joint
    // (below, after the foot targets are taken from the un-leaned pose), so the hips stay over the feet and only the
    // pelvis + upper body lean into the turn. Expressed in the root's parent frame, so the lean axes are unchanged.
    const qLean = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, 0, bank, 'YXZ'));
    b.root.quaternion.identity();
    b.root.updateMatrixWorld(true);
    if ((this.hipLift || 0) > 1e-4 && (this.jumpAir || this.arcHold > 0 || this.jumpArc > 0)) {   // jump: remove the authored leap height from the pelvis (world down)
      const hw = b.hip.getWorldPosition(this.tmpv[3]); hw.y -= this.hipLift; b.hip.parent.worldToLocal(hw); b.hip.position.copy(hw); b.hip.updateMatrixWorld(true);
    }
    const qPar = b.root.parent ? b.root.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
    const qLeanW = qPar.clone().multiply(qLean).multiply(qPar.clone().invert());   // world-space lean
    const I = new THREE.Quaternion();
    const qHipLean = I.clone().slerp(qLeanW, 0.4), qSpLean = I.clone().slerp(qLeanW, 0.3);   // pelvis 40%, two spine joints 30% each
    // counter-rotate chest/head slightly so the gaze stays level
    const counter = new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch * 0.35, 0, -bank * 0.45));
    b.chest.quaternion.multiply(counter);
    b.root.updateMatrixWorld(true);
    // ---- feet
    if (!this.debug.ik) { this.planterW = 0; rotateBoneWorld(b.hip, qHipLean); rotateBoneWorld(b.spine1, qSpLean); rotateBoneWorld(b.spine2, qSpLean); return; }
    const landHoldP = !!(a && a.mv.landing && !a.mv.legs && a.t < (a.mv.holdTo ?? 72 / 30));
    const inLoco = !a || a.mv.upperOnly || a.moving || (a.mv.lower && this.speed > 0.3) || (a.mv.legs && this.legW > 0.5);
    // planter weight: only when standing, in 'plant' actions, or on non-travelling attack frames
    // planter: feet lock to the ground whenever the animation says they're in contact - standing, walking, running and attacking.
    // Only airborne / rolling moves release it.
    let pwT;
    if (!a || a.mv.lower || a.mv.legs) pwT = 1;
    else if (a.mv.ik === 'plant') pwT = 1;
    // landed out of the roll: feet stay put while rising - unless the stick is held (rolling into a run): then the feet
    // keep following the clip until the gait takes over and its walking plant eases in from unlocked feet. (user 14:17:
    // locking them here while the roll's travel and the run carried the body on made them snap and re-step)
    else if (a.mv.plantAt !== undefined && a.t >= a.mv.plantAt) pwT = a.mv.carry && (this.moveMag || 0) > 0.25 ? 0 : 1;
    else if (a.mv.ik === 'jump') pwT = a.air ? 0 : 1;   // planted through the crouch, released at take-off
    else if (a.mv.ik === 'ground' || a.mv.ik === 'air' || a.mv.roll || a.mv.backstep) pwT = 0;
    else pwT = 1;
    // (coming to rest: the walking plant stays in charge until the stride has actually settled into the idle crossfade,
    // so the last toe-off still pivots on the ball instead of the standing planter dragging it into place)
    const locoMoving = (!a || a.moving || a.mv.lower) ? (this.speed > 0.3 || (!a && (this.gaitSp ?? 0) > 0.35)) : (a.mv.legs ? this.legW > 0.5 && this.locoSpeed > 0.3 : false);
    // stopping from a run/sprint (sprint_end): the body is still carried by its momentum, so the feet use the locomotion
    // plant (hard heel/ball lock, re-placing steps) with contacts read from the animated feet themselves - the clip's
    // contact curves mark the braking feet as airborne, which let them skate ~0.9 m along the floor
    const stopPlant = !!(a && a.mv.stop);
    this.planterMode = locoMoving || stopPlant || ((this.planterMode === 'loco') && (this.feet.L.rstep || this.feet.R.rstep) && pwT > 0) ? 'loco' : 'stand';   // a re-placing step in flight always finishes
    if (!this.debug.planter) pwT = 0;
    // (user 14:17) a roll / backstep lets go of the planted run feet at once: fading the plant out over ~0.4 s while the
    // roll threw the body forward dragged the feet ~15-20 cm per frame toward the clip (the snapping, finding footing)
    const fastRel = !!(a && (a.mv.roll || a.mv.backstep) && pwT === 0);
    this.planterW = damp(this.planterW, pwT, pwT > this.planterW ? 8 : (this.jumpAir || fastRel ? 40 : 16), dt);
    const contactClip = a && !a.mv.upperOnly && !a.moving && !(a.mv.lower && this.speed > 0.3) && !(a.mv.legs && this.legW > 0.5) ? a.clip : null;
    const ct = a ? Math.min(a.t, a.clip.dur) : 0;
    // movement dir in world for stride warp
    const mdir = (a && a.mv.legs) ? this.tmpv[2].set(this.locoVel.x, 0, this.locoVel.z) : this.tmpv[2].set(this.vel.x, 0, this.vel.z); const msp = mdir.length(); if (msp > 1e-3) mdir.divideScalar(msp);
    { const rp = this.group.position; if (this._rp && dt > 0) { const sp = Math.hypot(rp.x - this._rp.x, rp.z - this._rp.z) / dt; this.rootSpd = damp(this.rootSpd ?? 0, Math.min(sp, 60), 25, dt); } (this._rp || (this._rp = new THREE.Vector3())).copy(rp); }   // body travel speed (attack bursts move the root directly)
    const hipW = worldPos(b.hip, new THREE.Vector3());
    const restK = (!a || a.mv.upperOnly) ? 1 - smooth(0.05, 0.6, this.locoMoveW ?? 0) : 0;
    this.idleNarrowW = damp(this.idleNarrowW ?? 0, this.debug.ik === false ? 0 : restK, 12, dt);
    let narrowRaise = Infinity;
    const targets = {}; const animAnk = {};
    let need = 0;
    for (const side of ['L', 'R']) {
      const leg = b[side]; const F = this.feet[side];
      const ank = worldPos(leg.ankle, new THREE.Vector3()); animAnk[side] = ank.clone();
      // stride warp (only in locomotion)
      if (inLoco && this.strideK !== 1 && msp > 0.2) {
        const d = ank.clone().sub(hipW); d.y = 0; const along = d.dot(mdir);
        // a planted foot must move with the ground: during stance the stride scale is uniform (front and back), so the
        // foot's speed under the body matches the run speed exactly and it doesn't skate. Only the SWING foot is kept
        // from reaching as far back (shaping of the kick-back).
        const sw = F.swingW ?? 0;
        ank.addScaledVector(mdir, along * (this.strideK - 1) * (along > 0 ? 1 : 1 - 0.5 * sw));
        const lat = d.addScaledVector(mdir, -along);   // feet closer to the centre line in tight turns
        ank.addScaledVector(lat, -Math.min(0.35, Math.abs(this.yawRate || 0) * 0.1));
      }
      // running gait: through the WHOLE cycle (stance and swing) each foot tracks a narrow line just beside the body's
      // centre line - the kick-back tucks in behind you instead of flaring out to the side. Knees are then aimed along
      // the run direction (below), so narrowing never turns them inward.
      if (inLoco && msp > 1.8) {
        const d2 = ank.clone().sub(hipW); d2.y = 0; const along2 = d2.dot(mdir); const lat2 = d2.addScaledVector(mdir, -along2); const lw = lat2.length();
        // each foot runs on its own line HALF to its side of the hips' line (narrowed or widened to it). Was a 0.03 m cap
        // (feet nearly on the centre line), tuned while the BeastShell boots rode ~10 cm outboard of the ankles (a bind error,
        // character.js); with both forms skinned on the joints, a 12 cm track sits midway between the old human (~3 cm) and
        // bone (~21 cm) looks (user 14:58)
        const half = 0.06;
        const rk = smooth(1.8, 3.4, msp);
        const lft = _lftV.set(mdir.z, 0, -mdir.x), cur = lat2.dot(lft), want = side === 'L' ? half : -half;
        ank.addScaledVector(lft, (want - cur) * rk);
        // the back-kick is reined in a little: the foot may trail ~0.52 m behind the hips, beyond that the excess is
        // mostly folded forward, so the leg reaches back properly without over-extending
        const back = -along2 - 0.52;
        if (back > 0) ank.addScaledVector(mdir, back * 0.6 * rk * (F.swingW ?? 0));   // swing foot only (a planted foot never moves)
      }
      // swing reshaping: the authored run/sprint swings hold the back foot high and then drop it to the ground in a couple
      // of frames (run: 0.72 m -> 0.43 m in 2 frames), which at game cadence reads as the foot being yanked down. Each
      // clip's swing height is pre-smoothed over the whole cycle (no lag - the curve is known in advance) and the hang
      // lowered, so the foot comes down along an even arc from the back of the stride to the contact.
      if (inLoco && msp > 1.2 && this.locoClips) {
        let dy = 0, ww = 0;
        for (const [clip, w] of this.locoClips) { if (!clip.loop || !clip.contact || clip === this.clip('idle')) continue; const cv = this.swingCurve(clip); if (!cv) continue;
          const f = (((this.phase + clip.phaseOffset) % 1 + 1) % 1) * clip.frames; const i = Math.floor(f) % clip.frames, j = (i + 1) % clip.frames, u = f - Math.floor(f);
          dy += (cv[side][i] * (1 - u) + cv[side][j] * u) * w; ww += w; }
        if (ww > 0) ank.y += (dy / ww) * smooth(1.2, 2.6, msp);
      }
      // narrower idle stance: at rest the feet are drawn in toward the hips (the authored combat idle is ~0.77 m wide),
      // so he stands taller and actions don't start from a wide straddle. The pelvis is raised to match (below).
      if (this.idleNarrowW > 0.001) {
        const f = this.facingVec(), r = this.tmpv[3].set(f.z, 0, -f.x);
        const th = worldPos(leg.thigh, new THREE.Vector3()); const d = ank.clone().sub(th); const lat = d.dot(r), fwd = d.dot(f);
        const D = ank.distanceTo(th);
        const h0 = Math.hypot(lat, fwd);
        ank.addScaledVector(r, -lat * IDLE_IN * this.idleNarrowW).addScaledVector(f, -fwd * 0.12 * this.idleNarrowW);
        const h1 = Math.hypot(lat * (1 - IDLE_IN * this.idleNarrowW), fwd * (1 - 0.12 * this.idleNarrowW));
        // the same leg extension (same knee bend) with the foot closer in means the hips sit higher
        if (D > h0) narrowRaise = Math.min(narrowRaise, Math.sqrt(D * D - h1 * h1) - Math.sqrt(D * D - h0 * h0));
      }
      // ground under foot
      const g = this.world.groundAt(ank.x, ank.z, this.jumpAir ? ank.y + 0.1 : this.pos.y + 0.55);
      // animated height above character ground (airborne: the foot's true height over whatever is under it, so the leg
      // solve only engages as the foot comes down onto that surface - a step, a ledge or the floor far below)
      const animH = this.jumpAir ? ank.y - g.y : ank.y - this.visualY;
      // smooth ground height per foot: a step edge under the foot must never snap it up or down in one frame. A swinging
      // foot looks a little ahead (where it will land) so it starts rising before it reaches a higher step instead of
      // clipping into it; then the height eases in (faster up than down). Planted feet are held by the planter anyway.
      let gy = g.y;
      // (user 16:03) on the ground, a foot over a drop (a ledge edge, the gap it just jumped) never reaches down into it:
      // it stays near the character's level instead of straightening the leg toward the floor far below
      if (!this.jumpAir) gy = Math.max(gy, this.visualY - 0.45);
      if ((F.contact ?? 1) < 0.6) { const ga = this.world.groundAt(ank.x + this.vel.x * 0.14, ank.z + this.vel.z * 0.14, this.pos.y + 0.55); if (ga.y > gy) gy = ga.y; }
      if (F.gy === undefined || Math.abs(F.gy - gy) > 0.9 || this.jumpAir) F.gy = gy; else F.gy = damp(F.gy, gy, gy > F.gy ? 20 : 11, dt);
      const tgt = ank.clone(); tgt.y = Math.max(F.gy, g.y - 0.01) + Math.max(animH, 0.07);
      // (user 16:08 / 17:27) IN THE AIR the feet follow the jump pose (the flip clip) only - no ground tracking: a ledge or
      // gap passed over mid-flight never pulls a foot (it was yanked onto the higher block's top as it crossed the edge and
      // the leg folded / snapped). The landing surface is fed in over the last ~0.2 s before touchdown, within the leg's
      // reach (never above 35 cm under the hip).
      if (this.jumpAir) {
        const hipY = worldPos(b.hip, _jhV).y;
        const gB = this.world.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.3).y, tLand = this.vy < -0.1 ? (this.pos.y - gB) / -this.vy : 9;
        const landK = 1 - smooth(0.08, 0.22, tLand);
        const lift = Math.max(0, Math.min(g.y + 0.07, hipY - 0.35) - ank.y) * landK;
        F.airLift = damp(F.airLift || 0, lift, 18, dt); tgt.y = ank.y + F.airLift;
      } else F.airLift = 0;
      // jump crouch: a foot that was mid-swing at the press stays clear of the ground (never scuffs down for a frame or two
      // before the take-off) - it carries on in the air into the flight pose
      if (F.jSwing && a && a.mv.jump && !a.air) tgt.y = Math.max(tgt.y, Math.max(F.gy, g.y) + Math.max(0.13, Math.min(F.jH0 ?? 0.13, 0.18)));
      const airW = this.jumpAir && a && a.mv.jump ? (a.airW || 0) : 0;
      if (airW > 0.001 && a.foot0 && !a.mv.jump.clipLegs) {
        // airborne, per leg, clearly asymmetric (keyed on the flight phase u: 0 take-off, 0.5 apex, 1 back at take-off level):
        //  LEAD foot: leaves at once and drives up and forward (highest early), comes in under the body at the apex, then
        //    reaches down first and touches down first, a little ahead;
        //  BACK foot: stays pinned while the leg extends behind (push-off, ~0.12 s), trails behind with the heel folding up,
        //    swings through to meet the lead foot near the apex, then lags: still ~10 cm up and behind when the lead foot
        //    lands - it sets down a few frames later (jumpLand: straight down, no slide)
        const J = a.mv.jump, f = this.facingVec(this.tmpv[3]); const lx = f.z, lz = -f.x, sd = side === 'L' ? 1 : -1;
        const back = a.backSide === side, st = a.foot0[side];
        const u = Math.min(1, Math.max(0, (J.v0 - this.vy) / (2 * J.v0)));
        const sg = J.run ? 0.16 : 0.1;
        const K = back ? [[0, st.f, 0, st.l], [0.32, Math.min(st.f, -0.08) - 0.14, 0.22, 0.11 * sd], [0.55, -0.03, 0.26, 0.1 * sd], [0.8, -0.07, 0.2, 0.11 * sd], [1, -sg, 0.11, 0.12 * sd]]
          : [[0, st.f, 0, st.l], [0.3, Math.max(st.f, 0.05) + 0.16, 0.3, 0.1 * sd], [0.55, 0.08, 0.25, 0.1 * sd], [0.82, 0.1 + sg * 0.3, 0.08, 0.11 * sd], [1, sg, 0, 0.12 * sd]];
        let k = 0; while (k < K.length - 2 && u > K[k + 1][0]) k++;
        const k0 = K[k], k1 = K[k + 1], w = smooth(k0[0], k1[0], u);
        const fw = k0[1] + (k1[1] - k0[1]) * w, hh = k0[2] + (k1[2] - k0[2]) * w, la = k0[3] + (k1[3] - k0[3]) * w;
        const tk = Math.min(1, hh / 0.25);
        const T = _fdC.set(hipW.x + f.x * fw + lx * la, this.pos.y + 0.075 + hh, hipW.z + f.z * fw + lz * la);
        const pin = 1 - smooth(back ? 0.06 : 0, back ? 0.14 : 0.04, a.airT);   // the pushing foot stays on its spot until it leaves (the leg extends behind)
        if (pin > 0) { T.x += (st.x - T.x) * pin; T.z += (st.z - T.z) * pin; T.y += (st.y - T.y) * pin; }
        // (user 16:08) no ground tracking in the air: the feet follow the flight pose only. The surface the body is about
        // to land on is fed in over the last ~0.2 s before touchdown (falling), so the feet meet it smoothly; ledges and gaps
        // passed over mid-flight never pull a foot. Within the leg's reach (never above ~35 cm under the hip).
        const gB = this.world.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.3).y, tLand = this.vy < -0.1 ? (this.pos.y - gB) / -this.vy : 9;
        const landK = 1 - smooth(0.08, 0.22, tLand);
        const gyT = this.world.groundAt(T.x, T.z, T.y + 0.1).y; const lift = landK * Math.max(0, Math.min(gyT + 0.07, hipW.y - 0.35) - T.y);
        F.airLift = a.airT < 0.02 ? lift : damp(F.airLift || 0, lift, 18, dt); T.y += F.airLift;
        tgt.lerp(T, airW);
        F.flatK = 1 - 0.55 * tk;   // the boot levels out for the landing
      } else F.flatK = 0;   // eased, but never below the surface actually under the foot (and the ankle never lower than a flat foot's: no heel sunk into the floor, e.g. the sprint-stop skid)
      F.normal = F.normal || new THREE.Vector3(); F.normal.set(g.nx, g.ny, g.nz);
      // contact
      let contact = 0;
      const toeA0 = worldPos(leg.toe, new THREE.Vector3()), toeH0 = toeA0.y - this.world.groundAt(toeA0.x, toeA0.z, this.pos.y + 0.55).y;
      if (stopPlant) contact = (animH < 0.11 || toeH0 < 0.045) ? 1 : 0;   // geometric contact (see above)
      else if (contactClip && a.mv.jump && !a.air) contact = Math.max(contactClip.contactAt(side, ct), (toeH0 < 0.04 || animH < 0.11) ? 1 : 0);   // crouch to take-off: a foot on the ground stays planted until it leaves
      else if (contactClip) contact = contactClip.contactAt(side, ct);
      else if ((a && a.mv.legs ? this.locoSpeed : this.speed) < 0.3) contact = 1;
      else { let c = 0, w = 0; for (const [clip, ww] of this.locoClips) { c += (clip.loop && clip.contact ? (clip === this.clip('idle') ? 1 : clip.contact[side][Math.floor(((this.phase + clip.phaseOffset) % 1 + 1) % 1 * clip.frames) % clip.frames]) : 1) * ww; w += ww; } contact = w ? c / w : 1; }
      if (a && a.mv.jump && !a.air && (F.jSwing || F.jAnc)) contact = F.jSwing ? 0 : a.mv.jump.clipLegs ? contact : 1;   // (clip legs: a pinned foot leaves when the clip lifts it - the back foot drives up before the push-off)   // crouch: pinned feet hold until the push-off, a swinging foot never plants
      F.contact = damp(F.contact, contact, 20, dt);
      F.swingW = damp(F.swingW ?? 0, contact > 0.5 ? 0 : 1, contact > 0.5 ? 30 : 7, dt);   // eases in over the early swing (no pop at lift-off)
      // planter (the animated foot: ankle->ball vector and ball height, for the heel-roll / toe-off pivot)
      (F.animV || (F.animV = new THREE.Vector3())).subVectors(toeA0, animAnk[side]); F.toeH = toeH0; F.animHNow = animH;
      (F.dbgA || (F.dbgA = new THREE.Vector3())).copy(tgt);   // (tests: the animated foot target before the plant)
      this.updatePlanter(F, tgt, contact, dt, side);
      // leash: a foot that is NOT planted (a re-placing / chasing step in flight, a plant blending out) never trails the
      // animated foot by more than 14 cm horizontally - the eased step paths and blend-outs fell 30-75 cm behind a fast
      // authored lunge stride (Lacerate / light step-ins / evade follow-ups) and the foot read as stuck behind the body.
      // A planted foot is never moved here (no slide): it re-steps at 15-20 cm instead (updatePlanter). The jump crouch's
      // lifting foot and the planted landing keep their own handling.
      if (!F.lock && F.w > 0 && !(a && a.mv.jump && !a.air) && !(a && a.mv.landing && a.t < (a.mv.holdTo ?? 0))) {
        const dx = F.pos.x - tgt.x, dz = F.pos.z - tgt.z, d = Math.hypot(dx, dz), L = 0.14;
        if (d > L) { const k = L / d; F.pos.x = tgt.x + dx * k; F.pos.z = tgt.z + dz * k; }   // (step paths are re-evaluated each frame from their own start, so the clamp stays continuous)
      }
      // swing clearance: the authored walk drags the ball of the foot along the ground for the first ~0.2 s of its swing
      // (toe joint at ~2 cm = the sole touching while it travels forward) - read as the feet skating. Once a foot has left
      // its plant, its ball is kept at least ~2 cm clear of the ground (the whole foot is raised; nothing at touchdown,
      // where the descending heel-first foot is already higher)
      if (inLoco && this.planterMode === 'loco') {
        const sw = !F.lock && !(contact > 0.5 && F.armed);   // from lift-off until the animation brings the foot down to land again
        F.swEnv = damp(F.swEnv ?? 0, sw ? 1 : 0, sw ? 25 : 30, dt);
      } else F.swEnv = F.jSwing && a && a.mv.jump && !a.air ? 1 : 0;   // (applied after the leg solve, below, against the foot as actually posed; jump crouch: a foot swinging at the press keeps its ball clear - the trailing foot is toe-down)
      const final = tgt.clone().lerp(F.pos, this.planterW * F.w);
      if (this.planterMode === 'loco' && F.liftNow > 0) final.y += F.liftNow * this.planterW;
      targets[side] = final;
      need = Math.min(need, final.y - ank.y);
      F.animH = animH;
    }
    // lean: tilt the pelvis about the hip joint (it stays put over the feet) and the spine on top; the legs are then
    // solved back to the un-leaned foot targets, so planted feet stay exactly where they are
    rotateBoneWorld(b.hip, qHipLean); rotateBoneWorld(b.spine1, qSpLean); rotateBoneWorld(b.spine2, qSpLean);
    // jump: the clip's pelvis turns (JumpShot's bow stance ~45 deg) - the legs follow it, but the upper body keeps the heading
    // it had when the jump was pressed (no torso swing to one side while the legs go to the other); eased in / out with the move
    this.camJumpW = damp(this.camJumpW || 0, a && a.mv.fullBody ? 1 : 0, a && a.mv.fullBody ? 8 : 3, dt);   // camera: frame the body itself through the flip (camera.js)
    { const jm = !!(a && !a.mv.fullBody && (a.mv.jump || (a.mv.landing && a.mv.upperCalm !== undefined)));   // (fullBody moves - the front flip - play the whole clip)
      this.jTwW = damp(this.jTwW ?? 0, jm ? 1 : 0, jm ? 10 : 5, dt);
      if (this.jTwW > 0.002 && this.jTorso0 !== undefined) {
        let d = this.jTorso0 - this.torsoYaw(); d = Math.atan2(Math.sin(d), Math.cos(d));
        const q = _fqY.setFromAxisAngle(UP, d * 0.5 * this.jTwW); rotateBoneWorld(b.spine1, q); rotateBoneWorld(b.spine2, q);
      } }
    // jump: elastic secondary motion of the upper body (damped springs, so it lags and settles): the shoulders counter-turn a
    // few degrees against the leading knee, the spine leans into the push-off and the landing, the arms dip with the push and
    // the impact and float up a touch over the apex. Small amplitudes; follows the facing, never fights it.
    if (this.jTwW > 0.002 || this.jSpr) {
      const S = this.jSpr || (this.jSpr = { lean: 0, vl: 0, tw: 0, vt: 0, arm: 0, va: 0 });
      let tLean = 0, tTw = 0, tArm = 0;
      if (a && a.mv.jump) {
        const J = a.mv.jump;
        if (!a.air) { const k = smooth(J.to - 0.25, J.to, a.t); tLean = 0.1 * k; tArm = 0.16 * k; }   // loading the push-off
        else { const u = Math.min(1, Math.max(0, (J.v0 - this.vy) / (2 * J.v0))); tLean = 0.03 * (1 - u); tArm = -0.12 * Math.sin(Math.PI * Math.min(1, u * 1.1)); }   // arms float up over the apex
        const f = this.facingVec(this.tmpv[3]); const kL = this._knL || (this._knL = this.J('L_knee_jntBnd')), kR = this._knR || (this._knR = this.J('R_knee_jntBnd'));
        if (kL && kR) { const dk = worldPos(kL, _fdA).sub(worldPos(kR, _fdB)).dot(f); tTw = Math.max(-0.14, Math.min(0.14, 0.35 * dk)); }   // left knee forward -> right shoulder forward (+ about world up)
      } else if (a && a.mv.landing) { const k = 1 - smooth(a.mv.t0 ?? 0, (a.mv.end ?? a.t + 0.3), a.t) * 0.6; tLean = 0.14 * k; tArm = 0.24 * k; }   // impact
      const spring = (x, v, t, k, z) => { const c = 2 * Math.sqrt(k) * z; const acc = k * (t - x) - c * v; v += acc * dt; x += v * dt; return [x, v]; };
      const st = Math.min(dt, 1 / 30);
      [S.lean, S.vl] = spring(S.lean, S.vl, tLean * this.jTwW, 140, 0.45, st);
      [S.tw, S.vt] = spring(S.tw, S.vt, tTw * this.jTwW, 90, 0.5, st);
      [S.arm, S.va] = spring(S.arm, S.va, tArm * this.jTwW, 160, 0.38, st);
      if (this.jTwW <= 0.002 && Math.abs(S.lean) + Math.abs(S.tw) + Math.abs(S.arm) + Math.abs(S.vl) + Math.abs(S.va) + Math.abs(S.vt) < 1e-3) this.jSpr = null;
      else {
        const f = this.facingVec(this.tmpv[3]), r = _fdC.set(f.z, 0, -f.x);   // lean axis: across the body
        const qL = new THREE.Quaternion().setFromAxisAngle(r, S.lean * 0.5), qT = new THREE.Quaternion().setFromAxisAngle(UP, S.tw * 0.5);
        rotateBoneWorld(b.spine1, qL.clone().multiply(qT)); rotateBoneWorld(b.spine2, qL.multiply(qT));
        for (const sd of ['L', 'R']) {   // arms: swing the upper arm toward straight down (dip) or away from it (float)
          const sh = this.J(sd + '_shoulder_jntBnd'), el = this.J(sd + '_elbow_jntBnd'); if (!sh || !el) continue;
          const av = worldPos(el, new THREE.Vector3()).sub(worldPos(sh, new THREE.Vector3())).normalize();
          const ax = new THREE.Vector3().crossVectors(av, _fdA.set(0, -1, 0)); if (ax.lengthSq() < 1e-4) continue;
          rotateBoneWorld(sh, new THREE.Quaternion().setFromAxisAngle(ax.normalize(), S.arm));
        }
      }
    }
    const qHipLeanInv = qHipLean.clone().invert();
    // pelvis drop: only for genuinely lower ground (stairs/ramps), plus a very small allowance for a planted foot
    // left behind - soft IK absorbs the rest, so the character never walks in a squat
    let needReach = 0;
    for (const side of ['L', 'R']) {
      const leg = b[side]; const th = worldPos(leg.thigh, new THREE.Vector3());
      const reach = (leg.lenA || (leg.lenA = worldPos(leg.knee, new THREE.Vector3()).distanceTo(th) + worldPos(leg.ankle, new THREE.Vector3()).distanceTo(worldPos(leg.knee, new THREE.Vector3())))) * 0.985;
      const t = targets[side]; const dxz = Math.hypot(t.x - th.x, t.z - th.z);
      if (dxz < reach) { const maxDy = Math.sqrt(reach * reach - dxz * dxz); const over = (th.y - t.y) - maxDy; if (over > 0) needReach = Math.min(needReach, -over); }
    }
    need = Math.min(need, Math.max(-0.05, needReach));
    const dropT = Math.max(-0.4, need);
    this.hipDrop = damp(this.hipDrop, dropT, 12, dt);
    if (this.hipDrop < -0.001) { b.hip.position.y += this.hipDrop; b.hip.updateMatrixWorld(true); }
    if (narrowRaise !== Infinity && narrowRaise > 0.001 && this.hipDrop > -0.02) { b.hip.position.y += Math.min(0.08, narrowRaise); b.hip.updateMatrixWorld(true); }
    if (a && a.mv.dip) { const t0 = a.mv.t0 || 0, u = Math.min(1, Math.max(0, (a.t - t0) / (a.mv.end - t0))); b.hip.position.y -= a.mv.dip * Math.sin(Math.PI * u); b.hip.updateMatrixWorld(true); }   // side dash: crouched (same convention as hipDrop)
    // solve legs
    for (const side of ['L', 'R']) {
      const leg = b[side];
      const knee = worldPos(leg.knee, new THREE.Vector3()), th = worldPos(leg.thigh, new THREE.Vector3()), an = worldPos(leg.ankle, new THREE.Vector3());
      const mid = th.clone().add(an).multiplyScalar(0.5); const pole = knee.sub(mid);
      if (pole.lengthSq() < 1e-5) pole.copy(this.facingVec());
      pole.addScaledVector(this.facingVec(), 0.02).normalize();
      if (this.jumpAir && a && a.mv.jump && !a.mv.jump.clipLegs && a.airW > 0) pole.lerp(this.facingVec(), a.airW).normalize();   // tucked knees point forward
      const Fw = this.feet[side];
      // at a run: the swing leg is solved too (so the tucked foot target is honoured); the knee keeps its authored aim
      const runK = (inLoco && msp > 1.8) ? smooth(1.8, 3.4, msp) : 0;
      if (runK > 0) pole.lerp(mdir, runK * 0.3).normalize();   // knees keep the authored direction, only nudged along the run (no splay)
      const animAnkQ = runK > 0 ? leg.ankle.getWorldQuaternion(new THREE.Quaternion()).premultiply(qHipLeanInv) : null;   // the authored foot orientation (without the pelvis lean)
      const legW = Math.max(1 - smooth(0.18, 0.4, Fw.animH), runK, Fw.lock ? this.planterW * Fw.w : 0, this.jumpAir && a && a.mv.jump ? (a.airW || 0) : 0);   // a planted foot is always fully solved (heel high in the toe-off)
      solveTwoBone(leg.thigh, leg.knee, leg.ankle, targets[side], pole, legW);
      // foot orientation: planted yaw lock + ground normal alignment
      const F = this.feet[side];
      const orient = (first = false) => {
        const wq = new THREE.Quaternion(); leg.ankle.getWorldQuaternion(wq); wq.premultiply(qHipLeanInv);   // the boot doesn't inherit the pelvis tilt
        if (animAnkQ) wq.slerp(animAnkQ, runK);   // the knee re-aim must not swing the boot out sideways: keep the foot pointing as authored
        // planted: the held orientation (in locomotion that is the authored heel roll with the yaw held, applied fully so
        // the locked ball really stays put)
        if (this.planterMode === 'loco') {
          // planted: the held orientation fully. Letting go: the held orientation eases over to the free one first and only
          // the last bit of the weight fades, so the boot never swings at lift-off
          if (first && !F.lock && F.w > 0) {
            if (F.rstep) { const R = F.rstep; if (R.hover !== undefined) F.quat.slerp(wq, 1 - Math.exp(-dt * 15)); else F.quat.slerp(wq, R.e >= 1 ? 1 : Math.max(0, (R.e - (R.eq ?? 0)) / (1 - (R.eq ?? 0)))); R.eq = R.e; }   // re-step: turns with the step's progress (in the air)
            else F.quat.slerp(wq, 1 - Math.exp(-dt * 25));
          }
          const qw = this.planterW * (F.lock ? 1 : Math.min(1, F.w * 4));
          if (qw > 0.001) wq.slerp(F.quat, qw);
        } else if (this.planterW * F.w > 0.01 && F.lock) wq.slerp(F.quat, landHoldP ? 1 : this.planterW * F.w * (!a || a.mv.landing || (a.mv.jump && !a.air) ? 1 : 0.85));   // standing / landing: the planted boot is held fully (a 15% leak of the idle's foot turn swung the toe ~3 cm about the held ankle)
        if (this.jumpAir && a && a.mv.jump && !a.mv.jump.clipLegs && a.airW > 0 && F.quatTO) wq.slerp(F.quatTO, a.airW);   // airborne: the take-off heading (the clip's flight points the toes backwards)
        const align = new THREE.Quaternion().setFromUnitVectors(UP, F.normal);
        const gw = Math.min(1, Math.max(0, 1 - (F.animH - 0.08) / 0.12)) * F.contact;
        if (gw > 0.01) wq.premultiply(new THREE.Quaternion().slerp(align, gw));
        setBoneWorldQuat(leg.ankle, wq);
        // jump: level the boot (toes neither pointing down into the landing nor up) - in the air toward touchdown, and while
        // the touchdown plant holds through the landing blend
        const flatK = Math.max(F.flatK || 0, landHoldP ? 1 : 0);
        if (flatK > 0.001) { const tw = worldPos(leg.toe, _fdA), aw = worldPos(leg.ankle, _fdB); const v = tw.sub(aw); const L = v.length();
          if (L > 1e-4) { v.divideScalar(L); const fl = _fdC.set(v.x, 0, v.z); if (fl.lengthSq() > 1e-6) { fl.normalize(); fl.y = -0.4; fl.normalize(); /* flat boot: the ball sits ~6 cm below the ankle */ rotateBoneWorld(leg.ankle, new THREE.Quaternion().setFromUnitVectors(v, fl).slerp(new THREE.Quaternion(), 1 - flatK)); } } }
        // toe: never below the ground — pitch the foot up around the ankle if needed
        const toe = worldPos(leg.toe, new THREE.Vector3()); const ank = worldPos(leg.ankle, new THREE.Vector3());
        const gt = this.world.groundAt(toe.x, toe.z, ank.y + 0.2).y + 0.012;
        if (toe.y < gt && gw > 0.05) {
          const v0 = toe.clone().sub(ank); const v1 = v0.clone(); v1.y += (gt - toe.y); v1.setLength(v0.length());
          rotateBoneWorld(leg.ankle, new THREE.Quaternion().setFromUnitVectors(v0.normalize(), v1.normalize()));
        }
      };
      orient(true);
      // ball-of-foot plant (toe-off): the ankle was placed from the authored foot vector; correct the small remainder so
      // the ball itself is exactly where it was planted, then re-solve
      const jA = F.lock && F.jAnc && a && a.mv.jump && !a.air ? F.jAnc : null;   // jump crouch pin (ball or heel)
      const heelAnch = (this.planterMode === 'loco' && F.lock && F.phase === 'heel' && F.hv && F.heelSet) || (jA && jA.k === 'heel');
      if ((jA || (this.planterMode === 'loco' && (heelAnch || (F.lock && F.phase === 'toe') || (!F.lock && F.relToe)))) && this.planterW * F.w > 0.01) {
        const toe = heelAnch ? worldPos(leg.ankle, new THREE.Vector3()).add((F.hv || _hv0).clone().applyQuaternion(leg.ankle.getWorldQuaternion(new THREE.Quaternion()))) : worldPos(leg.toe, new THREE.Vector3());
        const anc = jA ? jA.p : heelAnch ? F.heel : F.toe;
        const k = this.planterW * F.w, dx = (anc.x - toe.x) * k, dz = (anc.z - toe.z) * k;
        if (dx * dx + dz * dz > 1e-6 && dx * dx + dz * dz < 0.01) {
          solveTwoBone(leg.thigh, leg.knee, leg.ankle, targets[side].clone().add(new THREE.Vector3(dx, 0, dz)), pole, legW);
          orient();
        }
      }
      // swing clearance (see above): lift the whole foot if its ball, as posed, is closer than ~2 cm (sole) to the ground
      // (a re-placing step lifts the ball itself along the step's arc - a toe-down foot would otherwise scrape across)
      // (the standing planter's settle steps too: the ball leaves the floor along the step instead of scuffing off it)
      F.dbgNeed = -1; const RS = F.rstep || F.step, rsU = RS ? Math.min(1, RS.t) : -1, rsK = rsU >= 0 ? Math.sqrt(Math.sin(Math.PI * rsU)) : 0;
      if ((F.swEnv > 0.01 || rsK > 0.01) && (!F.lock || F.step)) {
        const toe = worldPos(leg.toe, new THREE.Vector3());
        const g0 = this.world.groundAt(toe.x, toe.z, toe.y + 0.3).y;
        const clr = F.jSwing && a && a.mv.jump && !a.air ? 0.08 : 0.042;   // (jump crouch: the foot swinging at the press is clearly in the air)
        const need = Math.max((g0 + clr - toe.y) * (F.lock ? 0 : F.swEnv), rsK > 0 ? (g0 + 0.035 + RS.h * Math.sin(Math.PI * rsU) - toe.y) * rsK : 0);
        F.dbgNeed = need;
        if (need > 0.001) { solveTwoBone(leg.thigh, leg.knee, leg.ankle, worldPos(leg.ankle, new THREE.Vector3()).add(new THREE.Vector3(0, Math.min(need, 0.15), 0)), pole, 1); orient(); }
      }
      (F.ballOut || (F.ballOut = new THREE.Vector3())).setFromMatrixPosition(leg.toe.matrixWorld);
      leg.ankle.getWorldQuaternion(F.qShown || (F.qShown = new THREE.Quaternion()));
      // heel sole point, measured once from the standing pose (foot flat): offset ankle -> ground under it, in the ankle's frame
      if (!F.hv && this.planterMode === 'stand' && !a && this.speed < 0.05 && F.lock && (F.toeH ?? 1) < 0.03 && (F.animHNow ?? 1) < 0.09) {
        const A = worldPos(leg.ankle, new THREE.Vector3()), gy = this.world.groundAt(A.x, A.z, A.y + 0.3).y;
        F.hv = new THREE.Vector3(0, gy - A.y, 0).applyQuaternion(leg.ankle.getWorldQuaternion(new THREE.Quaternion()).invert());
      }
    }
  }

  // per clip, per foot: height correction (m) per frame that turns the authored swing into a smooth arc
  swingCurve(clip) {
    if (clip._swing !== undefined) return clip._swing;
    clip._swing = null;
    if (!this._fk) this.footMetric(this.P.last);
    const F = this._fk, pose = new Pose(this.nj), n = clip.frames, q = new THREE.Quaternion();
    const pos = (i) => { const v = new THREE.Vector3(pose.t[i * 3], pose.t[i * 3 + 1], pose.t[i * 3 + 2]);
      for (let j = F.par[i]; j >= 0; j = F.par[j]) { q.set(pose.q[j * 4], pose.q[j * 4 + 1], pose.q[j * 4 + 2], pose.q[j * 4 + 3]); v.applyQuaternion(q); v.x += pose.t[j * 3]; v.y += pose.t[j * 3 + 1]; v.z += pose.t[j * 3 + 2]; }
      return v.applyMatrix4(F.M); };
    const Y = { L: new Float32Array(n), R: new Float32Array(n) };
    for (let f = 0; f < n; f++) { clip.sample(f / 30, pose); Y.L[f] = pos(F.iL).y; Y.R[f] = pos(F.iR).y; }
    const out = {};
    for (const side of ['L', 'R']) {
      const y = Y[side], c = clip.contact[side], d = new Float32Array(n);
      const ground = Math.min(...y);
      // swing intervals (contact < 0.5), walked from each lift-off to the next touchdown
      for (let s0 = 0; s0 < n; s0++) {
        if (!(c[s0] < 0.5 && c[(s0 - 1 + n) % n] >= 0.5)) continue;
        let len = 0; while (len < n && c[(s0 + len) % n] < 0.5) len++;
        if (len < 4 || len >= n) continue;
        const sig = Math.max(2, len * 0.14);
        for (let k = 0; k < len; k++) {
          // gaussian smoothing inside the swing (samples beyond its ends are clamped to the contact heights)
          let acc = 0, wsum = 0;
          for (let o = -Math.ceil(sig * 2.5); o <= Math.ceil(sig * 2.5); o++) {
            const kk = Math.min(len, Math.max(-1, k + o)); const w = Math.exp(-(o * o) / (2 * sig * sig));
            acc += y[(s0 + kk + n) % n] * w; wsum += w;
          }
          let ys = acc / wsum;
          // a lower hang: height above ~0.45 m is compressed, so the foot doesn't sit high behind you
          const top = ground + 0.42; if (ys > top) ys = top + (ys - top) * 0.55;
          const win = Math.pow(Math.sin(Math.PI * (k + 0.5) / len), 0.6);   // exact at lift-off and touchdown
          d[(s0 + k) % n] = (ys - y[(s0 + k) % n]) * win;
        }
      }
      out[side] = d;
    }
    return (clip._swing = out);
  }

  updatePlanter(F, desired, contact, dt, side) {
    const other = this.feet[side === 'L' ? 'R' : 'L'];
    const ankleQ = new THREE.Quaternion(); this.b[side].ankle.getWorldQuaternion(ankleQ);
    if (this.planterW < 0.02) { F._pa && F._pa.copy(desired); F._pr && F._pr.copy(this.group.position); F.clipMove = false; F.yawHold = false; F.qcW = 0; F.lock = false; F.phase = null; F.rstep = null; F.step = null; F.pos.copy(desired); F.quat.copy(ankleQ); F.w = 0; return; }
    // the CLIP itself moving the foot (a recovery / skid / re-set step authored in place, the lunge's own stride): its foot
    // speed in the world, and relative to the body root, both high -> the foot is the animation's, not the ground's. The plant
    // lets go at once (an in-flight chase step included - a chasing step fell up to ~0.8 m behind a fast authored step) and
    // re-plants from where the foot is shown once the clip foot settles (< 0.6 m/s). A clip foot gliding WITH the body
    // (in-place clip on root travel) is not this: that keeps the plant + chase steps below.
    if (dt > 1e-4) {
      const pa = F._pa || (F._pa = desired.clone()), rp = this.group.position, pr = F._pr || (F._pr = rp.clone());
      const vax = (desired.x - pa.x) / dt, vaz = (desired.z - pa.z) / dt, vrx = (rp.x - pr.x) / dt, vrz = (rp.z - pr.z) / dt;
      pa.copy(desired); pr.copy(rp);
      F.vA = damp(F.vA ?? 0, Math.min(30, Math.hypot(vax, vaz)), 30, dt); F.vRel = damp(F.vRel ?? 0, Math.min(30, Math.hypot(vax - vrx, vaz - vrz)), 30, dt);
      const la0 = this.action, exempt = this.planterMode === 'loco' || (this.aimT && this.aimT.piv && !la0) || (la0 && la0.mv.jump && !la0.air) || (la0 && la0.mv.landing && this.landLockT !== undefined && this.time - this.landLockT < 0.6);
      F.clipMove = !exempt && (F.clipMove ? F.vA > 0.6 : (F.vA > 1.4 && F.vRel > 1.0));
    }
    // standing planter, body bursting forward (see below): let go before anything else - an in-flight step included
    if (this.planterMode !== 'loco') {
      const ba = this.action; let burst = (this.rootSpd ?? 0) > 4.5;   // ...and a fast authored burst is let go a moment before it starts (the speed reading lags)
      if (!burst && ba && ba.mv.travel) for (const [t0, t1, m] of ba.mv.travel) if (m / Math.max(1e-3, t1 - t0) > 2.5 && ba.t > t0 - 0.06 && ba.t < t1 + 0.02) { burst = true; break; }
      if (burst && !(ba && ba.mv.landing) && !(ba && ba.mv.jump)) {
        F.lock = false; F.step = null; F.phase = null; F.w = Math.max(0, F.w - dt * 25); F.pos.lerp(desired, 1 - Math.exp(-dt * 30)); F.quat.slerp(ankleQ, 1 - Math.exp(-dt * 30)); return;
      }
    }
    if (F.clipMove) { F.lock = false; F.step = null; F.phase = null; F.w = Math.max(0, F.w - dt * 25); F.pos.lerp(desired, 1 - Math.exp(-dt * 30)); F.quat.slerp(ankleQ, 1 - Math.exp(-dt * 30)); return; }
    { const l0 = this.action; if (F.step && l0 && l0.mv.landing && !l0.mv.legs && l0.t >= (l0.mv.holdTo ?? 0) && (F.animH ?? 0) > 0.12 && (F.toeH ?? 0) > 0.03) { F.step = null; F.lock = false; F.landAir = true; } }   // (planted landing: the clip's own recovery step takes over a planter step - see below)
    if (F.step) {
      F.step.t += dt / F.step.dur;
      // a real lifted step: the foot leaves the ground before it travels and arrives above its spot before it sets down
      // (lift-off and touchdown are vertical - no scuff across the floor at either end)
      const t = Math.min(1, F.step.t), th = F.step.chase ? Math.min(1, t / 0.85) : Math.min(1, Math.max(0, (t - 0.18) / 0.67)), e = th * th * (3 - 2 * th);
      if (t < (F.step.chase ? 0.85 : 0.6)) F.step.to.copy(desired);   // (a chasing step follows the moving target almost to touchdown)   // the landing spot is fixed for the last part (it sets down on a still point, not a moving one)
      F.pos.lerpVectors(F.step.from, F.step.to, e); F.pos.y += Math.sin(Math.PI * t) * F.step.h;
      F.quat.slerpQuaternions(F.step.q0, ankleQ, e);
      F.w = 1;
      if (t >= 1) { F.step = null; F.lock = true; this.fx.footstep(F.pos, 0.25); }
      return;
    }
    if (this.planterMode === 'loco') {
      F.drop = null;   // (a running landing: the gait's own heel-strike brings the trailing foot down)
      // Locomotion foot plant: a foot in contact is held FIXED on the ground (no bounded give - a bounded pin let the foot
      // skate a few cm every stance, and released as soon as the heel rose, so the ball slid through every toe-off).
      //  heel phase: the ankle is locked in place (height still follows the animation);
      //  toe phase (the heel lifts, the ball is still down): the BALL is locked and the ankle swings about it, following
      //    the authored heel roll, so the foot peels off the ground from the ball like a real step;
      //  release: once the ball itself lifts, the foot hands back to the animation over the early swing (in the air).
      // The foot keeps the animated pitch/roll (heel roll) and only its yaw is held - so a planted foot never lifts flat
      // off the ground mid-stance - and the yaw pivots gently with the body when turning (ball-of-foot pivot).
      const V = F.animV, aH = F.animHNow ?? 0.2, tH = F.toeH ?? 0.2;
      const turn = Math.abs(this.yawRate);
      const animDir = _fdA.set(V.x, 0, V.z); if (animDir.lengthSq() < 1e-6) animDir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); animDir.normalize();
      const down = contact > 0.3 && (aH < 0.13 || tH < 0.05);
      if (contact < 0.3 || F.armed === undefined) F.armed = true;   // one plant per stance: re-arm only once the foot is in its swing
      // ...or once a released foot has visibly lifted and set down again while the animation still calls it a contact
      // (slow shuffles while braking out of a stop): it plants again instead of being dragged
      if (!F.lock && !F.rstep && F.relBase !== undefined) {
        F.relMax = Math.max(F.relMax ?? tH, tH);
        if (contact > 0.5 && F.w < 0.05 && (tH < 0.045 || aH < 0.1)) { F.armed = true; F.relBase = undefined; }
      }
      if (!F.lock && down && F.armed && !F.rstep) {
        F.armed = false;   // touchdown (continuous with whatever the foot is still blending out of)
        F.relToe = false; F.lock = true; F.phase = 'heel'; F.yawHold = false; F.qcW = 0; F.heelSet = false; F.pos.lerpVectors(desired, F.pos, F.w); F.aMin = aH; F.toeMin = tH; (F.dir || (F.dir = new THREE.Vector3())).copy(animDir);
        // ball-first landing (side / back steps): plant the ball where it is touching down and let the heel come down about it
        if (tH < 0.045 && aH > 0.1 && F.ballOut) { F.phase = 'toe'; (F.toe || (F.toe = new THREE.Vector3())).copy(F.ballOut); F.ballFirst = true; } else F.ballFirst = false;
      }
      if (F.lock && !F.phase) {   // a foot already planted by the standing planter: carry it over as a heel plant
        F.phase = 'heel'; F.heelSet = false; F.aMin = aH; F.toeMin = tH; (F.dir || (F.dir = new THREE.Vector3())).copy(animDir);
        // ...keeping the boot as it is shown (e.g. walking on out of a planted landing): the held standing orientation eases
        // over to the gait's heel roll instead of switching in one frame (that swung the toe ~7 cm about the planted heel)
        if (F.qShown) { (F.qCarry || (F.qCarry = new THREE.Quaternion())).copy(F.qShown); F.qcW = 1; F.dir.copy(V).applyQuaternion(_fqY.copy(ankleQ).invert().premultiply(F.qShown)).setY(0); if (F.dir.lengthSq() > 1e-6) F.dir.normalize(); else F.dir.copy(animDir); F.yawHold = true; }   // its heading stays until it lifts (re-yawing a planted foot sweeps the toe)
      }
      if (F.lock) {
        F.aMin = Math.min(F.aMin, aH); F.toeMin = Math.min(F.toeMin, tH);
        // yaw lock, pivoting with the body: on the ball (toe phase: the ankle swings round the planted ball) at the old rate;
        // a flat foot (heel phase, pivot = ankle) barely turns - a sharp turn re-places it with a step instead of sweeping the toe
        if (!F.yawHold) F.dir.lerp(animDir, 1 - Math.exp(-dt * (F.phase === 'toe' ? 3 + turn * 2.5 : 1 + turn * 0.5))).normalize();
        const qYaw = _fqY.setFromUnitVectors(animDir, F.dir);
        F.quat.copy(ankleQ).premultiply(qYaw);
        if (F.qcW > 0) { F.quat.slerp(F.qCarry, F.qcW * F.qcW * (3 - 2 * F.qcW)); F.qcW = Math.max(0, F.qcW - dt / 0.3); }
        const Vr = _fdB.copy(V).applyQuaternion(qYaw);
        const ballDown = tH < 0.045;
        // heel -> ball: the heel rises off its lowest point while the ball is on the ground
        if (F.phase === 'heel' && aH > F.aMin + 0.006 && ballDown) { F.phase = 'toe'; (F.toe || (F.toe = new THREE.Vector3())).copy(F.ballOut ? F.ballOut : new THREE.Vector3().copy(F.pos).add(Vr)); F.toeMin = tH; }   // the ball stays exactly where it is on screen
        if (F.phase === 'toe') { F.pos.x = F.toe.x - Vr.x; F.pos.z = F.toe.z - Vr.z; }
        // heel phase: the HEEL (sole point under the ankle) is what touches - it holds, and the ankle rolls forward about it
        // as the foot comes down flat (holding the ankle instead dragged the heel ~0.2 m/s through every heel strike)
        if (F.phase === 'heel' && F.hv) {
          const hw = _fdC.copy(F.hv).applyQuaternion(F.quat);
          if (!F.heelSet) { (F.heel || (F.heel = new THREE.Vector3())).set(F.pos.x + hw.x, 0, F.pos.z + hw.z); F.heelSet = true; }
          F.pos.x = F.heel.x - hw.x; F.pos.z = F.heel.z - hw.z;
        }
        // ...and once that heel is down, the ankle holds (a normal heel phase from here on)
        if (F.phase === 'toe' && F.ballFirst && aH < 0.085) { F.phase = 'heel'; F.heelSet = false; F.ballFirst = false; F.aMin = aH; }
        F.pos.y = desired.y;                               // height always follows the animation (heel roll, lift)
        const err = Math.hypot(F.pos.x - desired.x, F.pos.z - desired.z); F.dbgErr = err;
        // release: the ball lifts (toe phase), the whole foot lifts without rolling (heel phase), or the authored contact
        // has ended and the foot is on its way up; err is only a safety net
        const lifted = F.phase === 'toe' ? (F.ballFirst ? tH > F.toeMin + 0.04 && aH > F.aMin + 0.02 : tH > F.toeMin + 0.02) : (aH > F.aMin + 0.03 && !ballDown);
        if (err > 0.2 && !lifted) {
          // a sharp change of direction swings the body round over a planted foot faster than the stride can follow:
          // instead of dragging it, the foot is picked up and re-placed with a quick step (then plants again)
          F.lock = false; F.phase = null; F.relToe = false; F.relLift = 0; F.yawHold = false; F.qcW = 0;
          F.rstep = { from: F.pos.clone(), t: 0, dur: Math.min(0.24, 0.13 + err * 0.3), h: Math.min(0.08, 0.05 + err * 0.15) };   // a real lifted step (a 3 cm lift read as a shuffle)
        } else if (lifted || (contact < 0.3 && (tH > F.toeMin + 0.008 || aH > F.aMin + 0.08)) || err > 0.3) {
          F.relBase = F.toeMin; F.relMax = tH;
          F.relToe = F.phase === 'toe';   // leaving from the ball: it peels off from where it is (no jump back to the ankle pin)
          F.lock = false; F.phase = null; F.yawHold = false; F.qcW = 0;
          F.relLift = Math.min(0.08, err * 0.45);   // any offset left from the plant is caught up with a little lift, not a skid
        }
        else F.w = 1;   // on the ground: the plant takes over at once (F.pos started at the foot's current spot, so no jump)
      }
      if (F.rstep && !F.lock) {
        const R = F.rstep; F.w = 1; F.liftNow = 0;
        // where the animation wants the foot is itself still racing along (e.g. the run->stop crossfade swings the braking
        // foot forward ~0.6 m): the step stays in the air, following, until that target settles - it never lands moving
        const desV = R.lastDes ? Math.hypot(desired.x - R.lastDes.x, desired.z - R.lastDes.z) / Math.max(dt, 1e-4) : 0;
        (R.lastDes || (R.lastDes = new THREE.Vector3())).copy(desired);
        if (R.hover !== undefined) {
          R.hover += dt;
          F.pos.x += (desired.x - F.pos.x) * (1 - Math.exp(-dt * 25)); F.pos.z += (desired.z - F.pos.z) * (1 - Math.exp(-dt * 25)); F.pos.y = desired.y + R.hH;
          R.e = R.eq ?? 0;   // (the boot eases to its free orientation while hovering - see orient)
          if (desV < 0.6 || R.hover > 0.45) {   // target has settled: come down over a short half-step from here
            R.from.copy(F.pos); R.from.y = desired.y; R.h = R.hH; R.t = 0.5; R.dur = 0.14; R.e0 = 0.5; R.hover = undefined; R.eq = 0;
          }
          return;
        }
        R.t += dt / R.dur; const u = Math.min(1, R.t), uh = Math.min(1, Math.max(0, (u - 0.12) / 0.73)), e = uh * uh * (3 - 2 * uh);   // lifts before it travels, arrives before it sets down
        const e0 = R.e0 ?? 0, ee = e0 > 0 ? (e - e0) / (1 - e0) : e; R.e = ee;
        // the landing spot is fixed for the last part of the step (the foot eases in to a still point, not to a moving one)
        if (u < 0.7 || !R.fix || desV > 0.8) (R.fix || (R.fix = new THREE.Vector3())).copy(desired);
        F.pos.lerpVectors(R.from, R.fix, Math.max(0, ee)); F.pos.y = desired.y + Math.sin(Math.PI * u) * R.h;
        if (R.e0 === undefined && u >= 0.5 && desV > 0.8) { R.hover = 0; R.hH = Math.sin(Math.PI * u) * R.h; return; }
        if (u >= 1) { F.rstep = null; F.armed = true; this.fx.footstep && this.fx.footstep(F.pos, 0.2); }   // lands: plants again on the next touchdown check
        return;
      }
      F.rstep = null;
      if (!F.lock) {
        // in the air: let go over the early swing (the remaining offset melts away while the foot travels, no pop)
        F.w = Math.max(0, F.w - dt * 9);
        if (F.relToe && F.w > 0 && F.toe) {   // ball-anchored blend-out: the foot keeps pivoting about the ball as it lets go
          const Vr = _fdB.copy(V).applyQuaternion(_fqY.setFromUnitVectors(animDir, F.dir || animDir));
          F.toe.lerp(_fdC.set(desired.x + Vr.x, F.toe.y, desired.z + Vr.z), 1 - Math.exp(-dt * 18));
          F.pos.x = F.toe.x - Vr.x; F.pos.z = F.toe.z - Vr.z; F.pos.y = desired.y;
        } else { F.relToe = false; F.pos.lerp(desired, 1 - Math.exp(-dt * 18)); }
        // (F.quat eases to the free foot orientation in the leg solve)
      }
      F.liftNow = !F.lock && F.w > 0 ? (F.relLift || 0) * Math.sin(Math.PI * Math.min(1, (1 - F.w) * 1.15)) : 0;
      return;
    }
    F.release = false; F.phase = null; F.rstep = null;
    // (20:29) planted landing (jump_land): the feet are the clip's whenever the clip has them in the air, and plant once the clip
    // sets them down and they stop (the clip's root carry is travelled - moves.js - so a foot the clip holds down stays down):
    //  - the trailing foot still in the air at touchdown (jumpLand: F.landAir) follows the clip down and plants where it lands
    //  - after the touchdown hold, a recovery step the clip lifts (ankle > 13 cm, ball up) lets go smoothly and follows the clip
    // so each foot takes exactly the clip's steps, forward, with one plant each - no planter re-steps back and forth.
    const la1 = this.action, pl = !!(la1 && la1.mv.landing && !la1.mv.legs);
    if (!pl) F.landAir = false;
    else {
      if (!F.landAir && (F.lock || F.step) && la1.t >= (la1.mv.holdTo ?? 0) && (F.animH ?? 0) > 0.12 && (F.toeH ?? 0) > 0.03) { F.landAir = true; F.lock = false; F.step = null; }
      if (F.landAir) {
        if ((F.animH ?? 1) < 0.11 && (F.vA ?? 0) < 0.8) {   // set down and settled: plants right there (from the foot as shown)
          F.landAir = false; F.lock = true; F.pos.lerpVectors(desired, F.pos, F.w); F.quat.slerpQuaternions(ankleQ, F.quat, F.w); F.w = 1; F.step = null; F.landPlant = true;
          this.fx.footstep && this.fx.footstep(F.pos, 0.3); return;
        }
        F.lock = false; F.step = null; F.w = Math.max(0, F.w - dt * 10); F.pos.lerp(desired, 1 - Math.exp(-dt * 25)); F.quat.slerp(ankleQ, 1 - Math.exp(-dt * 25)); return;
      }
    }
    if (!F.lock || F.step) F.landPlant = false;   // (a plant made by the landing - see the idle settle threshold below)
    if (F.drop && F.lock) { F.drop.t = Math.min(1, F.drop.t + dt / 0.1); const e = F.drop.t * F.drop.t; F.pos.y = F.drop.y0 + (F.drop.y1 - F.drop.y0) * e; if (F.drop.t >= 1) { F.drop = null; this.fx.footstep && this.fx.footstep(F.pos, 0.3); } }
    const la = this.action, landHold = !!(la && la.mv.landing && !la.mv.legs && la.t < (la.mv.holdTo ?? 72 / 30) && this.landLockT !== undefined && this.time - this.landLockT < 0.6);   // planted landing: the touchdown plant holds through the crouch
    // ...and the planted foot keeps the ANIMATED foot orientation (flat on the floor in the crouch / landing pose): a foot
    // orientation captured mid-air or mid-swing swung the toe ~5 cm around the locked ankle
    if (la && la.mv.jump && !la.air) {   // jump crouch: the boot follows the clip's heel roll but keeps the heading it was planted with
      F.quat.copy(ankleQ);
      _fqY.identity(); if (F.dir0 && F.animV) { const va = _fdA.set(F.animV.x, 0, F.animV.z); if (va.lengthSq() > 1e-6) { va.normalize(); F.quat.premultiply(_fqY.setFromUnitVectors(va, F.dir0)); } }
      // pinned by the touching part (see tryJump): the ankle is placed from it through the foot as the clip rolls it, so the
      // ball (or heel) stays exactly on its spot through the crouch and the heel rise of the push-off
      if (F.lock && F.jAnc && F.animV) {
        // a flat foot keeps its exact orientation (heel and ball both stay put) until the clip starts lifting the heel for the
        // push-off; then it eases over (0.12 s) to the clip's heel roll about the pinned ball
        if (F.jFlat > 0) { const aH = F.animHNow ?? 0; if (F.jAH === null) F.jAH = aH; F.jAH = Math.min(F.jAH, aH); if (aH > F.jAH + 0.012) F.jFlat = Math.max(0, F.jFlat - dt / 0.12); F.quat.slerp(F.jQ, F.jFlat * F.jFlat * (3 - 2 * F.jFlat)); }
        if (F.jAnc.k === 'heel' && (F.toeH ?? 1) < 0.03 && F.ballOut) F.jAnc = { k: 'toe', p: F.ballOut.clone() };   // the ball has come down: it takes over
        if (F.jAnc.k === 'toe') F.pos.copy(F.jAnc.p).sub(_fdB.copy(F.animV).applyQuaternion(_fqY.copy(ankleQ).invert().premultiply(F.quat)));   // ankle -> ball through the boot as held
        else F.pos.copy(F.jAnc.p).sub(_fdB.copy(F.hv || _hv0).applyQuaternion(F.quat));
      }
    }   // (landing: F.quat is the boot as it touched down - set in jumpLand)
    // a body travelling under its feet (attack lunges / dashes / step-ins move the root directly): a planted foot must never
    // be left behind stretching the leg back. Very fast bursts (> 4.5 m/s - gap closers, dashes) hand the feet to the clip's
    // own stepping (the plant lets go, blending over ~0.07 s); slower travel keeps the plant but re-steps a foot the moment it
    // falls 15 cm behind where the animation has it (a quick lifted step that chases the moving target; both feet may step)
    const spd = this.rootSpd ?? 0, jc = la && la.mv.jump && !la.air;
    // planted landing: the touchdown plant holds through the crouch, but once it is absorbed (0.2 s) a foot the landing clip
    // walks away from its touchdown spot (the flip's recovery steps it ~0.6 m into the stance) re-steps to it - before, it was
    // held 58 cm off and slid across when the plant let go (an attack chained from the landing)
    const landStep = landHold && this.time - this.landLockT > 0.1 && !other.step;
    if (F.lock && (!pl || landStep) && !jc && !F.step) {   // (also with no root travel: clips whose in-place lunge slides the 'planted' foot away)
      const lagH = Math.hypot(F.pos.x - desired.x, F.pos.z - desired.z);
      if (lagH > (landStep ? 0.15 : spd > 0.8 ? 0.15 : 0.2)) { F.step = { from: F.pos.clone(), to: desired.clone(), t: 0, dur: Math.min(0.16, 0.09 + lagH * 0.1), h: Math.min(0.1, 0.04 + lagH * 0.15), q0: F.quat.clone(), chase: true }; F.w = 1; return; }
    }
    if (landHold || (contact > 0.5 && ((F.animH ?? 0) < 0.13 || (F.toeH ?? 1) < 0.045))) {   // only plant a foot that is actually down (heel, or the ball on the ground) - never freeze one mid-air
      if (!F.lock) { F.lock = true; F.pos.lerpVectors(desired, F.pos, F.w); F.quat.slerpQuaternions(ankleQ, F.quat, F.w); F.landPlant = pl || (!la && /jump_land$/.test(this.lastActionKey || '') && this.time - this.lastActionEnd < 0.6); }   // from wherever the foot is shown now (no jump)
      F.w = (la && la.mv.jump && !la.air) ? 1 : Math.min(1, F.w + dt * 12);   // jump crouch / push-off: planted at once
      const err = F.pos.distanceTo(desired);
      const yawErr = 2 * Math.acos(Math.min(1, Math.abs(F.quat.dot(ankleQ))));
      const trav = this.action && this.action.travelling, jumpCrouch = this.action && this.action.mv.jump && !this.action.air;
      // cursor mode (aimTurn / aimTwist): while the hips twist toward the cursor the planted feet hold (the legs twist over
      // them); once the body pivots round, the feet are re-placed early and often - quick alternating shuffle steps
      const AT = this.aimT, piv = !!(AT && AT.piv && !this.action), atw = !!(AT && AT.w > 0.3 && !piv);
      const errMax = trav ? 0.16 : piv ? 0.065 : ((this.idleNarrowW ?? 0) > 0.5 ? (F.landPlant ? 0.09 : atw ? 0.11 : 0.035) : 0.2);
      if (!jumpCrouch && !landHold && !pl && (err > errMax || yawErr > (piv ? 0.38 : atw ? 0.85 : 0.75) || Math.abs(F.pos.y - desired.y) > 0.12) && !other.step) {
        F.step = { from: F.pos.clone(), to: desired.clone(), t: 0, dur: trav ? Math.min(0.2, 0.12 + err * 0.15) : piv ? Math.min(0.17, 0.11 + err * 0.25) : Math.min(0.28, 0.16 + err * 0.25), h: Math.min(0.12, 0.04 + err * 0.2), q0: F.quat.clone(), chase: piv };   // (a pivot's shuffle follows the turning body to touchdown)
      }
    } else {
      // animation lifts the foot: release smoothly
      if (la && la.mv.jump && !la.air && F.w > 0 && (F.animH ?? 1) < 0.16) {   // jump crouch: the foot lifts straight off its spot first, then travels in the air
        F.lock = false; F.pos.y = desired.y; F.quat.slerp(ankleQ, 1 - Math.exp(-dt * 10)); return;
      }
      F.lock = false; F.w = Math.max(0, F.w - dt * 10);
      F.pos.lerp(desired, 1 - Math.exp(-dt * 25)); F.quat.slerp(ankleQ, 1 - Math.exp(-dt * 25));
    }
  }
}
