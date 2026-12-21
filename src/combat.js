// Combat core: player health + stamina (Souls rules: every attack/dodge costs stamina, it regenerates after a short
// pause, at zero you can't act), damage taken (i-frames from the authored dodge windows, hit reactions, knockback,
// heavy hits knock you down), Berserk earned by landed blows and broken by damage, death (ragdoll + YOU DIED, then a
// full reset), and the HUD for all of it (player bars top-left, boss bar along the bottom).
import * as THREE from 'three';
import { MOVES } from './moves.js';
import { Ragdoll } from './ragdoll.js';

const FREE = /\/(swap|calm|berserk|stance|hurt|hurt_big)$/;

export class Combat {
  constructor({ player, bz, hud, fx, world, input, scene, onReset }) {
    Object.assign(this, { player, bz, hud, fx, world, input, scene, onReset });
    this.maxHp = 1000; this.hp = 1000; this.maxSt = 100; this.st = 100; this.stDelay = 0; this.hpChip = 1000;
    this.dead = false; this.deathT = 0; this.flash = 0; this.lowHpPulse = 0;
    this.ragdoll = new Ragdoll(player, world);
    this.boss = null;
    // DOM
    const root = document.getElementById('hud');
    this.bars = document.createElement('div'); this.bars.id = 'pbars';
    this.bars.innerHTML = `<div class="pb hp"><i class="chip"></i><i class="fill"></i></div><div class="pb st"><i class="fill"></i></div>`;
    root.appendChild(this.bars);
    this.bossEl = document.createElement('div'); this.bossEl.id = 'bossbar';
    this.bossEl.innerHTML = `<div class="name"></div><div class="track"><i class="chip"></i><i class="fill"></i></div><div class="poise"><i></i></div>`;
    root.appendChild(this.bossEl);
    this.died = document.createElement('div'); this.died.id = 'youdied'; this.died.innerHTML = '<div class="band"></div><div class="txt">YOU DIED</div>';
    document.body.appendChild(this.died);
    this.veil = document.createElement('div'); this.veil.id = 'veil'; document.body.appendChild(this.veil);
    this.felledEl = document.createElement('div'); this.felledEl.id = 'felled'; this.felledEl.innerHTML = '<div class="band"></div><div class="txt">ENEMY FELLED</div>'; document.body.appendChild(this.felledEl);
    this.hurtV = document.createElement('div'); this.hurtV.id = 'hurtv'; document.body.appendChild(this.hurtV);
    // stamina: gate + spend on every action that costs
    const orig = player.startAction.bind(player);
    player.startAction = (key, opts = {}) => {
      if (this.dead) return false;
      const cost = this.staminaRules ? this.costOf(key) : 0;   // stamina is a Sanctum rule; the test area is unlimited
      if (cost > 0 && this.st <= 0) { this.exhaustBlink = 0.6; return false; }
      const ok = orig(key, opts);
      if (ok && cost > 0) this.spend(cost);
      return ok;
    };
    // Berserk is built by hits that LAND (any source), never by whiffs
    world.hitListeners.push((d, dmg, pos, kind) => {
      if (this.dead) return;
      const p = kind === 'melee' ? 1 : kind === 'impact' || kind === 'slash' || kind === 'wave' ? 0.7 : 0.35;
      bz.addHit(p * (d.isBoss ? 1 : 0.8));
    });
  }
  costOf(key) {
    if (FREE.test(key)) return 0;
    const mv = MOVES[key] || {};
    if (mv.stamina !== undefined) return mv.stamina;
    if (/dodge|side_|bz_dash|bz_side|roll/.test(key)) return 18;
    if (mv.skill || /execute|leap|splitter|unleash|lacerate/.test(key)) return 30;
    if (/heavy|thrust|r_dash|dash_skill|upward/.test(key)) return 22;
    if (mv.hits) return 13;
    return 0;
  }
  spend(n) { this.st = Math.max(-8, this.st - n); this.stDelay = 0.75; }
  invulnerable() {
    const a = this.player.action;
    if (this.dead) return true;
    if (!a || !a.mv.iframes) return false;
    return a.t >= a.mv.iframes[0] && a.t <= a.mv.iframes[1];
  }
  // a boss attack connects: dmg in HP, from = world position of the source, opts: { heavy, knock, kind }
  playerHit(dmg, from, opts = {}) {
    if (this.dead || this.invulnerable()) { if (!this.dead && this.invulnerable()) this.dodged = (this.dodged || 0) + 1; return false; }
    if (this.grace > 0) return false;
    const P = this.player;
    this.hp = Math.max(0, this.hp - dmg); this.grace = opts.grace ?? 0.35; this.flash = 1;
    this.bz.takeDamage(dmg / this.maxHp);
    const dir = new THREE.Vector3(P.pos.x - from.x, 0, P.pos.z - from.z); if (dir.lengthSq() < 1e-6) dir.copy(P.facingVec()).negate(); dir.normalize();
    // blood from the wound + impact feel
    const chest = new THREE.Vector3(); P.b.chest.getWorldPosition(chest);
    this.fx.hitSpark(chest.clone().addScaledVector(dir, -0.15), Math.min(1.4, 0.6 + dmg / 300), P, dir.clone().negate(), null);
    if (this.bloodHit) this.bloodHit(chest, dir, dmg);
    this.fx.addShake(0.25 + Math.min(0.5, dmg / 400)); this.fx.hitstop = Math.max(this.fx.hitstop, 0.06 + Math.min(0.08, dmg / 2000));
    this.input.rumble(0.9, 0.9, 200 + dmg * 0.5);
    if (this.hp <= 0) { this.die(dir.multiplyScalar(1.7 + (opts.knock || 0) * 0.6).setY(0.5 + (opts.knock || 0) * 0.25)); return true; }
    // every hit: an additive directional flinch layered over whatever you are doing (running, attacking, staggered)
    const heavy = opts.heavy || dmg >= 90;
    this.recoil = { dir: dir.clone(), side: Math.sign(dir.dot(new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), P.facingVec()))) || 1, t: 0, amp: Math.min(1, 0.45 + dmg / 120) * (opts.tick ? 0.5 : 1) };
    // a real stagger only for a fresh, non-ticking hit - never chained: after a stagger you have 1.4 s of poise in
    // which further hits only flinch, and every stagger can be dodged/moved out of early, so nothing can lock you
    if (!opts.tick && this.staggerLock <= 0) {
      const S = P.stance;
      P.startAction(S + (heavy ? '/hurt_big' : '/hurt'), { blendIn: 0.04 });
      if (P.action && /hurt/.test(P.action.key)) { P.action.hurtDir = dir.clone(); }
      P.vel.copy(dir).multiplyScalar(heavy ? 6.5 : 3.2);
      this.staggerLock = 1.4;
    } else P.vel.addScaledVector(dir, opts.tick ? 0.6 : 1.6);
    return true;
  }
  die(impulse) {
    if (this.dead) return;
    this.dead = true; this.deathT = 0; this.hp = 0;
    const P = this.player; P.action = null; P.lock = null;
    this.ragdoll.start(impulse);   // the body's own momentum (running, lunging) comes from the tracked bone motion
    this.fx.post.slow = 1.2; this.fx.addShake(0.5);
    if (this.bz.active) this.bz.reset();
  }
  // the boss falls: gold ENEMY FELLED, then it fades
  felled() { this.felledEl.classList.add('on'); clearTimeout(this._fT); this._fT = setTimeout(() => this.felledEl.classList.remove('on'), 6500); this.hp = this.maxHp; }
  reset() {
    this.dead = false; this.hp = this.maxHp; this.hpChip = this.maxHp; this.st = this.maxSt; this.grace = 0;
    this.ragdoll.stop(); this.bz.reset();
    this.died.classList.remove('on');
    if (this.onReset) this.onReset();
  }
  // after the pose: the stagger recoil (torso thrown away from the blow, head whips, knees give on a heavy hit)
  postPose() {
    const P = this.player, a = P.action;
    if (this.dead) return;
    // additive directional flinch: a damped spring kick that bends the torso away from the blow and twists it on
    // side hits, on top of any animation (fades in ~0.35 s)
    if (this.recoil && this.recoil.amp > 0.01) {
      const R = this.recoil, e = Math.sin(Math.min(1, R.t / 0.07) * Math.PI / 2) * Math.exp(-R.t * 7) * R.amp;
      const axis = new THREE.Vector3(0, 1, 0).cross(R.dir).normalize(), up = new THREE.Vector3(0, 1, 0);
      const rot = (bone, bend, twist) => { const wq = bone.getWorldQuaternion(new THREE.Quaternion()), pq = bone.parent.getWorldQuaternion(new THREE.Quaternion());
        const nq = new THREE.Quaternion().setFromAxisAngle(axis, e * bend).multiply(new THREE.Quaternion().setFromAxisAngle(up, e * twist * R.side)).multiply(wq); bone.quaternion.copy(pq.invert().multiply(nq)); bone.updateMatrixWorld(true); };
      rot(P.b.spine1, 0.16, 0.08); rot(P.b.spine2, 0.16, 0.08); rot(P.b.chest, 0.14, 0.1); rot(P.b.head, 0.22, 0.12);
    }
    if (!a || !a.mv.hurt || !a.hurtDir) return;
    const big = a.mv.hurt === 2, u = Math.min(1, a.t / a.mv.end);
    const env = big ? Math.sin(Math.PI * Math.min(1, u * 1.15)) * (1 - 0.3 * u) : Math.sin(Math.PI * u) * Math.exp(-u * 1.5);
    const axis = new THREE.Vector3(0, 1, 0).cross(a.hurtDir).normalize();   // bend away from the hit
    const ang = env * (big ? 0.55 : 0.32);
    const rot = (bone, k) => { const wq = bone.getWorldQuaternion(new THREE.Quaternion()); bone.quaternion.premultiply(new THREE.Quaternion()); 
      const pq = bone.parent.getWorldQuaternion(new THREE.Quaternion());
      const nq = new THREE.Quaternion().setFromAxisAngle(axis, ang * k).multiply(wq); bone.quaternion.copy(pq.invert().multiply(nq)); bone.updateMatrixWorld(true); };
    rot(P.b.spine1, 0.35); rot(P.b.spine2, 0.35); rot(P.b.chest, 0.3); rot(P.b.head, 0.45);
    if (big) { P.b.hip.position.y -= env * 0.06; P.b.hip.updateMatrixWorld(true); }
  }
  update(dt, rawDt) {
    const P = this.player;
    this.staggerLock = Math.max(0, (this.staggerLock || 0) - dt); if (this.recoil) { this.recoil.t += dt; if (this.recoil.t > 1) this.recoil.amp = 0; }
    this.grace = Math.max(0, (this.grace || 0) - dt);
    // stamina regen (pauses briefly after spending; slower while blocking in stance / sprinting drains it)
    this.stDelay = Math.max(0, this.stDelay - dt);
    if (P.sprinting) { this.st = Math.max(0, this.st - dt * 11); this.stDelay = Math.max(this.stDelay, 0.3); }
    else if (this.stDelay <= 0 && !(P.action && P.action.mv.hits && !P.action.moving)) this.st = Math.min(this.maxSt, this.st + dt * (this.bz.active ? 62 : 48));
    P.exhausted = this.st <= 0;
    // health chip (the lost chunk lingers, then drains - Souls style)
    if (this.hpChip > this.hp) { this.chipT = (this.chipT || 0) + dt; if (this.chipT > 0.7) this.hpChip = Math.max(this.hp, this.hpChip - dt * this.maxHp * 0.6); } else { this.hpChip = this.hp; this.chipT = 0; }
    this.flash = Math.max(0, this.flash - rawDt * 2.2);
    if (!this.dead) this.ragdoll.track(dt);
    // death sequence: ragdoll collapse -> YOU DIED -> fade to black -> everything resets -> fade back in
    if (this.dead) {
      this.deathT += rawDt;
      this.ragdoll.update(dt);
      if (this.deathT > 1.1) this.died.classList.add('on');
      this.veil.style.opacity = Math.min(1, Math.max(0, (this.deathT - 5.0) / 1.0));
      if (this.deathT > 6.2) { this.reset(); this.respawnT = 1.4; }
    } else if (this.respawnT > 0) {
      this.respawnT = Math.max(0, this.respawnT - rawDt);
      this.veil.style.opacity = Math.min(1, this.respawnT / 1.0);
    }
    // HUD
    const q = (s) => this.bars.querySelector(s);
    q('.hp .fill').style.width = (this.hp / this.maxHp * 100) + '%';
    q('.hp .chip').style.width = (this.hpChip / this.maxHp * 100) + '%';
    q('.st .fill').style.width = (Math.max(0, this.st) / this.maxSt * 100) + '%';
    this.bars.classList.toggle('exhausted', this.st <= 0);
    this.bars.classList.toggle('low', this.hp < this.maxHp * 0.25 && !this.dead);
    this.hurtV.style.opacity = Math.min(1, this.flash * 0.85 + (this.hp < this.maxHp * 0.25 && !this.dead ? 0.25 + 0.15 * Math.sin(performance.now() * 0.006) : 0));
    const B = this.boss;
    if (B && B.engaged && !B.gone) {
      this.bossEl.classList.add('on');
      this.bossEl.querySelector('.name').textContent = B.displayName;
      this.bossEl.querySelector('.fill').style.width = (B.hp / B.maxHp * 100) + '%';
      this.bossEl.querySelector('.chip').style.width = (B.hpChip / B.maxHp * 100) + '%';
      this.bossEl.querySelector('.poise i').style.width = (Math.min(1, B.stagger / B.staggerMax) * 100) + '%';
    } else this.bossEl.classList.remove('on');
  }
}
