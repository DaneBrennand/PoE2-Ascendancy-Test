// Combat core: player resources (user 23 Dec: no stamina any more) - health (regenerates after a short pause), mana
// (bone form: its magic projectiles - waves, the nova, World Splitter - cost mana, every slash a little; regenerates
// quickly), the ghostflame energy shield (bone form only: soaks damage before health, recharges after a pause),
// spirit (kept full: shown, not used yet), the stun meter (hits build it, it ebbs away; full = a heavy stun), damage taken (i-frames from the authored dodge windows, hit reactions, knockback,
// heavy hits knock you down), Berserk earned by landed blows and broken by damage, death (ragdoll + YOU DIED, then a
// full reset), and the values the HUD frames show (player bars bottom, boss bar top; the boss stun meter is never shown).
import { XS } from './xskill.js';
import * as THREE from 'three';
import { MOVES } from './moves.js';
import { Ragdoll } from './ragdoll.js';

const FREE = /\/(swap|calm|berserk|stance|hurt|hurt_big)$/;
// resource tuning (user 23 Dec: health + mana regenerate "moderately fast")
export const BZ_HUMAN = 1.3;
export const READY = { DMG: 1.2, LEECH: 0.15 };   // (user 11:31) Berserk ready: +20% damage (all forms); human form leeches 15% of damage dealt   // Berserk build-up in human form vs bone form (user 23 Dec 10:28: makes the human form viable)
export const MANA = { WAVE: 6, NOVA: 22, SPLITTER: 10, SPLIT_TIER: 20, SPLIT_HIT: 12, SLASH: 1.5, SKILL_MIN: 10, DELAY: 0.6 };
export const REGEN = { HP: 0.03, HP_DELAY: 2.5, MANA: 0.12, ES: 0.3, ES_DELAY: 2.0 };   // fractions of the max per second
export const STUN = { PER_HP: 2.4, HEAVY: 1.5, EBB: 0.3, EBB_DELAY: 1.5, LOCK: 1.1 };   // a blow of 1/2.4 of your health fills it

export class Combat {
  constructor({ player, bz, hud, fx, world, input, scene, onReset }) {
    Object.assign(this, { player, bz, hud, fx, world, input, scene, onReset });
    this.maxHp = 1000; this.hp = 1000; this.hpChip = 1000; this.hurtT = 9;
    this.maxMana = 100; this.mana = 100; this.manaDelay = 0; this.manaChip = 100; this.manaBlink = 0;
    this.maxEs = 300; this.es = 0; this.esDelay = 0;   // ghostflame energy shield (bone form)
    this.maxSpirit = 100; this.spirit = 100;
    this.stun = 0; this.stunT = 9; this.stunnedT = 0; this.stunFlash = 0;
    this.dead = false; this.deathT = 0; this.flash = 0; this.lowHpPulse = 0;
    this.ragdoll = new Ragdoll(player, world);
    this.boss = null;
    // DOM (the health / stamina / boss bars live in the HUD frames: hud.js reads hp, hpChip, st and boss from here)
    if (hud) hud.combat = this;
    this.died = document.createElement('div'); this.died.id = 'youdied'; this.died.innerHTML = '<div class="band"></div><div class="txt">YOU DIED</div>';
    document.body.appendChild(this.died);
    this.veil = document.createElement('div'); this.veil.id = 'veil'; document.body.appendChild(this.veil);
    this.felledEl = document.createElement('div'); this.felledEl.id = 'felled'; this.felledEl.innerHTML = '<div class="band"></div><div class="txt">ENEMY FELLED</div>'; document.body.appendChild(this.felledEl);
    this.hurtV = document.createElement('div'); this.hurtV.id = 'hurtv'; document.body.appendChild(this.hurtV);
    // mana (bone form): the magic skills need it up front (refused without - the orb flickers), every slash pays a
    // little (never refused); a heavy stun locks out everything but the hit reactions
    player.onChargeTier = (t, a) => this.chargeTier(t, a); player.onSplitImpact = (t) => this.splitImpact(t);
    const orig = player.startAction.bind(player);
    player.startAction = (key, opts = {}) => {
      if (this.dead) return false;
      if (this.stunnedT > 0 && !FREE.test(key)) return false;
      const cost = this.boneForm() ? this.manaCostOf(key) : 0;
      if (cost >= MANA.SKILL_MIN && this.mana < cost) { this.manaBlink = 0.7; return false; }
      const ok = orig(key, opts);
      if (ok && cost > 0) this.useMana(Math.min(cost, this.mana));
      return ok;
    };
    // Berserk is built by hits that LAND (any source), never by whiffs
    world.hitListeners.push((d, dmg, pos, kind) => {
      if (this.dead) return;
      const p = kind === 'melee' ? 1 : kind === 'impact' || kind === 'slash' || kind === 'wave' ? 0.7 : kind === 'burn' || kind === 'claw' ? 0.1 : 0.35;   // (the Splitter wall / arm ticks build Berserk only a little)
      if (bz.arenaRules && !d.isBoss) return;   // (user 10:41) in the Sanctum only blows on the boss build it
      bz.addHit(p * (player.human ? BZ_HUMAN : 1));   // (user 10:28) human form builds it a little faster
      // (user 23 Dec 10:25: no lifesteal in Berserk - the old landed-hit heal is gone)
      // (user 11:31) human form with Berserk ready: lifesteal on every landed blow
      if (player.human && bz.ready && !bz.active && dmg > 0) this.heal(dmg * READY.LEECH, true);
    });
  }
  heal(amt, quiet = false) { if (this.dead || amt <= 0) return; this.hp = Math.min(this.maxHp, this.hp + amt); if (this.hpChip < this.hp) this.hpChip = this.hp; if (!quiet) this.healGlow = Math.min(1, (this.healGlow || 0) + amt / 80); }
  boneForm() { const P = this.player; return !P.human && !P.berserk; }
  manaCostOf(key) {
    if (FREE.test(key)) return 0;
    const mv = MOVES[key] || {};
    if (/\/buff$/.test(key)) return MANA.NOVA;          // X: the ghostflame nova
    if (mv.splitter) return MANA.SPLITTER;               // World Splitter
    if (mv.hits) return MANA.SLASH;                      // any slash: a little
    return 0;
  }
  // (user 10:51) World Splitter in bone form: a little to start, a decent draw on every charge tier, some on the final blow.
  //   Not enough for the next tier = the charge stops building and the chop comes down at the tier reached.
  chargeTier(tier, a) { if (!this.boneForm() || !(a && a.mv && a.mv.splitter)) return true; return this.useMana(MANA.SPLIT_TIER); }
  splitImpact() { if (this.boneForm()) this.useMana(Math.min(MANA.SPLIT_HIT, this.mana)); }
  useMana(n) { if (n <= 0) return true; if (this.mana < n) { this.manaBlink = 0.7; return false; } this.mana -= n; this.manaDelay = MANA.DELAY; return true; }
  // a magic projectile (wave) about to fire: paid from the mana pool in bone form, refused (no wave) without
  payProjectile() { return !this.boneForm() || this.useMana(MANA.WAVE); }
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
    // (user 23 Dec 10:25) bone form: the ghostflame shield soaks the blow first; whatever gets through costs ONE notch
    // of the Berserk meter (any size of blow), not health - only with the meter empty does health take it. Berserk:
    // every blow costs a notch and health is never touched by enemies (it only burns down on its own, main.js).
    // The stun meter builds from the whole blow (not in Berserk).
    let hpDmg = dmg; const bone = this.boneForm(), bzA = this.bz.active;
    if (bone && this.es > 0) { const a = Math.min(this.es, dmg); this.es -= a; hpDmg -= a; this.esHit = 1; }
    if (hpDmg > 0 && (bone || bzA) && this.bz.takeHit()) hpDmg = 0;
    if (bzA) hpDmg = 0;
    this.esDelay = REGEN.ES_DELAY; if (hpDmg > 0) this.hurtT = 0;
    this.hp = Math.max(0, this.hp - hpDmg); this.grace = opts.grace ?? 0.35; this.flash = hpDmg > 0 ? 1 : 0.35;
    if (!bzA) { this.stun += dmg / this.maxHp * STUN.PER_HP * (opts.heavy || dmg >= 90 ? STUN.HEAVY : 1) * (opts.tick ? 0.5 : 1); this.stunT = 0; }
    let heavyStun = false; if (this.stun >= 1) { this.stun = 0; heavyStun = true; this.stunFlash = 1; }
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
    if (heavyStun || (!opts.tick && this.staggerLock <= 0)) {
      const S = P.stance;
      // the stun meter filled: a HEAVY STUN - the big reaction, through any poise, and no actions for a moment
      if (heavyStun) { this.stunnedT = STUN.LOCK; P.action = null; }
      P.startAction(S + (heavy || heavyStun ? '/hurt_big' : '/hurt'), { blendIn: 0.04 });
      if (P.action && /hurt/.test(P.action.key)) { P.action.hurtDir = dir.clone(); }
      P.vel.copy(dir).multiplyScalar(heavy || heavyStun ? 6.5 : 3.2);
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
  // everything full again (respawn, entering / leaving the Sanctum); the shield refills only in bone form
  refill() { this.hp = this.maxHp; this.hpChip = this.maxHp; this.mana = this.maxMana; this.manaChip = this.maxMana; this.es = this.boneForm() ? this.maxEs : 0; this.stun = 0; this.stunnedT = 0; this.hurtT = 9; }
  reset() {
    this.dead = false; this.hp = this.maxHp; this.hpChip = this.maxHp; this.grace = 0; this.refill();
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
    // regeneration: health after a short pause since the last hit (War Cry, human X, quickens it - it used to quicken
    // stamina), mana after a shorter one since the last spend (no health regen in Berserk: its drain + lifesteal stay as they were); the shield recharges after a pause in bone form and
    // fades away in the other forms; the stun meter ebbs once you stop being hit
    this.hurtT += dt; this.stunT += dt; this.stunnedT = Math.max(0, this.stunnedT - dt);
    { const a = this.player.action; if (a && a.charge && !a.charge.released) this.manaDelay = MANA.DELAY; }   // no mana recovery while a charge is held
    this.manaDelay = Math.max(0, this.manaDelay - dt); this.esDelay = Math.max(0, this.esDelay - dt);
    this.manaBlink = Math.max(0, this.manaBlink - rawDt); this.stunFlash = Math.max(0, this.stunFlash - rawDt * 1.5); this.esHit = Math.max(0, (this.esHit || 0) - rawDt * 3); this.healGlow = Math.max(0, (this.healGlow || 0) - rawDt * 1.5);
    if (!this.dead) {
      if (this.hurtT > REGEN.HP_DELAY && this.hp < this.maxHp && !this.bz.active) this.heal(this.maxHp * REGEN.HP * dt * (P.warcryT > 0 ? XS.WARCRY_REGEN : 1), true);
      if (this.manaDelay <= 0) this.mana = Math.min(this.maxMana, this.mana + this.maxMana * REGEN.MANA * dt);
      if (this.boneForm()) { if (this.esDelay <= 0) this.es = Math.min(this.maxEs, this.es + this.maxEs * REGEN.ES * dt); }
      else this.es = 0;   // (user 13:45) no shield outside the bone form - and nothing to watch drain at the start
      if (this.stunT > STUN.EBB_DELAY) this.stun = Math.max(0, this.stun - STUN.EBB * dt);
    }
    if (this.manaChip > this.mana) this.manaChip = Math.max(this.mana, this.manaChip - dt * this.maxMana * 0.5); else this.manaChip = this.mana;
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
    this.hurtV.style.opacity = Math.min(1, this.flash * 0.85 + (this.hp < this.maxHp * 0.25 && !this.dead ? 0.25 + 0.15 * Math.sin(performance.now() * 0.006) : 0));
  }
}
