// Weapon visuals: dual 1H blades <-> greatsword (with the 1H blades embedded), charge tiers for the
// World Splitter, dissolve/phase transitions, blade sample points for trails and hit tests.
import * as THREE from 'three';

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
    this.state = {}; // key -> {target, value, speed}
    for (const k of Object.keys(this.items)) { this.state[k] = { v: 1, target: 1, speed: 4, glow: 0, glowT: 0 }; this.setDissolve(k, 1); this.items[k].visible = false; }
    this.stance = null; this.tier = 0; this.tierResetT = -1; this.baseTier = 0;   // baseTier: the resting form (Berserk greatsword = 1)
  }
  mat(k) { const o = this.items[k]; return (o.isMesh ? o : o.children[0]).material; }
  setDissolve(k, v) { this.mat(k).userData.dissolve.value = v; this.items[k].visible = v < 0.999; }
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
    if (this.tierResetT > 0) { this.tierResetT -= dt; if (this.tierResetT <= 0) {
      const bt = this.stance === 'gs' ? this.baseTier : 0;
      if (bt < 1) this.fade('GS1', 1, 6); this.fade('GS2', 1, 6); this.state.GS1.glow = 3; this.state.GS2.glow = 3; this.state.GS1.glowT = bt >= 1 ? 0.5 : 0; this.state.GS2.glowT = 0;
      for (const k of ['GS0', 'GSL', 'GSR']) this.state[k].glowT = 0; this.tier = bt; } }
    for (const [k, s] of Object.entries(this.state)) {
      if (s.v !== s.target) { const d = s.target - s.v; const st = s.speed * dt; s.v = Math.abs(d) < st ? s.target : s.v + Math.sign(d) * st; this.setDissolve(k, s.v); }
      s.glow += (s.glowT - s.glow) * Math.min(1, dt * 3);
      this.mat(k).emissiveIntensity = Math.max(0, s.glow) * 2.2;
    }
  }
  // blade sample points (world) per active weapon: [hilt..tip]
  bladeSamples(n = 7, gsLen = null) {   // gsLen: the greatsword's length at a given tier (it keeps the tier it struck with)
    const out = [];
    const add = (hand, len0, len1, key) => {
      const pts = []; for (let i = 0; i < n; i++) pts.push(new THREE.Vector3(0, len0 + (len1 - len0) * i / (n - 1), 0).applyMatrix4(hand.matrixWorld));
      out.push({ key, pts, width: key === 'gs' ? 1 : 0.7 });
    };
    if (this.stance === 'dual') { const L = this.baseTier >= 1 ? 1.42 : 1.16; add(this.handR, 0.12, L, 'r'); add(this.handL, 0.12, L, 'l'); }
    else { const len = gsLen ?? (this.tier === 2 ? 2.7 : this.tier === 1 ? 2.05 : 1.42); add(this.handR, 0.15, len, 'gs'); }
    return out;
  }
  bladeSegments() { return this.bladeSamples(2).map((b) => [b.pts[0], b.pts[1]]); }
}
