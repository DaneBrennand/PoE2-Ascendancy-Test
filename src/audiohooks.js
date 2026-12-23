// Game -> sound wiring. Everything is observed from the outside: per-frame polling of state the systems already keep
// (the player's action clock + hit windows, foot contacts, the boss's act clock, beam / rift / fire / Berserk state,
// the ragdoll's contacts) plus thin wrappers around the existing effect calls (impact, wave, nova, slam, crater, debris,
// ...). No gameplay code changes. Systems that do not exist yet (jump, blade buff, the transformation) are picked up
// automatically when they appear (guarded: nothing breaks while they are absent).
import * as THREE from 'three';
import { MOVES } from './moves.js';
import { lanceMove, lanceFire } from './lunge.js';

const V = () => new THREE.Vector3();
// the Arbiter's walk / run plant times (clip seconds), measured from the clips' ankle heights
const LOCO_STEPS = { walk_01: [0.95, 1.97], run_01: [0.45, 0.97] };
// whoosh peak time (s, real time) per swing sample: the swing sound is started so its peak lands mid hit-window
// human-form swing sets: 'swk_' = only the takes the user picked from H01-H19 (tools/audio/swing_takes.json)
const HUMAN_SW = 'swk_';
const PEAK = { sw_dual: 0.16, sw_dual_heavy: 0.22, sw_gs: 0.27, sw_gs_heavy: 0.36, swk_dual: 0.16, swk_dual_heavy: 0.22, swk_gs: 0.27, swk_gs_heavy: 0.36, boss_swing: 0.3, boss_thrust: 0.25 };
// the transformation timeline (s at duration 1 = 4.2 s; scaled to the transform action's length). The transform module
// can call GAME.sfx.transformSequence(duration) itself, or audio.play('transform_*') per beat.
const TF = [
  [0.0, 'transform_scream'], [0.0, 'vo_human_scream'], [0.05, 'transform_burn'], [0.5, 'transform_burn', 0.7], [0.6, 'transform_sizzle_hit'], [1.1, 'transform_tear'], [1.35, 'transform_bone'],
  [1.6, 'transform_sizzle_hit'], [1.7, 'transform_tear'], [1.9, 'transform_bone'], [2.1, 'transform_bone', 0.8], [2.3, 'transform_tear'], [2.45, 'transform_bone'],
  [2.55, 'transform_eyes'], [2.7, 'transform_gore'], [2.75, 'transform_whoosh'], [2.9, 'transform_splash'], [3.05, 'transform_splash'], [3.2, 'transform_splash', 0.8],
  [3.3, 'transform_bone', 0.7], [3.4, 'transform_splash', 0.7], [3.6, 'transform_splash', 0.6], [3.85, 'transform_splash', 0.5],
];

export function installAudioHooks(audio, g) {
  const { player, fx, combat, bz, world, hud, photo } = g;
  const A = audio, P = player, I = player.input;
  const H = { act: null, sw: new Set(), feet: { L: { on: true }, R: { on: true } }, lock: null, help: false, dbg: false, lungeAct: null, last: {}, boss: null, zk: 0, air: 0, rift: new Map(), tf: null, errs: new Set() };
  const once = (k, gap) => { const t = performance.now() / 1000; if (H.last[k] && t - H.last[k] < gap) return false; H.last[k] = t; return true; };
  const ppos = () => P.pos.clone().setY(P.pos.y + 1.0);
  const wrap = (obj, fn, after, before) => { if (!obj) return; const o = obj[fn]; if (typeof o !== 'function' || o.__sfx) return; const w = obj[fn] = function (...a) { if (before) before.apply(this, a); const r = o.apply(this, a); if (after) try { after.call(this, r, ...a); } catch (e) { console.warn('sfx', fn, e); } return r; }; w.__sfx = true; };
  const human = () => P.human === true || P.form === 'human' || (g.transform && g.transform.human) || false;   // the upcoming base form: plain steel, no magic layers

  // ---------------------------------------------------------------- the character's voice, per form (human / bone / Berserk)
  // Occasional, never every swing: a chance per swing / action plus a cooldown, one line at a time (a new one is skipped while
  // another sounds; only being hurt or dying cuts in).
  const vform = () => (human() ? 'human' : P.berserk ? 'bz' : 'bone');
  let vox = null;
  function voice(kind, { p = 1, gap = 1.5, delay = 0, gain = 1, cut = false, form = vform() } = {}) {
    const now = performance.now() / 1000;
    if (!cut) { if (vox && !vox.ended) return false; if (now - (H.voxT || -99) < gap || Math.random() > p) return false; }
    const name = `vo_${form}_${kind}`; if (!A.has(name)) return false;
    if (vox && !vox.ended) vox.stop(0.05);
    vox = A.play(name, { follow: ppos, delay, gain }); if (vox) H.voxT = now;
    return !!vox;
  }
  function swingVoice(name, mv) {
    const heavy = /_heavy$/.test(name) || (mv.dmg || 1) >= 2;   // heavies / finishers: much more likely, the longer line
    // the grunt lands with the blade; the Berserk gasp is drawn in ahead of its snarl, so it starts with the whoosh
    voice(heavy ? 'heavy' : 'atk', { p: heavy ? 0.75 : 0.45, gap: heavy ? 0.9 : 1.7, delay: P.berserk && !human() ? 0 : Math.max(0, PEAK[name] - 0.12) });
    H.combo = (H.combo || 0) + 1; H.comboT = performance.now() / 1000;
  }
  // bone forms breathe after exertion (sparingly): once a combo is over, or on a hard landing
  function breathe(p) {
    const now = performance.now() / 1000;
    if (human() || now - (H.breathT || -99) < 9) return;
    if (voice('breath', { p, gap: 0 })) H.breathT = now;
  }
  // the player is struck
  wrap(fx, 'swapJoin', (r, pl, to) => A.play(to === 'dual' ? 'swap_rip' : 'swap_snap', { follow: ppos }));
  wrap(fx, 'landDust', (r, pos) => { if (once('land', 0.25)) A.play(H.air > 0.35 ? 'land_heavy' : 'land', { pos: (pos || P.pos).clone() }); });
  wrap(fx, 'footstep', (r, pos) => { if (P.speed < 0.5 && pos && once('shuffle', 0.12)) A.play('foot_walk', { pos: pos.clone(), gain: 0.35 }); });   // standing re-plants
  const cx = fx.cx;
  // X skill (xskill.js): one compact burst per form at the cast; the human War Cry = the shout (voice bus, cuts any line) + a low force whump
  // (00:24) the nova is roared out: bone form's heavy war-shout, Berserk's demon scream (the line it transforms with)
  wrap(fx.xskill, 'nova', (r, pl, red) => { A.play(red ? 'x_nova_bz' : 'x_nova', { follow: ppos }); if (!human()) voice(P.berserk ? 'scream' : 'heavy', { cut: true, gain: P.berserk ? 0.9 : 1 }); });
  wrap(fx.xskill, 'warcry', () => { if (vox && !vox.ended) vox.stop(0.03); vox = A.play('x_warcry', { follow: ppos }); H.voxT = performance.now() / 1000; A.play('x_blast', { follow: ppos, delay: 0.03 }); });
  wrap(cx, 'wave', (w, pl, o = {}) => {
    if (o.quiet || !w || o.rend) return;   // the full-charge rend is part of the World Splitter impact (+ its own travelling loop)
    const m = w.slot && w.slot.m; A.play('wave_launch', m ? { pos: m.position.clone(), gain: Math.min(1.2, 0.7 + 0.25 * (o.power || 1)) } : { follow: ppos });
  });
  wrap(cx, 'explode', (r, pos, power = 1) => { if (pos && once('cxe', 0.06)) { H.last.mark = performance.now() / 1000; A.play('cx_explode', { pos: pos.clone(), gain: Math.min(1, 0.55 + 0.3 * power) }); if (power > 1.2) A.duckFor(0.3, 0.1, 0.5); } });
  // damage marks (craters / frozen cracks punched into the stone) that are not already part of an explosion
  const lanceQuiet = () => { const L = g.getLunge && g.getLunge(); return !!(L && L._detonating); };   // the lance's own marks: silent (its one sound covers the cast)
  wrap(cx, 'markBurst', (r, pos, radius = 0.5, o = {}) => { if (!pos || lanceQuiet() || !once('mark', 0.08)) return; A.play('crater', { pos: pos.clone(), gain: Math.min(1.1, 0.5 + radius * 0.6) }); if (o.frost) A.play('frost', { pos: pos.clone(), gain: 0.6 }); });
  if (cx && cx.scorchField) {
    wrap(cx.scorchField, 'add', (r, origin, gy, dir, speed, hw, h, frost) => { if (origin && once('scorch', 0.08)) A.play(frost ? 'frost' : 'scorch', { pos: origin.clone() }); });
    wrap(cx.scorchField, 'addBurst', (r, pos, o = {}) => { if (pos && !lanceQuiet() && once('mark', 0.08)) { A.play('crater', { pos: pos.clone(), gain: 0.8 }); if (!o.phys) A.play(o.frost ? 'frost' : 'scorch', { pos: pos.clone(), gain: 0.6 }); } });
  }
  // Berserk: the transform (enter / leave) and the unlock
  wrap(bz, 'toggle', (on) => {
    if (on) { A.play('bz_enter', { follow: ppos }); A.play('bz_hell', { follow: ppos }); A.play('bz_choir', { follow: ppos }); voice('scream', { cut: true, form: 'bz', delay: 0.03 }); A.duckFor(0.75, 1.3, 1.4); for (let i = 0; i < 3; i++) A.play('blood', { pos: P.pos.clone(), delay: 0.35 + i * 0.12 }); }
    else { A.play('bz_exit', { follow: ppos }); A.duckFor(0.3, 0.2, 0.8); }
  }, function () { if (!this.active) H.last.mark = performance.now() / 1000; });   // entering: the blast covers the nova's ground cracks (no crater / scorch fizz on top)
  { const r0 = bz.onReady; bz.onReady = (...a) => { A.play('bz_ready', { follow: ppos }); if (r0) return r0(...a); }; }
  // hits landed on anything (dummies, the Arbiter): edge + material, scaled by damage
  world.hitListeners.push((d, dmg, pos, kind) => {
    const p = (pos || d.pos).clone();
    if (kind === 'melee') {
      const heavy = dmg >= 110;
      // (22:48) the Arbiter: the blade bites flesh through holy plate - flesh + a metal ring under it, heavy blows add weight
      if (d.isBoss) { A.play('hit_flesh', { pos: p }); A.play('hit_armor', { pos: p, gain: 0.55 }); A.play('blood', { pos: p, gain: 0.5 }); if (heavy) A.play('hit_heavy', { pos: p, gain: 0.8 }); }
      else { A.play(A.has('dummy_hit') ? 'dummy_hit' : 'hit_dummy', { pos: p }); if (heavy) A.play('hit_heavy', { pos: p, gain: 0.7 }); }   // straw-stuffed burlap pells on oak posts ('dummy_hit' when the audio set provides it)
      if (heavy && once('hduck', 0.2)) A.duckFor(0.2, 0.05, 0.3);
    } else if (kind === 'wave') { if (once('wh' + world.dummies.indexOf(d), 0.05)) A.play('wave_hit', { pos: p }); }
    else if (kind === 'beam') { lungeCheck(); }   // (the Lunging Strike beam: its one sound covers the hit - no separate impact / detonation sounds)
    else if (kind === 'impact' || kind === 'slash' || kind === 'nova') { if (once('imp', 0.05)) A.play(d.isBoss ? 'hit_flesh' : A.has('dummy_hit') ? 'dummy_hit' : 'hit_dummy', { pos: p, gain: 0.8 }); }
  });
  // the player is struck
  wrap(combat, 'playerHit', function (r, dmg, from, o = {}) {
    if (!(this.hp < this._hp0) || this.hp <= 0) return;   // dodged / grace / death (die() has its own sound)
    if (o.tick) { if (once('burn', 0.2)) A.play('burn_tick', { follow: ppos }); return; }
    const heavy = o.heavy || dmg >= 90;
    // body foley and voice are separate events (the voice on its own bus)
    A.play(heavy ? 'hurt_heavy_body' : 'hurt_body', { follow: ppos }); voice('hurt', { cut: true });
    for (let i = 0; i < (heavy ? 3 : 1); i++) A.play('blood', { pos: P.pos.clone(), delay: 0.3 + i * 0.15 + Math.random() * 0.1 });
  }, function () { this._hp0 = this.hp; });
  wrap(combat, 'die', () => {
    A.play('death_body', { follow: ppos }); voice('death', { cut: true, form: H.dieForm });
    A.play('ui_died', { delay: 0.2 }); A.duckFor(0.5, 1.5, 2.0);
  }, () => { H.dieForm = vform(); });
  if (g.arena && g.arena.fog) {   // the fog wall rising / thinning away
    const fw = g.arena.fog, at = () => fw.c.clone().setY(fw.c.y + 1.5);
    wrap(fw, 'raise', function () { if (this.state === 'rising' && this.t === 0) A.play('fog_rise', { pos: at() }); });
    wrap(fw, 'dissolve', function () { if (this.state === 'fading' && this.t === 0) A.play('fog_dissolve', { pos: at() }); });
  }
  wrap(combat, 'felled', () => { A.play('ui_felled', { delay: 0.6 }); });
  // the boss music: fades out when the player dies (it starts again with the next encounter)
  wrap(combat, 'die', () => { if (A.music) A.music.stop(2.5, 'player died'); });
  if (photo) wrap(photo, 'toggle', () => A.play('ui_click'));

  // ---------------------------------------------------------------- the transformation (human -> bone form)
  function transformSequence(dur = 4.2, follow = ppos) {
    const k = dur / 4.2; for (const [t, n, gn] of TF) A.play(n, { follow, delay: t * k, gain: gn ?? 1 });
    H.tf = { t: 0, end: 3.9 * k, follow };   // the skin sizzles under it all (managed loop)
    A.duckFor(0.35, 3.0 * k, 1.5);
  }

  // ---------------------------------------------------------------- per frame
  // Lunging Strike beam (bone frost / Berserk red): ONE sound per cast - charge-in, ignition, a short roar that tails out
  // with the beam (gen_lance.py). Started LANCE_IG s ahead of the ignition (lunge.js FIRE, move time) so its hit lands
  // on the lance igniting; a cast entered late starts it part-way in. lungeCheck: the fallback at the ignition itself.
  const LANCE_IG = 0.24;   // (ignition time per move: lunge.js lanceFire)
  function lanceSound(a, late) {
    if (H.lanceAct === a) return; H.lanceAct = a;
    const off = late ? LANCE_IG : Math.max(0, LANCE_IG - lanceIn(a));
    A.play(P.berserk ? 'lance_fire_bz' : 'lance_fire', { follow: ppos, offset: off > 0.005 ? off : undefined });
    if (A.log) A.log.push([+A.ctx.currentTime.toFixed(3), '#lance_offset ' + off.toFixed(3)]);   // (tests: where in the sound it started)
    if (once('lduck', 0.5)) A.duckFor(0.25, 0.1, 0.45);
  }
  function lanceIn(a) {   // real seconds until the move clock reaches the ignition (the clip warp's rate changes on the way)
    let t = a.t, s = 0; const k = P.berserk ? 1.15 : 1;   // k: Berserk runs the player 15 % faster (main.js player.update)
    const F = lanceFire(P, a); for (let i = 0; i < 80 && t < F; i++) { const h = Math.min(0.01, F - t); s += h / Math.max(0.05, P.rateAt(a.mv, t) * k); t += h; }
    return s;
  }
  function lungeCheck() {
    const L = g.getLunge && g.getLunge();
    if (L && L.act && L.act !== H.lungeAct) { H.lungeAct = L.act; lanceSound(L.act, true); }
  }
  const swingName = (a) => {
    const mv = a.mv, S = P.stance, set = human() ? HUMAN_SW : 'sw_';
    if (/\/r_dash$/.test(a.key)) return null;   // its own streak sound
    if (S === 'gs') return (mv.dmg || 1) >= 2.2 || mv.splitter ? set + 'gs_heavy' : set + 'gs';
    return (mv.dmg || 1) >= 1.8 ? set + 'dual_heavy' : set + 'dual';
  };
  const buffLevel = () => {   // blade buff state from the moves branch (any of these, whichever exists)
    for (const v of [P.buffT, P.buffTime, P.buffK, P.weapons && P.weapons.buffK, P.weapons && P.weapons.buffT]) if (typeof v === 'number') return v > 0 ? 1 : 0;
    if (typeof P.buffed === 'boolean') return P.buffed ? 1 : 0;
    return 0;
  };
  function actionStart(a, prev) {
    const k = a.key;
    if (k === 'dodge_f') A.play('roll', { follow: ppos });
    else if (k === 'dodge_b') A.play('backstep', { follow: ppos });
    else if (/^side_/.test(k)) A.play('sidestep', { follow: ppos });
    else if (/bz_dash|bz_side/.test(k)) A.play('bz_dash', { follow: ppos });
    else if (/\/r_dash$/.test(k)) A.play('r_dash', { follow: ppos });
    else if (/\/stance$/.test(k)) { if (!(prev && MOVES[prev] && MOVES[prev].toStance)) A.play('stance', { follow: ppos }); }
    else if (/\/berserk$/.test(k)) A.play('bz_gather', { follow: ppos });
    else if (/\/hswap$/.test(k)) { A.play('weapon_swap_gear', { follow: ppos }); voice('atk', { p: 0.15, gap: 3, gain: 0.5 }); }   // human form: hands go to the gear
    else if (/^(stop|stop_run|pivot)$/.test(k)) A.play('foot_scuff', { pos: P.pos.clone(), gain: k === 'pivot' ? 0.6 : 0.8 });
    else if (/transform|ascend/i.test(k) && !(g.transform && g.transform.ownsAudio)) transformSequence(a.mv && a.mv.dur ? Math.min(6, Math.max(2.5, a.mv.dur)) : 4.2);
    // (X / */buff: its sounds play on the cast itself - fx.xskill nova / warcry, wrapped below)
  }
  // effort on a dodge / roll / flip: now and then, softer than an attack
  const dodgeVoice = (k) => { if (/^(dodge_|side_)|bz_dash|bz_side/.test(k)) voice('atk', { p: 0.22, gap: 2.5, gain: 0.7 }); };
  function lateHooks() {   // systems from other branches: wrapped as soon as they exist
    if (typeof P.tryJump !== 'function' && typeof P.jump === 'function' && !P.jump.__sfx) wrap(P, 'jump', (r) => { if (r !== false && once('jump', 0.3)) A.play('jump', { pos: P.pos.clone() }); });
    const T = g.transform || (window.GAME && window.GAME.transform);
    if (T && !g.transform) g.transform = T;
    if (T && typeof T.start === 'function' && !T.start.__sfx && !T.ownsAudio) wrap(T, 'start', () => { if (once('tf', 1)) transformSequence(T.duration || 4.2); });
  }
  function updatePlayer(dt) {
    lateHooks();
    const a = P.action;
    if (a !== H.act) { const prev = H.act ? H.act.key : null; H.act = a; H.sw = new Set(); H.charge = false; if (a) { actionStart(a, prev); dodgeVoice(a.key); } }
    // human weapon swap (player.js updateHumanSwap): the outgoing blades are let go and slide home over TS, the incoming
    // ones are gripped and slide out. Twin blades = two slides a few ms apart, the greatsword one.
    if (a && a.hswap) {
      const slides = (snd, stance) => { A.play(snd, { follow: ppos }); if (stance === 'dual') A.play(snd, { follow: ppos, delay: 0.04, gain: 0.7 }); };
      if (a.hswap.released && !H.sw.has('out')) { H.sw.add('out'); slides('weapon_swap_sheathe', a.mv.humanSwap.from); }
      if (a.hswap.grabbed && !H.sw.has('in')) { H.sw.add('in'); slides('weapon_swap_draw', a.mv.humanSwap.to); }
    }
    if (a && a.mv.hits) {
      const mv = a.mv, name = swingName(a);
      if (name) mv.hits.forEach((h, i) => {
        if (H.sw.has(i)) return;
        if (mv.segments && mv.segments.findIndex((e) => h[0] < e) > a.seg) return;   // that swing wasn't pressed
        if (mv.chop && !(a.charge && a.charge.released)) return;
        const rate = P.rateAt(mv, a.t) * (P.berserk ? 1.15 : 1);
        const mid = h[0] + (h[1] - h[0]) * 0.4;
        if (a.t < mid - PEAK[name] * rate) return;
        H.sw.add(i);
        if (a.t > h[1]) return;   // started past this swing (skipped wind-up): no late whoosh
        if (!lanceMove(P, a) || h[0] > lanceFire(P, a) + 0.3) {   // (dash_skill: only its first swing is the beam; the second keeps its whoosh)   // (Lunging Strike's beam: its own sound carries the thrust - a whoosh peaking after the ignition read as a stray late sound)
          A.play(name, { follow: ppos });
          if (P.berserk) A.play('sw_fire', { follow: ppos });
        }
        swingVoice(name, mv);
      });
    }
    // jump: take-off on the frame the body leaves the ground, touchdown when it lands (player.jumpAir edges)
    if (typeof P.tryJump === 'function') { const ja = !!P.jumpAir; if (ja && !H.ja) { if (once('jump', 0.3)) { A.play('jump', { pos: P.pos.clone() }); voice('atk', { p: 0.3, gap: 2.5, gain: 0.75 }); } } else if (!ja && H.ja) { if (once('land', 0.25)) A.play('land_heavy', { pos: P.pos.clone() }); breathe(0.35); H.air = 0; } H.ja = ja; }
    // airborne time (jumps / drops) - landings get the heavier sound
    if (P.grounded === false) H.air += dt; else if (H.air > 0) { const t = H.air; H.air = 0; if (t > 0.2 && once('land', 0.25)) A.play(t > 0.35 ? 'land_heavy' : 'land', { pos: P.pos.clone() }); }
    if (H.combo && !(a && a.mv.hits) && performance.now() / 1000 - H.comboT > 1.1) { if (H.combo >= 3) breathe(0.55); H.combo = 0; }
    // World Splitter: the hold - a growing hum while the blade drinks power
    const ch = a && a.mv.chop && a.charge && !a.charge.released && a.t > 0.6;
    if (ch && !H.charge) { H.charge = true; A.play('charge_start', { follow: ppos }); }
    A.loop('charge', 'charge_loop', ch ? 0.5 + 0.25 * (a.charge.tier || 0) : 0, { follow: ppos, rate: ch ? 0.85 + 0.12 * (a.charge.tier || 0) + 0.02 * a.charge.time : undefined, attack: 0.6, release: 0.08 });
    for (const ev of P.events) {
      if (ev.type === 'tier') { A.play(ev.tier >= 2 ? 'tier2' : 'tier1', { follow: ppos }); A.duckFor(0.25, 0.1, 0.5); }
      else if (ev.type === 'impact') { const gp = P.weapons.tipGroundPoint(world), k = Math.min(2, ev.tier | 0);
        if (P.human) A.play('hsplit_impact' + k, { pos: gp.clone() });   // human form: the big mega slice (its debris and wind rush are in the take)
        else { A.play('splitter_impact' + k, { pos: gp.clone() }); A.play('debris', { pos: gp.clone(), delay: 0.35, gain: 0.5 + 0.25 * ev.tier }); } A.duckFor(0.35 + 0.15 * ev.tier, 0.2 + 0.2 * ev.tier, 1.0 + 0.5 * ev.tier); }
    }
    // World Splitter's rend travelling: grinding stone + roaring fire riding the crescent; a crack where it bites into a solid
    const live = new Set();
    for (const w of (cx && cx.waves) || []) {
      if (!w.rend || !w.slot) continue; live.add(w);
      let R = H.rift.get(w); if (!R) { R = { key: 'rift' + (H.riftN = (H.riftN || 0) + 1), inside: false }; H.rift.set(w, R); }
      const left = w.life ? Math.max(0, Math.min(1, (w.life - w.t) / 0.8)) : 1;
      A.loop(R.key, 'rift_loop', left * Math.min(1.2, 0.6 + 0.3 * (w.power || 1)), { pos: w.slot.m.position, attack: 0.05, release: 0.5 });
      if (w.inside && !R.inside && once('riftb', 0.15)) A.play('rift_break', { pos: w.slot.m.position.clone() });
      R.inside = !!w.inside;
    }
    for (const [w, R] of H.rift) if (!live.has(w)) { A.loop(R.key, 'rift_loop', 0, { release: 0.5 }); H.rift.delete(w); }
    // footsteps: the planted foot's contact rising edge (locomotion, attack footwork, landings out of rolls)
    const a2 = P.action, rolling = a2 && (a2.mv.roll || a2.mv.backstep || a2.mv.bzDash) && !(a2.mv.plantAt !== undefined && a2.t >= a2.mv.plantAt);
    for (const s of ['L', 'R']) {
      const F = P.feet[s], st = H.feet[s], c = F.contact ?? 1;
      if (st.on && c < 0.3) st.on = false;
      else if (!st.on && c > 0.62) {
        st.on = true;
        const sp = Math.hypot(P.vel.x, P.vel.z);
        if (!rolling && P.grounded !== false && (sp > 0.35 || (a2 && a2.travelling)) && once('foot', 0.11)) {   // (both feet touching in one frame = one step)
          const run = sp > 4.0; A.play(run ? 'foot_run' : 'foot_walk', { pos: (F.pos.lengthSq() > 0 ? F.pos : P.pos).clone(), gain: Math.min(1.1, 0.55 + sp * 0.09) });
        }
      }
    }
    // lock-on
    if (P.lock !== H.lock) { if (P.lock && !H.lock) A.play('ui_lock'); else if (!P.lock && H.lock) A.play('ui_unlock'); H.lock = P.lock; }
    // Lunging Strike beam: its one sound, started just ahead of the ignition
    if (a && lanceMove(P, a) && H.lanceAct !== a && a.t < lanceFire(P, a) + 0.05 && lanceIn(a) <= LANCE_IG + 0.008) lanceSound(a, false);
    lungeCheck();
    // Berserk: heartbeat + the body burning; bone form: soft ghostfire (not in the human base form)
    const alive = !combat.dead;
    const on = bz.active && alive;
    const left = on ? Math.max(0, bz.timer / bz.DURATION) : 1;
    A.loop('heart', 'bz_heart', on ? 0.6 + 0.4 * (1 - left) : 0, { rate: 1 + 0.45 * (1 - left), attack: 0.6, release: 0.5 });
    A.loop('burn', 'bz_burn', on ? 1 : 0, { follow: ppos, attack: 0.4, release: 0.6 });
    A.loop('ghost', 'ghost_loop', !bz.active && alive && !human() && !(P.action && /\/berserk$/.test(P.action.key)) ? 1 : 0, { follow: ppos, attack: 1.5, release: 0.3 });
    // blade buff: a quiet crackle on the coated steel while it lasts
    const bl = alive && !human() ? buffLevel() : 0;
    A.loop('buffF', 'buff_flame_loop', bl && P.berserk ? 1 : 0, { follow: ppos, attack: 0.4, release: 0.6 });
    A.loop('buffI', 'buff_frost_loop', bl && !P.berserk ? 1 : 0, { follow: ppos, attack: 0.4, release: 0.6 });
    // the transformation's sizzle bed
    if (H.tf) { H.tf.t += dt; const k = H.tf.t < H.tf.end ? 1 : 0; A.loop('tfs', 'transform_sizzle', k, { follow: H.tf.follow, attack: 0.3, release: 0.8 }); if (!k) H.tf = null; }
    // corruption flame wall
    const W = cx && cx.wall;
    if (W && W.length) { const c = V(); for (const q of W) c.add(q.p); c.divideScalar(W.length); A.loop('wall', 'flame_wall', Math.min(1, W.length / 40), { pos: c }); }
    else A.loop('wall', 'flame_wall', 0);
    // ragdoll (death): armour and body striking the stone - per segment, from the contacts' approach speed
    const RD = combat.ragdoll;
    if (RD && RD.on && RD.contacts) for (const c of RD.contacts) {
      if (!(c.vn0 < -1.3) || !c.b) continue;
      const k = 'rd' + c.b.i; if (!once(k, 0.35) || !once('rdAny', 0.06)) continue;
      A.play('body_fall', { pos: c.b.x.clone(), gain: Math.min(1.1, 0.35 + (-c.vn0 - 1.3) * 0.22), rate: c.b.k && /arm|hand|fore|shin|foot/i.test(c.b.k) ? 1.25 : 1 });
    }
    // UI: panels + HUD utility inputs (subtle)
    if (hud.showHelp !== H.help || hud.showDebug !== H.dbg) { H.help = hud.showHelp; H.dbg = hud.showDebug; A.play('ui_tick'); }
    if (I && !photo.on) {
      if (I.pressed('camMode')) A.play('ui_tick', { rate: 0.85 });
      if (I.pressed('warp') && !combat.dead) A.play('ui_warp');
      if (I.pressed('slow') || I.pressed('mblur')) A.play('ui_tick', { rate: 0.95 });
    }
  }

  // ---------------------------------------------------------------- ambience per zone: open terrace / inside the Grand Temple
  function updateAmbience(dt) {
    const zone = g.getZone ? g.getZone() : 'hub';
    const tgt = zone === 'arena' ? 1 : 0; H.zk += (tgt - H.zk) * Math.min(1, dt / 1.2);   // eased through the doorway
    const k = H.zk; A.setZone(k);
    A.loop('amb_t', 'amb_terrace', 1 - k * 0.85, { attack: 1.5, release: 1.5 });   // the night wind still blows over the roofless enclosure, softer
    A.loop('amb_s', 'amb_sanctum', k, { attack: 1.5, release: 1.5 });
    const B = H.boss; const wrath = B && g.arena && g.arena.active ? B.wrath || 0 : 0;
    A.loop('amb_w', 'amb_wrath', wrath * k, { attack: 2, release: 2 });
    const ar = g.arena;
    // the fog wall: a low hum where it stands (positional, at its foot)
    const fw = ar && ar.fog; if (fw) { if (!H.fogP) H.fogP = fw.c.clone().setY(fw.c.y + 1.4); A.loop('fogw', 'fog_hum', fw.state === 'off' ? 0 : fw.vis * Math.max(0.2, fw.k) * (1 + 0.6 * fw.touch), { pos: H.fogP, attack: 0.8, release: 1.2 }); }
    if (ar && ar.braziers) ar.braziers.forEach((b, i) => A.loop('braz' + i, 'brazier', (ar.active || ar.awake) ? 1 : 0, { pos: b, attack: 1.5, release: 1.0 }));
  }

  // ---------------------------------------------------------------- the Arbiter
  function attachBoss(B) {
    H.boss = B; const Bp = () => B.target ? B.target.pos : B.pos;
    const BS = H.b = { act: null, sw: new Set(), ev: new Set(), stage: -1, fire: false, dis: false, feet: {}, wing: {}, beam: { from: V(), to: V() } };
    wrap(B, 'intro', () => { A.play('boss_intro', { pos: B.pos.clone().setY(B.pos.y + 4) }); BS.ev = new Set(); if (A.music) A.music.start(0.6); });   // his music starts as he appears
    wrap(B, 'slamFx', (r, c) => { if (!c) return; A.play('boss_slam', { pos: c.clone() }); A.play('debris', { pos: c.clone(), delay: 0.4 }); A.duckFor(0.3, 0.1, 0.6); });
    wrap(B, 'craterFx', (r, c, R) => { if (!c) return; A.play('holy_flash', { pos: c.clone() }); A.play('boss_slam', { pos: c.clone() }); A.play('debris', { pos: c.clone(), delay: 0.45 }); A.play('debris', { pos: c.clone(), delay: 0.9, gain: 0.7 }); A.duckFor(0.45, 0.2, 0.9); });
    if (B.debris) wrap(B.debris, 'burst', (r, p, n = 10) => { if (!p || n < 12 || !once('bdeb', 0.5)) return; A.play('debris', { pos: p.clone(), delay: 0.3, gain: Math.min(1, 0.4 + n / 60) }); });
    wrap(B, 'throwSpear', () => A.play('spear_throw', { follow: Bp }));
    wrap(B, 'detonate', (r, c, R, dmg, big) => { if (!c) return; A.play(big ? 'holy_detonate' : 'holy_strike', { pos: c.clone() }); if (big) { A.play('holy_flash', { pos: c.clone(), gain: 0.7 }); A.duckFor(0.3, 0.15, 0.7); } });
    wrap(B, 'startIre', () => A.play('ire_gather', { follow: Bp }));
    wrap(B, 'startBlink', () => A.play('blink_out', { follow: Bp }));
    wrap(B, 'ascendFx', () => { A.play('phase_ascend', { pos: Bp().clone() }); A.duckFor(0.55, 0.6, 1.5); });
    wrap(B, 'die', () => { A.play('boss_death', { follow: Bp }); A.duckFor(0.4, 1.0, 2.0); BS.dis = false; if (A.music) A.music.stop(3.5, 'boss felled'); });   // the music fades under the felled sting
    wrap(B, 'reset', () => { BS.dis = false; BS.stage = -1; BS.fire = false; if (A.music) A.music.stop(2.5, 'reset'); });
    if (B.ground) wrap(B.ground, 'telegraph', (r, pos, rad, dur) => { if (pos) A.play('sigil', { pos: pos.clone(), rate: Math.max(0.7, Math.min(2.2, 1.0 / Math.max(0.2, dur || 1))) }); });
    if (B.ground && B.ground.lane) wrap(B.ground, 'lane', (r, a, b, hw, dur) => { if (a && b) A.play('sigil', { pos: a.clone().lerp(b, 0.5), rate: Math.max(0.7, Math.min(2.2, 1.0 / Math.max(0.2, dur || 1))) }); });   // the dive's lane sigil
    if (B.beam) wrap(B.beam, 'set', null, (from, to) => { if (from && to) { BS.beam.from.copy(from); BS.beam.to.copy(to); } });
    const meta = (clip) => ((B.model.meta && B.model.meta.clips[clip]) || {}).hits || [];
    B.audioUpdate = (dt) => {
      const act = B.act;
      if (act !== BS.act) {
        BS.act = act; BS.sw = new Set();
        const k = act && act.key;
        if (k === 'lightning' || k === 'aStorm') A.play('boss_cast', { follow: Bp });
        else if (k === 'phase') A.play('phase_rise', { follow: Bp });
        else if (k === 'flinch') A.play('boss_flinch', { follow: Bp });
        else if (k === 'down') A.play('boss_knockdown', { follow: Bp });
      }
      // intro timeline: the two bolts and the landing
      if (B.state === 'intro' && B.introEv) for (const e of ['b1', 'b2', 'land']) if (B.introEv.has(e) && !BS.ev.has(e)) {
        BS.ev.add(e);
        if (e === 'land') { A.play('boss_land', { pos: B.pos.clone() }); A.play('debris', { pos: B.pos.clone(), delay: 0.4 }); A.duckFor(0.5, 0.4, 1.4); } else A.play('holy_strike', { pos: B.pos.clone().setY(B.pos.y + 2) });
      }
      // spear swings: a heavy whoosh peaking mid strike-window (the swoop has its own dive)
      if (act && act.def && !act.def.swoop) {
        const d = act.def;
        const hits = d.hits ? d.hits : d.auto ? meta(d.clip).filter((h) => h[2] > 18).map((h) => [h[0], h[1] + 0.03]) : [];
        const thrust = /thrust|aThrust/i.test(act.key || '');
        hits.forEach((h, i) => {
          if (BS.sw.has(i) || (h[3] && h[3].slam)) return;
          const name = thrust ? 'boss_thrust' : 'boss_swing', mid = h[0] + (h[1] - h[0]) * 0.4;
          if (act.t < mid - PEAK[name] * (act.rate || 1)) return;
          BS.sw.add(i); if (act.t < h[1]) A.play(name, { follow: () => { const a = V(), b = V(); B.spearSeg(a, b); return b; } });
        });
      }
      if (act && act.def && act.def.swoop && act.t >= 2.25 && !BS.sw.has('dive')) { BS.sw.add('dive'); A.play('boss_dive', { follow: Bp }); }
      // Divine Ire: the beam roars while it channels; its sound sits at the beam point nearest to you
      const S = B.ireS, stg = S ? S.stage : -1;
      if (stg !== BS.stage) { if (stg === 1) { A.play('ire_fire', { follow: Bp }); A.play('holy_flash', { follow: Bp, gain: 0.6 }); A.duckFor(0.3, 0.2, 0.8); } if (stg === 2) A.play('ire_end', { follow: Bp }); BS.stage = stg; }
      let near = null;
      if (stg === 1 && A.lp) {
        const f = BS.beam.from, t = BS.beam.to, d = V().subVectors(t, f), L2 = d.lengthSq() || 1;
        const q = V().set(A.lp[0], A.lp[1], A.lp[2]).sub(f); const u = Math.max(0, Math.min(1, q.dot(d) / L2)); near = f.clone().addScaledVector(d, u);
      }
      A.loop('ire', 'ire_loop', stg === 1 ? Math.max(0.2, S.I || 1) : 0, { pos: near || undefined, attack: 0.1, release: 0.25 });
      // Righteous Fire: ignition (rising edge) + aura loop
      const fireOn = !!B.fireOn && B.state !== 'dead';
      if (fireOn && !BS.fire) A.play('rf_ignite', { follow: Bp });
      BS.fire = fireOn;
      A.loop('rf', 'rf_loop', fireOn ? 1 : 0, { pos: B.pos.clone().setY(B.pos.y + 0.8), attack: 0.5, release: 0.8 });
      // death: the dissolve
      if (B.state === 'dead' && B.deathT > 2.9 && !BS.dis) { BS.dis = true; A.play('boss_dissolve', { follow: Bp }); }
      if (!B.model.root.visible || B.gone) { BS.prevWing = null; return; }
      // footsteps. Walk / run: the measured plant times of the cycles (his feet barely leave the floor in the walk, so
      // the plants are timed from the clip clock). Everything else: an ankle coming back down to its lowest height
      // (attack footwork, landings out of the flight clips).
      const cur = B.model.cur, cyc = cur && LOCO_STEPS[cur.name];
      if (cyc) {
        const dur = cur.clip.dur, t1 = cur.t % dur, t0 = BS.locoT ?? t1; BS.locoT = t1;
        // (23:36) walk_01 is a hovering glide: a wingbeat, not a footstep
        for (const ts of cyc) if ((t0 < ts && t1 >= ts) || (t1 < t0 && (ts > t0 || ts <= t1))) A.play(cur.name === 'run_01' ? 'boss_step_run' : 'wing_flap', { pos: B.pos.clone(), gain: cur.name === 'run_01' ? 1 : 0.45 });
      } else BS.locoT = null;
      for (const s of ['L', 'R']) {
        const y = B.model.bonePos(s + '_ankle_jntBnd', V()).y - B.pos.y, F = BS.feet[s] || (BS.feet[s] = { min: y, on: true, t: 0 });
        F.min = Math.min(y, F.min + dt * 0.02); F.t += dt;
        const thr = F.min + 0.07;
        if (F.on && y > thr + 0.12) F.on = false;
        else if (!F.on && y < thr) {
          F.on = true;
          if (!cyc && B.hover < 0.05 && F.t > 0.25 && once('bstep', 0.12)) A.play('boss_step', { pos: B.model.bonePos(s + '_ankle_jntBnd', V()) });
          F.t = 0;
        }
      }
      // wing beats: a wingtip's downstroke relative to the wing root (fast fall = a beat; louder the harder he beats)
      const wr = B.model.bonePos('WNG_root_jntBnd', V()).y;
      for (const s of ['L']) {
        const w = B.model.B && B.model.B('WNG_' + s + '_wing_tip_1_jntBnd'); if (!w) continue;
        const y = w.getWorldPosition(V()).y - wr, W = BS.wing[s] || (BS.wing[s] = { y, up: false, t: 9 });
        const vy = dt > 0 ? (y - W.y) / dt : 0; W.y = y; W.t += dt;
        if (vy > 1.5) W.up = true;
        if (W.up && vy < -6.0 && W.t > 0.4) { W.up = false; W.t = 0; A.play('wing_flap', { pos: w.getWorldPosition(V()), gain: Math.min(1.25, 0.55 + (-vy - 6) * 0.03) }); }
      }
    };
  }

  // master volume + mute: a small slider docked under the debug panel (shown with the debug ` / F2 and help H / F1
  // panels; persisted). N toggles mute (M is motion blur).
  const vol = document.createElement('div'); vol.id = 'volctl';
  vol.innerHTML = '<span>Volume</span><input type="range" min="0" max="100" step="1"><b></b><button type="button">Mute (N)</button><span>Music</span><input type="range" min="0" max="100" step="1"><b></b>';
  vol.style.cssText = 'position:fixed;left:22px;top:22px;z-index:40;display:none;align-items:center;gap:10px;padding:7px 14px;background:rgba(8,6,7,.62);border:1px solid rgba(200,180,170,.18);font:15px/1 "Cormorant Garamond","EB Garamond",Georgia,serif;letter-spacing:.08em;color:#d9cfc8;pointer-events:auto';
  const [vin, min] = vol.querySelectorAll('input'), [vtx, mtx] = vol.querySelectorAll('b'), vbt = vol.querySelector('button');
  for (const i of [vin, min]) i.style.cssText = 'width:120px;accent-color:#b9a89c'; for (const b of [vtx, mtx]) b.style.cssText = 'font-weight:400;min-width:2.2em;text-align:right';
  // music volume (the boss music's own bus; persisted)
  min.value = Math.round((A.music ? A.music.volume : 0.7) * 100);
  min.addEventListener('input', () => { if (A.music) A.music.setVolume(min.value / 100); });
  vbt.style.cssText = 'font:inherit;letter-spacing:inherit;color:inherit;background:transparent;border:1px solid rgba(200,180,170,.25);padding:3px 9px;cursor:pointer';
  vin.value = Math.round(A.volume * 100);
  vin.addEventListener('input', () => { A.setVolume(vin.value / 100); if (A.muted) A.setMuted(false); A.play('ui_tick'); });
  const muteToggle = () => { const m = A.toggleMute(); if (hud.toast) hud.toast(m ? 'Sound off' : 'Sound on'); if (!m) A.play('ui_tick'); };
  vbt.addEventListener('click', muteToggle);
  ['pointerdown', 'mousedown', 'keydown'].forEach((e) => vol.addEventListener(e, (ev) => ev.stopPropagation()));
  addEventListener('keydown', (e) => { if (e.code === 'KeyN' && !e.repeat && !(e.target && /INPUT|TEXTAREA/.test(e.target.tagName))) muteToggle(); });
  document.body.appendChild(vol);
  const volumeUI = () => {
    const t = A.muted ? 'off' : Math.round(A.volume * 100) + ''; if (vtx.textContent !== t) vtx.textContent = t;
    const tm = A.music ? Math.round(A.music.volume * 100) + '' : '-'; if (mtx.textContent !== tm) mtx.textContent = tm;
    const dbg = document.getElementById('debug'); let top = 22;   // dock under the debug panel when it is open
    if (hud.showDebug && dbg) { const r = dbg.getBoundingClientRect(); if (r.height > 0) { top = Math.round(r.bottom + 8); vol.style.left = Math.round(r.left) + 'px'; } }
    else vol.style.left = '22px';
    vol.style.top = top + 'px';
  };

  return {
    attachBoss, transformSequence, get boss() { return H.boss; },
    // call once per frame BEFORE main.js clears player.events
    update(dt, gdt, camera) {   // dt = real frame time, gdt = game time (0 while paused / photo mode)
      // each part on its own: an error in one must not silence the others
      const run = (tag, fn) => { try { fn(); } catch (e) { const k = tag + ': ' + (e && e.message); if (!H.errs.has(k)) { H.errs.add(k); console.warn('audio hooks', k, e); } } };
      run('listener', () => { camera.updateMatrixWorld(); A.setListener(camera, H.lf ? H.lf.set(P.pos.x, P.pos.y + 1.5, P.pos.z) : (H.lf = P.pos.clone()), 6.5); });
      run('volume', () => { const show = hud.showDebug || hud.showHelp; vol.style.display = show ? 'flex' : 'none'; if (show) volumeUI(); });
      run('player', () => updatePlayer(gdt));
      run('ambience', () => updateAmbience(dt));
      run('boss', () => { if (H.boss && H.boss.audioUpdate && g.arena && g.arena.active && gdt > 0) H.boss.audioUpdate(gdt); });
      run('engine', () => A.update());
    },
  };
}
