// Lunging Strike (twin blades, bone form: L2 + R2): the forward stab releases a lance of frost - the same cinematic
// beam renderer as the Arbiter's Divine Ire (white-hot core, writhing filaments, anamorphic source flare, volumetric
// in-scatter), in a glacial palette, with frost motes streaming down it and glittering off its length.
import * as THREE from 'three';
import { DivineBeam } from './bossfx.js';

const FIRE = 0.62, PEAK = 0.7, HOLD = 0.78, OUT = 0.9;   // move time (s): ignite just before the stab lands, hold through it
const REACH = 160, RADIUS = 0.42, DMG = 85;   // thick: both blades drive one lance; reach is effectively unlimited (stops only on a foe or solid geometry)

export class LungeBeam {
  constructor(scene, gp) {
    this.beam = new DivineBeam(scene, gp, 'ice'); this.gp = gp;
    this.from = new THREE.Vector3(); this.to = new THREE.Vector3(); this.dir = new THREE.Vector3(0, 0, 1);
    this.I = 0; this.t = 0; this.act = null; this._v = new THREE.Vector3(); this._q = new THREE.Vector3();
  }
  update(player, dt, time) {
    const a = player.action;
    const live = a && /\/leap$/.test(a.key) && !player.berserk && !player.human && a.t >= FIRE && a.t < OUT;   // human form: a plain lunge (physical thrust trail only)
    if (live && this.act !== a) {   // ignition: lock the aim to where the stab points
      this.act = a; this.hit = new Set(); this.dir.copy(player.facingVec()).setY(0).normalize(); this.aim = null;
      this.mark = null;
      player.fx.addShake(0.3); player.fx.post.flash = Math.max(player.fx.post.flash || 0, 0.04); player.input.rumble(0.5, 0.8, 260);
    }
    const want = live ? (a.t < PEAK ? THREE.MathUtils.smoothstep(a.t, FIRE, PEAK) : 1 - THREE.MathUtils.smoothstep(a.t, HOLD, OUT)) : 0;
    this.I += (want - this.I) * Math.min(1, dt * (want > this.I ? 30 : 24));
    if (this.I < 0.003) { this.I = 0; this.beam.set(this.from, this.from, 0.1, 0, time); if (!live) this.act = null; return; }
    // origin: just ahead of the blade tips (both blades thrust together), following the lunge; eased so it never jitters
    const tips = player.weapons.bladeSamples(2); const o = this._v.set(0, 0, 0);
    for (const b of tips) o.add(b.pts[1]); o.divideScalar(Math.max(1, tips.length)).addScaledVector(this.dir, 0.15);
    if (!this.aim) this.aim = o.clone(); else this.aim.lerp(o, Math.min(1, dt * 18));
    this.from.copy(this.aim);
    // reach: unlimited in open air; the lance stops where it actually meets solid geometry (wall, column, rising
    // stairs/ground) or the first foe in its path
    let L = REACH, struck = null, wall = false;
    { const p = this._w || (this._w = new THREE.Vector3()), W = player.world;
      for (let s = 0.4; s < REACH; s += 0.25) { p.copy(this.from).addScaledVector(this.dir, s);
        if (W.hitSolid(p) || W.groundAt(p.x, p.z, p.y + 0.05).y > p.y) { L = s; wall = true; break; } } }
    for (const d of player.world.dummies) {
      if (d.dead || (d.group && !d.group.visible)) continue;
      const q = this._q.copy(d.pos).sub(this.from); const along = q.x * this.dir.x + q.z * this.dir.z;
      if (along < 0 || along > L + 0.6) continue;
      const lat = Math.hypot(q.x - this.dir.x * along, q.z - this.dir.z * along), r = (d.radius || 0.5) + (d.extra || 0) * 0.5;
      if (lat < r + RADIUS && Math.abs(q.y + (d.extraH || 0.8) - 0.8) < 2.4) { L = Math.max(0.6, along - r * 0.6); struck = d; wall = false; }
    }
    this.to.copy(this.from).addScaledVector(this.dir, L);
    this.beam.hitK = struck ? 1 : 0; this.beam.flareK = 0.75;
    this.beam.set(this.from, this.to, RADIUS * (0.9 + 0.1 * Math.sin(time * 47)), this.I * 0.85, time);
    // marks only where the lance actually touches: a frost burst where it strikes solid geometry (once per cast;
    // nothing along the ground it passes over - it never touches it)
    if (wall && this.I > 0.5 && !this.mark && player.fx.cx && player.fx.cx.markBurst) {
      this.mark = true; const S = player.fx.cx.scorchField; if (S) S.addBurst(this.to.clone(), { radius: 0.7, frost: true, heat: 0.9, life: 0.45, speed: 25 }); }   // on the surface it struck (wall at blade height, or the rising ground)
    if (struck && this.I > 0.5 && this.act && !this.hit.has(struck)) {
      this.hit.add(struck); player.world.hitTarget(struck, DMG, this.to.clone(), 'beam', player);
      if (player.fx.cx && player.fx.cx.markBurst) player.fx.cx.markBurst(this.to, 0.7, { frost: true, heat: 0.9, life: 0.45 });
      struck.flash = 1.4; player.fx.hitstop = Math.max(player.fx.hitstop, 0.05); player.input.rumble(0.8, 1, 180);
    }
    // frost glitter shed off the lance, drifting and settling
    const gp = this.gp; if (!gp) return;
    for (let k = 0, n = Math.floor(dt * 90 * this.I * Math.min(4, Math.max(1, L / 15))); k < n; k++) {
      const p = this.from.clone().addScaledVector(this.dir, Math.random() * Math.min(L, 60)).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4));
      gp.emit(p, new THREE.Vector3((Math.random() - 0.5) * 0.9, (Math.random() - 0.3) * 0.7, (Math.random() - 0.5) * 0.9).addScaledVector(this.dir, 1.5), 0.7 + Math.random() * 0.8, 21, 0.003 + Math.random() * 0.003);
    }
  }
}
