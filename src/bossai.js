// THE ARBITER OF DIVINITY - the fight.
// Phase I (the Arbiter): spear thrusts and sweeps, the Swooping Dash (takes wing and dives on you), Spear of Heaven (soars
// high, hurls the spear: holy lightning detonation), Divine Ire (a
// channelled beam that sweeps after you).
// At 55% health: Soul Release - the sanctum is corrupted, he ascends (wrath): faster, longer combos, blinks through
// lightning, double Divine Ire sweeps. (Holy Lightning storms and the Righteous Fire aura were removed at the user's request.)
// Poise: damage builds stagger; small flinches out of neutral, a full posture break knocks him down (bonus damage).
import * as THREE from 'three';
import { HOLY } from './boss.js';
import { HolyGround, HolyLightning, SpearTrail, DivineBeam, LightShafts, BladeFire, Debris, applyHolyGround } from './bossfx.js';
import { ARENA_C, ARENA_R } from './arena.js';

const BOSS_DMG = 0.5;   // global boss damage scale (halved by request: his hits now take ~8-10 to kill you)
const V = () => new THREE.Vector3();
const _a = V(), _b = V(), _c = V(), _d = V(), _e = V();
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
// closest distance between segment p0-p1 and segment q0-q1
function segSeg(p0, p1, q0, q1) {
  const d1 = _a.subVectors(p1, p0), d2 = _b.subVectors(q1, q0), r = _c.subVectors(p0, q0);
  const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r); let s, t;
  if (a < 1e-9 && e < 1e-9) return p0.distanceTo(q0);
  if (a < 1e-9) { s = 0; t = THREE.MathUtils.clamp(f / e, 0, 1); }
  else { const c = d1.dot(r); if (e < 1e-9) { t = 0; s = THREE.MathUtils.clamp(-c / a, 0, 1); } else { const b = d1.dot(d2), den = a * e - b * b; s = den > 1e-9 ? THREE.MathUtils.clamp((b * f - c * e) / den, 0, 1) : 0; t = (b * s + f) / e; if (t < 0) { t = 0; s = THREE.MathUtils.clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = THREE.MathUtils.clamp((b - c) / a, 0, 1); } } }
  return _d.copy(p0).addScaledVector(d1, s).distanceTo(_e.copy(q0).addScaledVector(d2, t));
}

// attack table. hits: [t0, t1, dmg, opts]; moves: [t0, t1, metres toward the target]; track: windows where he turns to you
const P1 = 1, P2 = 2;
const ATTACKS = {
  thrust:   { clip: 'attack_01', ph: [P1], range: [0, 3.9], cd: 2.6, w: 3, track: [[0, 0.24], [0.5, 0.82]], moves: [[0.1, 0.33, 2.4], [0.64, 0.9, 1.8]],
              hits: [[0.25, 0.38, 140], [0.84, 0.98, 160]], recover: 0.75, sfx: 'spear' },
  sweep:    { clip: 'attack_02', ph: [P1], range: [0, 3.6], cd: 3.2, w: 2.5, track: [[0, 0.3], [0.62, 0.82]], moves: [[0.25, 0.5, 1.2]],
              hits: [[0.34, 0.56, 170, { low: true }], [0.85, 1.0, 150]], recover: 0.85, sfx: 'spear' },
  swoop:    { clip: 'swooping_dash_01', ph: [P1, P2], range: [5.5, 40], cd: 10, w: 3, track: [[0, 2.45]], swoop: true,
              hits: [[2.6, 2.84, 260, { body: 1.7, heavy: true }], [3.92, 4.06, 220, { slam: 3.0, heavy: true }]], recover: 1.1 },
  heaven:   { clip: 'spear_throw_01', ph: [P1, P2], range: [6, 40], cd: 16, w: 2, track: [[0, 3.7]], ev: { 3.84: 'release' }, air: [1.1, 4.9], recover: 0.9 },
  ire:      { ire: true, ph: [P1, P2], range: [4, 40], cd: 22, w: 1.6 },
  // ascended
  aThrust:  { clip: 'ascended_attack_01', ph: [P2], range: [0, 4.2], cd: 2.2, w: 3, track: [[0, 0.65]], moves: [[0.45, 0.78, 2.2], [1.45, 1.62, 1.0]], auto: true, dmg: 175, recover: 0.55, sfx: 'spear' },
  // the grand combo is the user's mock-up video beat for beat (ct = clip time): crackling wind-up, burning blade, a great
  // crescent sweep (2.2), quick cuts, take-off (4.22), the dive slam that plants the spear and leaves a scorched crater
  // (5.03), two low laps of the rim, the spear retrieved (9.3), more cuts, the spear hurled into the floor (11.9)
  grand:    { clip: 'extended_spear_combo_01', grand: true, slamAt: 5.03, ph: [P1], range: [0, 4.5], cd: 24, w: 0.9, track: [[0, 1.2], [2.0, 2.3], [4.6, 5.0], [8.8, 9.3], [11.5, 11.8]], moves: [[1.1, 1.4, 1.5], [4.8, 5.05, 1.8], [9.1, 9.35, 1.6], [11.6, 11.9, 1.6]], auto: true, dmg: 135, recover: 1.0, sfx: 'spear' },
  aSweep:   { clip: 'ascended_attack_02', ph: [P2], range: [0, 4.2], cd: 2.8, w: 2.5, track: [[0, 0.7], [1.0, 1.25], [2.3, 2.7]], moves: [[0.6, 0.88, 1.6], [1.15, 1.4, 1.2], [2.6, 2.88, 1.6]], auto: true, dmg: 185, recover: 0.6, sfx: 'spear' },
  aCombo:   { clip: 'ascended_spear_combo_01', ph: [P2], range: [0, 5], cd: 9, w: 2.2, track: [[0, 1.1], [2.0, 2.3], [3.1, 3.45], [4.8, 5.2]], moves: [[1.05, 1.35, 1.8], [2.2, 2.45, 1.4], [3.3, 3.55, 1.6], [5.0, 5.3, 1.8]], auto: true, dmg: 150, recover: 1.0, sfx: 'spear' },
  aHeaven:  { clip: 'ascended_spear_throw_01', ph: [P2], range: [6, 40], cd: 13, w: 1.8, track: [[0, 99]], ev: { auto: 'release' }, recover: 0.7 },
  blink:    { clip: 'storm_blink_start_01', ph: [P2], range: [7, 40], cd: 8, w: 1.5, blink: true, recover: 0.2 },
};

export class Arbiter {
  constructor({ model, scene, camera, world, fx, combat, player, arena, rig, hud }) {
    Object.assign(this, { model, scene, camera, world, fx, combat, player, arena, rig, hud });
    this.gp = fx.gp;
    this.displayName = 'Arbiter of Divinity';
    this.maxHp = 3400; this.hp = this.maxHp; this.hpChip = this.maxHp; this.staggerMax = 520; this.stagger = 0;
    this.pos = ARENA_C.clone().add(new THREE.Vector3(0, 0, -6)); this.yaw = 0; this.hover = 0;
    scene.add(model.root); model.root.visible = false;
    this.ground = new HolyGround(); applyHolyGround(arena.floorMat);
    this.bolts = new HolyLightning(scene, camera); this.trail = new SpearTrail(scene); this.blade = new BladeFire(scene); this.debris = new Debris(scene); this.later = []; this.beam = new DivineBeam(scene, fx.gp); this.ground.shafts = new LightShafts(scene); this.ground.gp = fx.gp; this.ground.groundY = ARENA_C.y;
    this.light = new THREE.PointLight(0xffd7a0, 0, 12, 2); scene.add(this.light);
    // the lock-on / hit target the player's attacks look for
    const self = this;
    this.target = { isBoss: true, pos: V(), radius: 0.85, extra: 0.45, extraH: 1.1, wobV: new THREE.Vector2(), corrupt: 0, hitCooldown: 0, group: model.root,
      get flash() { return 0; }, set flash(v) {}, onHit: (dmg, p, kind) => self.onHit(dmg, p, kind), get dead() { return self.state === 'dead' || self.state === 'gone' || !self.engaged; } };
    this.cd = {}; this.recentHits = 0; this.fireOn = false; this.fireT = 0; this.t = 0; this.phase = P1;
    this.reset();
  }
  reset() {
    this.hp = this.maxHp; this.hpChip = this.maxHp; this.stagger = 0; this.phase = P1; this.cd = {}; this.fireOn = false; this.fireT = 0; this.wrath = 0; this.gone = false;
    this.pos.copy(ARENA_C).add(new THREE.Vector3(0, 0, -7)); this.yaw = 0; this.hover = 0;
    this.state = 'dormant'; this.engaged = false; this.act = null; this.stateT = 0; this.storm = []; this.proj = []; this.ireS = null;
    this.ground.clear(); if (this.debris) this.debris.clear(); this.later = []; this.rims = []; this.arena.U.uCorrupt.value = 0; HOLY.uWrath.value = 0; HOLY.uBurn.value = 0; HOLY.uDissolve.value = 0;
    this.model.root.visible = this.arena.active;
    // dormant: standing at the end of the sanctum, barely breathing, waiting (the emergence cine lies on the floor
    // for most of its length, so it is not used)
    this.model.play('idle_01', { fade: 0, t: 0, rate: 0.45, loop: true });
    this.beam.set(this.pos, this.pos, 0.1, 0, 0); this.model.resetPhysics();
    const i = this.world.dummies.indexOf(this.target); if (i >= 0) this.world.dummies.splice(i, 1);
  }
  get ppos() { return this.player.pos; }
  dist() { return Math.hypot(this.ppos.x - this.pos.x, this.ppos.z - this.pos.z); }
  faceTo(p) { return Math.atan2(p.x - this.pos.x, p.z - this.pos.z); }
  turn(target, rate, dt) { const d = angDiff(this.yaw, target); this.yaw += THREE.MathUtils.clamp(d, -rate * dt, rate * dt); return Math.abs(d); }
  fwd(out = V()) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  // ------------------------------------------------------------------ damage taken
  onHit(dmg, p, kind) {
    if (!this.engaged || this.state === 'dead' || this.state === 'phase' || this.state === 'intro') return;
    const knocked = this.state === 'down';
    const d = dmg * (knocked ? 1.6 : 1) * (this.act && this.act.def.air && this.act.t > this.act.def.air[0] && this.act.t < this.act.def.air[1] ? 0.4 : 1);
    this.hp = Math.max(0, this.hp - d); this.recentHits += 1; this.lastHitT = this.t;
    if (!knocked) this.stagger += d * (kind === 'melee' ? 1.0 : 0.6);
    // holy blood: gold light bleeding out of the wound
    const hp = (p || this.target.pos).clone();
    for (let i = 0; i < 10; i++) this.gp.emit(hp, new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2.5, (Math.random() - 0.5) * 3), 0.4 + Math.random() * 0.4, 18, 0.006);
    this.gp.flowBurst(hp, 160, 2.2, 0.5, { radius: 0.05, size: 0.0016, kind: 19, per: 10 });
    if (this.hp <= 0) { this.die(); return; }
    if (this.phase === P1 && this.hp < this.maxHp * 0.55 && this.state !== 'phase') { this.startPhase(); return; }
    if (this.stagger >= this.staggerMax && !knocked) { this.knockdown(); return; }
    // flinch only out of neutral (no hyper-armour then): small stagger every ~180 damage
    if ((this.state === 'neutral' || (this.act && this.act.recovering)) && this.stagger > (this.flinchAt || 180)) {
      this.flinchAt = this.stagger + 200;
      const sd = Math.sign(Math.sin(angDiff(this.yaw, this.faceTo(this.ppos))));
      this.doAct({ clip: ['flinch_fwd_01', 'flinch_left_01', 'flinch_right_01', 'hit_reaction'][sd > 0.3 ? 1 : sd < -0.3 ? 2 : (Math.random() < 0.5 ? 0 : 3)], recover: 0.15, flinch: true }, 'flinch');
    }
  }
  knockdown() {
    this.stagger = 0; this.flinchAt = 180; this.state = 'down';
    this.doAct({ clip: this.phase === P2 && this.model.clips.ascended_knockdown_bwd_01 ? 'ascended_knockdown_bwd_01' : 'knockdown_bwd_01', recover: 0.3, down: true }, 'down');
    this.fx.addShake(0.5); this.fx.hitstop = Math.max(this.fx.hitstop, 0.12); this.fx.post.flash = Math.max(this.fx.post.flash || 0, 0.08);
    this.combat.hud && this.combat.hud.toast && 0;
  }
  // ------------------------------------------------------------------ main update
  // the Arbiter's effects are holy gold/white in either player form: everything he emits (particles, pooled flash
  // lights) is stamped with the authored (non-ghost) element, so the bone form's cyan re-theme never reaches them
  update(dt) {
    const gp = this.gp, fr = gp.forceRed; gp.forceRed = true;
    try { this.update0(dt); } finally { gp.forceRed = fr; }
  }
  update0(dt) {
    this.t += dt; HOLY.uTime.value = this.t; this.stateT += dt;
    this.ground.update(dt); this.bolts.update(dt); this.debris.update(dt); this.updateRims(dt);
    if (this.later.length) { const due = this.later.filter((e) => this.t >= e.at); if (due.length) { this.later = this.later.filter((e) => this.t < e.at); for (const e of due) e.fn(); } }
    if (!this.arena.active) { this.model.root.visible = false; return; }
    this.model.root.visible = !this.gone && !(this.state === 'dormant' || (this.state === 'intro' && this.introT < 1.2));
    if (this.state === 'dormant') {
      this.place(); this.model.update(dt); this.place();
      // he is not here yet: a faint column of light hangs where he will land
      if (Math.random() < dt * 10) this.gp.emit(this.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.2 + Math.random() * 6, (Math.random() - 0.5) * 1.6)), new THREE.Vector3(0, -0.4, 0), 2 + Math.random() * 2, 17, 0.004);
      if (this.dist() < 17 && !this.combat.dead) this.intro();
      return;
    }
    if (this.state === 'intro') this.introFx(dt);
    this.stagger = Math.max(0, this.stagger - dt * (this.state === 'down' ? 0 : 22));
    if (this.hpChip > this.hp) { this.chipT = (this.chipT || 0) + dt; if (this.chipT > 0.8) this.hpChip = Math.max(this.hp, this.hpChip - dt * this.maxHp * 0.3); } else { this.hpChip = this.hp; this.chipT = 0; }
    for (const k in this.cd) this.cd[k] -= dt;
    this.recentHits = Math.max(0, this.recentHits - dt * 0.6);
    if (this.state === 'dead') { this.updateDeath(dt); this.place(); this.model.update(dt); this.place(); this.updateTrail(dt); return; }
    if (this.combat.dead) { if (this.state !== 'idleWin') { this.state = 'idleWin'; this.act = null; this.model.play(this.idleClip(), { fade: 0.4 }); } this.place(); this.model.update(dt); this.place(); this.ambient(dt); this.updateTrail(dt); return; }
    if (this.act) this.updateAct(dt); else this.think(dt);
    this.place(); this.model.update(dt * (this.act && this.act.rate || 1)); this.place();
    this.updateProjectiles(dt); this.updateIre(dt);
    this.updateTrail(dt); this.ambient(dt);
  }
  idleClip() { return this.phase === P2 && this.model.clips.ascended_idle_01 ? 'ascended_idle_01' : 'idle_01'; }
  place() {
    // keep inside the sanctum
    const dx = this.pos.x - ARENA_C.x, dz = this.pos.z - ARENA_C.z, r = Math.hypot(dx, dz), R = ARENA_R - 1.6;
    if (r > R) { this.pos.x = ARENA_C.x + dx / r * R; this.pos.z = ARENA_C.z + dz / r * R; }
    this.model.root.position.set(this.pos.x, this.pos.y + this.hover, this.pos.z); this.model.root.rotation.y = this.yaw;
    this.model.physOn = this.model.root.visible; this.model.groundY = this.pos.y;   // always simulating while he is present (rotation-only + clamped: it cannot stretch)
    if (this.rig) this.rig.bigFoe = { active: this.engaged && !this.gone && this.arena.active, pos: this.pos };
    this.model.root.updateMatrixWorld(true);
    // hit target follows the body (the hips, which leave the ground when he flies)
    this.model.bonePos('spine_2_jntBnd', this.target.pos); this.target.pos.y -= 0.35;
    // his glow light sits in FRONT of him and above (was inside the chest: inner faces at ~0 distance gave crunchy
    // artifacts), so it falls down across his front
    this.light.position.copy(this.target.pos); this.light.position.x += Math.sin(this.yaw) * 1.2; this.light.position.z += Math.cos(this.yaw) * 1.2; this.light.position.y += 1.5;
    this.light.intensity = 2.5 + 4 * this.wrath;
  }
  // ------------------------------------------------------------------ intro
  intro() {
    this.state = 'intro'; this.engaged = true; this.combat.boss = this;
    if (!this.world.dummies.includes(this.target)) this.world.dummies.push(this.target);
    this.yaw = this.faceTo(this.ppos);
    // the descent: the light gathers, he falls out of it and lands in a holy blast (timeline in introFx)
    this.introT = 0; this.introEv = new Set(); this.hover = 9;
    this.doAct({ clip: 'ascended_idle_01', t0: 0, end: 5.0, rate: 1, intro: true, recover: 0.2, track: [[0, 5.2]] }, 'intro');
    HOLY.uDissolve.value = 1;
  }
  introFx(dt) {
    const t = (this.introT += dt), ev = this.introEv, c = this.pos, once = (k) => (ev.has(k) ? false : (ev.add(k), true));
    const top = c.clone().setY(c.y + 26);
    // 0 - 1.2: the column of light intensifies; motes and filaments surge down onto the sigil
    if (t < 2.05) {
      const k = Math.min(1, t / 1.2);
      for (let i = 0, n = Math.floor(dt * (60 + 260 * k)); i < n; i++) {
        const a = Math.random() * 6.28, r = Math.random() * (1.8 - k * 0.9);
        this.gp.emit(c.clone().add(new THREE.Vector3(Math.cos(a) * r, 2 + Math.random() * 12, Math.sin(a) * r)), new THREE.Vector3(0, -(6 + Math.random() * 10) * (0.4 + k), 0), 0.4 + Math.random() * 0.5, Math.random() < 0.6 ? 19 : 17, 0.004 + Math.random() * 0.004);
      }
      this.beam.set(top, c, 0.25 + k * 0.5, 0.35 + k * 0.9, 0);   // Divine column (the Ire beam, pointed straight down)
    }
    if (t > 0.35 && once('b1')) { this.bolts.strike(top, c.clone().add(new THREE.Vector3(1.2, 0, 0.4)), { life: 0.35, width: 0.07, forks: 4 }); this.fx.flashLight(c.clone().setY(3), 0xffe6c0, 10, 12, 0.25); }
    if (t > 0.8 && once('b2')) { this.bolts.strike(top, c.clone().add(new THREE.Vector3(-0.9, 0, -0.6)), { life: 0.35, width: 0.08, forks: 5 }); this.fx.flashLight(c.clone().setY(3), 0xffe6c0, 14, 12, 0.25); }
    // 1.2 - 2.05: he falls out of the light, materialising as he comes
    if (t >= 1.2 && t < 2.05) { const u = (t - 1.2) / 0.85; this.hover = 9 * (1 - u * u); HOLY.uDissolve.value = Math.max(0, 1 - u * 1.25); }
    // 2.05: impact - a holy blast surging out from where he lands
    if (t >= 2.05 && once('land')) {
      this.hover = 0; HOLY.uDissolve.value = 0; this.beam.set(c, c, 0.1, 0, 0);
      this.model.play('spellcast_01', { fade: 0.18, t: 0.35 });
      this.ground.scar(c, 5.5, 16, 1.4);
      this.bolts.strike(top, c.clone(), { life: 0.5, width: 0.14, forks: 9 });
      for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28 + Math.random() * 0.4, r = 3 + Math.random() * 3; this.bolts.strike(c.clone().setY(c.y + 0.3), c.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.1, Math.sin(a) * r)), { life: 0.4, width: 0.05, forks: 3 }); }
      this.gp.flowBurst(c.clone().setY(c.y + 0.25), 2200, 9, 0.9, { ring: true, radius: 0.6, size: 0.0024, kind: 19, per: 44 });
      for (let i = 0; i < 160; i++) { const a = Math.random() * 6.28, v = 3 + Math.random() * 7; this.gp.emit(c.clone().setY(c.y + 0.15), new THREE.Vector3(Math.cos(a) * v, 0.4 + Math.random() * 1.2, Math.sin(a) * v), 0.6 + Math.random() * 0.8, 17, 0.004 + Math.random() * 0.004); }
      this.fx.flashLight(c.clone().setY(c.y + 1.6), 0xfff0d0, 22, 18, 0.5);
      this.fx.post.burst = { p: c.clone().setY(c.y + 1.4), I: 0.55 };   // lens flare flash
      this.fx.addShake(0.42);
    }
    if (t > 2.45 && once('ring2')) { this.gp.flowBurst(c.clone().setY(c.y + 0.2), 900, 5, 0.7, { ring: true, radius: 0.4, size: 0.002, kind: 19, per: 30 }); }
  }
  // ------------------------------------------------------------------ decision making
  think(dt) {
    const dist = this.dist(); const want = this.faceTo(this.ppos);
    if (this.state !== 'neutral') { this.state = 'neutral'; this.stateT = 0; this.model.play(this.idleClip(), { fade: 0.3 }); this.moveMode = 'idle'; }
    const off = this.turn(want, this.phase === P2 ? 3.6 : 3.0, dt);
    // pick an attack after a short beat (punish window after recovery) - only once he is actually facing you
    const minWait = this.phase === P2 ? 0.25 : 0.55;
    if (this.stateT > minWait && off < 0.45) {
      const pick = this.choose(dist);
      if (pick) { this.start(pick); return; }
    }
    // otherwise advance: walk in at mid range, run when far
    let speed = 0, clip = this.idleClip();
    if (dist > 3.4) { speed = dist > 9 ? 5.2 : 2.1; clip = dist > 9 ? 'run_01' : 'walk_01'; }
    else if (off > 0.5) { speed = 0.35; clip = 'walk_01'; }   // big turn in place: he steps around instead of spinning on planted feet
    if (this.moveMode !== clip) { this.moveMode = clip; this.model.play(clip, { fade: 0.35 }); }
    if (speed > 0) { this.fwd(_a); this.pos.addScaledVector(_a, speed * dt * (this.phase === P2 ? 1.15 : 1)); }
  }
  choose(dist) {
    const opts = [];
    for (const [k, a] of Object.entries(ATTACKS)) {
      if (!a.ph.includes(this.phase)) continue;
      if (a.clip && !this.model.clips[a.clip]) continue;
      if ((this.cd[k] || 0) > 0) continue;
      if (dist < a.range[0] || dist > a.range[1]) continue;
      if (a.cond && !a.cond(this)) continue;
      let w = a.w;
      if (this.recentHits > 2.5 && (k === 'blink' || k === 'swoop')) w *= 2;   // being pressured: break away
      opts.push([k, w]);
    }
    if (!opts.length) return null;
    let s = opts.reduce((x, o) => x + o[1], 0) * Math.random();
    for (const [k, w] of opts) { s -= w; if (s <= 0) return k; }
    return opts[0][0];
  }
  force(key) { if (!this.engaged) this.intro(); this.hover = 0; HOLY.uDissolve.value = 0; this.introT = 99; this.act = null; this.ireS = null; this.state = 'neutral'; this.start(key); }
  start(key) {
    const a = ATTACKS[key]; this.cd[key] = a.cd * (this.phase === P2 ? 0.75 : 1);
    if (a.ire) { this.startIre(); return; }
    if (a.blink) { this.startBlink(); return; }
    this.doAct(a, key);
  }
  doAct(def, key) {
    const clip = this.model.clips[def.clip];
    this.act = { def, key, t: def.t0 || 0, end: def.end || (clip ? clip.dur : 1), hit: new Set(), ev: new Set(), rate: def.rate || (this.phase === P2 && !def.intro && !def.down ? 1.12 : 1), recovering: false };
    if (key !== 'flinch' && key !== 'down' && key !== 'intro' && key !== 'phase' && key !== 'death') this.state = 'attack';
    this.model.play(def.clip, { fade: def.intro ? 0.4 : 0.18, t: def.t0 || 0 });
    if (def.swoop) { this.act.swoopFrom = this.pos.clone(); this.act.swoopTo = null; }
  }
  updateAct(dt) {
    const A = this.act, d = A.def; const rate = A.rate; const t0 = A.t; A.t += dt * rate; const t = A.t;
    // tracking (he turns to follow you only during windups - committed swings don't)
    // wind-ups track you right up to the first strike (so circling his back does not leave him swinging at air), the
    // authored track windows still apply later in combos, and recovery turns slowly to find you again
    let tracked = false;
    const firstHit = d.firstHit ?? (d.firstHit = (Array.isArray(d.moves) && d.moves.length ? d.moves[0][0] : (A.def.hits && A.def.hits[0] ? A.def.hits[0][0] : 0)));
    if (!d.intro && !d.swoop && firstHit > 0.12 && t < firstHit - 0.08) { this.turn(this.faceTo(this.ppos), this.phase === P2 ? 4.8 : 3.8, dt); tracked = true; }
    if (!tracked && d.track) for (const [a, b] of d.track) if (t >= a && t <= b) { this.turn(this.faceTo(this.ppos), this.phase === P2 ? 4.5 : 3.4, dt); tracked = true; break; }
    if (!tracked && A.recovering) this.turn(this.faceTo(this.ppos), 1.2, dt);
    // lunges toward the target (closing distance), never past it
    if (Array.isArray(d.moves)) for (const [a, b, m] of d.moves) {
      if (t > a && t0 < b) { const span = Math.min(t, b) - Math.max(t0, a); const room = Math.max(0, this.dist() - 1.25); this.fwd(_a); this.pos.addScaledVector(_a, Math.min(room, m * span / (b - a))); }
    }
    // swooping dash: up on the wings, then a dive along a line through where you were
    if (d.swoop) this.swoopMove(t0, t, dt);
    // strike windows
    const hits = d.hits ? d.hits : d.auto ? (d._hits || (d._hits = (this.model.meta.clips[d.clip].hits || []).filter((h) => h[2] > 18).map((h) => [h[0], h[1] + 0.03, d.dmg,
      Object.assign({ spd: h[2] }, d.slamAt !== undefined && Math.abs(h[0] - d.slamAt) < 0.06 ? { slam: 3.6, heavy: true, crater: 6.2 } : {})]))) : [];
    if (d.grand) this.grandFx(t0, t, dt);
    hits.forEach((h, i) => {
      if (t >= h[0] && t <= h[1] && !A.hit.has(i)) { if (this.strike(h[2], h[3] || {})) A.hit.add(i); }
      if (t >= h[0] && t0 < h[0]) this.strikeFx(h[3] || {}, d);
    });
    // timed events
    if (d.ev) for (const [k, ev] of Object.entries(d.ev)) {
      const at = k === 'auto' ? ((this.model.meta.clips[d.clip].hits || []).reduce((m, h) => (h[2] > m[0] ? [h[2], h[3]] : m), [0, 1])[1]) : +k;
      if (t >= at && !A.ev.has(k)) { A.ev.add(k); this.event(ev); }
    }
    if (d.down && t > 0.6 && t < A.end - 0.8) this.downFx = true; else this.downFx = false;
    if (t >= A.end) {
      if (d.intro) { this.act = null; this.state = 'neutral'; this.stateT = -0.6; this.model.play(this.idleClip(), { fade: 0.4 }); return; }
      if (d.phaseAct) { this.act = null; this.finishPhase(); return; }
      if (!A.recovering) { A.recovering = true; A.recT = 0; this.model.play(this.idleClip(), { fade: 0.35 }); }
      A.recT += dt;
      if (A.recT >= (d.recover || 0.5) * (this.phase === P2 ? 0.7 : 1)) { this.act = null; this.state = 'neutral'; this.stateT = 0; if (d.down) this.stagger = 0; }
    }
  }
  // ------------------------------------------------------------------ hitting the player
  spearSeg(p0, p1) {
    const w = this.model.B('WPN_root_jntBnd'); w.updateWorldMatrix(true, false);
    p0.set(0, -1.2, 0).applyMatrix4(w.matrixWorld); p1.set(0, 1.62, 0).applyMatrix4(w.matrixWorld);
  }
  strike(dmg, o) {
    const P = this.player.pos; const q0 = _c.set(P.x, P.y + 0.25, P.z).clone(), q1 = new THREE.Vector3(P.x, P.y + 1.65, P.z);
    let hit = false; const from = this.pos.clone();
    if (o.slam) {
      const p0 = V(), p1 = V(); this.spearSeg(p0, p1); const c = p1.clone().setY(this.pos.y);
      hit = Math.hypot(P.x - c.x, P.z - c.z) < o.slam && P.y < c.y + 1.4; from.copy(c);
    } else if (o.body) {
      hit = this.target.pos.distanceTo(_d.set(P.x, P.y + 1.0, P.z)) < o.body + 0.4;
    } else {
      const p0 = V(), p1 = V(); this.spearSeg(p0, p1);
      const sd = segSeg(p0, p1, q0, q1);
      hit = sd < 0.5 + 0.38;
      if (o.low && P.y > 0.5) hit = false;
    }
    if (!hit) return false;
    const ok = this.combat.playerHit(dmg * BOSS_DMG * (this.phase === P2 ? 1.12 : 1), from, { heavy: o.heavy, knock: o.heavy ? 1.5 : 0.5 });
    if (ok) { this.fx.hitstop = Math.max(this.fx.hitstop, 0.07); this.recentHits = Math.max(0, this.recentHits - 1); }
    return true;
  }
  strikeFx(o, d) {
    const p0 = V(), p1 = V(); this.spearSeg(p0, p1);
    // a flash of holy light rides the spear's edge as it strikes
    this.gp.flowBurst(p1, 260, 3.5, 0.45, { radius: 0.06, size: 0.0018, kind: 19, per: 16 });
    for (let i = 0; i < 8; i++) this.gp.emit(p1.clone(), new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 2, (Math.random() - 0.5) * 4), 0.2 + Math.random() * 0.2, 18, 0.005);
    if (o.crater) { this.craterFx(p1.clone().setY(this.pos.y), o.crater); return; }
    if (o.slam) this.slamFx(p1.clone().setY(this.pos.y));
    if ((o.spd || 0) > 45 || o.heavy) {
      // a heavy cut: the burning blade throws a fan of embers and gold crackle off its edge; low cuts chip the floor
      const v = p1.clone().sub(this.trail.prevTip || p1).multiplyScalar(30); if (v.length() > 18) v.setLength(18);
      for (let i = 0; i < 40; i++) this.gp.emit(p0.clone().lerp(p1, 0.5 + Math.random() * 0.7), v.clone().multiplyScalar(0.1 + Math.random() * 0.25).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 1.2)), 0.25 + Math.random() * 0.3, 19, 0.004 + Math.random() * 0.004);   // a flare of light on the cut (stays on it)
      for (let i = 0; i < 3; i++) this.bolts.strike(p1.clone(), p1.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.4, (Math.random() - 0.3) * 1.4, (Math.random() - 0.5) * 2.4)), { life: 0.16, width: 0.03, forks: 1, restrikes: 1, jitter: 0.3, gold: 1, depth: 4 });
      if (p1.y < this.pos.y + 0.9) { this.debris.burst(p1.clone(), 8, { speed: 3, up: 3, size: 0.06, groundY: this.pos.y, heat: 0.5, life: 3 }); this.smoke(p1.clone().setY(this.pos.y), 14, 0.6, 1.5); }
    }
  }
  // dark smoke puffs rolling out along the floor (soft dark field particles)
  smoke(c, n, r0, speed, life = 1.6) {
    // rock dust driven out along the floor by the shockwave: thin, velocity-stretched, noise-eroded grey wisps hugging the
    // ground (particle kind 4), short-lived - never puffs
    n = Math.round(n * 1.6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, r = r0 * (0.4 + Math.random() * 0.8), v = speed * (0.6 + Math.random() * 0.9);
      const p = new THREE.Vector3(c.x + Math.cos(a) * r, c.y + 0.04 + Math.random() * 0.18, c.z + Math.sin(a) * r);
      this.gp.emit(p, new THREE.Vector3(Math.cos(a) * v, 0.05 + Math.random() * 0.25, Math.sin(a) * v), life * (0.4 + Math.random() * 0.35), 4, 0.035 + Math.random() * 0.045);
    }
  }

  // the grand slam: a blinding white-gold flash, then a scorched crater (HolyGround type 4: char, embers, molten cracks,
  // gold fissures, a burning rim; it cools to grey plates that break away), rock debris, fire on the rim, smoke
  craterFx(c, R) {
    const gy = this.pos.y; c.y = gy; this.act && (this.act.craterC = c.clone(), this.act.craterR = R);
    this.ground.crater(c, R, 11, 1);
    this.fx.flashLight(c.clone().setY(gy + 1.4), 0xfff0d0, 14, R * 1.8, 0.3);
    this.fx.post.burst = { p: c.clone().setY(gy + 0.6), I: 0.45 };   // lens flare at the impact (a local blinding flash, no screen white-out)
    this.fx.addShake(0.55); this.fx.hitstop = Math.max(this.fx.hitstop, 0.06);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28 + Math.random() * 0.6, r = R * (0.45 + Math.random() * 0.5); this.bolts.strike(c.clone().setY(gy + 0.06), c.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.04, Math.sin(a) * r)), { life: 0.9, width: 0.045, forks: 2, restrikes: 7, jitter: 0.16, gold: 1, depth: 5 }); }
    this.gp.flowBurst(c.clone().setY(gy + 0.3), 1500, 11, 0.5, { ring: true, radius: 0.5, size: 0.0026, kind: 19, per: 50 });   // the spiky radial edge of the flash
    for (let i = 0; i < 260; i++) { const a = Math.random() * 6.28, v = 2 + Math.random() * 8; this.gp.emit(c.clone().setY(gy + 0.2), new THREE.Vector3(Math.cos(a) * v, 1 + Math.random() * 5, Math.sin(a) * v), 0.6 + Math.random() * 1.2, Math.random() < 0.5 ? 17 : 18, 0.003 + Math.random() * 0.004); }
    this.rims = (this.rims || []).filter((q) => this.t - q.t0 < 3); this.rims.push({ c: c.clone(), R, t0: this.t, acc: 0 });   // the rim catches fire (flipbook flames, dying out - see updateRims)
    for (let i = 0; i < 260; i++) { const a = Math.random() * 6.28, v = 6 + Math.random() * 12; this.gp.emit(c.clone().setY(gy + 0.08), new THREE.Vector3(Math.cos(a) * v, 0.3 + Math.random() * 1.2, Math.sin(a) * v), 0.25 + Math.random() * 0.35, 18, 0.003 + Math.random() * 0.002); }   // sparks racing out along the floor with the flash rays
    this.smoke(c, 80, R * 0.85, 4.5, 2.0);
    this.debris.burst(c, 46, { speed: 4, up: 5, size: 0.16, ring: R * 0.85, groundY: gy, heat: 0.9, life: 5 });
    this.debris.burst(c, 28, { speed: 7, up: 8, size: 0.13, ring: 0.4, groundY: gy, heat: 1, life: 5 });
    // ~2.2 s later the cooled plates break away: fragments lift and scatter, a puff of dust off the rim
    this.later.push({ at: this.t + 2.2, fn: () => { this.debris.burst(c, 60, { speed: 1.6, up: 2.2, size: 0.14, ring: R * 0.55, groundY: gy, heat: 0.0, life: 4.5, spread: 1 }); this.smoke(c, 16, R * 0.8, 0.8, 2.0); } });
  }
  // a crater's rim burns: dense spiky flame tongues + embers all round at first, thinning to scattered small fires that
  // die out by ~2.5 s (never a glowing ring)
  updateRims(dt) {
    if (!this.rims || !this.rims.length || dt <= 0) return;
    for (const q of this.rims) {
      const age = this.t - q.t0; const rate = 420 * Math.exp(-age / 0.55) + 30 * Math.max(0, 1 - age / 2.5);
      q.acc += rate * dt; let n = Math.min(40, Math.floor(q.acc)); q.acc -= n;
      for (; n > 0; n--) {
        const np = age > 0.8 ? 5 : 9, k = Math.floor(Math.random() * np), a = (k + 0.35 * Math.sin(k * 7.3 + q.t0)) * (6.283 / np) + q.t0 * 3.1 + (Math.random() - 0.5) * (0.12 + 0.2 * Math.abs(Math.sin(k * 3.7)));   // irregular burning patches with gaps (never a ring)
        const r = q.R * (0.88 + Math.random() * 0.12), p = new THREE.Vector3(q.c.x + Math.cos(a) * r, q.c.y + 0.04, q.c.z + Math.sin(a) * r);
        const big = Math.exp(-age / 0.8);
        if (Math.random() < 0.75) this.gp.emit(p, new THREE.Vector3(Math.cos(a) * 0.6, 1.0 + Math.random() * 1.6, Math.sin(a) * 0.6), 0.35 + Math.random() * 0.45, 16, (0.016 + Math.random() * 0.02) * (0.45 + 0.55 * big));
        else this.gp.emit(p, new THREE.Vector3((Math.random() - 0.5) * 1.5, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 1.5), 0.6 + Math.random() * 0.8, 22, 0.002 + Math.random() * 0.002);
      }
    }
    this.rims = this.rims.filter((q) => this.t - q.t0 < 2.6);
  }
  // per-frame choreography of the grand combo (see ATTACKS.grand)
  grandFx(t0, t, dt) {
    const A = this.act, at = (x) => t >= x && t0 < x, gy = this.pos.y;
    // wind-up: gold crackle on the floor around him and up the spear
    if (t > 0.25 && t < 1.3 && Math.random() < dt * 16) {
      const a = Math.random() * 6.28, r = 0.8 + Math.random() * 2.2; const p = this.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.04, Math.sin(a) * r));
      this.bolts.strike(p, p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.6, 0, (Math.random() - 0.5) * 1.6)), { life: 0.14, width: 0.025, forks: 1, restrikes: 1, jitter: 0.3, gold: 1, depth: 4 });
      if (Math.random() < 0.4) { const p0 = V(), p1 = V(); this.spearSeg(p0, p1); this.bolts.strike(p1.clone(), p0.clone().lerp(p1, 0.4), { life: 0.12, width: 0.02, forks: 1, restrikes: 1, jitter: 0.25, gold: 1, depth: 4 }); }
    }
    // take-off: dark smoke blasts out along the floor, rock chips thrown up
    if (at(4.22)) {
      this.smoke(this.pos, 150, 0.8, 7, 2.6);   // the shockwave drives the dust out along the floor
      this.debris.burst(this.pos, 30, { speed: 5, up: 6, size: 0.1, ring: 0.8, groundY: gy, heat: 0.15, life: 4 });
      this.gp.flowBurst(this.pos.clone().setY(gy + 0.15), 600, 6, 0.5, { ring: true, radius: 0.5, size: 0.002, kind: 19, per: 30 });
      this.fx.addShake(0.22);
    }
    // airborne: drift toward the middle of the sanctum so the two low laps (radius ~8 m) stay inside its walls
    if (t > 4.25 && t < 5.0) { const dx = this.pos.x - ARENA_C.x, dz = this.pos.z - ARENA_C.z, r = Math.hypot(dx, dz), mx = ARENA_R - 10; if (r > mx) { const k = Math.min(r - mx, 9 * dt) / r; this.pos.x -= dx * k; this.pos.z -= dz * k; } }
    const planted = (t > 5.08 && t < 9.3) || (t > 11.97 && t < 12.72);
    if (planted) {
      const p0 = V(), p1 = V(); this.spearSeg(p0, p1);
      // the planted spear blazes: light pouring up it, crackle, a living light at its foot
      if (Math.random() < dt * 5) this.ground.shafts && this.ground.shafts.add(p1.clone().setY(gy + 0.02), 3.2, 0.35, 0.22, 0.6);
      if (Math.random() < dt * 9) this.bolts.strike(p0.clone().lerp(p1, Math.random() * 0.4), p0.clone().lerp(p1, 0.5 + Math.random() * 0.5).add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0, (Math.random() - 0.5) * 0.8)), { life: 0.12, width: 0.03, forks: 1, restrikes: 1, jitter: 0.3, gold: 1, depth: 4 });
      if (Math.random() < dt * 4) this.fx.flashLight(p0.clone().lerp(p1, 0.6), 0xffd8a0, 9, 7, 0.35);
      if (Math.random() < dt * 30) this.gp.emit(p0.clone().lerp(p1, Math.random()), new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.8 + Math.random() * 1.2, (Math.random() - 0.5) * 0.6), 0.8 + Math.random() * 0.8, 17, 0.004);
    }
    // the laps: fire flares along the crater rim where he skims past it, embers trail off his wings
    if (t > 5.9 && t < 9.25 && A.craterC) {
      const h = this.model.bonePos('hip_jntBnd', V()); const dx = h.x - A.craterC.x, dz = h.z - A.craterC.z, r = Math.hypot(dx, dz);
      if (Math.abs(r - A.craterR) < 2.4 && h.y < gy + 3.2) {
        const a0 = Math.atan2(dz, dx);
        for (let i = 0, n = Math.floor(dt * 220 + Math.random()); i < n; i++) { const a = a0 + (Math.random() - 0.6) * 0.5, rr = A.craterR * (0.88 + Math.random() * 0.14); this.gp.emit(new THREE.Vector3(A.craterC.x + Math.cos(a) * rr, gy + 0.05, A.craterC.z + Math.sin(a) * rr), new THREE.Vector3(0, 1.5 + Math.random() * 2.4, 0), 0.45 + Math.random() * 0.5, 16, 0.024 + Math.random() * 0.02); }
        if (Math.random() < dt * 6) this.fx.flashLight(h.clone().setY(gy + 0.8), 0xffc880, 8, 6, 0.3);
      }
    }
    // the spear torn back out of the crater / out of the floor
    if (at(9.3) || at(12.73)) { const p0 = V(), p1 = V(); this.spearSeg(p0, p1); this.gp.flowBurst(p1.clone(), 400, 5, 0.5, { radius: 0.1, size: 0.002, kind: 19, per: 20 }); this.debris.burst(p1.clone().setY(gy), 10, { speed: 2.5, up: 4, size: 0.07, groundY: gy, heat: 0.7, life: 3 }); }
    // the hurled spear strikes the floor: a bright impact, a small burning mark
    if (at(11.97)) {
      const p0 = V(), p1 = V(); this.spearSeg(p0, p1); const c = p1.clone().setY(gy);
      this.ground.crater(c, 1.3, 4.5, 0.8);
      this.fx.flashLight(c.clone().setY(gy + 0.8), 0xfff0d0, 22, 8, 0.35); this.fx.post.burst = { p: c.clone().setY(gy + 0.3), I: 0.5 }; this.fx.addShake(0.25);
      this.gp.flowBurst(c.clone().setY(gy + 0.2), 700, 6, 0.45, { ring: true, radius: 0.2, size: 0.0022, kind: 19, per: 30 });
      this.debris.burst(c, 14, { speed: 3, up: 4, size: 0.08, groundY: gy, heat: 0.9, life: 3.5 }); this.smoke(c, 24, 0.5, 1.6, 1.4);
    }
  }
  slamFx(c) {
    this.ground.crater(c, 3.2, 8, 0.9);
    this.debris.burst(c, 18, { speed: 4, up: 5, size: 0.11, ring: 0.6, groundY: this.pos.y, heat: 0.8, life: 4 }); this.smoke(c, 40, 1.5, 2.2, 1.6);
    for (let i = 0; i < 5; i++) { const a = Math.random() * 6.28; this.bolts.strike(c.clone().setY(c.y + 0.1), c.clone().add(new THREE.Vector3(Math.cos(a) * (2 + Math.random() * 2), 0.1, Math.sin(a) * (2 + Math.random() * 2))), { life: 0.3, width: 0.07, forks: 2, jitter: 0.25 }); }
    this.gp.flowBurst(c.clone().setY(c.y + 0.2), 900, 7, 0.7, { ring: true, radius: 0.4, size: 0.0022, kind: 19, per: 30 });
    this.fx.flashLight(c.clone().setY(c.y + 1), 0xffe2b0, 14, 8, 0.3); this.fx.addShake(0.32);
  }
  // ------------------------------------------------------------------ attacks with their own logic
  swoopMove(t0, t, dt) {
    const A = this.act;
    // rise (1.0-1.7): he lifts off; dive (2.4-2.8): along the line toward where you stood at 2.3
    if (t >= 2.3 && !A.swoopTo) {
      const to = this.ppos.clone(); const dir = to.clone().sub(this.pos).setY(0); const L = dir.length(); dir.normalize();
      A.swoopTo = this.pos.clone().addScaledVector(dir, Math.min(L + 3.5, 22)); A.swoopFrom = this.pos.clone(); this.yaw = Math.atan2(dir.x, dir.z);
      this.ground.telegraph(this.ppos, 1.6, 0.4, 0.8);
    }
    if (A.swoopTo && t > 2.4 && t < 2.86) {
      const k = THREE.MathUtils.smoothstep((t - 2.4) / 0.46, 0, 1);
      this.pos.lerpVectors(A.swoopFrom, A.swoopTo, k);
      // holy lightning crackles behind him along the dive
      if (Math.random() < dt * 40) { const p = this.target.pos.clone(); this.gp.emit(p, new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2), 0.5, 18, 0.006); }
      if (Math.random() < dt * 14) this.ground.scar(this.pos.clone(), 1.2, 6, 0.8);
    }
    if (t >= 2.86 && t0 < 2.86) { this.slamFx(this.pos.clone()); }
  }
  event(ev) {
    if (ev === 'release') this.throwSpear();
  }
  throwSpear() {
    const p0 = V(), p1 = V(); this.spearSeg(p0, p1);
    const target = this.ppos.clone().add(this.player.vel.clone().setY(0).multiplyScalar(0.35));
    const from = p1.clone(); const dur = 0.42;
    this.ground.telegraph(target, 3.4, dur + 0.05, 1.3);
    this.proj.push({ from, to: target, t: 0, dur, kind: 'spear' });
    this.fx.flashLight(from.clone(), 0xffe6b8, 12, 10, 0.25);
  }
  updateProjectiles(dt) {
    for (const p of this.proj) {
      p.t += dt; const k = Math.min(1, p.t / p.dur);
      const pos = p.from.clone().lerp(p.to, k * k);
      // the spear of light: a lightning-wrapped streak
      const back = p.from.clone().lerp(p.to, Math.max(0, k * k - 0.12));
      this.bolts.strike(back, pos, { life: 0.06, width: 0.1, forks: 1, restrikes: 0, jitter: 0.05 });
      this.gp.flowBurst(pos, 60, 1.2, 0.35, { radius: 0.05, size: 0.0016, kind: 19, per: 6 });
      if (k >= 1 && !p.done) {
        p.done = true; const c = p.to.clone();
        this.detonate(c, 3.4, 260, true);
      }
    }
    this.proj = this.proj.filter((p) => !p.done);
  }
  detonate(c, R, dmg, big) {
    this.ground.crater(c, R * 1.05, big ? 9 : 6, 1.1);
    this.debris.burst(c, big ? 24 : 8, { speed: big ? 5 : 3.5, up: big ? 6 : 4, size: big ? 0.12 : 0.08, ring: 0.4, groundY: c.y, heat: 0.9, life: 4 }); this.smoke(c, big ? 50 : 18, R * 0.6, 2, 1.5);
    for (let i = 0; i < (big ? 9 : 4); i++) { const a = Math.random() * 6.28, r = R * (0.5 + Math.random() * 0.6); this.bolts.strike(c.clone().setY(c.y + 0.2), c.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.15, Math.sin(a) * r)), { life: 0.35, width: 0.08, forks: 3 }); }
    this.bolts.strike(c.clone().setY(c.y + 30), c.clone(), { life: 0.4, width: 0.11, forks: 7 });
    this.gp.flowBurst(c.clone().setY(c.y + 0.2), big ? 800 : 450, big ? 8 : 5, 0.8, { ring: true, radius: 0.5, size: 0.0024, kind: 19, per: 40 });
    for (let i = 0; i < 40; i++) this.gp.emit(c.clone().add(new THREE.Vector3((Math.random() - 0.5) * R, 0.1, (Math.random() - 0.5) * R)), new THREE.Vector3(0, 0.8 + Math.random() * 1.4, 0), 0.6 + Math.random() * 0.6, 16, 0.024);   // a low sheet of holy flame over the scar
    this.fx.flashLight(c.clone().setY(c.y + 1.5), 0xffe6c0, big ? 12 : 7, R * 3, 0.3);
    this.fx.addShake(big ? 0.4 : 0.22); this.fx.post.flash = Math.max(this.fx.post.flash || 0, big ? 0.06 : 0.03);
    const P = this.ppos; if (Math.hypot(P.x - c.x, P.z - c.z) < R && P.y < c.y + 2) this.combat.playerHit(dmg * BOSS_DMG, c, { heavy: big, knock: 1.5 });
  }
  // Divine Ire: gather (start clip), a searing beam that sweeps after you (loop), then dissipate (end clip, cut short)
  startIre() {
    this.state = 'attack';
    const loops = this.phase === P2 ? 7 : 5;
    this.ireS = { stage: 0, t: 0, loops, dir: this.yaw, hitT: 0, I: 0 };
    this.act = { def: { clip: 'unleash_divine_start_01', track: [[0, 1.6]] }, key: 'ire', t: 0, end: 1e9, hit: new Set(), ev: new Set(), rate: 1 };
    this.model.play('unleash_divine_start_01', { fade: 0.2 });
  }
  updateIre(dt) {
    const S = this.ireS; if (!S) { this.beam.set(this.pos, this.pos, 0.1, 0, this.t); return; }
    S.t += dt;
    const startDur = 2.5, loopDur = this.model.clips.unleash_divine_loop_01 ? this.model.clips.unleash_divine_loop_01.dur : 0.77;
    if (S.stage === 0) {
      // gathering: light pours into him
      if (Math.random() < dt * 60) { const a = Math.random() * 6.28, r = 4 + Math.random() * 5; const p = this.target.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, Math.random() * 3, Math.sin(a) * r)); this.gp.emit(p, this.target.pos.clone().sub(p).multiplyScalar(1.6), 0.6, 19, 0.006); }
      if (S.t > 1.72) { S.stage = 1; S.t = 0; S.dir = this.yaw; this.model.play('unleash_divine_loop_01', { fade: 0.15, loop: true }); this.act.def = { track: [] }; this.fx.addShake(0.35); this.fx.post.flash = Math.max(this.fx.post.flash || 0, 0.05); }
    } else if (S.stage === 1) {
      // channel: the beam sweeps toward you at a limited rate (you can outrun it by moving across, or roll through)
      const want = this.faceTo(this.ppos); S.dir += THREE.MathUtils.clamp(angDiff(S.dir, want), -(this.phase === P2 ? 0.75 : 0.55) * dt, (this.phase === P2 ? 0.75 : 0.55) * dt);
      this.yaw = S.dir;
      S.I = Math.min(1, S.I + dt * 6);
      if (S.t > loopDur * S.loops) { S.stage = 2; S.t = 0; this.model.play('unleash_divine_end_01', { fade: 0.25 }); }
    } else {
      S.I = Math.max(0, S.I - dt * 2.5);
      if (S.t > 2.0) { this.ireS = null; this.act = { def: { recover: 0.7 }, key: 'ire', t: 99, end: 0, hit: new Set(), ev: new Set(), rate: 1, recovering: true, recT: 0 }; this.model.play(this.idleClip(), { fade: 0.4 }); }
    }
    if (!this.ireS) { this.beam.set(this.pos, this.pos, 0.1, 0, this.t); return; }
    // beam geometry: from the chest, down-forward onto the ground and across the sanctum
    const from = this.target.pos.clone().add(this.fwd(_a).multiplyScalar(0.7)).setY(this.target.pos.y + 0.55);
    const dir = new THREE.Vector3(Math.sin(S.dir), -0.16, Math.cos(S.dir)).normalize();   // angled down: it carves a burning furrow across the floor
    let L = 30; // stop at the sanctum edge
    const to = from.clone().addScaledVector(dir, L);
    this.beam.set(from, to, 0.32 + 0.05 * Math.sin(this.t * 40), S.I, this.t);
    if (S.I > 0.2) {
      // searing the floor along its path + streams of light down the beam
      const g = from.clone().addScaledVector(dir, Math.min(L, (from.y - 0.05) / Math.max(0.05, -dir.y)));
      if (Math.random() < dt * 20) this.ground.scar(g.clone().setY(0), 1.0, 8, 0.8);
      for (let i = 0; i < 3; i++) { const k = Math.random(); const p = from.clone().lerp(to, k); this.gp.emit(p, dir.clone().multiplyScalar(14).add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2)), 0.25, 19, 0.007); }
      if (Math.random() < dt * 8) this.bolts.strike(from.clone().lerp(to, Math.random() * 0.6), from.clone().lerp(to, 0.6 + Math.random() * 0.4).add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2)), { life: 0.12, width: 0.05, forks: 1 });
      // damage ticks
      S.hitT -= dt;
      const P = this.ppos; const q0 = new THREE.Vector3(P.x, P.y + 0.3, P.z), q1 = new THREE.Vector3(P.x, P.y + 1.6, P.z);
      if (S.hitT <= 0 && segSeg(from, to, q0, q1) < 0.75 + 0.35) { S.hitT = 0.28; this.combat.playerHit(58 * BOSS_DMG, from, { grace: 0.0, knock: 0.2, tick: true }); }
    }
  }
  // Storm Blink (ascended): he becomes lightning and strikes down behind you
  startBlink() {
    this.state = 'attack';
    this.act = { def: { clip: 'storm_blink_start_01', recover: 0 }, key: 'blink', t: 0, end: 1e9, hit: new Set(), ev: new Set(), rate: 1.2, blinkT: 0 };
    this.model.play('storm_blink_start_01', { fade: 0.15 });
    this.act.def.track = [[0, 1.2]];
    this._blink = { at: this.t + 1.0 };
  }
  // ------------------------------------------------------------------ phase two
  startPhase() {
    this.state = 'phase'; this.stagger = 0; this.storm = []; this.ireS = null;
    this.doAct({ clip: this.model.clips.soul_release_01 ? 'soul_release_01' : 'idle_01', recover: 0, phaseAct: true, ev: { 1.6: 'ascend' } }, 'phase');
    this.act.def = Object.assign({}, this.act.def); this.phaseT = 0;
  }
  finishPhase() {
    this.phase = P2; this.state = 'neutral'; this.stateT = 0; this.staggerMax = 640;
    this.model.play(this.idleClip(), { fade: 0.4 });
  }
  ascendFx() {
    this.fx.post.flash = 0.12; this.fx.addShake(0.6); this.fx.hitstop = Math.max(this.fx.hitstop, 0.12);
    const c = this.target.pos.clone();
    this.gp.flowBurst(c, 2400, 9, 1.2, { ring: true, radius: 0.8, size: 0.0026, kind: 19, per: 50 });
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28; this.bolts.strike(c.clone(), c.clone().add(new THREE.Vector3(Math.cos(a) * 9, -c.y + 0.1, Math.sin(a) * 9)), { life: 0.5, width: 0.1, forks: 3 }); }
    for (let i = 0; i < 8; i++) this.bolts.strike(c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 14, 30, (Math.random() - 0.5) * 14)), ARENA_C.clone().add(new THREE.Vector3((Math.random() - 0.5) * 30, 0, (Math.random() - 0.5) * 30)), { life: 0.6, width: 0.11, forks: 6 });
    this.ground.scar(this.pos, 6, 20, 1.5);
    const P = this.ppos; if (this.dist() < 5) this.combat.playerHit(200 * BOSS_DMG, this.pos, { heavy: true, knock: 2 });
  }
  // ------------------------------------------------------------------ death
  die() {
    this.state = 'dead'; this.act = null; this.ireS = null; this.storm = []; this.fireOn = false; this.deathT = 0;
    this.model.play('death_bwd_01', { fade: 0.25 });
    this.fx.post.slow = 1.6; this.fx.post.flash = 0.15; this.fx.addShake(0.6);
    const i = this.world.dummies.indexOf(this.target); if (i >= 0) this.world.dummies.splice(i, 1);
    if (this.player.lock === this.target) this.player.lock = null;
    if (this.onDefeat) this.onDefeat();
  }
  updateDeath(dt) {
    this.deathT += dt;
    // he crumbles into light: the body dissolves away from 3s, motes stream up into the broken halo
    if (this.deathT > 3.0) HOLY.uDissolve.value = Math.min(1, (this.deathT - 3.0) / 3.5);
    if (this.deathT > 2.6 && this.deathT < 7) for (let i = 0; i < 6; i++) { const p = this.target.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 2.2, (Math.random() - 0.5) * 1.6)); this.gp.emit(p, new THREE.Vector3((Math.random() - 0.5), 2 + Math.random() * 3, (Math.random() - 0.5)), 2 + Math.random() * 2, 17, 0.008); }
    this.arena.U.uCorrupt.value = Math.max(0, this.arena.U.uCorrupt.value - dt * 0.15);
    if (this.deathT > 7) { this.gone = true; this.model.root.visible = false; this.engaged = false; }
  }
  // ------------------------------------------------------------------ every frame dressing
  ambient(dt) {
    // wrath glow, the corruption spreading through the floor in phase two
    this.wrath += ((this.phase === P2 ? 1 : 0) - this.wrath) * Math.min(1, dt * 0.8); HOLY.uWrath.value = this.wrath;
    if (this.phase === P2) this.arena.U.uCorrupt.value = Math.min(1, this.arena.U.uCorrupt.value + dt * 0.12);
    if (!this.model.root.visible) return;
    // motes of light drift off his wings
    if (Math.random() < dt * 20) { const w = this.model.B(Math.random() < 0.5 ? 'WNG_L_wing_tip_1_jntBnd' : 'WNG_R_wing_tip_1_jntBnd'); if (w) { const p = w.getWorldPosition(V()); this.gp.emit(p, new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.6, (Math.random() - 0.5) * 0.4), 2 + Math.random() * 2, this.wrath > 0.5 && Math.random() < 0.4 ? 20 : 17, 0.006); } }
    // phase-transition event handling (soul release)
    if (this.act && this.act.def.phaseAct && this.act.t > 1.6 && !this.act.ascended) { this.act.ascended = true; this.ascendFx(); }
    // blink resolution
    if (this._blink && this.t >= this._blink.at) {
      const B = this._blink; this._blink = null;
      const from = this.target.pos.clone();
      const back = this.player.facingVec ? this.player.facingVec(V()).multiplyScalar(-2.6) : V();
      const to = this.ppos.clone().add(back); to.y = 0;
      this.bolts.strike(from.clone().setY(from.y + 1), from.clone().setY(30), { life: 0.35, width: 0.18, forks: 4 });
      this.pos.copy(to); this.yaw = this.faceTo(this.ppos); this.model.resetPhysics();
      this.bolts.strike(to.clone().setY(30), to.clone(), { life: 0.4, width: 0.22, forks: 6 });
      this.detonate(to.clone(), 2.2, 150, false);
      this.act = null; this.state = 'neutral'; this.stateT = 0.4; const k = Math.random() < 0.5 ? 'aThrust' : 'aSweep'; if (this.model.clips[ATTACKS[k].clip]) this.start(k);
    }
  }
  updateTrail(dt) {
    const p0 = V(), p1 = V(); this.spearSeg(p0, p1);
    const A = this.act; let on = false, heavy = 0;
    if (A && A.def) {
      const d = A.def; const hits = d.hits || d._hits || (d.auto && d.clip ? this.model.meta.clips[d.clip].hits : []) || [];
      for (const h of hits) if (A.t > h[0] - 0.12 && A.t < h[1] + 0.06) { on = true; const o = h[3] || {}; heavy = Math.max(heavy, o.heavy ? 1 : THREE.MathUtils.clamp(((o.spd ?? h[2] ?? 30) - 30) / 40, 0, 1)); }
    }
    // grand combo spin (ct 9.85-10.7): a low sweep - seared slash lines on the floor and a low particle sweep, no ribbon
    const gs = A && A.def && A.def.grand && A.t > 9.85 && A.t < 10.7;
    this.trail.push(p0.clone().lerp(p1, 0.45), p1, this.t, on && !gs, heavy);   // the ribbon is only a thin white-hot leading core now
    if (on && heavy > 0.12 && this.trail.prevTip && dt > 0) {
      // THE SLASH BODY: a dense stream of holy-fire particles emitted along the whole swept spear segment each frame,
      // moving with the swing (local speed grows toward the tip), flung outward, sheared by the curl field - the soft
      // field accumulates them into the luminous fan; crisp spark streaks tear through it; embers peel away
      const vt = p1.clone().sub(this.trail.prevTip).divideScalar(dt); if (vt.length() > 22) vt.setLength(22);
      const ax = p1.clone().sub(p0), out = V(), q = V(), v = V();
      const reach = 1 + 0.9 * heavy, k = heavy * (gs ? 0.6 : 1);
      if (!gs) {
        // the crescent: one continuous luminous band that STAYS on the swept arc - soft field particles left in place
        // (tiny outward drift), dense and longer-lived so the blurred field fills in; a few short crisp filaments aligned
        // with the swing; ~5% sparks flung along it. Nothing rises.
        const tan = vt.clone(); const sp = tan.length(); if (sp > 1e-3) tan.divideScalar(sp);
        // positions are spread continuously over the whole surface swept since the last frame (the quad between the previous
        // and the current spear pose), so the band fills in at any frame rate - never one line of particles per frame
        const P0 = this._seg0 || p0, P1 = this._seg1 || p1, bq = V(), tq = V();
        for (let i = 0, n = Math.min(900, Math.floor(dt * 14000 * k + Math.random())); i < n; i++) {
          const f = 0.4 + Math.random() * (reach - 0.4), u = Math.random();
          bq.lerpVectors(P0, p0, u); tq.lerpVectors(P1, p1, u); q.copy(bq).addScaledVector(tq.sub(bq), f);
          out.set(q.x - this.pos.x, 0, q.z - this.pos.z).normalize();
          const r = Math.random();
          if (r < 0.85) this.gp.emit(q.clone(), out.clone().multiplyScalar(0.1 + Math.random() * 0.3).addScaledVector(tan, sp * 0.02), 0.25 + Math.random() * 0.2, 19, 0.014 + Math.random() * 0.012);
          else if (r < 0.95) this.gp.emit(q.clone(), tan.clone().multiplyScalar(sp * (0.12 + 0.1 * Math.random())), 0.12 + Math.random() * 0.1, 18, 0.003 + Math.random() * 0.002);   // short filament along the arc
          else this.gp.emit(q.clone(), tan.clone().multiplyScalar(sp * (0.5 + 0.4 * Math.random())).addScaledVector(out, 1 + Math.random() * 2), 0.1 + Math.random() * 0.12, 18, 0.0025);   // a few sparks, flung along the swing
        }
      } else      for (let i = 0, n = Math.min(600, Math.floor(dt * 9000 * k + Math.random())); i < n; i++) {
        const f = 0.4 + Math.random() * (reach - 0.4);                       // along the spear and beyond its point
        q.copy(p0).addScaledVector(ax, f); if (gs) q.y = Math.min(q.y, this.pos.y + 0.15 + Math.random() * 0.4);
        out.set(q.x - this.pos.x, 0, q.z - this.pos.z).normalize();
        const r = Math.random();
        v.copy(vt).multiplyScalar(f * (r < 0.8 ? 0.06 + 0.18 * Math.random() : 0.35 + 0.5 * Math.random())).addScaledVector(out, r < 0.8 ? 0.4 + Math.random() * 1.4 : 1.5 + Math.random() * 3.5).add(new THREE.Vector3((Math.random() - 0.5) * 1.6, (Math.random() - 0.3) * 1.4, (Math.random() - 0.5) * 1.6));
        if (r < 0.62) this.gp.emit(q.clone(), v.clone(), 0.22 + Math.random() * 0.3, 19, 0.006 + Math.random() * 0.009);          // luminous mass (field)
        else if (r < 0.8) this.gp.emit(q.clone(), v.clone().multiplyScalar(0.7), 0.3 + Math.random() * 0.4, 17, 0.005 + Math.random() * 0.006);   // softer gold haze
        else if (r < 0.95) this.gp.emit(q.clone(), v.clone().multiplyScalar(1.3), 0.15 + Math.random() * 0.25, 18, 0.0025 + Math.random() * 0.002);   // tearing filaments (crisp)
        else this.gp.emit(q.clone(), v.clone().multiplyScalar(0.8).add(new THREE.Vector3(0, 1.5, 0)), 0.6 + Math.random() * 0.8, 22, 0.002 + Math.random() * 0.002);   // embers
      }
    }
    // the burning blade: flares on every strike; through the grand combo it never goes out; planted, the whole spear
    // blazes like a pillar
    const g = A && A.def && A.def.grand ? A.t : -1;
    const planted = g >= 0 && ((g > 5.08 && g < 9.3) || (g > 11.97 && g < 12.72));
    this._bladeI = THREE.MathUtils.damp(this._bladeI || 0, (this.model.root.visible ? 1 : 0) * (planted ? 0.7 : (g >= 0 ? 0.55 : 0) + (this.fireOn ? 0.4 : 0) + this.trail.on * 0.9), 10, dt);
    const ax = p1.clone().sub(p0).normalize();
    if (planted) this.blade.set(p0.clone().lerp(p1, -0.1), p1.clone().addScaledVector(ax, 0.2), 0.12, this._bladeI, this.t);
    else this.blade.set(p0.clone().lerp(p1, 0.68), p1.clone().addScaledVector(ax, 0.35 + 0.4 * this.trail.heavy), 0.11 + 0.06 * this.trail.on, this._bladeI, this.t);
    if (this._bladeI > 0.3 && Math.random() < dt * 25 * this._bladeI) this.gp.emit(p0.clone().lerp(p1, 0.7 + Math.random() * 0.35), new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.6 + Math.random() * 0.8, (Math.random() - 0.5) * 0.5), 0.4 + Math.random() * 0.5, 17, 0.003 + Math.random() * 0.003);
    // the blade cutting the floor: a seared slash mark along the stretch the tip skimmed (and a spit of sparks)
    const gy = this.pos.y, low = on && !planted && ((p1.y < gy + 0.45 && p1.y > gy - 0.6) || gs);
    if (low) {
      if (!this._cut) this._cut = { a: p1.clone(), b: p1.clone() }; else this._cut.b.copy(p1);
      if (Math.random() < dt * 40) this.gp.emit(p1.clone().setY(gy + 0.05), new THREE.Vector3((Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3), 0.25 + Math.random() * 0.3, 18, 0.003);
    }
    if (this._cut && (!low || this._cut.a.distanceTo(this._cut.b) > (gs ? 0.7 : 3))) {   // (short pieces follow the spin's curve)
      const C = this._cut; this._cut = null; const L = Math.hypot(C.b.x - C.a.x, C.b.z - C.a.z);
      if (L > 0.5 && !(gs && Math.random() < 0.4)) { const m = C.a.clone().lerp(C.b, 0.5); this.ground.slashMark(m, L * 0.5 + (gs ? 0.05 : 0.25), Math.atan2(C.b.z - C.a.z, C.b.x - C.a.x), gs ? 4 : 6, gs ? 0.45 : 1); }   // the spin: broken, dimmer seared pieces
      if (low) this._cut = { a: p1.clone(), b: p1.clone() };
    }
    this.trail.prevTip = (this.trail.prevTip || V()).copy(p1);
    this._seg0 = (this._seg0 || V()).copy(p0); this._seg1 = (this._seg1 || V()).copy(p1);
  }
}
