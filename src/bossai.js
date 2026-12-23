// THE ARBITER OF DIVINITY - the fight.
// Phase I (the Arbiter): spear thrusts and sweeps, the Swooping Dash (takes wing and dives on you), Spear of Heaven (soars
// high, hurls the spear: holy lightning detonation), Divine Ire (a
// channelled beam that sweeps after you).
// At 55% health: Soul Release - the sanctum is corrupted, he ascends (wrath): faster, longer combos, blinks through
// lightning, double Divine Ire sweeps. (Holy Lightning storms and the Righteous Fire aura were removed at the user's request.)
// Poise: damage builds stagger; small flinches out of neutral, a full posture break knocks him down (bonus damage).
import * as THREE from 'three';
import { HOLY } from './boss.js';
import { HolyGround, HolyLightning, SpearTrail, DivineBeam, LightShafts, BladeFire, Debris, applyHolyGround, HolyWaves } from './bossfx.js';
import { ARENA_C, ARENA_R } from './arena.js';
import { SwipeTrail } from './fx.js';
import { HolyNovas, BeamFan, HolyOrbs, VoidRift } from './bossfx2.js';

// global boss damage scale (halved by request at one point; doubled again 22:52: his hits take ~4-5 to kill you)
const BOSS_DMG = 1.0;
const PLAYER_R = 0.3;   // the player's body radius: an area attack hits when you overlap its telegraphed edge
const V = () => new THREE.Vector3();
const _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _tq = V(), _tv = V();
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
const _sj = new THREE.Vector3();
const P1 = 1, P2 = 2;
const GRAND_R = 4.5, GRAND_SLAM = [-0.57, -0.8];   // the grand combo's dive slam: radius (= its sigil = its crater); the planted spear tip in his frame at 5.03 (right, forward; PC boss2_obs)
const BLINK_R = 2.2;   // Storm Blink: the strike where he lands
const ASCEND_R = 5;   // Soul Release: the blast as he ascends
const HEAVEN_R = 3.4, SPEAR_FLIGHT = 0.42;   // Spear of Heaven: blast radius, flight time of the hurled spear
const SWOOP_SLAM = [0.91, -2.64];   // swooping_dash_01 at 3.92: the spear tip in his frame (right, forward), measured on the PC (boss2_obs)
const ATTACKS = {
  thrust:   { clip: 'attack_01', ph: [P1], range: [0, 3.9], cd: 2.6, w: 3, track: [[0, 0.24], [0.5, 0.82]], moves: [[0.1, 0.33, 2.4], [0.64, 0.9, 1.8]],
              hits: [[0.25, 0.38, 140], [0.84, 0.98, 160]], recover: 0.75, sfx: 'spear' },
  sweep:    { clip: 'attack_02', ph: [P1], range: [0, 3.6], cd: 3.2, w: 2.5, track: [[0, 0.3], [0.62, 0.82]], moves: [[0.25, 0.5, 1.2]],
              hits: [[0.34, 0.56, 170, { low: true }], [0.85, 1.0, 150]], recover: 0.85, sfx: 'spear' },
  swoop:    { clip: 'swooping_dash_01', ph: [P1, P2], range: [5.5, 40], cd: 10, w: 3, track: [[0, 2.3]], swoop: true,
              hits: [[2.45, 2.9, 260, { lane: 1.7, heavy: true }], [3.92, 4.06, 220, { slam: 3.0, heavy: true }]], recover: 1.1 },
  heaven:   { clip: 'spear_throw_01', ph: [P1, P2], range: [6, 40], cd: 16, w: 2, track: [[0, 1.25], [2.85, 3.7]], ev: { 3.84: 'release' }, air: [1.1, 4.9], recover: 0.9 },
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
  // (22:48) the casts: a wave of his hand crowns him with golden orbs that hunt you down; his spellcasts throw waves and
  // end in a nova of holy light bursting from his body
  orbs:     { clip: 'orbit_totem_01', ph: [P1, P2], range: [4, 24], cd: 14, w: 1.7, track: [[0, 2.9]], auto: true, dmg: 90, ev: { 0.95: 'orbs', 2.0: 'loose' }, recover: 0.6 },
  spell:    { clip: 'spellcast_01', ph: [P1], range: [2, 14], cd: 11, w: 1.4, track: [[0, 1.3], [1.6, 1.9]], auto: true, dmg: 110, ev: { 2.75: 'nova' }, recover: 0.7, castAll: true },
  aNova:    { clip: 'ascended_spellcast_01', ph: [P2], range: [0, 12], cd: 10, w: 1.6, track: [[0, 1.5], [2.2, 2.9]], auto: true, dmg: 120, ev: { 1.55: 'novaBig', 2.95: 'nova' }, recover: 0.6, castAll: true },
  blink:    { clip: 'storm_blink_start_01', ph: [P2], range: [7, 40], cd: 8, w: 1.5, blink: true, recover: 0.2 },
};

export class Arbiter {
  constructor({ model, scene, camera, world, fx, combat, player, arena, rig, hud }) {
    Object.assign(this, { model, scene, camera, world, fx, combat, player, arena, rig, hud });
    this.gp = fx.gp;
    this.displayName = 'Arbiter of Divinity';
    this.maxHp = 6800; this.hp = this.maxHp; this.hpChip = this.maxHp; this.staggerMax = 520; this.stagger = 0;
    this.pos = ARENA_C.clone().add(new THREE.Vector3(0, 0, -6)); this.yaw = 0; this.hover = 0;
    scene.add(model.root); model.root.visible = false;
    // (perf) outside an active Sanctum nothing reads the boss: main.js skips its world-matrix walk while it is hidden
    model.root.userData.mwSkipIf = () => !this.arena.active;
    this.ground = new HolyGround(); applyHolyGround(arena.floorMat);
    this.bolts = new HolyLightning(scene, camera); this.trail = new SpearTrail(scene); this.swipe = new SwipeTrail(scene, 7, 64, { holy: true }); this.swipe.life = 0.4; this.blade = new BladeFire(scene); this.spearFx = new BladeFire(scene); this.debris = new Debris(scene); this.later = []; this.beam = new DivineBeam(scene, fx.gp); this.ground.shafts = new LightShafts(scene); this.ground.gp = fx.gp; this.ground.groundY = ARENA_C.y;
    this.light = new THREE.PointLight(0xffd7a0, 0, 12, 2); scene.add(this.light);
    // (21:49) holy crescent waves off his cuts + a lance of light off his thrusts (built up front: no runtime compiles)
    this.waves = new HolyWaves(scene, fx.gp, fx); this.lance = new DivineBeam(scene, fx.gp); this.lanceS = null; this.strafe = null;
    // (22:48) the big powers: sphere shockwaves, fans of beams, golden orbs -> missiles, the blink's black hole
    this.novas = new HolyNovas(scene, fx.gp, fx); this.fan = new BeamFan(scene, fx.gp, 12); this.orbs = new HolyOrbs(scene, fx.gp, fx, this.novas, 12); this.orbs.crackle = (a, b) => this.bolts.strike(a, b, { life: 0.07, width: 0.012, forks: 1, restrikes: 0, jitter: 0.35, gold: 1, depth: 3 }); this.rift = new VoidRift(scene, fx.gp, fx);
    this.hitKinds = this.classifyHits(model.meta);
    this.wingFlameBones = model.meta.joints.filter((n) => n.startsWith('WNG_') && /tip|primary_feather|secondary_feather/.test(n));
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
    this.ground.clear(); if (this.debris) this.debris.clear(); if (this.waves) this.waves.clear(); if (this.novas) { this.novas.clear(); this.fan.clear(); this.orbs.clear(); this.rift.clear(); } this.tornado = null; if (this.gp.vortex) this.gp.vortex.uVortex.value.w = 0; this._hidden = false; this.lanceS = null; this.strafe = null; this._counter = false; this._spPrev = null; this.later = []; this.rims = []; this.arena.U.uCorrupt.value = 0; HOLY.uWrath.value = 0; HOLY.uBurn.value = 0; HOLY.uDissolve.value = 0;
    this.model.root.visible = this.arena.active;
    if (this.arena.fog) this.arena.fog.drop();   // the fight resets: the fog wall is gone (it rises again with the next encounter)
    // dormant: standing at the end of the sanctum, barely breathing, waiting (the emergence cine lies on the floor
    // for most of its length, so it is not used)
    this.model.play('idle_01', { fade: 0, t: 0, rate: 0.45, loop: true });
    this.beam.set(this.pos, this.pos, 0.1, 0, 0); this.model.resetPhysics();
    const i = this.world.dummies.indexOf(this.target); if (i >= 0) this.world.dummies.splice(i, 1);
  }
  get ppos() { return this.player.pos; }
  dist() { return Math.hypot(this.ppos.x - this.pos.x, this.ppos.z - this.pos.z); }
  faceTo(p) { return Math.atan2(p.x - this.pos.x, p.z - this.pos.z); }
  // (22:48) a planted spear stays rooted: he does not swing round it
  // (23:58) turning has momentum: an angular speed that eases toward what the error asks (no robotic constant-rate
  // swivel, no instant starts), capped at `rate`, landing on the target without overshoot
  turn(target, rate, dt) {
    const d = angDiff(this.yaw, target); if (this.model.spearPlanted() || dt <= 0) return Math.abs(d);
    if (this._yawWT === undefined || this.t - this._yawWT > 0.05) this._yawW = 0; this._yawWT = this.t;
    const want = THREE.MathUtils.clamp(d * 10, -rate, rate); this._yawW = THREE.MathUtils.damp(this._yawW || 0, want, 18, dt);
    const st = this._yawW * dt; this.yaw += Math.abs(st) > Math.abs(d) ? d : st; return Math.abs(d);
  }
  // where you will be in `lead` s (your running velocity, at most 3.5 m ahead): his aim leads a moving target
  aimPos(lead) { const v = this.player.vel ? this.player.vel.clone().setY(0) : V(); const ahead = v.multiplyScalar(lead); if (ahead.length() > 3.5) ahead.setLength(3.5); return this.ppos.clone().add(ahead); }
  fwd(out = V()) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  // ------------------------------------------------------------------ damage taken
  onHit(dmg, p, kind) {
    if (!this.engaged || this.state === 'dead' || this.state === 'phase' || this.state === 'intro' || this._hidden) return;
    // (he floats out of the cut)
    if (this.act && this.act.def.dodge && this.act.t < this.act.def.dodgeDur) return;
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
    this.ground.update(dt); this.bolts.update(dt); this.debris.update(dt); this.updateRims(dt); this.updateCasts(dt);
    { const hitP = (dmg, from, big) => this.combat.playerHit(dmg * BOSS_DMG * (this.phase === P2 ? 1.12 : 1), from, { heavy: !!big, knock: big ? 1.6 : 0.8 }), pl = this.engaged && this.state !== 'dead' ? this.player : null;
      this.novas.update(dt, pl, hitP); this.fan.update(dt, pl, hitP); this.orbs.update(dt, pl, ARENA_C.y, hitP); this.updateTornado(dt); }
    // (21:58) hovering / channelling keeps the living wing layer beating even when he is not travelling
    this.model.flyDrive = Math.min(1, this.hover * 1.6 + (this.ireS ? 0.7 : 0) + (this.phase === P2 ? 0.2 : 0));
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
    this.place(); this.model.update(dt * (this.act && this.act.rate || 1));
    // (21:56) clip travel (the planted spear's slide, converted): he moves, the planted spear stays put in the world
    const rd = this.model.rootDelta;
    if (rd.x || rd.y) {
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw), from = this.model.blinkStep ? this.pos.clone() : null;
      this.pos.x += rd.x * c + rd.y * s; this.pos.z += -rd.x * s + rd.y * c;
      // the ascended throw's authored blink onto his planted spear: a fold of light where he was, a streak along the
      // way, a burst where he lands
      if (from) { this.model.blinkStep = 0; this.blinkFlash(from, this.pos); }
    }
    this.place();
    // the spear snapping back to his hand (the authored recalls: the heaven grab, the long combo's catches) - measured
    // relative to him, so his own blinks / teleports never count - is drawn as the spear flying home on a bolt of light
    if (this.model.root.visible) {
      const w = this.model.B('WPN_root_jntBnd'); w.getWorldPosition(_sj); _sj.sub(this.pos);
      if (this._spPrev && _sj.distanceTo(this._spPrev) > Math.max(1.2, 40 * dt)) this.spearRecall(this._spPrev.clone().add(this.pos), _sj.clone().add(this.pos));
      (this._spPrev || (this._spPrev = new THREE.Vector3())).copy(_sj);
    } else this._spPrev = null;
    { const v = dt > 0 && this._pp ? this.pos.clone().sub(this._pp).divideScalar(dt) : V(); (this._pp || (this._pp = V())).copy(this.pos);
      const f = this.fwd(V()), side = v.x * f.z - v.z * f.x, fw = v.x * f.x + v.z * f.z, A = this.act;
      const fly = this.hover > 0.05 && (!A || (A.def && (A.def.dodge || A.recovering))) && v.length() < 12;
      this.bank = THREE.MathUtils.damp(this.bank || 0, fly ? THREE.MathUtils.clamp(-side * 0.06, -0.28, 0.28) : 0, 5, dt);
      this.lean = THREE.MathUtils.damp(this.lean || 0, fly ? THREE.MathUtils.clamp(fw * 0.03, -0.1, 0.2) : 0, 4, dt); }
    this.updateProjectiles(dt); this.updateIre(dt);
    this.updateTrail(dt); this.ambient(dt);
  }
  // (22:48) back to idle from wherever the clip left his body facing: a clip that ends turned (the swoop: 180 deg, having
  // dived past you) hands its heading to him, so the idle does not swing his body round (and he does not stand there
  // facing away while he slowly turns back)
  toIdle(fade) {
    const c = this.model.cur; let D = 0;
    if (c) { D = angDiff(this.model.bodyYaw(this.idleClip(), 0), this.model.bodyYaw(c.name, c.loop ? c.t % c.clip.dur : Math.min(c.t, c.clip.dur))); }
    if (Math.abs(D) > 0.6) { this.yaw += D; this.model.play(this.idleClip(), { fade, yawFix: -D }); }
    else this.model.play(this.idleClip(), { fade });
  }
  idleClip() { return this.phase === P2 && this.model.clips.ascended_idle_01 ? 'ascended_idle_01' : 'idle_01'; }
  place() {
    // keep inside the sanctum
    const dx = this.pos.x - ARENA_C.x, dz = this.pos.z - ARENA_C.z, r = Math.hypot(dx, dz), R = ARENA_R - 1.6;
    if (r > R) { this.pos.x = ARENA_C.x + dx / r * R; this.pos.z = ARENA_C.z + dz / r * R; }
    this.model.root.position.set(this.pos.x, this.pos.y + this.hover, this.pos.z);
    // (23:36) in flight he banks into his sideways drift and leans into his glide (never on his feet, never mid-attack)
    this.model.root.rotation.set(this.lean || 0, this.yaw, this.bank || 0, 'YXZ');
    this.model.physOn = this.model.root.visible; this.model.groundY = this.pos.y;   // always simulating while he is present (rotation-only + clamped: it cannot stretch)
    if (this.rig) this.rig.bigFoe = { active: this.engaged && !this.gone && this.arena.active, pos: this.pos };
    this.model.root.updateMatrixWorld(true);
    // hit target follows the body (the hips, which leave the ground when he flies)
    this.model.bonePos('spine_2_jntBnd', this.target.pos); this.target.pos.y -= 0.35;
    // his glow light sits in FRONT of him and above (was inside the chest: inner faces at ~0 distance gave crunchy
    // artifacts), so it falls down across his front
    this.light.position.copy(this.target.pos); this.light.position.x += Math.sin(this.yaw) * 1.2; this.light.position.z += Math.cos(this.yaw) * 1.2; this.light.position.y += 1.5;
    // dying: his glow fades out with the body (it used to stay on, a light left hanging over the floor where he fell)
    const live = this.gone ? 0 : this.state === 'dead' ? Math.max(0, 1 - this.deathT / 4.5) : 1;
    this.light.intensity = (2.5 + 4 * this.wrath) * live * live;
  }
  // ------------------------------------------------------------------ intro
  intro() {
    this.state = 'intro'; this.engaged = true; this.combat.boss = this;
    if (this.arena.fog) { this.arena.fog.player = this.player; this.arena.fog.raise(); }   // the fog wall seals the gate behind you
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
      this.fx.addShake(0.42);
    }
    // (21:49) the swings he lands with are not empty: each throws a crescent of holy light at you
    if (t > 3.03 && once('w1')) this.castWave(1.25, 70);
    if (t > 3.6 && once('w2')) this.castWave(1.4, 80);
    if (t > 2.45 && once('ring2')) { this.gp.flowBurst(c.clone().setY(c.y + 0.2), 900, 5, 0.7, { ring: true, radius: 0.4, size: 0.002, kind: 19, per: 30 }); }
  }
  // ------------------------------------------------------------------ decision making
  think(dt) {
    const dist = this.dist(); const want = this.faceTo(this.ppos), isP2 = this.phase === P2;
    if (this.state !== 'neutral') { this.state = 'neutral'; this.stateT = 0; this.model.play(this.idleClip(), { fade: 0.3 }); this.moveMode = 'idle'; }
    // (22:48) hugging his back does not work: he wheels round faster when you are close behind him, and if you stay
    // there he blasts you off with a nova out of his body
    const behind = Math.abs(angDiff(this.yaw, want)) > 1.6 && dist < 4.5;
    const off = this.turn(want, behind ? 6.5 : isP2 ? 4.8 : 4.2, dt);
    this._behindT = behind ? (this._behindT || 0) + dt : 0;
    if (this._behindT > 0.6 && (this.cd.backNova || 0) <= 0) { this.cd.backNova = isP2 ? 4 : 6; this._behindT = 0; this.event('nova'); }
    // (21:53) he reads you: a swing winding up at close range is floated out of (once per swing of yours), and
    // answered straight after; a swing that has missed and is still recovering is punished at once
    const pa = this.player.action;
    if (pa && pa !== this._seenAct && dist < 3.8 && this.playerWindingUp() && (this.cd.dodge || 0) <= 0) {
      this._seenAct = pa; if (Math.random() < (isP2 ? 0.6 : 0.4) && this.startDodge()) return;
    }
    const punish = dist < 4.6 && this.playerRecovering();
    // pick an attack after a short beat (punish window after recovery) - only once he is actually facing you
    const minWait = punish || this._counter ? 0.05 : isP2 ? 0.25 : 0.55;
    if (this.stateT > minWait && off < (punish || this._counter ? 0.8 : 0.45) && !this.strafe) {
      const pick = this.choose(dist);
      if (pick) { this._counter = false; this.start(pick); return; }
    }
    // spacing: at mid range he does not just walk in - he hovers off the floor and drifts from side to side, waiting
    // for you to commit (and turns every approach of yours into a read)
    if (!this.strafe && dist > 3.2 && dist < 9 && (this.strafeCd || 0) <= 0 && Math.random() < dt * (isP2 ? 0.9 : 0.55)) {
      const to = this.ppos.clone().sub(this.pos).setY(0).normalize(); let sg = Math.random() < 0.5 ? 1 : -1;
      const test = (g) => { const p = this.pos.clone().addScaledVector(new THREE.Vector3(to.z, 0, -to.x), g * 3); return Math.hypot(p.x - ARENA_C.x, p.z - ARENA_C.z) < ARENA_R - 2.5; };
      if (!test(sg)) sg = -sg;
      if (test(sg)) { this.strafe = { t: 0, dur: 0.9 + Math.random() * 0.9, sg, sp: isP2 ? 4.2 : 3.2 }; this.strafeCd = 2.2 + Math.random() * 2; }
    }
    this.strafeCd = (this.strafeCd || 0) - dt;
    if (this.strafe) {
      const S = this.strafe; S.t += dt; const u = S.t / S.dur, k = Math.sin(Math.PI * Math.min(1, u));
      const to = this.ppos.clone().sub(this.pos).setY(0).normalize(), side = new THREE.Vector3(to.z, 0, -to.x);
      this.pos.addScaledVector(side, S.sg * S.sp * k * dt);
      // (keeps his distance while he reads you)
      if (dist < 3.6) this.pos.addScaledVector(to, -1.5 * k * dt);
      this.hover = THREE.MathUtils.damp(this.hover, 0.45 * k, 10, dt);
      if (this.moveMode !== 'hover') { this.moveMode = 'hover'; this.model.play(this.idleClip(), { fade: 0.3 }); }
      if (Math.random() < dt * 40) this.gp.emit(this.model.bonePos(Math.random() < 0.5 ? 'WNG_L_wing_tip_1_jntBnd' : 'WNG_R_wing_tip_1_jntBnd', V()), side.clone().multiplyScalar(-S.sg * 1.2).add(new THREE.Vector3(0, -0.3, 0)), 0.5 + Math.random() * 0.5, 17, 0.004);
      if (Math.random() < dt * 25) this.gp.emit(this.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.05, (Math.random() - 0.5) * 0.8)), new THREE.Vector3((Math.random() - 0.5) * 2, 0.3, (Math.random() - 0.5) * 2), 0.5, 19, 0.003);
      if (u >= 1) { this.strafe = null; this.stateT = Math.max(this.stateT, minWait); }
      return;
    }
    // otherwise advance. (23:36) walk_01 is a GLIDE (his feet never touch the floor in it) and run_01's planted feet
    // travel 1.95 m/s - driven at 5.2 m/s they skated. So: he glides in on his wings at every range, lifting a little
    // higher the faster he goes, and his speed eases up and down (no instant starts / stops)
    let speed = 0, clip = this.idleClip();
    if (dist > 3.4) { speed = dist > 9 ? 5.4 : 2.2; clip = 'walk_01'; }
    else if (off > 0.5) { speed = 0.35; clip = 'walk_01'; }
    this._spd = THREE.MathUtils.damp(this._spd || 0, speed, speed > (this._spd || 0) ? 2.5 : 4, dt);
    if (this.state === 'neutral') this.hover = THREE.MathUtils.damp(this.hover, clip === 'walk_01' ? 0.12 + this._spd * 0.06 : 0, 4, dt);
    if (this.moveMode !== clip) { this.moveMode = clip; this.model.play(clip, { fade: 0.45 }); }
    if (this._spd > 0.01) { this.fwd(_a); this.pos.addScaledVector(_a, this._spd * dt * (isP2 ? 1.15 : 1)); }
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
  dropMarks() { const A = this.act; if (A && A.marks) { for (const k of A.marks) this.ground.cancel(k); A.marks = null; } }
  force(key) { if (!this.engaged) this.intro(); this.hover = 0; HOLY.uDissolve.value = 0; this.introT = 99; this.act = null; this.ireS = null; this.state = 'neutral'; this.start(key); }
  start(key) {
    const a = ATTACKS[key]; this.cd[key] = a.cd * (this.phase === P2 ? 0.75 : 1);
    if (a.ire) { this.startIre(); return; }
    if (a.blink) { this.startBlink(); return; }
    this.doAct(a, key);
  }
  doAct(def, key) {
    this.dropMarks(); this.strafe = null;
    const clip = this.model.clips[def.clip];
    this.act = { def, key, t: def.t0 || 0, end: def.end || (clip ? clip.dur : 1), hit: new Set(), ev: new Set(), rate: def.rate || (this.phase === P2 && !def.intro && !def.down ? 1.12 : 1), recovering: false };
    if (key !== 'flinch' && key !== 'down' && key !== 'intro' && key !== 'phase' && key !== 'death') this.state = 'attack';
    this.model.play(def.clip, { fade: def.intro ? 0.4 : 0.18, t: def.t0 || 0 });
    if (def.swoop) { this.act.swoopFrom = this.pos.clone(); this.act.swoopTo = null; }
  }
  updateAct(dt) {
    const A = this.act, d = A.def; const rate = A.rate; const t0 = A.t; A.t += dt * rate; const t = A.t;
    (A.pp || (A.pp = V())).copy(this.pos);   // where he was at the start of this frame (the dive's damage is swept)
    // tracking (he turns to follow you only during windups - committed swings don't)
    // wind-ups track you right up to the first strike (so circling his back does not leave him swinging at air), the
    // authored track windows still apply later in combos, and recovery turns slowly to find you again
    let tracked = false;
    const firstHit = d.firstHit ?? (d.firstHit = (Array.isArray(d.moves) && d.moves.length ? d.moves[0][0] : (A.def.hits && A.def.hits[0] ? A.def.hits[0][0] : 0)));
    if (!d.intro && !d.swoop && firstHit > 0.12 && t < firstHit - 0.08) { this.turn(this.faceTo(this.aimPos(Math.min(0.35, (firstHit - t) / rate))), this.phase === P2 ? 5.6 : 4.6, dt); tracked = true; }
    if (!tracked && d.track) for (const [a, b] of d.track) if (t >= a && t <= b) { this.turn(this.faceTo(this.aimPos(0.25)), this.phase === P2 ? 5.2 : 4.2, dt); tracked = true; break; }
    if (!tracked && A.recovering) this.turn(this.faceTo(this.ppos), this.phase === P2 ? 5.2 : 4.4, dt);
    // (22:48) between the authored windows he keeps finding you - slowly, never through a strike itself (a committed
    // swing stays committed) and never through the grand combo's laps / the dive
    if (!tracked && !A.recovering && !d.swoop && !d.dodge && !d.intro && !d.flinch && !d.down && !d.phaseAct && !(d.grand && t > 4.2 && t < 9.4)) {
      const hs = d.hits || d._hits || (d.auto && d.clip ? this.model.meta.clips[d.clip].hits : []) || [];
      if (!hs.some((h) => t > h[0] - 0.06 && t < h[1])) this.turn(this.faceTo(this.ppos), (this.phase === P2 ? 2.2 : 1.6) * (d.grand && t > 9.3 ? 1.6 : 1), dt);
    }
    // lunges toward the target (closing distance), never past it
    if (Array.isArray(d.moves)) for (const [a, b, m] of d.moves) {
      if (t > a && t0 < b) { const span = Math.min(t, b) - Math.max(t0, a); const room = Math.max(0, this.dist() - 1.25); this.fwd(_a); this.pos.addScaledVector(_a, Math.min(room, m * span / (b - a))); }
    }
    // swooping dash: up on the wings, then a dive along a line through where you were
    if (d.swoop) this.swoopMove(t0, t, dt);
    if (d.dodge) this.dodgeMove(t0, t, dt);
    else if (!d.intro && this.hover > 0.001) this.hover = THREE.MathUtils.damp(this.hover, 0, 10, dt);
    // strike windows
    const hits = d.hits ? d.hits : d.auto ? (d._hits || (d._hits = (this.model.meta.clips[d.clip].hits || []).filter((h) => h[2] > 18).map((h) => [h[0], h[1] + 0.03, d.dmg,
      Object.assign({ spd: h[2] }, d.slamAt !== undefined && Math.abs(h[0] - d.slamAt) < 0.06 ? { slam: GRAND_R, heavy: true, crater: GRAND_R } : {})]))) : [];
    // the wind-up: light gathers on the spear's point in the last beat before each blow
    if (!d.intro && !d.flinch && !d.down) for (const h of hits) if (t > h[0] - 0.32 && t < h[0] - 0.02) {
      const p0 = V(), p1 = V(); this.spearSeg(p0, p1); const k = 1 - (h[0] - t) / 0.32;
      for (let i = 0, n = Math.floor(dt * (60 + 220 * k) + Math.random()); i < n; i++) { const a = Math.random() * 6.283, b = (Math.random() - 0.5) * 3, r = 0.6 + Math.random() * 0.9, q = p1.clone().add(new THREE.Vector3(Math.cos(a) * Math.cos(b) * r, Math.sin(b) * r, Math.sin(a) * Math.cos(b) * r)); this.gp.emit(q, p1.clone().sub(q).multiplyScalar(5), 0.18, Math.random() < 0.6 ? 19 : 17, 0.003); }
      break;
    }
    if (d.grand) this.grandFx(t0, t, dt);
    // (22:48) every time the spear is driven into the floor - thrown down, planted, the dive - a huge golden blast
    { const c = this.model.cur, L = c && this.hitKinds[c.name];
      if (L && !d.intro && !d.flinch && !d.down) for (let i = 0; i < L.length; i++) {
        const h = L[i]; if (h.kind !== 'plant' || (A.plants && A.plants.has(i)) || !(c.t >= h.t && c.t - dt * rate * 1.5 < h.t)) continue;
        (A.plants || (A.plants = new Set())).add(i);
        if (A.castT !== undefined && Math.abs(A.castT - h.t) < 0.2) continue;
        const p0 = V(), p1 = V(); this.spearSeg(p0, p1);
        this.holyBlast(p1.clone().setY(this.pos.y), this.phase === P2 ? 6.5 : 5.2, { beams: this.phase === P2 ? 8 : 6, dmg: this.phase === P2 ? 130 : 100 });
      } }
    hits.forEach((h, i) => {
      if (t >= h[0] && t <= h[1] && !A.hit.has(i)) { if (this.strike(h[2], h[3] || {})) A.hit.add(i); }
      if (t >= h[0] && t0 < h[0]) this.strikeFx(h[3] || {}, d);
    });
    // timed events
    if (d.ev) for (const [k, ev] of Object.entries(d.ev)) {
      const at = k === 'auto' ? ((this.model.meta.clips[d.clip].hits || []).reduce((m, h) => (h[2] > m[0] ? [h[2], h[3]] : m), [0, 1])[1]) : +k;
      // the Spear of Heaven: ~0.9 s before the release his sigil marks you and follows where you are heading; at the
      // release it locks, and the spear lands on it as its charge completes
      if (ev === 'release' && !A.ev.has(k)) {
        const aimFrom = Math.max(0, at - 0.9);
        const want = this.ppos.clone().add(this.player.vel.clone().setY(0).multiplyScalar(0.35)); want.y = this.pos.y;
        if (t >= aimFrom && A.aimK === undefined) { A.aimP = want.clone(); A.aimK = this.ground.telegraph(A.aimP, HEAVEN_R, (at - t) / rate + SPEAR_FLIGHT, 1.3); A.marks = [A.aimK]; }
        else if (A.aimK !== undefined) { A.aimP.lerp(want, 1 - Math.exp(-dt * 10)); this.ground.move(A.aimK, A.aimP); }
      }
      if (t >= at && !A.ev.has(k)) { A.ev.add(k); this.event(ev); }
    }
    if (d.down && t > 0.6 && t < A.end - 0.8) this.downFx = true; else this.downFx = false;
    // (22:48) rising from a knockdown he throws you off: a pulse of holy light out of his body
    if (d.down && !A.rise && t > A.end - 0.95) { A.rise = true; this.event('nova'); }
    if (d.dodge && t >= A.end) this.hover = 0;
    if (t >= A.end) {
      if (d.intro) { this.act = null; this.state = 'neutral'; this.stateT = -0.6; this.model.play(this.idleClip(), { fade: 0.4 }); return; }
      if (d.phaseAct) { this.act = null; this.finishPhase(); return; }
      if (!A.recovering) { A.recovering = true; A.recT = 0; this.toIdle(0.35); }
      A.recT += dt;
      if (A.recT >= (d.recover || 0.5) * (this.phase === P2 ? 0.7 : 1)) { this.act = null; this.state = 'neutral'; this.stateT = 0; if (d.down) this.stagger = 0; }
    }
  }
  spearRecall(a, b) {
    this.bolts.strike(a, b, { life: 0.16, width: 0.07, forks: 2, restrikes: 1, jitter: 0.12, gold: 1, depth: 5 });
    this.fx.flashLight(b.clone(), 0xffe6b8, 9, 7, 0.2);
    const d = b.clone().sub(a);
    for (let i = 0; i < 140; i++) {
      const u = Math.random(), p = a.clone().addScaledVector(d, u).add(new THREE.Vector3((Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25));
      this.gp.emit(p, d.clone().multiplyScalar(0.3 + Math.random() * 0.5).add(new THREE.Vector3((Math.random() - 0.5) * 0.8, Math.random() * 0.8, (Math.random() - 0.5) * 0.8)), 0.15 + Math.random() * 0.3, Math.random() < 0.6 ? 19 : 17, 0.002 + Math.random() * 0.003);
    }
  }
  blinkFlash(a, b) {
    const up = new THREE.Vector3(0, 1.2, 0), d = b.clone().sub(a), L = d.length();
    this.fx.flashLight(a.clone().add(up), 0xffe2a8, 10, 9, 0.22); this.fx.flashLight(b.clone().add(up), 0xfff0cc, 14, 10, 0.3);
    for (let i = 0; i < 260; i++) {
      const u = Math.random(), p = a.clone().addScaledVector(d, u).add(new THREE.Vector3((Math.random() - 0.5) * 0.7, 0.2 + Math.random() * 2.2, (Math.random() - 0.5) * 0.7));
      this.gp.emit(p, d.clone().multiplyScalar((0.4 + Math.random() * 0.6) / Math.max(1, L) * 3).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, Math.random() * 1.2, (Math.random() - 0.5) * 1.2)), 0.25 + Math.random() * 0.45, Math.random() < 0.5 ? 17 : 19, 0.003 + Math.random() * 0.004);
    }
    for (let i = 0; i < 120; i++) {
      const th = Math.random() * Math.PI * 2, r = Math.random() * 0.6;
      this.gp.emit(b.clone().add(new THREE.Vector3(Math.cos(th) * r, 0.1 + Math.random() * 2, Math.sin(th) * r)), new THREE.Vector3(Math.cos(th) * (2 + Math.random() * 3), 1 + Math.random() * 2, Math.sin(th) * (2 + Math.random() * 3)), 0.3 + Math.random() * 0.4, Math.random() < 0.6 ? 18 : 22, 0.004);
    }
  }
  // ------------------------------------------------------------------ hitting the player
  spearSeg(p0, p1) {
    const w = this.model.B('WPN_root_jntBnd'); w.updateWorldMatrix(true, false);
    p0.set(0, -1.2, 0).applyMatrix4(w.matrixWorld); p1.set(0, 1.62, 0).applyMatrix4(w.matrixWorld);
  }
  // (00:15) the player's burn / fissure marks in the floor (scorch field), in gold: the boss's power leaves its scars too
  get scorch() { return this.fx.cx && this.fx.cx.scorchField; }
  scorchLine(from, dir, len, { hw = 0.35, speed = 60, heat = 1, life = 0.6, height = 1.2 } = {}) {
    const S = this.scorch; if (!S || len < 0.4) return; const d = new THREE.Vector3(dir.x, 0, dir.z); if (d.lengthSq() < 1e-6) return; d.normalize();
    S.addLine(new THREE.Vector3(from.x, this.pos.y, from.z), this.pos.y, d, { speed, halfWidth: hw, height, holy: true, heat, life, length: len });
  }
  scorchBurst(c, R, { heat = 1, life = 0.7, speed = 20 } = {}) { const S = this.scorch; if (S) S.addBurst(new THREE.Vector3(c.x, this.pos.y, c.z), { radius: R, holy: true, heat, life, speed }); }
  // how far the slash light reaches past the spear's point (metres) - drawn (updateTrail) and struck (strike) alike
  bladeReach(o = {}) { const hv = o.heavy || (o.spd || 0) > 45 ? 1 : 0; return (this.phase === P2 ? 2.0 : 1.4) + 0.6 * hv; }
  strike(dmg, o) {
    if (this._hitTipT !== undefined && this.t - this._hitTipT > 0.05) this._hitTip = null;
    const P = this.player.pos; const q0 = _c.set(P.x, P.y + 0.25, P.z).clone(), q1 = new THREE.Vector3(P.x, P.y + 1.65, P.z);
    let hit = false; const from = this.pos.clone();
    if (o.slam) {
      // the slam lands where its sigil says (A.slamC, predicted when the sigil is laid); otherwise at the spear tip
      const p0 = V(), p1 = V(); this.spearSeg(p0, p1); const c = (this.act && this.act.slamC ? this.act.slamC.clone() : p1.clone()).setY(this.pos.y);
      hit = Math.hypot(P.x - c.x, P.z - c.z) < o.slam + PLAYER_R + 0.25 && P.y < c.y + 1.7; from.copy(c);
    } else if (o.lane) {
      // the dive: everything his body sweeps through this frame (the lane telegraphed under him), and his landing
      const a = this.act && this.act.pp ? this.act.pp : this.pos, b = this.pos;
      const ab = _d.subVectors(b, a).setY(0), L2 = ab.lengthSq(); let u = L2 > 1e-8 ? ((P.x - a.x) * ab.x + (P.z - a.z) * ab.z) / L2 : 0; u = THREE.MathUtils.clamp(u, 0, 1);
      hit = Math.hypot(P.x - (a.x + ab.x * u), P.z - (a.z + ab.z * u)) < o.lane + PLAYER_R + 0.2 && P.y < this.pos.y + 2.0;
    } else if (o.body) {
      hit = this.target.pos.distanceTo(_d.set(P.x, P.y + 1.0, P.z)) < o.body + 0.4;
    } else {
      // (23:58) the cut is what you SEE: the spear plus the burning reach of its slash light past the point (the same
      // reach the slash ribbon is drawn to, + 0.3 m), swept from where the point was last frame (a fast swing never
      // skips past you between frames), a touch wider than the light itself
      const p0 = V(), p1 = V(); this.spearSeg(p0, p1);
      const ax = p1.clone().sub(p0).normalize(), ext = this.bladeReach(o) + 0.3, tip = p1.clone().addScaledVector(ax, ext);
      const root = p0.clone().lerp(p1, 0.3), R = 0.62 + 0.38;
      let sd = segSeg(root, tip, q0, q1);
      if (this._hitTip) { sd = Math.min(sd, segSeg(this._hitTip, tip, q0, q1), segSeg(this._hitTip.clone().lerp(this._hitRoot, 0.5), tip.clone().lerp(root, 0.5), q0, q1)); }
      this._hitTip = tip.clone(); this._hitRoot = root.clone(); this._hitTipT = this.t;
      hit = sd < R;
      if (o.low && P.y > 0.7) hit = false;
    }
    if (!hit) return false;
    const ok = this.combat.playerHit(dmg * BOSS_DMG * (this.phase === P2 ? 1.12 : 1), from, { heavy: o.heavy, knock: o.heavy ? 1.5 : 0.5 });
    if (ok) { this.fx.hitstop = Math.max(this.fx.hitstop, 0.07); this.recentHits = Math.max(0, this.recentHits - 1); }
    return true;
  }
  strikeFx(o, d) {
    const p0 = V(), p1 = V(); this.spearSeg(p0, p1);
    this.castFromStrike(o, d);
    // (23:36) every blow lands with weight: a punch of the camera, a burst of light off the point, fine light thrown off
    // along the stroke
    if (!(d && (d.intro || d.flinch || d.down))) {
      const hv = o.heavy || (o.spd || 0) > 45, P2b = this.phase === P2;
      this.fx.addShake((hv ? 0.2 : 0.11) * (P2b ? 1.25 : 1)); if (this.rig && this.rig.boom && hv) this.rig.boom(0.35, 2.5);
      this.fx.flashLight(p1.clone(), 0xffe0a8, hv ? 16 : 9, 8, 0.16);
      const vv = p1.clone().sub(this.trail.prevTip || p1).multiplyScalar(40); if (vv.length() > 22) vv.setLength(22);
      for (let i = 0; i < (hv ? 90 : 45); i++) this.gp.emit(p0.clone().lerp(p1, 0.4 + Math.random() * 0.8), vv.clone().multiplyScalar(0.3 + Math.random() * 0.6).add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 2)), 0.2 + Math.random() * 0.3, Math.random() < 0.5 ? 19 : 18, 0.0025 + Math.random() * 0.002);
    }
    // a flash of holy light rides the spear's edge as it strikes
    this.gp.flowBurst(p1, 260, 3.5, 0.45, { radius: 0.06, size: 0.0018, kind: 19, per: 16 });
    for (let i = 0; i < 8; i++) this.gp.emit(p1.clone(), new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 2, (Math.random() - 0.5) * 4), 0.2 + Math.random() * 0.2, 18, 0.005);
    if (o.crater) { const c = (this.act && this.act.slamC ? this.act.slamC.clone() : p1.clone()).setY(this.pos.y); this.craterFx(c, o.crater); this.holyBlast(c.clone(), this.phase === P2 ? 9 : 7.5, { beams: 10, dmg: 70, scar: false, beamDmg: 0.8, beamLen: 18 }); this.holyBlast(c.clone(), 3, { beams: 0, dmg: 0, scar: false, dur: 0.3 }); return; }
    if (o.slam) { const c = (this.act && this.act.slamC ? this.act.slamC.clone() : p1.clone()).setY(this.pos.y); this.slamFx(c, o.slam); this.holyBlast(c.clone(), o.slam * 1.9, { beams: this.phase === P2 ? 8 : 6, dmg: 60, scar: false, beamDmg: 0.8, beamLen: 14 }); }
    if ((o.spd || 0) > 45 || o.heavy) {
      // a heavy cut: the burning blade throws a fan of embers and gold crackle off its edge; low cuts chip the floor
      const v = p1.clone().sub(this.trail.prevTip || p1).multiplyScalar(30); if (v.length() > 18) v.setLength(18);
      for (let i = 0; i < 8; i++) this.gp.emit(p0.clone().lerp(p1, 0.5 + Math.random() * 0.7), v.clone().multiplyScalar(0.1 + Math.random() * 0.25).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 1.2)), 0.25 + Math.random() * 0.3, 19, 0.004 + Math.random() * 0.004);   // a flare of light on the cut (stays on it)
      for (let i = 0; i < 3; i++) this.bolts.strike(p1.clone(), p1.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.4, (Math.random() - 0.3) * 1.4, (Math.random() - 0.5) * 2.4)), { life: 0.16, width: 0.03, forks: 1, restrikes: 1, jitter: 0.3, gold: 1, depth: 4 });
      if (p1.y < this.pos.y + 0.9) { this.debris.burst(p1.clone(), 8, { speed: 3, up: 3, size: 0.06, groundY: this.pos.y, heat: 0.5, life: 3 }); this.smoke(p1.clone().setY(this.pos.y), 14, 0.6, 1.5); }
    }
  }
  // a tongue of holy fire as a stream of fine burning points (no flame sprites on the floor - standing order 23:34):
  // a cluster of hot embers + motes sharing one upward velocity, which the curl flow threads into a licking ribbon
  fireTongue(p, up, life, n = 9, spread = 0.07) {   // (gp.emit copies the vectors: two scratch vectors, no garbage)
    const vx = (Math.random() - 0.5) * 0.5, vz = (Math.random() - 0.5) * 0.5, q = _tq, v = _tv;
    for (let i = 0; i < n; i++) this.gp.emit(q.set(p.x + (Math.random() - 0.5) * spread, p.y + Math.random() * 0.06, p.z + (Math.random() - 0.5) * spread),
      v.set(vx + (Math.random() - 0.5) * 0.25, up + (Math.random() - 0.5) * 0.4, vz + (Math.random() - 0.5) * 0.25), life * (0.6 + Math.random() * 0.6), Math.random() < 0.6 ? 22 : 17, 0.0018 + Math.random() * 0.0022);
  }
  // dark smoke puffs rolling out along the floor (soft dark field particles)
  smoke(c, n, r0, speed, life = 1.6) {
    // rock dust driven out along the floor by the shockwave: clusters of fine grains (4.03, like the World Splitter's
    // stone dust) that the curl flow threads into streams hugging the ground - filaments with gaps, never big pale wisps
    // (the old kind-4 wisps read as white smudges / confetti on the PC captures)
    const ns = Math.random() * 6.28, fr = this.gp.forceRed; this.gp.forceRed = null;
    for (let i = 0, N = Math.round(n * 1.2); i < N; i++) {
      const a = Math.random() * 6.28, st = 0.5 + 0.5 * Math.sin(a * 7 + ns + Math.sin(a * 3 + ns) * 1.5); if (Math.random() > 0.25 + 0.75 * st) continue;
      const r = r0 * (0.4 + Math.random() * 0.8), sp = speed * (0.6 + Math.random() * 0.9), l = life * (0.45 + Math.random() * 0.35);
      const cx = c.x + Math.cos(a) * r, cz = c.z + Math.sin(a) * r, cy = c.y + 0.03 + Math.pow(Math.random(), 2) * 0.3;
      const vx = Math.cos(a) * sp, vy = 0.12 + Math.random() * 0.35, vz = Math.sin(a) * sp;
      for (let m = 0; m < 12; m++) this.gp.emit(_tq.set(cx + (Math.random() - 0.5) * 0.16, cy + (Math.random() - 0.5) * 0.08, cz + (Math.random() - 0.5) * 0.16), _tv.set(vx + (Math.random() - 0.5) * 0.6, vy + (Math.random() - 0.5) * 0.24, vz + (Math.random() - 0.5) * 0.6), l * (0.8 + Math.random() * 0.4), 4.03, 0.008 + Math.random() * 0.007);
    }
    this.gp.forceRed = fr;
  }

  // the grand slam: a blinding white-gold flash, then a scorched crater (HolyGround type 4: char, embers, molten cracks,
  // gold fissures, a burning rim; it cools to grey plates that break away), rock debris, fire on the rim, smoke
  craterFx(c, R) {
    const gy = this.pos.y; c.y = gy; this.act && (this.act.craterC = c.clone(), this.act.craterR = R);
    this.ground.crater(c, R, 11, 1); this.scorchBurst(c, R * 1.1, { heat: 1.2, life: 1.0, speed: 24 });
    this.fx.flashLight(c.clone().setY(gy + 1.4), 0xfff0d0, 14, R * 1.8, 0.3);
    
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
        if (Math.random() < 0.75) this.fireTongue(p, 1.0 + Math.random() * 1.6, 0.35 + Math.random() * 0.45, Math.round(5 + 7 * big));
        else this.gp.emit(p, new THREE.Vector3((Math.random() - 0.5) * 1.5, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 1.5), 0.6 + Math.random() * 0.8, 22, 0.002 + Math.random() * 0.002);
      }
    }
    this.rims = this.rims.filter((q) => this.t - q.t0 < 2.6);
  }
  // per-frame choreography of the grand combo (see ATTACKS.grand)
  grandFx(t0, t, dt) {
    const A = this.act, at = (x) => t >= x && t0 < x, gy = this.pos.y, d0slam = A.def.slamAt;
    // wind-up: gold crackle on the floor around him and up the spear
    if (t > 0.25 && t < 1.3 && Math.random() < dt * 16) {
      const a = Math.random() * 6.28, r = 0.8 + Math.random() * 2.2; const p = this.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.04, Math.sin(a) * r));
      this.bolts.strike(p, p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.6, 0, (Math.random() - 0.5) * 1.6)), { life: 0.14, width: 0.025, forks: 1, restrikes: 1, jitter: 0.3, gold: 1, depth: 4 });
      if (Math.random() < 0.4) { const p0 = V(), p1 = V(); this.spearSeg(p0, p1); this.bolts.strike(p1.clone(), p0.clone().lerp(p1, 0.4), { life: 0.12, width: 0.02, forks: 1, restrikes: 1, jitter: 0.25, gold: 1, depth: 4 }); }
    }
    // the dive slam's sigil: laid as he takes off, it follows where the planted spear will land (his own drift and lunge
    // included) and the slam lands exactly on it (strike / craterFx use A.slamC)
    if (t >= 4.3 && t < d0slam) {
      const f = this.fwd(V()), r = new THREE.Vector3(f.z, 0, -f.x);
      const rem = Math.min(Math.max(0, this.dist() - 1.25), 1.8 * THREE.MathUtils.clamp((5.05 - Math.max(t, 4.8)) / 0.25, 0, 1));
      const want = this.pos.clone().addScaledVector(r, GRAND_SLAM[0]).addScaledVector(f, GRAND_SLAM[1] + rem); want.y = gy;
      if (!A.slamC) { A.slamC = want; A.slamK = this.ground.telegraph(A.slamC, GRAND_R, (d0slam - t) / A.rate, 1.4); A.marks = [A.slamK]; }
      else { A.slamC.lerp(want, 1 - Math.exp(-dt * 12)); this.ground.move(A.slamK, A.slamC); }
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
    if (t > 5.15 && t < 9.35) this.cycloneFx(t, dt);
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
      if (Math.abs(r - A.craterR) < 2.4 && h.y < gy + 3.2 && Math.abs(Math.sin(Math.floor(Math.atan2(dz, dx) * 2.2) * 12.9898) * 43758.5) % 1 > 0.35) {   // flares in separate patches as he passes, never a continuous ring
        const a0 = Math.atan2(dz, dx);
        for (let i = 0, n = Math.floor(dt * 120 + Math.random()); i < n; i++) { const a = a0 + (Math.random() - 0.6) * 0.3, rr = A.craterR * (0.88 + Math.random() * 0.14); this.fireTongue(new THREE.Vector3(A.craterC.x + Math.cos(a) * rr, gy + 0.05, A.craterC.z + Math.sin(a) * rr), 1.5 + Math.random() * 2.4, 0.45 + Math.random() * 0.5, 10); }
        if (Math.random() < dt * 6) this.fx.flashLight(h.clone().setY(gy + 0.8), 0xffc880, 8, 6, 0.3);
      }
    }
    // the spear torn back out of the crater / out of the floor
    if (at(9.3) || at(12.73)) { const p0 = V(), p1 = V(); this.spearSeg(p0, p1); this.gp.flowBurst(p1.clone(), 400, 5, 0.5, { radius: 0.1, size: 0.002, kind: 19, per: 20 }); this.debris.burst(p1.clone().setY(gy), 10, { speed: 2.5, up: 4, size: 0.07, groundY: gy, heat: 0.7, life: 3 }); }
    // the hurled spear strikes the floor: a bright impact, a small burning mark
    if (at(11.97)) {
      const p0 = V(), p1 = V(); this.spearSeg(p0, p1); const c = p1.clone().setY(gy);
      this.ground.crater(c, 1.3, 4.5, 0.8);
      this.fx.flashLight(c.clone().setY(gy + 0.8), 0xfff0d0, 22, 8, 0.35);  this.fx.addShake(0.25);
      this.gp.flowBurst(c.clone().setY(gy + 0.2), 700, 6, 0.45, { ring: true, radius: 0.2, size: 0.0022, kind: 19, per: 30 });
      this.debris.burst(c, 14, { speed: 3, up: 4, size: 0.08, groundY: gy, heat: 0.9, life: 3.5 }); this.smoke(c, 24, 0.5, 1.6, 1.4);
    }
  }
  slamFx(c, R = 3.2) {
    this.ground.crater(c, R, 8, 0.9);
    this.debris.burst(c, 18, { speed: 4, up: 5, size: 0.11, ring: 0.6, groundY: this.pos.y, heat: 0.8, life: 4 }); this.smoke(c, 40, 1.5, 2.2, 1.6);
    for (let i = 0; i < 5; i++) { const a = Math.random() * 6.28; this.bolts.strike(c.clone().setY(c.y + 0.1), c.clone().add(new THREE.Vector3(Math.cos(a) * (2 + Math.random() * 2), 0.1, Math.sin(a) * (2 + Math.random() * 2))), { life: 0.3, width: 0.07, forks: 2, jitter: 0.25 }); }
    this.gp.flowBurst(c.clone().setY(c.y + 0.2), 900, 7, 0.7, { ring: true, radius: 0.4, size: 0.0022, kind: 19, per: 30 });
    this.fx.flashLight(c.clone().setY(c.y + 1), 0xffe2b0, 14, 8, 0.3); this.fx.addShake(0.32);
  }
  // ------------------------------------------------------------------ holy waves + lances (21:49)
  // every heavy cut (and every cut once ascended) throws its power out: a sweep launches a travelling crescent of holy
  // light along the swing, a thrust fires a lance of light along the spear. Phase two: huge cleaving versions.
  // (22:48) what each authored strike IS, read off the spear's own path at the strike's peak (meta tip / butt per frame):
  // thrust (the point drives along the shaft), plant (a thrust that buries the point in the floor), slam (the spear
  // comes down onto the floor), slash (everything else). Slashes throw waves, thrusts fire beams, slams and plants
  // detonate (a sphere of holy light + a fan of beams).
  classifyHits(meta) {
    const out = {};
    for (const [k, c] of Object.entries(meta.clips)) {
      if (!c.hits || !c.tip || !c.butt) continue;
      const tip = (f) => new THREE.Vector3(c.tip[f * 3], c.tip[f * 3 + 1], c.tip[f * 3 + 2]), butt = (f) => new THREE.Vector3(c.butt[f * 3], c.butt[f * 3 + 1], c.butt[f * 3 + 2]);
      const F = c.tip.length / 3;
      out[k] = c.hits.map((h) => {
        const f = THREE.MathUtils.clamp(Math.round(h[3] * 30), 1, F - 2), v = tip(f + 1).sub(tip(f - 1)).multiplyScalar(15), sp = v.length();
        const ax = tip(f).sub(butt(f)).normalize(), al = Math.abs(v.dot(ax)) / (sp + 1e-9), end = tip(Math.min(F - 1, f + 3)).y;
        const kind = al > 0.65 ? (end < 0.05 ? 'plant' : 'thrust') : (v.y < -0.5 * sp && end < 0.35 ? 'slam' : 'slash');
        return { t: h[3], kind, spd: h[2] };
      });
    }
    return out;
  }
  strikeKind(o) {
    if (o.slam || o.crater) return 'slam';
    const c = this.model.cur; if (!c) return 'slash'; const L = this.hitKinds[c.name]; if (!L) return 'slash';
    let best = null, bd = 0.25; for (const h of L) { const d = Math.abs(h.t - c.t); if (d < bd) { bd = d; best = h; } }
    return best ? best.kind : 'slash';
  }
  castFromStrike(o, d) {
    if (this.act && this.model.cur) this.act.castT = this.model.cur.t;
    if (o.lane || (d && (d.intro || d.flinch || d.down))) return;
    const isP2 = this.phase === P2, heavy = o.heavy || (o.spd || 0) > 45, kind = this.strikeKind(o);
    const p0 = V(), p1 = V(); this.spearSeg(p0, p1);
    const prev = this.trail.prevTip || p1; const v = p1.clone().sub(prev);
    const axis = p1.clone().sub(p0).normalize(); const f = this.faceTo(this.aimPos(Math.min(1.2, this.dist() / 17))), fwd = new THREE.Vector3(Math.sin(f), 0, Math.cos(f));
    if (kind === 'slam' || kind === 'plant') {
      // (those have their own blast at the telegraphed spot: strikeFx -> holyBlast)
      if (o.crater || o.slam) return;
      this.holyBlast(p1.clone().setY(this.pos.y), isP2 ? 6.5 : 4.8, { beams: isP2 ? 8 : 5, dmg: isP2 ? 140 : 110 });
    } else if (kind === 'thrust') {
      const dir = new THREE.Vector3(axis.x, 0, axis.z); if (dir.lengthSq() < 0.2 || dir.clone().normalize().dot(fwd) < 0.5) dir.copy(fwd); dir.normalize();
      this.fireLance(p1.clone().setY(Math.max(p1.y, this.pos.y + 0.9)), dir, isP2 ? 26 : 16, isP2 ? 0.5 : 0.34, isP2 ? 130 : 95, isP2 ? 0.6 : 0.45);
      // the thrust itself: a spike of searing light driven out past the point
      this.gp.flowBurst(p1.clone(), 700, 9, 0.35, { radius: 0.05, size: 0.0018, kind: 19, per: 20 });
    } else {
      if ((o.spd || 0) < 20 && !heavy && !isP2) return;
      const o0 = p0.clone().lerp(p1, 0.6); o0.y = Math.max(o0.y, this.pos.y + 0.75); o0.addScaledVector(fwd, 0.6);
      this.waves.launch(o0, fwd, v.lengthSq() > 1e-8 ? v.normalize() : new THREE.Vector3(0, 1, 0), { scale: isP2 ? 2.2 : 1.5, speed: isP2 ? 19 : 16, range: isP2 ? 30 : 20, dmg: isP2 ? 115 : 85, groundY: this.pos.y });
      // the crescent grinds a burning cut along the floor as it flies (opening at its speed)
      this.scorchLine(o0, fwd, isP2 ? 26 : 17, { hw: isP2 ? 0.42 : 0.3, speed: isP2 ? 19 : 16, heat: 0.85, life: 0.45, height: o0.y - this.pos.y + 1.0 });
      if (isP2 || heavy) this.fx.addShake(0.12);
    }
  }
  // a slam / plant / blast: a sphere of holy light swelling out over the floor (its front is the damage), a fan of
  // beams racing out along the floor, a blinding flash, a burnt scar
  // (23:05) a holy SHOCKWAVE, no beams: a white-hot core sphere snapping out, the great sphere of light behind it (its
  // front is the damage), a wall of golden wind and stone dust blasted out along the floor
  holyBlast(c, R, { beams = 0, dmg = 110, dur = 0.55, beamLen = 14, beamDmg = 0.7, delayBeams = 0.08, scar = true } = {}) {
    const gy = this.pos.y; c.y = gy; beams = 0;
    this.novas.spawn(c, R, dur, dmg, { big: R > 4 });
    this.scorchBurst(c, Math.min(R * 0.6, 6), { heat: 1.1, life: R > 5 ? 0.9 : 0.6, speed: R / dur });
    this.novas.spawn(c, R * 0.42, dur * 0.45, 0, { squash: 0.85, big: false });
    for (let i = 0, N = Math.round(60 + R * 22); i < N; i++) {
      const a = Math.random() * 6.283, v = (R / dur) * (0.7 + Math.random() * 0.5), p = c.clone().add(new THREE.Vector3(Math.cos(a) * 0.5, 0.15 + Math.random() * 0.9, Math.sin(a) * 0.5));
      for (let m = 0; m < 8; m++) this.gp.emit(_tq.set(p.x + (Math.random() - 0.5) * 0.3, p.y + (Math.random() - 0.5) * 0.2, p.z + (Math.random() - 0.5) * 0.3), _tv.set(Math.cos(a) * v, 0.6 + Math.random() * 1.2, Math.sin(a) * v), 0.7 + Math.random() * 0.6, 4.08, 0.016 + Math.random() * 0.014);
    }
    const a0 = Math.random() * 6.283;
    for (let i = 0; i < beams; i++) { const a = a0 + i / beams * 6.283; this.fan.fire(c.clone().setY(gy + 0.55), new THREE.Vector3(Math.sin(a), -0.02, Math.cos(a)), beamLen, 0.3, 0.55, dmg * beamDmg, { delay: delayBeams + i * 0.015, arenaC: ARENA_C, arenaR: ARENA_R }); }
    if (scar) this.ground.scar(c.clone(), R * 0.55, 12, 1.2);
    this.debris.burst(c, 26, { speed: 5, up: 6, size: 0.12, ring: 0.6, groundY: gy, heat: 0.9, life: 4 }); this.smoke(c, 50, 1.2, 4, 1.8);
    for (let i = 0; i < 6; i++) { const a = Math.random() * 6.28; this.bolts.strike(c.clone().setY(gy + 0.1), c.clone().add(new THREE.Vector3(Math.cos(a) * R * 0.8, 0.1, Math.sin(a) * R * 0.8)), { life: 0.35, width: 0.07, forks: 2, jitter: 0.25, gold: 1 }); }
    this.fx.post.flash = Math.max(this.fx.post.flash || 0, 0.04);
  }
  castWave(scale = 1.2, dmg = 80) {
    const p0 = V(), p1 = V(); this.spearSeg(p0, p1); const f = this.faceTo(this.ppos), fwd = new THREE.Vector3(Math.sin(f), 0, Math.cos(f));
    const o0 = p0.clone().lerp(p1, 0.6); o0.y = Math.max(o0.y, this.pos.y + 0.8); o0.addScaledVector(fwd, 0.6);
    const along = p1.clone().sub(this.trail.prevTip || p0); if (along.lengthSq() < 1e-6) along.set(1, 0.3, 0);
    this.waves.launch(o0, fwd, along.normalize(), { scale, speed: 15, range: 18, dmg, groundY: this.pos.y });
  }
  fireLance(from, dir, L, w, dmg, dur) {
    const gy = this.pos.y; let len = L;
    // it ends on the sanctum wall
    for (let k = 0; k < 40; k++) { const ex = from.x + dir.x * len - ARENA_C.x, ez = from.z + dir.z * len - ARENA_C.z; if (Math.hypot(ex, ez) < ARENA_R - 0.6 || len < 2) break; len -= 0.6; }
    this.lanceS = { from, to: from.clone().addScaledVector(dir, len), dir, w, dmg, t: 0, dur, hit: false, big: L > 15, gy };
    this.scorchLine(from, dir, len, { hw: L > 15 ? 0.5 : 0.32, speed: 90, heat: L > 15 ? 1.15 : 0.9, life: L > 15 ? 0.7 : 0.45, height: from.y - gy + 0.4 });
    this.fx.flashLight(from.clone(), 0xfff0d0, L > 15 ? 18 : 11, 9, 0.22); this.fx.addShake(L > 15 ? 0.25 : 0.12);
    if (L > 15) this.ground.slashMark(from.clone().lerp(this.lanceS.to, 0.5).setY(gy), len * 0.5, Math.atan2(dir.z, dir.x), 7, 1);
  }
  updateCasts(dt) {
    const hitP = (dmg, from) => this.combat.playerHit(dmg * BOSS_DMG * (this.phase === P2 ? 1.12 : 1), from, { knock: 0.9 });
    this.waves.update(dt, this.engaged && this.state !== 'dead' ? this.player : null, hitP, ARENA_C, ARENA_R);
    const S = this.lanceS;
    if (!S) { if (this.lance.mesh.visible) this.lance.set(this.pos, this.pos, 0.1, 0, this.t); return; }
    S.t += dt; const k = S.t / S.dur;
    const I = k < 0.12 ? k / 0.12 : Math.max(0, 1 - (k - 0.12) / 0.88) ** 1.5;
    this.lance.hitK = 0.8; this.lance.set(S.from, S.to, S.w * (0.7 + 0.5 * Math.min(1, k * 4)), I * 1.4, this.t);
    if (!S.hit && I > 0.5) {
      const P = this.ppos; if (segSeg(S.from, S.to, new THREE.Vector3(P.x, P.y + 0.3, P.z), new THREE.Vector3(P.x, P.y + 1.6, P.z)) < S.w + 0.55) { S.hit = true; hitP(S.dmg, S.from); }
    }
    if (S.big && Math.random() < dt * 30) { const p = S.from.clone().lerp(S.to, Math.random()).setY(S.gy + 0.04); this.fireTongue(p, 1.2 + Math.random() * 1.6, 0.4 + Math.random() * 0.4, 7); }
    if (k >= 1) { this.lanceS = null; this.lance.set(this.pos, this.pos, 0.1, 0, this.t); }
  }
  // the dive pelts the floor with holy fire: bolts of fire raining down along his path, each landing as he passes
  peltLane(from, to, tNow, rate) {
    const inv = (u) => { let a = 0, b = 1; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (m * m * (3 - 2 * m) < u) a = m; else b = m; } return (a + b) / 2; };
    const dir = to.clone().sub(from).setY(0); const L = dir.length(); dir.normalize(); const side = new THREE.Vector3(dir.z, 0, -dir.x);
    const n = Math.max(6, Math.round(L / 1.3));
    for (let i = 0; i <= n; i++) {
      const u = i / n, tt = 2.4 + 0.46 * inv(u);
      for (let j = 0; j < 2; j++) {
        const p = from.clone().lerp(to, u).addScaledVector(side, (Math.random() - 0.5) * 3.4).addScaledVector(dir, (Math.random() - 0.5) * 0.8); p.y = this.pos.y;
        const at = this.t + Math.max(0, (tt - tNow) / rate) + Math.random() * 0.12 + j * 0.09;
        this.later.push({ at: at - 0.14, fn: () => this.peltFall(p) }); this.later.push({ at, fn: () => this.peltHit(p) });
      }
    }
    // the rain keeps falling a moment behind him
    for (let i = 0; i < 8; i++) { const u = Math.random(), p = from.clone().lerp(to, u).addScaledVector(side, (Math.random() - 0.5) * 4); p.y = this.pos.y; const at = this.t + (2.86 - tNow) / rate + 0.1 + Math.random() * 0.5; this.later.push({ at: at - 0.14, fn: () => this.peltFall(p) }); this.later.push({ at, fn: () => this.peltHit(p) }); }
  }
  peltFall(p) {   // a falling bolt of holy fire: a streak of burning points dropping onto the spot
    const top = p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 4.5 + Math.random() * 2, (Math.random() - 0.5) * 1.5)); const v = p.clone().sub(top).multiplyScalar(1 / 0.14);
    for (let i = 0; i < 26; i++) { const q = top.clone().lerp(p, Math.random() * 0.25); this.gp.emit(q, v.clone().multiplyScalar(0.9 + Math.random() * 0.2).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6)), 0.14 + Math.random() * 0.05, Math.random() < 0.5 ? 19 : 22, 0.003 + Math.random() * 0.003); }
  }
  peltHit(p) {
    const gy = this.pos.y; p.y = gy; this.scorchBurst(p, 0.8, { heat: 1, life: 0.35, speed: 18 });
    this.ground.scar(p, 0.75 + Math.random() * 0.35, 7, 0.9);
    for (let i = 0; i < 4; i++) { const a = Math.random() * 6.28, r = Math.random() * 0.45; this.fireTongue(new THREE.Vector3(p.x + Math.cos(a) * r, gy + 0.03, p.z + Math.sin(a) * r), 1.4 + Math.random() * 2.2, 0.45 + Math.random() * 0.45, 10, 0.1); }
    this.gp.flowBurst(p.clone().setY(gy + 0.15), 220, 3.2, 0.4, { ring: true, radius: 0.15, size: 0.0019, kind: 19, per: 16 });
    for (let i = 0; i < 14; i++) { const a = Math.random() * 6.28, v = 2 + Math.random() * 4; this.gp.emit(p.clone().setY(gy + 0.1), new THREE.Vector3(Math.cos(a) * v, 1.5 + Math.random() * 3, Math.sin(a) * v), 0.3 + Math.random() * 0.4, 18, 0.0025); }
    if (Math.random() < 0.5) this.debris.burst(p.clone(), 4, { speed: 2.5, up: 3, size: 0.05, groundY: gy, heat: 0.9, life: 2.5 });
    this.fx.flashLight(p.clone().setY(gy + 0.6), 0xffc070, 7, 4.5, 0.2);
    const P = this.ppos; if ((this._peltT || 0) < this.t && Math.hypot(P.x - p.x, P.z - p.z) < 1.3 + PLAYER_R && P.y < gy + 1.9) { this._peltT = this.t + 0.45; this.combat.playerHit(55 * BOSS_DMG, p, { knock: 0.5 }); }
  }
  // the grand combo's laps (spear planted): his body trails holy fire and a cyclone of holy fire spins round the crater
  cycloneFx(t, dt) {
    const A = this.act, gy = this.pos.y, C = A.craterC || this.pos, R = A.craterR || GRAND_R;
    const h = this.model.bonePos('hip_jntBnd', V());
    const prev = A._cyH || h.clone(); const mv = h.clone().sub(prev); A._cyH = h.clone();
    const spin = A._spin ?? (A._spin = 1); if (mv.lengthSq() > 1e-6) { const rx = prev.x - C.x, rz = prev.z - C.z; A._spin = Math.sign(rx * mv.z - rz * mv.x) || A._spin; }
    const ramp = THREE.MathUtils.smoothstep(t, 5.15, 5.9) * (1 - THREE.MathUtils.smoothstep(t, 8.9, 9.35));
    // (22:48) the laps raise a golden tornado that fills the sanctum: a band of whirling light from the eye round the
    // spear out past his lap - stand in the eye or get clear of its outer wall
    if (!this.tornado) this.tornado = { c: C.clone().setY(gy), r0: 3.0, r1: Math.min(ARENA_R - 6, 13.5), spin: A._spin, ramp: 0, tickT: 0, acc: 0 };
    this.tornado.spin = A._spin; this.tornado.want = ramp; this.tornado.until = this.t + 0.1;
    // the cyclone: burning points racing round the crater, rising as they go
    for (let i = 0, n = Math.floor(dt * 200 * ramp + Math.random()); i < n; i++) {
      const a = Math.random() * 6.283, r = R * (0.55 + Math.random() * 1.15), y = gy + 0.05 + Math.pow(Math.random(), 1.6) * 5.5;
      const tx = -Math.sin(a) * A._spin, tz = Math.cos(a) * A._spin, sp = 6 + Math.random() * 6;
      this.gp.emit(_tq.set(C.x + Math.cos(a) * r, y, C.z + Math.sin(a) * r), _tv.set(tx * sp - Math.cos(a) * 0.8, 1.2 + Math.random() * 2.8, tz * sp - Math.sin(a) * 0.8), 0.45 + Math.random() * 0.6, Math.random() < 0.55 ? 22 : Math.random() < 0.6 ? 19 : 17, 0.0024 + Math.random() * 0.003);
    }
    if (ramp > 0.3 && Math.random() < dt * 22) { const a = Math.random() * 6.283, r = R * (0.7 + Math.random() * 0.7); this.fireTongue(new THREE.Vector3(C.x + Math.cos(a) * r, gy + 0.04, C.z + Math.sin(a) * r), 2.0 + Math.random() * 2.5, 0.5 + Math.random() * 0.5, 12, 0.12); }
    // his trailing flames: off the body and wing tips, streaming back along his path
    const back = mv.lengthSq() > 1e-8 ? mv.clone().normalize().multiplyScalar(-4) : new THREE.Vector3();
    for (const b of ['hip_jntBnd', 'WNG_L_wing_tip_1_jntBnd', 'WNG_R_wing_tip_1_jntBnd', 'spine_2_jntBnd']) {
      const q = this.model.bonePos(b, V()); for (let i = 0, n = Math.floor(dt * 160 * ramp + Math.random()); i < n; i++) this.gp.emit(q.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4)), back.clone().multiplyScalar(0.5 + Math.random() * 0.6).add(new THREE.Vector3((Math.random() - 0.5), 1 + Math.random() * 1.5, (Math.random() - 0.5))), 0.3 + Math.random() * 0.4, Math.random() < 0.65 ? 22 : 19, 0.003 + Math.random() * 0.003);
    }
    if (ramp > 0.5 && Math.random() < dt * 5) this.fx.flashLight(h.clone(), 0xffc070, 10, 7, 0.3);
    // engulfed: the burning body passing through you
    const P = this.ppos; if (ramp > 0.3 && (this._cyT || 0) < this.t && Math.hypot(P.x - h.x, P.z - h.z) < 1.8 && h.y < gy + 3.4) { this._cyT = this.t + 0.7; this.combat.playerHit(70 * BOSS_DMG, h.clone(), { knock: 1.0, heavy: true }); }
  }
  updateTornado(dt) {
    const T = this.tornado; if (!T) return;
    if (this.t > T.until || this.state === 'dead') T.want = 0;
    T.ramp = THREE.MathUtils.damp(T.ramp, T.want, T.want > T.ramp ? 3 : 2.2, dt);
    if (T.ramp < 0.01 && T.want === 0) { this.tornado = null; if (this.gp.vortex) this.gp.vortex.uVortex.value.w = 0; return; }
    if (this.gp.vortex) this.gp.vortex.uVortex.value.set(T.c.x, T.c.y, T.c.z, T.spin);
    const gy = T.c.y, gp = this.gp, sp = T.spin;
    // (23:04) golden WIND, not sparks: gusts of gold air (4.08, the curl flow threads them into coherent streams) with
    // bright filaments of light running inside them, whirling round the eye, climbing and flaring wider as they rise
    // laid along six spiral arms that turn with the wind, so the whole storm reads as one vortex
    T.acc += dt * 380 * T.ramp; let n = Math.min(60, Math.floor(T.acc)); T.acc -= n; T.rot = (T.rot || 0) + dt * 0.9 * sp;
    for (; n > 0; n--) {
      const u = Math.random(), h = Math.pow(Math.random(), 1.2) * 11, r = T.r0 + (T.r1 - T.r0) * u + h * 0.3;
      const arm = Math.floor(Math.random() * 6), a = T.rot + arm * 1.047 + sp * u * 2.4 + h * 0.08 * sp + (Math.random() - 0.5) * 0.22;
      const vt = 7 + h * 0.6 + Math.random() * 2, vy = 0.8 + Math.random() * 1.2, fil = Math.random() < 0.35;
      for (let m = 0; m < 16; m++) {
        const aa = a - (m / 16) * 0.25 * sp, rr = r + (Math.random() - 0.5) * 0.25, yy = gy + 0.08 + h + (Math.random() - 0.5) * 0.2;
        const txx = -Math.sin(aa) * sp, tzz = Math.cos(aa) * sp;
        gp.emit(_tq.set(T.c.x + Math.cos(aa) * rr, yy, T.c.z + Math.sin(aa) * rr), _tv.set(txx * vt - Math.cos(aa) * 0.7, vy, tzz * vt - Math.sin(aa) * 0.7), fil ? 0.7 + Math.random() * 0.5 : 1.1 + Math.random() * 0.7, fil ? 19 : 4.08, fil ? 0.003 + Math.random() * 0.002 : 0.014 + Math.random() * 0.012);
      }
    }
    // dust swept up off the floor at its foot
    for (let i = 0, m = Math.floor(dt * 260 * T.ramp + Math.random()); i < m; i++) { const a = Math.random() * 6.283, r = T.r0 + Math.random() * (T.r1 - T.r0); gp.emit(_tq.set(T.c.x + Math.cos(a) * r, gy + 0.1 + Math.random() * 0.5, T.c.z + Math.sin(a) * r), _tv.set(-Math.sin(a) * sp * 8, 0.4, Math.cos(a) * sp * 8), 0.9 + Math.random() * 0.6, 4.08, 0.016 + Math.random() * 0.012); }
    if (T.ramp > 0.4 && Math.random() < dt * 5) { const a = Math.random() * 6.283, r = T.r0 + Math.random() * (T.r1 - T.r0); this.fx.flashLight(new THREE.Vector3(T.c.x + Math.cos(a) * r, gy + 2 + Math.random() * 4, T.c.z + Math.sin(a) * r), 0xffd080, 7, 9, 0.4); }
    // caught in the wall: searing ticks and a shove along the spin
    const P = this.ppos, dr = Math.hypot(P.x - T.c.x, P.z - T.c.z);
    if (T.ramp > 0.6 && dr > T.r0 + 0.2 && dr < T.r1 + 0.3 && P.y < gy + 8) {
      T.tickT -= dt;
      if (T.tickT <= 0) { T.tickT = 0.35; this.combat.playerHit(34 * BOSS_DMG, P.clone().add(new THREE.Vector3(Math.cos(Math.atan2(P.z - T.c.z, P.x - T.c.x) - sp * 1.2), 0, Math.sin(Math.atan2(P.z - T.c.z, P.x - T.c.x) - sp * 1.2))), { knock: 0.4, tick: true }); }
    }
  }
  // ------------------------------------------------------------------ reading the player (21:53)
  playerWindingUp() { const a = this.player.action; return !!(a && a.mv && a.mv.hits && a.mv.hits.length && a.t < a.mv.hits[0][0] && a.t > 0.04); }
  playerRecovering() { const a = this.player.action; if (!a || !a.mv || !a.mv.hits || !a.mv.hits.length) return false; const last = a.mv.hits[a.mv.hits.length - 1][1]; const c = (a.mv.cancel && (a.mv.cancel.attack ?? a.mv.cancel.dodge)) ?? last + 0.25; return a.t > last + 0.03 && a.t < c; }
  // a floating side-step out of your swing: wings beat, he glides 3 m sideways (a holy afterimage of light left behind)
  startDodge() {
    const to = this.ppos.clone().sub(this.pos).setY(0).normalize(), side = new THREE.Vector3(to.z, 0, -to.x);
    let sgn = Math.random() < 0.5 ? 1 : -1;
    const ok = (sg) => { const p = this.pos.clone().addScaledVector(side, sg * 3.2); return Math.hypot(p.x - ARENA_C.x, p.z - ARENA_C.z) < ARENA_R - 2; };
    if (!ok(sgn)) sgn = -sgn; if (!ok(sgn)) return false;
    const P2c = this.phase === P2 && this.model.clips.ascended_blink_left_01;
    const clip = P2c ? (sgn > 0 ? 'ascended_blink_left_01' : 'ascended_blink_right_01') : (sgn > 0 ? 'dodge_left_01' : 'dodge_right_01');
    // (left/right: the clip's own side is +x of his frame = toward `side` when he faces you)
    this.doAct({ clip, recover: 0.12, dodge: true, fold: !!P2c, dodgeDir: side.clone().multiplyScalar(sgn), dodgeLen: this.phase === P2 ? 3.8 : 3.0, dodgeDur: P2c ? 0.3 : 0.5, rate: 1 }, 'dodge');
    // (22:48) ascended, he does not slide through the air: he folds into a little golden rift and steps out of another
    if (P2c && !this.rift.active) this.rift.open(this.target.pos.clone(), 1.15, { grow: 0.09, at: 0.11 });
    this.cd.dodge = this.phase === P2 ? 1.8 : 2.8; this._counter = true;
    for (let i = 0; i < 60; i++) this.gp.emit(this.target.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 1.2)), side.clone().multiplyScalar(-sgn * (1 + Math.random() * 2)).add(new THREE.Vector3(0, Math.random(), 0)), 0.4 + Math.random() * 0.5, Math.random() < 0.5 ? 17 : 19, 0.004);
    this.fx.flashLight(this.target.pos.clone(), 0xffe0b0, 6, 5, 0.2);
    return true;
  }
  dodgeMove(t0, t, dt) {
    const A = this.act, d = A.def, D = d.dodgeDur, e = (x) => { const u = THREE.MathUtils.clamp(x / D, 0, 1); return u * u * (3 - 2 * u); };
    if (d.fold) {
      if (t >= 0.1 && t0 < 0.1) { this.model.root.visible = false; this._hidden = true; }
      if (t >= 0.2 && t0 < 0.2) { this.pos.addScaledVector(d.dodgeDir, d.dodgeLen); this.model.root.visible = true; this._hidden = false; this.model.resetPhysics(); this.swipe.hist.length = 0;
        const c = this.target.pos.clone(); this.gp.flowBurst(c, 900, 7, 0.45, { radius: 0.3, size: 0.002, kind: 19, per: 30 }); this.fx.flashLight(c, 0xfff0d0, 12, 8, 0.25);
        for (let i = 0; i < 120; i++) this.gp.emit(c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 1.2)), new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 3, (Math.random() - 0.5) * 6), 0.4 + Math.random() * 0.4, 4.08, 0.018); }
      this.hover = 0; return;
    }
    const k = e(t) - e(t0); this.pos.addScaledVector(d.dodgeDir, d.dodgeLen * k);
    this.hover = 0.3 * Math.sin(Math.PI * THREE.MathUtils.clamp(t / D, 0, 1));
    if (t < D && Math.random() < dt * 90) this.gp.emit(this.model.bonePos(Math.random() < 0.5 ? 'WNG_L_wing_tip_1_jntBnd' : 'WNG_R_wing_tip_1_jntBnd', V()), d.dodgeDir.clone().multiplyScalar(-1.5).add(new THREE.Vector3(0, 0.5, 0)), 0.4 + Math.random() * 0.4, 17, 0.004);
  }
  // phase two: the sanctum burns with holy fire around him - flames off his shoulders and wings, embers rising off
  // the floor, flares of holy fire breaking out across it
  wrathFx(dt) {
    if (this.phase !== P2 || !this.model.root.visible || this.state === 'dead') return;
    const W = this.wrath, gy = this.pos.y;
    // ascended, the wings keep burning: gold flame at every feather tip
    for (const n of (this.wingFlameBones || [])) { if (!/tip|primary/.test(n) || Math.random() > dt * 9 * W) continue; const q = this.model.bonePos(n, V()); this.fireTongue(q, 0.9 + Math.random() * 1.1, 0.28 + Math.random() * 0.25, 5, 0.08); }
    for (const b of ['WNG_L_wing_tip_1_jntBnd', 'WNG_R_wing_tip_1_jntBnd', 'R_shoulder_jntBnd', 'L_shoulder_jntBnd']) {
      if (Math.random() > dt * 26 * W) continue; const q = this.model.bonePos(b, V()); if (q.y < gy + 0.3) continue;
      this.fireTongue(q, 1.0 + Math.random() * 1.2, 0.35 + Math.random() * 0.3, 6, 0.15);
    }
    for (let i = 0, n = Math.floor(dt * 70 * W + Math.random()); i < n; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * (ARENA_R - 2); this.gp.emit(_tq.set(ARENA_C.x + Math.cos(a) * r, gy + 0.05 + Math.random() * 0.4, ARENA_C.z + Math.sin(a) * r), _tv.set((Math.random() - 0.5) * 0.4, 0.8 + Math.random() * 1.6, (Math.random() - 0.5) * 0.4), 1.2 + Math.random() * 1.6, Math.random() < 0.6 ? 22 : 17, 0.002 + Math.random() * 0.002); }
    this._flareT = (this._flareT || 0) - dt;
    if (this._flareT <= 0) { this._flareT = 0.25 + Math.random() * 0.45; const a = Math.random() * 6.283, r = 3 + Math.random() * (ARENA_R - 5), p = new THREE.Vector3(ARENA_C.x + Math.cos(a) * r, gy + 0.04, ARENA_C.z + Math.sin(a) * r);
      for (let i = 0; i < 3; i++) this.fireTongue(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5)), 1.6 + Math.random() * 2.2, 0.6 + Math.random() * 0.5, 10, 0.12);
      this.fx.flashLight(p.clone().setY(gy + 0.7), 0xffb860, 5, 4, 0.35); }
  }
  // ------------------------------------------------------------------ attacks with their own logic
  swoopMove(t0, t, dt) {
    const A = this.act;
    // rise (1.0-1.7): he lifts off; dive (2.4-2.8): along the line toward where you stood at 2.3
    if (t >= 2.3 && !A.swoopTo) {
      const to = this.ppos.clone(); const dir = to.clone().sub(this.pos).setY(0); const L = dir.length(); dir.normalize();
      // (the dive ends inside the sanctum: place() would clamp him short of a lane drawn past its edge)
      let reach = Math.min(L + 3.5, 22); const Rm = ARENA_R - 1.7;
      for (let i = 0; i < 30; i++) { const ex = this.pos.x + dir.x * reach - ARENA_C.x, ez = this.pos.z + dir.z * reach - ARENA_C.z; if (Math.hypot(ex, ez) <= Rm || reach < 1) break; reach -= 0.5; }
      A.swoopTo = this.pos.clone().addScaledVector(dir, reach); A.swoopFrom = this.pos.clone(); this.yaw = Math.atan2(dir.x, dir.z);
      // the lane sigil: exactly the strip his body sweeps (half width = the dive's damage radius), its charge front
      // racing along in step with him; it completes as he lands (2.86)
      // (user 21:49) no straight-line sigil: the floor along the dive is pelted with holy fire as he passes
      A.marks = []; this.peltLane(A.swoopFrom, A.swoopTo, t, A.rate);
      // the slam that follows (3.92) lands about a fixed point of the clip: his spear tip, 0.91 m right / 2.64 m behind
      // his landing spot. Its sigil is laid as he rises from the landing
      const f = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)), r = new THREE.Vector3(f.z, 0, -f.x);
      A.slamC = A.swoopTo.clone().addScaledVector(r, SWOOP_SLAM[0]).addScaledVector(f, SWOOP_SLAM[1]);
    }
    if (A.slamC && t >= 3.22 && t0 < 3.22) (A.marks || (A.marks = [])).push(this.ground.telegraph(A.slamC, 3.0, (3.92 - t) / A.rate, 1.2));
    if (A.swoopTo && t > 2.4 && t < 2.86) {
      const k = THREE.MathUtils.smoothstep((t - 2.4) / 0.46, 0, 1);
      this.pos.lerpVectors(A.swoopFrom, A.swoopTo, k);
      // holy lightning crackles behind him along the dive
      if (Math.random() < dt * 40) { const p = this.target.pos.clone(); this.gp.emit(p, new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2), 0.5, 18, 0.006); }
      if (Math.random() < dt * 14) this.ground.scar(this.pos.clone(), 1.2, 6, 0.8);
    }
    if (t >= 2.86 && t0 < 2.86) { this.slamFx(this.pos.clone(), 1.7); }   // the landing: the lane's far end
  }
  event(ev) {
    if (ev === 'release') this.throwSpear();
    const isP2 = this.phase === P2;
    if (ev === 'orbs') { const p0 = V(), h = V(); this.spearSeg(p0, h); this.orbs.summon(isP2 ? 10 : 7, h, () => this.target.pos.clone().add(new THREE.Vector3(0, 2.6, 0))); this.fx.flashLight(h, 0xffe6b8, 10, 8, 0.35); }
    if (ev === 'loose') this.orbs.launch(() => this.ppos, { gap: isP2 ? 0.1 : 0.14, speed: isP2 ? 17 : 14, dmg: isP2 ? 75 : 60 });
    // a nova: light gathers into him for a beat, then bursts out of his body as a sphere of holy fire
    if (ev === 'nova' || ev === 'novaBig') {
      const big = ev === 'novaBig', c = this.pos.clone();
      for (let i = 0; i < 200; i++) { const a = Math.random() * 6.28, r = 2 + Math.random() * 3; const p = this.target.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, (Math.random() - 0.5) * 3, Math.sin(a) * r)); this.gp.emit(p, this.target.pos.clone().sub(p).multiplyScalar(4), 0.25, 19, 0.005); }
      this.later.push({ at: this.t + 0.22, fn: () => this.holyBlast(this.pos.clone(), big ? (isP2 ? 9 : 7) : (isP2 ? 6 : 5), { beams: big ? 10 : 6, dmg: big ? 140 : 100, dur: big ? 0.7 : 0.5 }) });
    }
  }
  throwSpear() {
    const p0 = V(), p1 = V(); this.spearSeg(p0, p1);
    const A = this.act; let target;
    if (A && A.aimP) { target = A.aimP.clone(); A.marks = []; }   // the sigil that has been following you locks here (the spear is away: it stays)
    else { target = this.ppos.clone().add(this.player.vel.clone().setY(0).multiplyScalar(0.35)); target.y = this.pos.y; this.ground.telegraph(target, HEAVEN_R, SPEAR_FLIGHT, 1.3); }
    const from = p1.clone(); const dur = SPEAR_FLIGHT;
    this.proj.push({ from, to: target, t: 0, dur, kind: 'spear' });
    this.fx.flashLight(from.clone(), 0xffe6b8, 12, 10, 0.25);
  }
  updateProjectiles(dt) {
    let shown = false;
    for (const p of this.proj) {
      p.t += dt; const k = Math.min(1, p.t / p.dur);
      const pos = p.from.clone().lerp(p.to, k * k), prev = p.prev || p.from.clone(); p.prev = pos.clone();
      // the spear of light: a burning white-gold streak (flame-shaded ribbon) wrapped in crackling lightning, shedding a
      // continuous stream of fine sparks along the whole stretch it covered this frame (no beads of light per frame)
      const back = p.from.clone().lerp(p.to, Math.max(0, k * k - 0.16));
      if (!shown) { shown = true; this.spearFx.set(back, pos, 0.16, 1.6, this.t); }
      if (Math.random() < 0.5) this.bolts.strike(back, pos, { life: 0.07, width: 0.06, forks: 1, restrikes: 0, jitter: 0.05, gold: 0.6, depth: 5 });
      const seg = pos.clone().sub(prev), dir = seg.clone().normalize();
      for (let i = 0, n = Math.floor(dt * 900 + Math.random()); i < n; i++) {
        const u = Math.random(), b = -1.5 - Math.random() * 2;
        this.gp.emit(_tq.set(prev.x + seg.x * u + (Math.random() - 0.5) * 0.08, prev.y + seg.y * u + (Math.random() - 0.5) * 0.08, prev.z + seg.z * u + (Math.random() - 0.5) * 0.08),
          _tv.set(dir.x * b + (Math.random() - 0.5) * 0.8, dir.y * b + Math.random() * 0.6, dir.z * b + (Math.random() - 0.5) * 0.8), 0.15 + Math.random() * 0.3, Math.random() < 0.6 ? 19 : 17, 0.002 + Math.random() * 0.002);
      }
      if (k >= 1 && !p.done) {
        p.done = true; const c = p.to.clone();
        this.detonate(c, HEAVEN_R, 260, true); this.holyBlast(c.clone(), this.phase === P2 ? 8 : 6.5, { beams: 10, dmg: 90, scar: false, beamLen: 16 });
      }
    }
    this.proj = this.proj.filter((p) => !p.done);
    if (!shown && this.spearFx.mesh.visible) this.spearFx.set(this.pos, this.pos, 0.1, 0, this.t);
  }
  detonate(c, R, dmg, big) {
    this.ground.crater(c, R, big ? 9 : 6, 1.1);
    this.debris.burst(c, big ? 24 : 8, { speed: big ? 5 : 3.5, up: big ? 6 : 4, size: big ? 0.12 : 0.08, ring: 0.4, groundY: c.y, heat: 0.9, life: 4 }); this.smoke(c, big ? 50 : 18, R * 0.6, 2, 1.5);
    for (let i = 0; i < (big ? 9 : 4); i++) { const a = Math.random() * 6.28, r = R * (0.5 + Math.random() * 0.6); this.bolts.strike(c.clone().setY(c.y + 0.2), c.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.15, Math.sin(a) * r)), { life: 0.35, width: 0.08, forks: 3 }); }
    this.bolts.strike(c.clone().setY(c.y + 30), c.clone(), { life: 0.4, width: 0.11, forks: 7 });
    this.gp.flowBurst(c.clone().setY(c.y + 0.2), big ? 800 : 450, big ? 8 : 5, 0.8, { ring: true, radius: 0.5, size: 0.0024, kind: 19, per: 40 });
    for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, r = R * Math.sqrt(Math.random()) * 0.9; this.fireTongue(c.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.04, Math.sin(a) * r)), 0.8 + Math.random() * 1.4, 0.6 + Math.random() * 0.6, 8, 0.12); }   // the scar breathes fire: fine burning streams (no ground flame sprites)
    this.fx.flashLight(c.clone().setY(c.y + 1.5), 0xffe6c0, big ? 12 : 7, R * 3, 0.3);
    this.fx.addShake(big ? 0.4 : 0.22); this.fx.post.flash = Math.max(this.fx.post.flash || 0, big ? 0.06 : 0.03);
    const P = this.ppos; if (Math.hypot(P.x - c.x, P.z - c.z) < R + PLAYER_R + 0.25 && P.y < c.y + 2.3) this.combat.playerHit(dmg * BOSS_DMG, c, { heavy: big, knock: 1.5 });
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
    const S = this.ireS; if (!S) { if (this.beam.mesh.visible) { this.beam.set(this.pos, this.pos, 0.1, 0, this.t); for (let k = 0; k < 2; k++) this.fan.pool[k].b.set(this.pos, this.pos, 0.1, 0, this.t); } return; }
    S.t += dt;
    const startDur = 2.5, loopDur = this.model.clips.unleash_divine_loop_01 ? this.model.clips.unleash_divine_loop_01.dur : 0.77;
    if (S.stage === 0) {
      // gathering: light pours into him
      if (Math.random() < dt * 60) { const a = Math.random() * 6.28, r = 4 + Math.random() * 5; const p = this.target.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, Math.random() * 3, Math.sin(a) * r)); this.gp.emit(p, this.target.pos.clone().sub(p).multiplyScalar(1.6), 0.6, 19, 0.006); }
      // (21:55) the start clip throws him 10 m up in a quarter second and hard-cuts back down at 1.73 s: skip that
      // stretch - from the gathering crouch he rises smoothly into the hover the beam is fired from
      // (22:48) the wave of his hand calls a crown of golden orbs above him
      if (S.t > 0.35 && !S.orbs) { S.orbs = true; this.orbs.summon(this.phase === P2 ? 9 : 6, this.model.bonePos('L_wrist_jntBnd', V()), () => this.target.pos.clone().add(new THREE.Vector3(0, 2.6, 0)));
        this.fx.flashLight(this.model.bonePos('L_wrist_jntBnd', V()), 0xffe6b8, 9, 7, 0.3); }
      if (S.t > 1.15 && !S.lift) { S.lift = true; this.model.play('unleash_divine_start_01', { fade: 0.45, t: 1.76 }); this.later.push({ at: this.t + 0.3, fn: () => { const p0 = V(), p1 = V(); this.spearSeg(p0, p1); this.holyBlast(p1.clone().setY(this.pos.y), this.phase === P2 ? 6 : 4.8, { dmg: this.phase === P2 ? 110 : 90 }); } });
        this.gp.flowBurst(this.pos.clone().setY(this.pos.y + 0.2), 700, 5, 0.6, { ring: true, radius: 0.4, size: 0.002, kind: 19, per: 30 }); this.fx.flashLight(this.target.pos.clone(), 0xfff0d0, 10, 8, 0.4); }
      if (S.t > 1.15 + (2.5 - 1.76)) { S.stage = 1; S.t = 0; S.dir = this.yaw; this.model.play('unleash_divine_loop_01', { fade: 0.15, loop: true }); this.act.def = { track: [] }; this.fx.addShake(0.35); this.fx.post.flash = Math.max(this.fx.post.flash || 0, 0.05); }
    } else if (S.stage === 1) {
      // channel: the beam sweeps toward you at a limited rate (you can outrun it by moving across, or roll through)
      const want = this.faceTo(this.ppos); S.dir += THREE.MathUtils.clamp(angDiff(S.dir, want), -(this.phase === P2 ? 0.75 : 0.55) * dt, (this.phase === P2 ? 0.75 : 0.55) * dt);
      this.yaw = S.dir;
      // the orbs are loosed at you one after another while he charges the beam (it fires as the last ones land)
      if (!S.loosed) { S.loosed = true; this.orbs.launch(() => this.ppos, { gap: this.phase === P2 ? 0.11 : 0.15, speed: this.phase === P2 ? 17 : 14, dmg: this.phase === P2 ? 75 : 60 }); }
      const charge = 1.0;
      if (S.t < charge) {
        S.I = 0.04 + 0.03 * Math.sin(this.t * 50);
        for (let i = 0; i < 6; i++) { const a = Math.random() * 6.28, r = 1.5 + Math.random() * 2.5, c = this.target.pos.clone().add(this.fwd(_a).multiplyScalar(0.7)); const p = c.clone().add(new THREE.Vector3(Math.cos(a) * r, (Math.random() - 0.5) * 2.5, Math.sin(a) * r)); this.gp.emit(p, c.sub(p).multiplyScalar(2.4), 0.4, Math.random() < 0.6 ? 19 : 17, 0.005); }
        if (Math.random() < dt * 10) this.fx.flashLight(this.target.pos.clone(), 0xfff0d0, 6 + 10 * S.t, 6, 0.12);
      } else S.I = Math.min(1, S.I + dt * 6);
      if (S.t > charge + 0.25 && S.t - dt <= charge + 0.25) { this.fx.addShake(0.4); this.fx.post.flash = Math.max(this.fx.post.flash || 0, 0.05); }
      if (S.t > loopDur * S.loops + charge) { S.stage = 2; S.t = 0; this.model.play('unleash_divine_end_01', { fade: 0.25 }); }
    } else {
      S.I = Math.max(0, S.I - dt * 2.5);
      this.turn(this.faceTo(this.ppos), 1.6, dt);
      // the channel ends in a burst of the light he held: a nova out of his body
      if (S.t > 0.25 && !S.endNova) { S.endNova = true; this.holyBlast(this.pos.clone(), this.phase === P2 ? 6.5 : 5, { beams: 8, dmg: this.phase === P2 ? 100 : 80, dur: 0.55 }); }
      if (S.t > 2.0) { this.ireS = null; this.act = { def: { recover: 0.5 }, key: 'ire', t: 99, end: 0, hit: new Set(), ev: new Set(), rate: 1, recovering: true, recT: 0 }; this.toIdle(0.4); }
    }
    if (!this.ireS) { this.beam.set(this.pos, this.pos, 0.1, 0, this.t); for (let k = 0; k < 2; k++) this.fan.pool[k].b.set(this.pos, this.pos, 0.1, 0, this.t); return; }
    // beam geometry: from the chest, down-forward onto the ground and across the sanctum
    const from = this.target.pos.clone().add(this.fwd(_a).multiplyScalar(0.7)).setY(this.target.pos.y + 0.55);
    // angled down: it carves a burning furrow across the floor. Its reach follows your distance at a limited rate
    // (like its sweep), so the furrow burns toward where you stand - step out of its line or out-pace it
    const want = THREE.MathUtils.clamp(this.dist() + 0.4, 5, 24);
    if (S.reach === undefined) S.reach = Math.min(want, 9);
    S.reach += THREE.MathUtils.clamp(want - S.reach, -3.5 * dt, 3.5 * dt);
    const hy = from.y - this.pos.y, hd = Math.max(1, S.reach - 0.7);
    const dir = new THREE.Vector3(Math.sin(S.dir) * hd, -hy, Math.cos(S.dir) * hd).normalize();
    // it ends where it meets the floor (it burns its furrow there): it used to run on 30 m under the floor, so it still
    // hurt you a few metres past the point where it visibly struck the ground, and its impact flare shone up through it
    const L = Math.min(30, (from.y - this.pos.y) / Math.max(0.05, -dir.y));
    const to = from.clone().addScaledVector(dir, L);
    // (23:05) the great beam: thicker, two threads of light coiling round it, the floor torn open along its furrow
    this.beam.set(from, to, 0.5 + 0.07 * Math.sin(this.t * 40), S.I * 1.25, this.t);
    { const ax = to.clone().sub(from).normalize(), side = new THREE.Vector3(ax.z, 0, -ax.x).normalize(), up = side.clone().cross(ax).normalize();
      for (let k = 0; k < 2; k++) { const ph = this.t * 9 + k * Math.PI, off = side.clone().multiplyScalar(Math.cos(ph) * 0.55).addScaledVector(up, Math.sin(ph) * 0.55);
        this.fan.pool[k].b.hitK = 0; this.fan.pool[k].b.flareK = 0.4; this.fan.pool[k].b.set(from.clone().add(off.clone().multiplyScalar(0.3)), to.clone().add(off), 0.13, S.I * 0.7, this.t); } }
    if (S.I > 0.5) {
      if (Math.random() < dt * 10) this.fx.addShake(0.05);
      if (Math.random() < dt * 14) { const g = to.clone().setY(this.pos.y); this.debris.burst(g, 3, { speed: 3, up: 4, size: 0.07, groundY: this.pos.y, heat: 0.9, life: 2.5 }); for (let i = 0; i < 3; i++) this.fireTongue(g.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.04, (Math.random() - 0.5) * 1.2)), 1.5 + Math.random() * 2, 0.5 + Math.random() * 0.4, 9); }
      for (let i = 0; i < 4; i++) { const k = Math.random(); this.gp.emit(from.clone().lerp(to, k), new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3), 0.5 + Math.random() * 0.4, 4.08, 0.02); }
    }
    if (S.I > 0.2) {
      // searing the floor along its path + streams of light down the beam
      const g = to;
      if (Math.random() < dt * 20) this.ground.scar(g.clone().setY(this.pos.y), 1.0, 8, 0.8);
      // the furrow it ploughs: short burning cuts laid end to end behind its point of contact
      { const gp = g.clone().setY(this.pos.y); if (!S.lp) { S.lp = gp.clone(); this.scorchBurst(gp, 1.1, { heat: 1.2, life: 0.7, speed: 12 }); } const seg = gp.clone().sub(S.lp); if (seg.length() > 1.8) { this.scorchLine(S.lp, seg, seg.length() + 0.4, { hw: 0.6, speed: 40, heat: 1.2, life: 0.7, height: 1.5 }); S.lp.copy(gp); } }
      for (let i = 0; i < 3; i++) { const k = Math.random(); const p = from.clone().lerp(to, k); this.gp.emit(p, dir.clone().multiplyScalar(14).add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2)), 0.25, 19, 0.007); }
      if (Math.random() < dt * 8) this.bolts.strike(from.clone().lerp(to, Math.random() * 0.6), from.clone().lerp(to, 0.6 + Math.random() * 0.4).add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2)), { life: 0.12, width: 0.05, forks: 1 });
      // damage ticks
      S.hitT -= dt;
      const P = this.ppos; const q0 = new THREE.Vector3(P.x, P.y + 0.3, P.z), q1 = new THREE.Vector3(P.x, P.y + 1.6, P.z);
      if (S.hitT <= 0 && segSeg(from, to, q0, q1) < 0.95 + 0.35) { S.hitT = 0.28; this.combat.playerHit(58 * BOSS_DMG, from, { grace: 0.0, knock: 0.2, tick: true }); }
    }
  }
  // Storm Blink (ascended): he becomes lightning and strikes down behind you
  startBlink() {
    this.state = 'attack';
    this.act = { def: { clip: 'storm_blink_start_01', recover: 0 }, key: 'blink', t: 0, end: 1e9, hit: new Set(), ev: new Set(), rate: 1.2, blinkT: 0 };
    // (22:48) from the clip's crouch: he drives the spear into the floor (2.47 - the plant's blast) and the black hole opens on him
    this.act.t = 2.0; this.model.play('storm_blink_start_01', { fade: 0.2, t: 2.0 }); this.act.rate = 1;
    this.act.def.track = [[0, 2.4]];
    this._blink = { at: this.t + 1.5, t0: this.t };
  }
  // ------------------------------------------------------------------ phase two
  startPhase() {
    this.state = 'phase'; this.stagger = 0; this.storm = []; this.ireS = null;
    this.doAct({ clip: this.model.clips.soul_release_01 ? 'soul_release_01' : 'idle_01', recover: 0, phaseAct: true, ev: { 2.15: 'ascend' } }, 'phase');
    // the ascension's blast (ascendFx), charging under him
    this.ground.telegraph(this.pos.clone(), ASCEND_R, 2.15 / this.act.rate, 1.4);
    this.act.def = Object.assign({}, this.act.def); this.phaseT = 0;
  }
  finishPhase() {
    this.phase = P2; this.state = 'neutral'; this.stateT = 0; this.staggerMax = 640;
    this.model.play(this.idleClip(), { fade: 0.4 });
  }
  // (23:36) the ascension builds: light pours into him from the whole sanctum, his wings catch fire from the feather tips
  // inward (gold flame crawling over them), the floor shakes harder and harder - then (ascendFx) it all breaks loose
  ascendBuild(dt, t) {
    const k = THREE.MathUtils.smoothstep(t, 0.2, 2.1), c = this.target.pos.clone();
    HOLY.uBurn.value = t < 2.15 ? k * 1.4 : Math.max(0.35, HOLY.uBurn.value - dt * 0.5);
    if (t < 2.15) {
      for (let i = 0, n = Math.floor(dt * (200 + 900 * k) + Math.random()); i < n; i++) { const a = Math.random() * 6.283, r = 5 + Math.random() * 9, p = c.clone().add(new THREE.Vector3(Math.cos(a) * r, -1 + Math.random() * 6, Math.sin(a) * r)); this.gp.emit(p, c.clone().sub(p).multiplyScalar(1.4 + k), 0.6, Math.random() < 0.6 ? 19 : 17, 0.004 + Math.random() * 0.003); }
      if (Math.random() < dt * (4 + 20 * k)) this.fx.addShake(0.04 + 0.08 * k);
      this.light.intensity = Math.max(this.light.intensity, 6 + 30 * k);
      if (Math.random() < dt * 10 * k) { const a = Math.random() * 6.28, r = 1 + Math.random() * 5, p = this.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.04, Math.sin(a) * r)); this.bolts.strike(p, p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2)), { life: 0.15, width: 0.03, forks: 1, restrikes: 1, jitter: 0.3, gold: 1, depth: 4 }); }
    }
    // the wings burn: gold fire licking off the feathers, the tips first, crawling in toward the shoulders
    const W = this.wingFlameBones || (this.wingFlameBones = this.model.meta.joints.filter((n) => n.startsWith('WNG_') && /tip|primary_feather|secondary_feather/.test(n)));
    const reach = t < 2.15 ? k : 1;
    for (const n of W) {
      const tipness = /tip/.test(n) ? 1 : /primary/.test(n) ? 0.7 : 0.4; if (tipness < 1 - reach) continue;
      if (Math.random() > dt * 30 * reach) continue;
      const q = this.model.bonePos(n, V()); this.fireTongue(q, 1.2 + Math.random() * 1.4, 0.3 + Math.random() * 0.3, 7, 0.1);
      if (Math.random() < 0.3) this.gp.emit(q, new THREE.Vector3((Math.random() - 0.5) * 1.5, 1 + Math.random() * 2, (Math.random() - 0.5) * 1.5), 0.5 + Math.random() * 0.5, 18, 0.003);
    }
  }
  ascendFx() {
    this.fx.post.flash = 0.12; this.fx.addShake(0.7); this.fx.hitstop = Math.max(this.fx.hitstop, 0.12); this.fx.post.slow = Math.max(this.fx.post.slow || 0, 0.55);
    if (window.GAME && window.GAME.radialBurst) window.GAME.radialBurst(0.9, 0.7);
    if (this.rig && this.rig.boom) this.rig.boom(1.6, 12);
    if (this.ground.shafts) for (let i = 0; i < 3; i++) this.ground.shafts.add(this.pos.clone().setY(this.pos.y + 0.02), 18 + i * 6, 2.4 - i * 0.6, 1.0, 1.8);
    const c = this.target.pos.clone();
    this.gp.flowBurst(c, 2400, 9, 1.2, { ring: true, radius: 0.8, size: 0.0026, kind: 19, per: 50 });
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28; this.bolts.strike(c.clone(), c.clone().add(new THREE.Vector3(Math.cos(a) * 9, -c.y + 0.1, Math.sin(a) * 9)), { life: 0.5, width: 0.1, forks: 3 }); }
    for (let i = 0; i < 8; i++) this.bolts.strike(c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 14, 30, (Math.random() - 0.5) * 14)), ARENA_C.clone().add(new THREE.Vector3((Math.random() - 0.5) * 30, 0, (Math.random() - 0.5) * 30)), { life: 0.6, width: 0.11, forks: 6 });
    this.ground.scar(this.pos, ASCEND_R, 20, 1.5);
    this.holyBlast(this.pos.clone(), 11, { beams: 16, dmg: 0, scar: false, dur: 0.9, beamLen: 22, beamDmg: 0 }); this.holyBlast(this.pos.clone(), 5, { beams: 0, dmg: 0, scar: false, dur: 0.4 });
    const P = this.ppos; if (this.dist() < ASCEND_R + PLAYER_R + 0.3) this.combat.playerHit(200 * BOSS_DMG, this.pos, { heavy: true, knock: 2 });
  }
  // ------------------------------------------------------------------ death
  die() {
    this.dropMarks();
    this.state = 'dead'; this.act = null; this.ireS = null; this.storm = []; this.orbs.clear(); this.rift.clear(); this._blink = null; this._hidden = false; this.model.root.visible = true; HOLY.uDissolve.value = 0; this.fireOn = false; this.deathT = 0;
    this.beam.set(this.pos, this.pos, 0.1, 0, this.t);   // a Divine Ire cut short by his death goes out with him (its lights included)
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
    if (this.deathT > 3.0 && this.arena.fog && this.arena.fog.blocking) this.arena.fog.dissolve();   // as he crumbles, the fog wall thins away: the way out is open
    if (this.deathT > 2.6 && this.deathT < 7) for (let i = 0; i < 6; i++) { const p = this.target.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 2.2, (Math.random() - 0.5) * 1.6)); this.gp.emit(p, new THREE.Vector3((Math.random() - 0.5), 2 + Math.random() * 3, (Math.random() - 0.5)), 2 + Math.random() * 2, 17, 0.008); }
    this.arena.U.uCorrupt.value = Math.max(0, this.arena.U.uCorrupt.value - dt * 0.15);
    if (this.deathT > 7) { this.gone = true; this.model.root.visible = false; this.engaged = false; this.light.intensity = 0; }
  }
  // ------------------------------------------------------------------ every frame dressing
  ambient(dt) {
    // wrath glow, the corruption spreading through the floor in phase two
    this.wrath += ((this.phase === P2 ? 1 : 0) - this.wrath) * Math.min(1, dt * 0.8); HOLY.uWrath.value = this.wrath;
    if (this.phase === P2) this.arena.U.uCorrupt.value = Math.min(1, this.arena.U.uCorrupt.value + dt * 0.12);
    if (!this.model.root.visible) return;
    this.wrathFx(dt);
    // motes of light drift off his wings
    if (Math.random() < dt * 20) { const w = this.model.B(Math.random() < 0.5 ? 'WNG_L_wing_tip_1_jntBnd' : 'WNG_R_wing_tip_1_jntBnd'); if (w) { const p = w.getWorldPosition(V()); this.gp.emit(p, new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.6, (Math.random() - 0.5) * 0.4), 2 + Math.random() * 2, this.wrath > 0.5 && Math.random() < 0.4 ? 20 : 17, 0.006); } }
    // phase-transition event handling (soul release)
    if (this.act && this.act.def.phaseAct) this.ascendBuild(dt, this.act.t);
    if (this.act && this.act.def.phaseAct && this.act.t > 2.15 && !this.act.ascended) { this.act.ascended = true; this.ascendFx(); }
    // blink: ~0.45 s before he strikes down, his sigil burns in behind you (it follows your back, then he lands on it)
    // (22:48) the storm blink: he folds into a golden black hole - it swallows him, explodes and collapses, he is gone;
    // then he strikes down out of the heavens behind you in a pillar of holy light
    if (this._blink) {
      const B = this._blink, bt = this.t - B.t0;
      if (bt > 0.5 && !B.rift) { B.rift = true; this.rift.open(this.target.pos.clone(), 2.1, { grow: 0.3, at: 0.56 }); this.fx.flashLight(this.target.pos.clone(), 0xffd890, 8, 8, 0.4); }
      if (B.rift && !B.gone) HOLY.uDissolve.value = THREE.MathUtils.smoothstep(bt, 0.62, 1.02);
      if (bt > 1.06 && !B.gone) { B.gone = true; this.model.root.visible = false; this._hidden = true; }
    }
    { const ev = this.rift.update(dt); if (ev === 'boom' && this.rift.s.R < 1.5) { const c = this.rift.s.p.clone(); this.gp.flowBurst(c, 600, 6, 0.4, { radius: 0.2, size: 0.002, kind: 19, per: 24 }); this.fx.flashLight(c, 0xfff0d0, 10, 7, 0.2); }
      else if (ev === 'boom') { const c = this.rift.s.p.clone(); this.fx.post.flash = Math.max(this.fx.post.flash || 0, 0.06); this.fx.addShake(0.45);
        this.gp.flowBurst(c, 2600, 12, 0.7, { radius: 0.5, size: 0.0024, kind: 19, per: 50 });
        for (let i = 0; i < 300; i++) { const a = Math.random() * 6.28, el = (Math.random() - 0.3) * 1.4, v = 6 + Math.random() * 12; this.gp.emit(c.clone(), new THREE.Vector3(Math.cos(a) * Math.cos(el) * v, Math.sin(el) * v, Math.sin(a) * Math.cos(el) * v), 0.5 + Math.random() * 0.8, Math.random() < 0.5 ? 18 : 22, 0.003 + Math.random() * 0.004); }
        this.novas.spawn(c.clone().setY(this.pos.y), 4.2, 0.4, this.phase === P2 ? 90 : 70);
        this.fx.flashLight(c.clone(), 0xfff2d8, 26, 14, 0.4); } }
    if (this._blink) {
      const B = this._blink, want = this.blinkSpot();
      if (B.k === undefined && this.t >= B.at - 0.45) { B.p = want; B.k = this.ground.telegraph(B.p, BLINK_R, B.at - this.t, 1.2); }
      else if (B.k !== undefined) { B.p.lerp(want, 1 - Math.exp(-dt * 10)); this.ground.move(B.k, B.p); }
    }
    // blink resolution
    if (this._blink && this.t >= this._blink.at) {
      const B = this._blink; this._blink = null;
      const from = this.target.pos.clone();
      const to = B.p ? B.p.clone() : this.blinkSpot(); to.y = ARENA_C.y;
      this.bolts.strike(from.clone().setY(from.y + 1), from.clone().setY(30), { life: 0.35, width: 0.18, forks: 4 });
      this.pos.copy(to); this.yaw = this.faceTo(this.ppos); this.model.resetPhysics();
      this.swipe.hist.length = 0; this._sw = 0; this._cut = null;   // (no slash ribbon stretched across the teleport)
      this.bolts.strike(to.clone().setY(30), to.clone(), { life: 0.4, width: 0.22, forks: 6 });
      this.detonate(to.clone(), BLINK_R, 150, false);
      // the heavens answer: a pillar of light, a sphere of holy fire swelling out over the floor, beams racing out
      this.model.root.visible = true; this._hidden = false; HOLY.uDissolve.value = 0;
      for (let i = 0; i < 6; i++) this.bolts.strike(to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 30, (Math.random() - 0.5) * 3)), to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2)), { life: 0.5, width: 0.16, forks: 5, gold: 1 });
      if (this.ground.shafts) for (let i = 0; i < 3; i++) this.ground.shafts.add(to.clone().setY(ARENA_C.y + 0.02), 14 + i * 6, 1.9 - i * 0.45, 0.9, 1.3);
      this.holyBlast(to.clone(), this.phase === P2 ? 8.5 : 7, { beams: 12, dmg: this.phase === P2 ? 150 : 120, dur: 0.7, beamLen: 18 });
      this.holyBlast(to.clone(), 3.2, { beams: 0, dmg: 0, scar: false, dur: 0.3 });
      for (let i = 0; i < 900; i++) { const h = Math.random() * 26, r = Math.random() * 1.6; const a = Math.random() * 6.28; this.gp.emit(to.clone().add(new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r)), new THREE.Vector3(Math.cos(a) * 2, -8 - Math.random() * 10, Math.sin(a) * 2), 0.4 + Math.random() * 0.6, Math.random() < 0.5 ? 19 : 17, 0.004 + Math.random() * 0.004); }
      this.fx.post.flash = Math.max(this.fx.post.flash || 0, 0.08); this.fx.hitstop = Math.max(this.fx.hitstop, 0.08);
      this.act = null; this.state = 'neutral'; this.stateT = 0.4; const k = Math.random() < 0.5 ? 'aThrust' : 'aSweep'; if (this.model.clips[ATTACKS[k].clip]) this.start(k);
    }
  }
  // where the storm blink lands: 2.6 m behind you, kept inside the sanctum
  blinkSpot() {
    const back = this.player.facingVec ? this.player.facingVec(V()).multiplyScalar(-2.6) : V();
    const to = this.ppos.clone().add(back); to.y = ARENA_C.y;
    const dx = to.x - ARENA_C.x, dz = to.z - ARENA_C.z, r = Math.hypot(dx, dz), R = ARENA_R - 1.6;
    if (r > R) { to.x = ARENA_C.x + dx / r * R; to.z = ARENA_C.z + dz / r * R; }
    return to;
  }
  updateTrail(dt) {
    const p0 = V(), p1 = V(); this.spearSeg(p0, p1);
    const A = this.act; let on = false, heavy = 0;
    if (A && A.def) {
      const d = A.def; const hits = d.hits || d._hits || (d.auto && d.clip ? this.model.meta.clips[d.clip].hits : []) || [];
      for (const h of hits) if (A.t > h[0] - 0.12 && A.t < h[1] + 0.06 && !(h[3] && h[3].lane)) {   // (the dive is his body, not a cut: no slash ribbon across the sky)
        on = true; const o = h[3] || {}; heavy = Math.max(heavy, o.heavy ? 1 : THREE.MathUtils.clamp(((o.spd ?? h[2] ?? 30) - 30) / 40, 0, 1)); }
    }
    // grand combo spin (ct 9.85-10.7): a low sweep - seared slash lines on the floor and a low particle sweep, no ribbon
    const gs = A && A.def && A.def.grand && A.t > 9.85 && A.t < 10.7;
    this.trail.push(p0.clone().lerp(p1, 0.45), p1, this.t, false, 0);   // (legacy ribbon kept idle)
    // THE SLASH: the same streaking slash trail as the player's blades (fx.js SwipeTrail: spline ribbon sampled along
    // the blade, crisp gleaming cutting edge, painted strokes eroding toward the tail), in the holy palette, sampled
    // along the spear's blade + its burning reach past the point. Strength follows the strike window (smooth in/out).
    // (22:48) exaggerated: the cut's light runs far out past the point - a huge golden slash extending outward
    const sw = this._sw = THREE.MathUtils.damp(this._sw || 0, on && !gs ? 0.75 + 0.45 * heavy : 0, 18, dt);
    const axS = p1.clone().sub(p0), pts = this._swPts || (this._swPts = Array.from({ length: 7 }, () => V())), axN = axS.clone().normalize(), ext = this.bladeReach({ heavy: heavy > 0.5 });
    for (let r = 0; r < 7; r++) pts[r].copy(p0).lerp(p1, 0.5).lerp(p1.clone().addScaledVector(axN, ext), r / 6);
    this.swipe.push(pts, sw, dt);
    // a few sparks and embers off the edge of a heavy cut (like the player's), nothing more
    if (on && heavy > 0.3 && this.trail.prevTip && dt > 0 && Math.random() < dt * 30 * heavy) {
      const vt = p1.clone().sub(this.trail.prevTip).divideScalar(dt); if (vt.length() > 16) vt.setLength(16);
      this.gp.emit(p1.clone(), vt.multiplyScalar(0.4 + Math.random() * 0.4).add(new THREE.Vector3((Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 1.5)), 0.15 + Math.random() * 0.2, Math.random() < 0.7 ? 18 : 22, 0.0025);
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
