// Blade coat (pad X / key R): the spell buff cast coats the blades in an elemental layer for BUFF_DURATION seconds.
//  bone form  -> ghostflame (18:27, was frost rime): cold fire licks up the steel (weapon material, character.js addDissolve: uBuff / uBuffFrost),
//                ghostflame: cold-fire tongues rise off the blade (gpuparticles kind 4.25: fine flickering points), ghost embers drift up (kind 21)
//  Berserk    -> flame: flipbook flames (kind 12, stamped red) lick up along the blades and trail the swings, the steel
//                glows red-hot along its edge, a few red-glinting ash wisps rise (kind 20.25)
// The element follows the live form (entering Berserk mid-coat turns the frost to flame). Soft accumulated particle
// fields only - no sprites, no sticks. Buffed hits deal a little extra elemental damage and burst in the element; blade
// contact with the ground (during a swing's hit window) leaves a small frost / burn mark exactly there (scorchfield).
import * as THREE from 'three';

export const BUFF = { uBuff: { value: 0 }, uBuffFrost: { value: 1 }, uBuffTime: { value: 0 } };
export const BUFF_DURATION = 24;
const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Vector3();
const rnd = (s) => (Math.random() - 0.5) * s;

export class BladeBuff {
  constructor(fx, weapons) {
    this.fx = fx; this.weapons = weapons; this.scorch = null;
    this.t = 0; this.k = 0; this.frost = 1; this.time = 0; this.prev = null; this.acc = {}; this.lastMark = {}; this.form = 0;
  }
  get active() { return this.t > 0; }
  get frac() { return Math.max(0, this.t / BUFF_DURATION); }   // HUD timer (1 -> 0)
  start(player) {
    this.t = BUFF_DURATION; this.form = 1;   // the coat crystallises / ignites over the first ~0.45 s
    this.frost = player.berserk ? 0 : 1;
    const gp = this.fx.gp; if (!gp) return;
    const fr = gp.forceRed; gp.forceRed = !this.frost;
    for (const b of this.weapons.bladeSamples(9)) {   // the element condenses onto each blade, hilt to tip
      for (let i = 1; i < b.pts.length; i++) {
        const p = b.pts[i];
        if (this.frost) {
          gp.flowBurst(p, 70, 0.7, 0.7, { radius: 0.05, size: 0.0024, kind: 21, per: 7, delay: i * 0.025 });
          for (let n = 0; n < 12; n++) gp.emit(_p.set(p.x + rnd(0.06), p.y + rnd(0.06), p.z + rnd(0.06)), _v.set(rnd(0.3), 0.3 + Math.random() * 0.5, rnd(0.3)), 0.5 + Math.random() * 0.5, 4.25, 0.016 + Math.random() * 0.01);   // ghostflame catching on the steel (18:27: fine rising points, was sinking vapour)
        }   // (flame: no ignition burst of loose flames - the coat itself fades in on the blade)
      }
    }
    gp.forceRed = fr;
  }
  stop() { this.t = 0; }
  // extra elemental damage on a buffed hit (returns the bonus) + an elemental burst at the hit point
  onHit(pos, dmg) {
    if (!this.active) return 0;
    const gp = this.fx.gp;
    if (gp) {
      const fr = gp.forceRed; gp.forceRed = !this.frost;
      if (this.frost > 0.5) {
        gp.flowBurst(pos, 200, 2.0, 0.7, { radius: 0.06, size: 0.0024, kind: 21, per: 10 });
        for (let n = 0; n < 32; n++) gp.emit(_p.set(pos.x + rnd(0.15), pos.y + rnd(0.15), pos.z + rnd(0.15)), _v.set(rnd(1.2), 0.4 + Math.random() * 0.8, rnd(1.2)), 0.5 + Math.random() * 0.6, 4.25, 0.022 + Math.random() * 0.016);
      } else {
        for (let n = 0; n < 24; n++) gp.emit(_p.set(pos.x + rnd(0.18), pos.y + rnd(0.18), pos.z + rnd(0.18)), _v.set(rnd(1.6), 0.5 + Math.random() * 1.4, rnd(1.6)), 0.3 + Math.random() * 0.35, 12, 0.0038 + Math.random() * 0.0018);
      }
      gp.forceRed = fr;
    }
    return 0.2 * dmg;
  }
  // a buffed blade biting into the ground leaves a small mark of its element exactly where it touched
  markGround(player, world) {
    if (!this.active || !this.scorch) return 0;
    let n = 0;
    for (const b of this.weapons.bladeSamples(7)) {
      let best = null, bd = 1e9, bgy = 0;
      for (let i = 2; i < b.pts.length; i++) { const p = b.pts[i]; const gy = world.groundAt(p.x, p.z, p.y + 0.3).y; const d = p.y - gy; if (d < bd) { bd = d; best = p; bgy = gy; } }
      if (!best || bd > 0.05) continue;
      const last = this.lastMark[b.key];
      if (last && this.time - last.t < 0.08 && last.p.distanceTo(best) < 0.3) continue;
      const dir = last && this.time - last.t < 0.3 ? _q.subVectors(best, last.p).setY(0) : player.facingVec(_q);
      if (dir.lengthSq() < 1e-6) player.facingVec(dir);
      this.scorch.addLine(best, bgy, dir, { speed: 40, halfWidth: 0.09, height: 0.3, frost: this.frost > 0.5, heat: 0.55, life: 0.22, length: 0.45 });
      this.lastMark[b.key] = { t: this.time, p: best.clone() }; n++; this.marks = (this.marks || 0) + 1;
    }
    return n;
  }
  update(dt, player) {
    this.time += dt; BUFF.uBuffTime.value = this.time;
    if (this.t > 0) this.t = Math.max(0, this.t - dt);
    const want = this.t > 0 ? Math.min(1, this.t / 2.0) : 0;   // fades over the last 2 s
    this.form = Math.max(0, this.form - dt / 0.45);
    this.k += (want * (1 - this.form * 0.85) - this.k) * Math.min(1, dt * (want > this.k ? 5 : 3));
    const fT = player.berserk ? 0 : 1; this.frost += (fT - this.frost) * Math.min(1, dt * 4);   // follows the live form
    BUFF.uBuff.value = this.k; BUFF.uBuffFrost.value = this.frost;
    // adapter: when the attached blade-fire system exists (fx.bladeFire.set(handIndex, element, intensity), branch bladefire)
    // the coat drives it instead of the particle emission below (which stays only as the fallback)
    const BF = this.fx.bladeFire;
    if (BF && typeof BF.set === 'function') {
      const el = this.frost > 0.5 ? 'frost' : 'flame', n = this.weapons.stance === 'dual' ? 2 : 1;
      if (this.k > 0.005 || this._bfOn) { for (let h = 0; h < 2; h++) BF.set(h, el, h < n ? this.k : 0); this._bfOn = this.k > 0.005; }   // never touches it while no coat is on
      this.prev = null; return;
    }
    const gp = this.fx.gp;
    if (!gp || this.k < 0.02 || dt <= 0) { this.prev = null; return; }
    // emission along each blade, sub-stepped between last frame's blade and this one, so a fast swing leaves a
    // continuous wake of flame / vapour instead of separate puffs
    const blades = this.weapons.bladeSamples(7);
    const fr = gp.forceRed;
    for (let bi = 0; bi < blades.length; bi++) {
      const b = blades[bi], pv = this.prev && this.prev[bi] && this.prev[bi].key === b.key ? this.prev[bi].pts : null;
      const tip = b.pts[b.pts.length - 1], tipV = pv ? tip.distanceTo(pv[pv.length - 1]) / dt : 0;
      const L = b.pts[0].distanceTo(tip), flame = 1 - this.frost;
      const mv = 1 + Math.min(2.5, tipV / 6);   // more while the blade moves (the wake must stay continuous)
      const n = { glint: this.frost * 50 * L * this.k * mv, vapour: this.frost * 120 * L * this.k * mv, flame: flame * 380 * L * this.k * (1 + Math.min(1.2, tipV / 8)), ash: flame * 6 * L * this.k };
      for (const kind in n) {
        const key = bi + kind; this.acc[key] = (this.acc[key] || 0) + n[kind] * dt;
        let c = Math.floor(this.acc[key]); this.acc[key] -= c;
        gp.forceRed = kind === 'flame' || kind === 'ash';
        while (c-- > 0) {
          const u = 0.08 + Math.random() * 0.92, s = Math.random();
          const f = u * (b.pts.length - 1), i = Math.min(b.pts.length - 2, Math.floor(f)), w = f - i;
          _p.lerpVectors(b.pts[i], b.pts[i + 1], w);
          if (pv) { _q.lerpVectors(pv[i], pv[i + 1], w); _p.lerp(_q, s); }
          if (kind === 'glint') gp.emit(_p.set(_p.x + rnd(0.03), _p.y + rnd(0.03), _p.z + rnd(0.03)), _v.set(rnd(0.25), -0.05 + rnd(0.2), rnd(0.25)), 0.7 + Math.random() * 0.9, 21, 0.002 + Math.random() * 0.002);
          else if (kind === 'vapour') gp.emit(_p.set(_p.x + rnd(0.04), _p.y + rnd(0.03), _p.z + rnd(0.04)), _v.set(rnd(0.12), 0.25 + Math.random() * 0.35, rnd(0.12)), 0.45 + Math.random() * 0.5, 4.25, 0.013 + Math.random() * 0.01);
          else if (kind === 'flame') gp.emit(_p.set(_p.x + rnd(0.012), _p.y + rnd(0.012), _p.z + rnd(0.012)), _v.set(rnd(0.12), 0.2 + Math.random() * 0.3, rnd(0.12)), 0.09 + Math.random() * 0.09, 12, 0.0024 + Math.random() * 0.0012);   // short-lived and dense: a coat of fire hugging the steel, only a short wake behind a swing
          else gp.emit(_p.set(_p.x + rnd(0.05), _p.y + 0.05, _p.z + rnd(0.05)), _v.set(rnd(0.3), 0.5 + Math.random() * 0.5, rnd(0.3)), 1.0 + Math.random() * 0.8, 20.25, 0.006 + Math.random() * 0.004);
        }
      }
    }
    gp.forceRed = fr;
    this.prev = blades.map((b) => ({ key: b.key, pts: b.pts.map((p) => p.clone()) }));
  }
}
