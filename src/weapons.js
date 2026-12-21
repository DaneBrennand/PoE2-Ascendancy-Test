// Weapon visuals: dual 1H blades <-> greatsword (with the 1H blades embedded), charge tiers for the
// World Splitter, dissolve/phase transitions, blade sample points for trails and hit tests.
import * as THREE from 'three';
import { Pose } from './anim.js';

const STOWABLE = ['R1', 'L1', 'GS0'];   // human weapons that are never dissolved: in a hand or stowed on the body

export class Weapons {
  constructor(char, scene) {
    this.char = char; const names = char.meta.joints; const J = (n) => char.bones[names.indexOf(n)];
    this.handR = J('aux_R_Weapon_attachment_jntBnd'); this.handL = J('aux_L_Weapon_attachment_jntBnd');
    const W = char.weapons;
    this.items = {
      R1: W.Sword1H_R, L1: W.Sword1H_L,
      GS0: W.Greatsword00, GSL: W.GS_SwordL, GSR: W.GS_SwordR, GS1: W.Greatsword01, GS2: W.Greatsword02,
    };
    // Berserk dual form: a base greatsword in each hand. The left one's grip is the right greatsword's placement
    // relative to the right 1H sword, re-applied relative to the left 1H sword.
    for (const o of [W.Sword1H_R, W.Sword1H_L, W.Greatsword00]) o.updateMatrix();
    const mkGS = (local) => {
      const o = W.Greatsword00.clone(true); const mesh = o.isMesh ? o : o.children.find((c) => c.isMesh);
      mesh.material = char.makeWeaponMat(); mesh.castShadow = true;
      local.decompose(o.position, o.quaternion, o.scale); return o;
    };
    this.items.BR = mkGS(W.Greatsword00.matrix.clone());
    this.items.BL = mkGS(W.Sword1H_L.matrix.clone().multiply(W.Sword1H_R.matrix.clone().invert()).multiply(W.Greatsword00.matrix));
    this.handR.add(W.Sword1H_R); this.handL.add(W.Sword1H_L);
    for (const k of ['GS0', 'GSL', 'GSR', 'GS1', 'GS2', 'BR']) this.handR.add(this.items[k]);
    this.handL.add(this.items.BL);
    // Human base form: the same logical slots drive the human weapons (Commander Sword R / Falchion L, Montante, and the
    // Worldcutter layers growing out of the Montante as World Splitter charges). The greatsword's embedded 1H blades
    // (GSL/GSR) and the Berserk twin greatswords (BR/BL) have no human counterpart.
    const H = char.humanWeapons || {};
    this.hitems = { R1: [H.H_Commander_R], L1: [H.H_Falchion_L], GS0: [H.H_Montante], GS1: [H.H_WorldcutterA], GS2: [H.H_WorldcutterB, H.H_WorldcutterC], GSL: [], GSR: [], BR: [], BL: [] };
    for (const k of Object.keys(this.hitems)) this.hitems[k] = this.hitems[k].filter(Boolean);
    for (const k of ['R1', 'GS0', 'GS1', 'GS2']) for (const o of this.hitems[k]) this.handR.add(o);
    for (const o of this.hitems.L1) this.handL.add(o);
    this.human = false; char.weaponSys = this;
    // human stowing: twin swords on the hips (Commander Sword on the left hip for the right-hand cross draw, Falchion
    // mirrored on the right hip), the Montante on the back (aux_Back_attachment). The stowed placement is the weapon's
    // pose at the first frame of its own draw clip (weapon_swap_*: the frame the hand closes on the hilt), relative to
    // the socket, so the hand-off between socket and hand is seamless (initHumanStow).
    this.sockHip = J('hip_jntBnd'); this.sockBack = J('aux_Back_attachment');
    this.hstow = { R1: { s: 0, from: 0, to: 0, t: 1, dur: 1 }, L1: { s: 0, from: 0, to: 0, t: 1, dur: 1 }, GS0: { s: 1, from: 1, to: 1, t: 1, dur: 1 } };
    // grip: 180 deg about the blade axis for the twin swords (user 08:10: they were facing the wrong way in the hands)
    this.hgrip = { R1: new THREE.Matrix4().makeRotationY(Math.PI), L1: new THREE.Matrix4().makeRotationY(Math.PI), GS0: new THREE.Matrix4() };
    this._m = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()]; this._p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]; this._q = [new THREE.Quaternion(), new THREE.Quaternion()];
    this.state = {}; // key -> {target, value, speed}
    for (const k of Object.keys(this.items)) { this.state[k] = { v: 1, target: 1, speed: 4, glow: 0, glowT: 0 }; this.setDissolve(k, 1); this.items[k].visible = false; }
    // materialise (Ascension): the bone blades grow out of the grip to the tip (character.js addDissolve uRevY) while the
    // human weapons are still burning in the hands (boneShow: both sets visible for the overlap - never an empty hand)
    this.rev = {}; this.boneShow = false;
    for (const k of Object.keys(this.items)) { const m = this.items[k].isMesh ? this.items[k] : this.items[k].children.find((c) => c.isMesh);
      m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; this.rev[k] = { t: 1, dur: 1, len: Math.max(b.max.y, -1.5 * b.min.y) + 0.06, mesh: m }; }
    this.stance = null; this.tier = 0; this.tierResetT = -1; this.baseTier = 0;   // baseTier: the resting form (Berserk greatsword = 1)
  }
  mat(k) { const o = this.items[k]; return (o.isMesh ? o : o.children[0]).material; }
  setDissolve(k, v) {
    this.mat(k).userData.dissolve.value = v; this.items[k].visible = (!this.human || this.boneShow) && v < 0.999;
    const keep = STOWABLE.includes(k);   // human Commander / Falchion / Montante: always solid, in a hand or stowed
    for (const o of this.hitems[k]) { o.material.userData.dissolve.value = keep ? 0 : v; o.visible = this.human && (keep || v < 0.999); }
  }
  // ---- human weapon stowing ---------------------------------------------------------------------------------------
  // stowed placement = the hand's pose at frame 0 of the weapon's draw clip, relative to the socket (FK on the clip).
  initHumanStow(lib, meta) {
    const J = lib.joints, par = J.map((n) => { const p = meta.parents[meta.joints.indexOf(n)]; return p >= 0 ? J.indexOf(meta.joints[p]) : -1; });
    const fk = (pose) => { const W = []; const q = new THREE.Quaternion(), t = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
      for (let i = 0; i < J.length; i++) { q.fromArray(pose.q, i * 4); t.fromArray(pose.t, i * 3); const L = new THREE.Matrix4().compose(t, q, one); W.push(par[i] >= 0 ? W[par[i]].clone().multiply(L) : L); } return W; };
    const rel = (W, sock, hand) => W[J.indexOf(sock)].clone().invert().multiply(W[J.indexOf(hand)]);
    const P = new Pose(lib.nj);
    lib.clips['dual/swap'].sample(0, P); const Wd = fk(P);
    lib.clips['gs/swap'].sample(0, P); const Wg = fk(P);
    const R1 = rel(Wd, 'hip_jntBnd', 'aux_R_Weapon_attachment_jntBnd');
    // the clip grabs the hilt mid-draw (blade level, pointing back); sheathed, the sword hangs from the belt: grip at
    // the left hip just above the belt, blade angled down and back (a scabbard's hang). The hand-off glide absorbs the
    // ~10 cm / ~45 deg between this and the clip's first frame.
    { const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(); R1.decompose(pos, q, sc);
      const d = new THREE.Vector3(0, 1, 0).applyQuaternion(q), t = new THREE.Vector3(0.22, -0.72, -0.62).normalize();
      q.premultiply(new THREE.Quaternion().setFromUnitVectors(d, t)); pos.set(0.2, 0.07, 0.12); R1.compose(pos, q, sc); }
    // Falchion: the right-hand stow mirrored across the pelvis (x is the body's left-right axis in the hip frame) and
    // re-expressed in the left hand's (mirrored) weapon frame
    const S = new THREE.Matrix4().makeScale(-1, 1, 1), Z = new THREE.Matrix4().makeScale(1, 1, -1);
    const L1 = S.clone().multiply(R1).multiply(Z);
    const GS0 = rel(Wg, 'aux_Back_attachment', 'aux_R_Weapon_attachment_jntBnd');
    this.stowLocal = { R1: R1.multiply(this.hgrip.R1), L1: L1.multiply(this.hgrip.L1), GS0: GS0.multiply(this.hgrip.GS0) };
    this.stowSock = { R1: this.sockHip, L1: this.sockHip, GS0: this.sockBack };
    this.stowHand = { R1: this.handR, L1: this.handL, GS0: this.handR };
  }
  // move a human weapon between its hand (0) and its stow socket (1) over dur seconds (eased); dur 0 = instant
  humanStow(k, stowed, dur = 0) { const h = this.hstow[k]; const to = stowed ? 1 : 0; h.from = dur > 0 ? h.s : to; h.to = to; h.t = 0; h.dur = Math.max(1e-4, dur); if (dur <= 0) { h.s = to; h.t = 1; } }
  // stance change on the human: which weapons are in the hands (no dissolves); swap animation drives the timing
  humanStance(stance, dur = 0) {
    this.humanStow('R1', stance !== 'dual', dur); this.humanStow('L1', stance !== 'dual', dur); this.humanStow('GS0', stance !== 'gs', dur);
  }
  updateHumanStow(dt) {
    if (!this.human || !this.stowLocal) return;
    const [Mh, Ms, Mw, inv] = this._m, [p0, p1, sc] = this._p, [q0, q1] = this._q;
    for (const k of STOWABLE) {
      const h = this.hstow[k]; if (h.t < 1) { h.t = Math.min(1, h.t + dt / h.dur); const e = h.t * h.t * (3 - 2 * h.t); h.s = h.from + (h.to - h.from) * e; }
      const hand = this.stowHand[k]; hand.updateWorldMatrix(true, false);
      for (const o of this.hitems[k]) {
        if (h.s <= 1e-4) { o.matrixAutoUpdate = false; o.matrix.copy(this.hgrip[k]); o.matrixWorldNeedsUpdate = true; continue; }
        const sock = this.stowSock[k]; sock.updateWorldMatrix(true, false);
        Ms.multiplyMatrices(sock.matrixWorld, this.stowLocal[k]);
        if (h.s < 0.9999) {   // in transit: interpolate the world pose between the hand grip and the socket
          Mh.multiplyMatrices(hand.matrixWorld, this.hgrip[k]);
          Mh.decompose(p0, q0, sc); Ms.decompose(p1, q1, sc);
          p0.lerp(p1, h.s); q0.slerp(q1, h.s); Mw.compose(p0, q0, sc.set(1, 1, 1));
        } else Mw.copy(Ms);
        // the mesh stays parented to the hand: local = hand^-1 * world (hand scale is unit on this rig)
        inv.copy(hand.matrixWorld).invert(); o.matrixAutoUpdate = false; o.matrix.multiplyMatrices(inv, Mw); o.matrixWorldNeedsUpdate = true;
      }
    }
  }
  // the bone blades that are (or are becoming) the active ones: dissolve target 0
  activeBone() { return Object.keys(this.items).filter((k) => this.state[k] && this.state[k].target < 0.5); }
  // grow the active bone blades from the grip to the tip over dur seconds (any key list); shown even while human (overlap)
  materialise(dur = 0.8, keys = this.activeBone()) {
    if (this.human) this.boneShow = true;
    for (const k of keys) { const r = this.rev[k]; r.t = 0; r.dur = Math.max(0.05, dur); this.mat(k).userData.rev.value = -0.03; r.mesh.castShadow = false; this.setDissolve(k, this.state[k].v); }
  }
  updateRev(dt) {
    for (const k of Object.keys(this.rev)) { const r = this.rev[k]; if (r.t >= 1) continue;
      r.t = Math.min(1, r.t + dt / r.dur); const e = 1 - Math.pow(1 - r.t, 2.2);   // fast out of the grip, easing into the tip
      this.mat(k).userData.rev.value = r.t >= 1 ? 99 : -0.03 + (r.len + 0.03) * e;
      if (r.t >= 1) r.mesh.castShadow = true; }   // (shadow joins once whole: the depth pass has no reveal mask)
  }
  revealing() { return Object.values(this.rev).some((r) => r.t < 1); }
  setHuman(on) { this.human = !!on; if (!on) this.boneShow = false; for (const k of Object.keys(this.items)) this.setDissolve(k, this.state[k] ? this.state[k].v : 1); if (this.human) this.humanStance(this.stance || 'dual'); }
  fade(k, target, speed) { const s = this.state[k]; s.target = target; s.speed = speed; }
  // Berserk: the greatsword's resting form becomes the 2nd phase (morphs up); leaving Berserk reduces it back
  setBaseTier(t) {
    if (t === this.baseTier) return; this.baseTier = t;
    if (this.stance === 'dual') {   // Berserk dual form: the 1H swords become a greatsword in each hand (and back)
      if (t >= 1) { for (const k of ['R1', 'L1']) this.fade(k, 1, 7); for (const k of ['BR', 'BL']) { this.fade(k, 0, 6.5); this.state[k].glow = 4.5; this.state[k].glowT = 0.3; } }   // resting Berserk glow: veins only, the steel stays readable
      else { for (const k of ['BR', 'BL']) this.fade(k, 1, 7); for (const k of ['R1', 'L1']) { this.fade(k, 0, 6); this.state[k].glow = 2.5; this.state[k].glowT = 0; } }
      return;
    }
    if (this.stance !== 'gs') return;
    if (t >= 1 && this.tier < 1) { this.setTier(1); this.fade('GS1', 0, 6.5); this.state.GS1.glow = 4.5; }   // quick morph: fully formed at the transformation flash
    else if (t === 0 && this.tier > 0) this.collapseTiers(0.05);
  }
  setStance(stance, animated = true, _p = null, fast = false) {   // fast: the swap's tear / join instant
    this.stance = stance;
    if (stance === 'dual') this.tier = 0;
    const bz = this.baseTier >= 1; const dualOn = bz ? ['BR', 'BL'] : ['R1', 'L1'], dualOff = bz ? ['R1', 'L1'] : ['BR', 'BL'];
    const on = stance === 'dual' ? dualOn : ['GS0', 'GSL', 'GSR'];
    const off = stance === 'dual' ? ['GS0', 'GSL', 'GSR', 'GS1', 'GS2', ...dualOff] : ['R1', 'L1', 'BR', 'BL', 'GS1', 'GS2'];
    if (!animated) {
      for (const k of on) { this.state[k].v = this.state[k].target = 0; this.setDissolve(k, 0); }
      for (const k of off) { this.state[k].v = this.state[k].target = 1; this.setDissolve(k, 1); }
      this.tier = 0; if (stance === 'gs' && this.baseTier >= 1) this.setTier(this.baseTier);
      return;
    }
    if (fast) {   // a blink: the outgoing weapon flares and is gone, the incoming one is there, glowing hot, in ~0.1 s
      for (const k of off) { const st = this.state[k]; st.v = st.target = 1; this.setDissolve(k, 1); st.glow = 0; }   // gone on the frame of the join/tear (the flash covers it) - never seen mis-held
      for (const k of on) { this.fade(k, 0, 13); this.state[k].glow = 5; this.state[k].glowT = 0; }
      this.tier = 0; if (stance === 'gs' && this.baseTier >= 1) this.setTier(this.baseTier);
      return;
    }
    if (stance === 'gs') {
      // dual -> greatsword: blades flare and dissolve as the greatsword phases in around them
      for (const k of ['R1', 'L1', 'BR', 'BL']) { this.fade(k, 1, 4.5); this.state[k].glowT = 1.5; }
      this.fade('GSL', 0, 9); this.fade('GSR', 0, 9); this.fade('GS0', 0, 3.2); this.state.GS0.glow = 2.5; this.state.GS0.glowT = 0;
    } else {
      for (const k of ['GS0', 'GS1', 'GS2']) { this.fade(k, 1, 3.5); this.state[k].glow = 2; this.state[k].glowT = 0; }
      this.fade('GSL', 1, 6); this.fade('GSR', 1, 6);
      for (const k of dualOn) { this.fade(k, 0, 5); this.state[k].glow = 2; this.state[k].glowT = 0; }
      for (const k of dualOff) this.fade(k, 1, 6);
    }
    this.tier = 0;
    if (stance === 'gs' && this.baseTier >= 1) this.setTier(this.baseTier);   // Berserk: the greatsword forms directly in its 2nd phase
  }
  setTier(t) {
    this.tier = t;
    if (t >= 1) { this.fade('GS1', 0, 2.2); this.state.GS1.glow = 3; this.state.GS1.glowT = 0.4; }
    if (t >= 2) { this.fade('GS2', 0, 2.0); this.state.GS2.glow = 3.5; this.state.GS2.glowT = 0.5; }
    this.state.GS0.glow = 1.5 + t; this.state.GS0.glowT = 0.3 * t;
  }
  scheduleTierReset(delay) { if (this.tier > 0) this.tierResetT = delay; }
  // large blades vanish (fast dissolve) and the greatsword returns to its base state
  collapseTiers(delay = 0.05) {
    this.tierResetT = Math.max(0.0001, delay);
  }
  chargeGlow(t) { // pulse the authored glow maps while charging
    const p = 0.6 + Math.min(1, t / 1.6) * 1.4 + Math.sin(t * 14) * 0.25;
    for (const k of ['GS0', 'GS1', 'GS2', 'GSL', 'GSR']) this.state[k].glowT = p;
  }
  // point where the active blade tip meets the ground (for impact effects)
  tipGroundPoint(world) {
    const b = this.bladeSamples(9)[0]; let best = b.pts[b.pts.length - 1].clone(), bestY = 1e9;
    for (const p of b.pts) { const g = world.groundAt(p.x, p.z, p.y + 0.3).y; const dy = p.y - g; if (dy < bestY) { bestY = dy; best = p.clone(); best.y = g; } }
    return best;
  }
  update(dt) {
    this.updateHumanStow(dt); this.updateRev(dt);
    if (this.tierResetT > 0) { this.tierResetT -= dt; if (this.tierResetT <= 0) {
      const bt = this.stance === 'gs' ? this.baseTier : 0;
      if (bt < 1) this.fade('GS1', 1, 6); this.fade('GS2', 1, 6); this.state.GS1.glow = 3; this.state.GS2.glow = 3; this.state.GS1.glowT = bt >= 1 ? 0.5 : 0; this.state.GS2.glowT = 0;
      for (const k of ['GS0', 'GSL', 'GSR']) this.state[k].glowT = 0; this.tier = bt; } }
    for (const [k, s] of Object.entries(this.state)) {
      if (s.v !== s.target) { const d = s.target - s.v; const st = s.speed * dt; s.v = Math.abs(d) < st ? s.target : s.v + Math.sign(d) * st; this.setDissolve(k, s.v); }
      s.glow += (s.glowT - s.glow) * Math.min(1, dt * 3);
      this.mat(k).emissiveIntensity = Math.max(0, s.glow) * 2.2;
      for (const o of this.hitems[k]) if (o.material.emissiveMap) o.material.emissiveIntensity = 2.0 + Math.max(0, s.glow) * 0.6;   // Worldcutter: its authored glow, swelling with the charge
    }
  }
  // blade sample points (world) per active weapon: [hilt..tip]
  bladeSamples(n = 7, gsLen = null) {   // gsLen: the greatsword's length at a given tier (it keeps the tier it struck with)
    const out = [];
    const add = (hand, len0, len1, key) => {
      const pts = []; for (let i = 0; i < n; i++) pts.push(new THREE.Vector3(0, len0 + (len1 - len0) * i / (n - 1), 0).applyMatrix4(hand.matrixWorld));
      out.push({ key, pts, width: key === 'gs' ? 1 : 0.7 });
    };
    // human: Commander Sword / Falchion tips at 1.04 m, Montante 1.42 m, Worldcutter core 1.90 m / full 3.09 m
    if (this.stance === 'dual') { const L = this.human ? 1.04 : this.baseTier >= 1 ? 1.42 : 1.16; add(this.handR, 0.12, L, 'r'); add(this.handL, 0.12, L, 'l'); }
    else { const len = gsLen ?? this.gsLen(this.tier); add(this.handR, 0.15, len, 'gs'); }
    return out;
  }
  gsLen(tier) { const t = Math.min(2, tier | 0); return (this.human ? [1.42, 1.9, 3.09] : [1.42, 2.05, 2.7])[t]; }   // greatsword reach per World Splitter tier
  bladeSegments() { return this.bladeSamples(2).map((b) => [b.pts[0], b.pts[1]]); }
}
