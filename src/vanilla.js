// Human (vanilla) form attack effects. While player.human is true every attack keeps its animation, timing, hitboxes
// and damage, but has no element and no magic: plain pale steel / beige-dust slash trails (fx.js, uHuman), grey-beige
// stone dust and small stone chips on impact, physical ground damage (scorchfield.js form 3: dark recessed cracks,
// displaced slabs, dust grit - never glowing), and World Splitter as a physical fissure torn along the floor.
// Nothing here creates a shader program at play time: the dust is the GPU particle system's existing kind 4 (rock dust),
// the chips are a second instance of the boss's Debris rocks (the same program), the cracks are the scorch field.
import * as THREE from 'three';
import { Debris } from './bossfx.js';

export const VANILLA = { uHuman: { value: 0 } };   // shared by the swing-trail shader
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export class Vanilla {
  constructor(scene, fx) {
    this.fx = fx; this.fissures = [];
    this.debris = new Debris(scene, 180);
    this.debris.mesh.material.color.set(0x5a544c);   // pale limestone chips (uniform only: same program as the boss's rocks)
  }
  get gp() { return this.fx.gp; }
  get scorch() { return this.fx.cx && this.fx.cx.scorchField; }
  // rock dust (GPU particle kind 4: pale warm grey, heavy, hugs the floor)
  dust(p, v, life, size) { if (this.gp) this.gp.emit(p, v, life, 4, size); }
  // small stone chips thrown from a point in the air (they fall to groundY, bounce, settle, sink away)
  chips(p, n, dir, groundY, { speed = 2.5, up = 2, size = 0.035, life = 2.5 } = {}) {
    const D = this.debris;
    for (let k = 0; k < n; k++) {
      const q = D.parts[D.i++ % D.N];
      q.on = true; q.rest = false; q.t = 0; q.life = life * (0.7 + Math.random() * 0.6); q.gy = groundY;
      q.p.set(p.x + rnd(0.06), Math.max(groundY + 0.05, p.y + rnd(0.06)), p.z + rnd(0.06));
      q.v.set(rnd(1), 0, rnd(1)).normalize().multiplyScalar(speed * (0.2 + Math.random() * 0.6));
      if (dir) q.v.addScaledVector(dir, speed * (0.3 + Math.random() * 0.7));
      q.v.y += up * (0.3 + Math.random() * 0.8);
      q.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); q.w.set(rnd(14), rnd(14), rnd(14));
      q.s = size * (0.35 + Math.random() * Math.random() * 1.6); q.heat = 0; q.tone = Math.random();
    }
  }
  groundY(world, p, above = 0.5) { return world ? world.groundAt(p.x, p.z, p.y + above).y : 0; }

  // ---- a sword connecting with a target: a burst of grit and dust knocked along the swing, a little blood
  hit(pos, swingDir, power = 1, target = null) {
    const dir = swingDir.clone(); if (dir.lengthSq() < 1e-6) dir.set(0, -1, 0); dir.normalize();
    const n = Math.round(14 * power);
    for (let i = 0; i < n; i++) {
      const v = dir.clone().multiplyScalar(0.5 + Math.random() * 1.1).add(_v.set(rnd(0.5), rnd(0.35) + 0.15, rnd(0.5)));
      this.dust(pos.clone().add(_w.set(rnd(0.08), rnd(0.1), rnd(0.08))), v, 0.35 + Math.random() * 0.45, 0.015 + Math.random() * 0.02);
    }
    const W = this.fx.world || (target && target.world) || null;
    const gy = target && target.pos ? target.pos.y - 1.1 : pos.y - 1.2;
    this.chips(pos, Math.round(3 + 3 * power), dir, W ? this.groundY(W, pos, 0.2) : gy, { speed: 2.2, up: 1.5, size: 0.022 });
    if (this.fx.blood && target && !target.training) for (let i = 0; i < 3; i++) this.fx.blood.splat(target.pos.x + dir.x * (0.3 + i * 0.25) + rnd(0.15), target.pos.z + dir.z * (0.3 + i * 0.25) + rnd(0.15), 0.06 + Math.random() * 0.07, 0.05, dir.x, dir.z, 1.2);
  }

  // ---- a magical wave/projectile in the bone form becomes the swing's air pressure: a short gust of dust driven
  // off the blade along the swing (visual only - the swing's own hitbox carries the damage); a blade that passes low
  // over the floor scuffs it (a short physical scrape) and kicks floor dust forward
  gust(player, blade = 0, scale = 1) {
    const bl = player.weapons.bladeSamples(7); const b = bl[Math.min(blade, bl.length - 1)]; if (!b) return;
    const fwd = player.facingVec(new THREE.Vector3()).setY(0).normalize();
    const tip = b.pts[b.pts.length - 1], W = player.world;
    const n = Math.round(18 * scale);
    for (let i = 0; i < n; i++) {
      const u = 0.35 + Math.random() * 0.65, f = u * (b.pts.length - 1), i0 = Math.min(b.pts.length - 2, Math.floor(f));
      const p = b.pts[i0].clone().lerp(b.pts[i0 + 1], f - i0);
      this.dust(p, fwd.clone().multiplyScalar((0.8 + Math.random() * 1.4) * scale).add(_v.set(rnd(0.5), rnd(0.35) + 0.15, rnd(0.5))), 0.4 + Math.random() * 0.4, 0.012 + Math.random() * 0.014);
    }
    const gy = this.groundY(W, tip, 0.3);
    if (tip.y - gy < 0.9) {   // low swing: floor dust pushed out ahead
      for (let i = 0; i < Math.round(14 * scale); i++) {
        const p = new THREE.Vector3(tip.x + rnd(0.35), gy + 0.04 + Math.random() * 0.12, tip.z + rnd(0.35));
        this.dust(p, fwd.clone().multiplyScalar((0.8 + Math.random() * 1.2) * scale).add(_v.set(rnd(0.8), 0.1 + Math.random() * 0.3, rnd(0.8))), 0.6 + Math.random() * 0.5, 0.03 + Math.random() * 0.03);
      }
      if (tip.y - gy < 0.35 && this.scorch) this.scorch.addLine(new THREE.Vector3(tip.x, gy, tip.z).addScaledVector(fwd, -0.3), gy, fwd, { speed: 40, halfWidth: 0.08 + 0.05 * scale, height: 1.0, phys: true, heat: 0, life: 0.3, length: 0.8 + 0.6 * scale });
    }
  }

  // ---- dash: dust kicked off the floor at the feet along the path
  dashDust(player, dir, dt) {
    if (dt <= 0) return;
    const back = dir.clone().setY(0).normalize().negate(), gy = player.ground ? player.ground.y : player.pos.y;
    const n = Math.min(8, Math.round(dt * 150));
    for (let i = 0; i < n; i++) {
      const p = new THREE.Vector3(player.pos.x + rnd(0.3), gy + 0.03 + Math.random() * 0.1, player.pos.z + rnd(0.3)).addScaledVector(back, Math.random() * 0.6);
      this.dust(p, back.clone().multiplyScalar(0.3 + Math.random() * 0.8).add(_v.set(rnd(0.6), 0.15 + Math.random() * 0.4, rnd(0.6))), 0.6 + Math.random() * 0.6, 0.03 + Math.random() * 0.035);
    }
  }

  // ---- World Splitter's blade striking the ground: a cracked crater with broken slabs, a ring of rock dust driven
  // out along the floor, stone chunks thrown up. The force (damage / knockback in its radius) is the same as the bone
  // form's release; there is no light, flash, aberration or element.
  impact(center, power, player, tier = 0) {
    const P = power, W = player ? player.world : null;
    const gy = W ? this.groundY(W, center, 0.5) : center.y;
    const c = new THREE.Vector3(center.x, gy, center.z);
    if (this.scorch) this.scorch.addBurst(c, { radius: 0.8 + 0.6 * P, phys: true, heat: 0, life: 0.5 + 0.2 * P, speed: 18 });
    this.debris.burst(c, Math.round(12 + 10 * P), { speed: 2.5 + 1.5 * P, up: 3.5 + 1.5 * P, size: 0.05 + 0.035 * P, ring: 0.25, groundY: gy, heat: 0, life: 4 });
    this.debris.burst(c, Math.round(10 + 8 * P), { speed: 4 + 2 * P, up: 2 + P, size: 0.03, ring: 0.1, groundY: gy, heat: 0, life: 3 });
    // dust ring rolling out along the floor + a column thrown up at the strike
    const nR = Math.round(70 * P);
    for (let i = 0; i < nR; i++) {
      const a = Math.random() * 6.283, r = 0.2 + Math.random() * 0.5, sp = (1.0 + Math.random() * 1.6) * (0.7 + 0.4 * P);   // slow: a rolling cloud, not streaks
      this.dust(new THREE.Vector3(c.x + Math.cos(a) * r, gy + 0.04 + Math.random() * 0.15, c.z + Math.sin(a) * r), new THREE.Vector3(Math.cos(a) * sp, 0.05 + Math.random() * 0.3, Math.sin(a) * sp), 0.7 + Math.random() * 0.7, 0.03 + Math.random() * 0.035);
    }
    for (let i = 0; i < Math.round(22 * P); i++) this.dust(c.clone().add(_v.set(rnd(0.3), 0.05 + Math.random() * 0.2, rnd(0.3))), new THREE.Vector3(rnd(0.5), 0.6 + Math.random() * 0.9 * P, rnd(0.5)), 0.7 + Math.random() * 0.6, 0.03 + Math.random() * 0.04);
    const fx = this.fx;
    fx.addShake(0.4 * P); fx.hitstop = Math.max(fx.hitstop, 0.1); fx.post.slow = 0.35;   // weight: shake, hitstop, a beat of slow motion (no flash / light / aberration)
    if (player) {
      player.input.rumble(1, 1, 450);
      for (const d of player.world.dummies) { const dist = d.pos.distanceTo(center); const R = 7 * P; if (dist < R) { player.world.hitTarget(d, 120 * P * (1 - dist / R), d.pos, 'release'); const k = (1 - dist / R) * 14 * P; d.wobV.x += (d.pos.x - center.x) / (dist + 0.1) * k; d.wobV.y += (d.pos.z - center.z) / (dist + 0.1) * k; d.flash = 1.5; } }
    }
  }
  // ---- World Splitter: the ground splits open along the cut and the fissure runs out ahead of the blade (instead of
  // the bone form's flying energy rend). Reach by charge: 8 / 12 / 20 m; it stops at walls or a step. Anything it
  // passes under is hit with the same damage the bone form's wave deals.
  fissure(player, origin, dir, tier, power) {
    const W = player.world, fwd = dir.clone().setY(0).normalize();
    const gy = this.groundY(W, origin, 0.5);
    const o = new THREE.Vector3(origin.x, gy, origin.z);
    const hw = 0.3 + 0.15 * tier;
    const f = { player, o, fwd, gy, hw, tier, power, d: 0, speed: 20, range: [8, 12, 20][Math.min(2, tier)], hit: new Set(), lastChip: 0, done: false,
      side: new THREE.Vector3(-fwd.z, 0, fwd.x) };
    if (this.scorch) f.h = this.scorch.addLine(o, gy, fwd, { speed: f.speed, halfWidth: hw, height: 1.0, phys: true, heat: 0, life: 0.55 + 0.2 * tier });
    this.fissures.push(f);
    return f;
  }
  updateFissure(f, dt) {
    const W = f.player.world, p = _v;
    const d0 = f.d; f.d = Math.min(f.range, f.d + f.speed * dt);
    // stop where the floor steps or a wall stands in the way
    for (let s = d0; s <= f.d; s += 0.25) {
      p.copy(f.o).addScaledVector(f.fwd, s);
      const g = W.groundAt(p.x, p.z, f.gy + 0.6).y;
      if (Math.abs(g - f.gy) > 0.35 || W.hitSolid(p.set(p.x, f.gy + 0.4, p.z))) { f.d = Math.max(d0, s - 0.1); f.done = true; break; }
    }
    if (f.d >= f.range) f.done = true;
    if (this.scorch && f.h) this.scorch.front(f.h, f.d);
    const front = new THREE.Vector3().copy(f.o).addScaledVector(f.fwd, f.d);
    // the ground bursting open at the front: chunks of slab heaved up, dust spilling out to both sides
    const K = Math.max(0.3, 1 - f.d / (f.range * 1.15));   // the split weakens as it runs out
    while (f.lastChip < f.d) {
      f.lastChip += 0.45;
      const q = new THREE.Vector3().copy(f.o).addScaledVector(f.fwd, f.lastChip);
      this.debris.burst(q, Math.round((2 + 2 * f.tier) * K + Math.random() * 2), { speed: 1.2, up: 2.5 + 1.2 * f.tier, size: (0.05 + 0.03 * f.tier) * K, ring: f.hw * 0.6, groundY: f.gy, heat: 0, life: 3.5 });
      for (let i = 0; i < Math.round(9 * K); i++) {   // dust spilling out: clusters of fine grains (4.03), never single big wisps
        const s = rnd(1), sp = 0.3 + Math.random() * 0.8, c = q.clone().addScaledVector(f.side, s * f.hw).setY(f.gy + 0.04 + Math.random() * 0.1);
        const v = f.side.clone().multiplyScalar(Math.sign(s) * sp).addScaledVector(f.fwd, 0.2 + Math.random() * 0.4).add(_w.set(0, 0.1 + Math.random() * 0.35, 0)), life = 0.7 + Math.random() * 0.7;
        for (let g = 0; g < 12; g++) if (this.gp) this.gp.emit(c.clone().add(_w.set(rnd(0.1), rnd(0.05), rnd(0.1))), v.clone().add(_w.set(rnd(0.12), rnd(0.08), rnd(0.12))), life * (0.8 + Math.random() * 0.4), 4.03, (0.008 + Math.random() * 0.008) * (0.7 + 0.3 * K));
      }
    }
    for (const dm of W.dummies) {
      if (f.hit.has(dm)) continue;
      const rx = dm.pos.x - f.o.x, rz = dm.pos.z - f.o.z, al = rx * f.fwd.x + rz * f.fwd.z, lat = Math.abs(rx * f.side.x + rz * f.side.z);
      if (al > -0.3 && al < f.d + 0.3 && lat < 0.6 + f.hw + (dm.extra || 0)) {
        f.hit.add(dm); W.hitTarget(dm, (f.tier >= 2 ? 160 : 70) * f.power, dm.pos, 'wave'); dm.flash = 1.6; dm.wobV.x += f.fwd.x * 7 * f.power; dm.wobV.y += f.fwd.z * 7 * f.power;
        this.chips(dm.pos.clone().setY(f.gy + 0.2), 6, f.fwd, f.gy, { speed: 2, up: 3, size: 0.04 });
      }
    }
    if (f.done) {   // runs out: a last heave of rubble and dust
      this.debris.burst(front, 4 + 2 * f.tier, { speed: 1.5, up: 2.5, size: 0.045, ring: 0.2, groundY: f.gy, heat: 0, life: 3 });
      return false;
    }
    return true;
  }
  update(dt, world) {
    if (dt > 0) this.fissures = this.fissures.filter((f) => this.updateFissure(f, dt));
    this.debris.update(dt);
  }
}
