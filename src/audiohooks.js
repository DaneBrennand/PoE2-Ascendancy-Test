// Game -> sound wiring. Everything is observed from the outside: per-frame polling of state the systems already keep
// (the player's action clock + hit windows, foot contacts, the boss's act clock, beam / fire / Berserk state) plus thin
// wrappers around the existing effect calls (impact, wave, nova, slam, detonate, ...). No gameplay code changes.
import * as THREE from 'three';
import { MOVES } from './moves.js';

const V = () => new THREE.Vector3();
// whoosh peak time (s, real time) per swing sample: the swing sound is started so its peak lands mid hit-window
// the Arbiter's walk / run plant times (clip seconds), measured from the clips' ankle heights
const LOCO_STEPS = { walk_01: [0.95, 1.97], run_01: [0.45, 0.97] };
const PEAK = { sw_dual: 0.16, sw_dual_heavy: 0.22, sw_gs: 0.27, sw_gs_heavy: 0.36, boss_swing: 0.3, boss_thrust: 0.25 };

export function installAudioHooks(audio, g) {
  const { player, fx, combat, bz, world, hud, photo } = g;
  const A = audio, P = player;
  const H = { act: null, sw: new Set(), feet: { L: { on: true }, R: { on: true } }, lock: null, help: false, dbg: false, lungeAct: null, dripT: 3, last: {}, boss: null };
  const once = (k, gap) => { const t = performance.now() / 1000; if (H.last[k] && t - H.last[k] < gap) return false; H.last[k] = t; return true; };
  const ppos = () => P.pos.clone().setY(P.pos.y + 1.0);
  const wrap = (obj, fn, after, before) => { const o = obj[fn]; if (!o) return; obj[fn] = function (...a) { if (before) before.apply(this, a); const r = o.apply(this, a); if (after) after.call(this, r, ...a); return r; }; };

  // ---------------------------------------------------------------- effect calls
  wrap(fx, 'swapJoin', (r, pl, to) => A.play(to === 'dual' ? 'swap_rip' : 'swap_snap', { follow: ppos }));
  wrap(fx, 'landDust', (r, pos) => { if (once('land', 0.25)) A.play('land', { pos }); });
  wrap(fx, 'footstep', (r, pos) => { if (P.speed < 0.5 && once('shuffle', 0.12)) A.play('foot_walk', { pos, gain: 0.35 }); });   // standing re-plants
  wrap(fx.cx, 'wave', (w, pl, o = {}) => {
    if (o.quiet || !w || o.rend) return;   // the full-charge rend is part of the World Splitter impact
    const m = w.slot && w.slot.m; A.play('wave_launch', m ? { follow: m.position.clone(), gain: Math.min(1.2, 0.7 + 0.25 * (o.power || 1)) } : { follow: ppos });
  });
  wrap(fx.cx, 'explode', (r, pos, power = 1) => { if (once('cxe', 0.06)) { A.play('cx_explode', { pos: pos.clone(), gain: Math.min(1, 0.55 + 0.3 * power) }); if (power > 1.2) A.duckFor(0.3, 0.1, 0.5); } });
  if (fx.cx.scorchField) wrap(fx.cx.scorchField, 'add', (r, origin, gy, dir, speed, hw, h, frost) => { if (once('scorch', 0.08)) A.play(frost ? 'frost' : 'scorch', { pos: origin.clone() }); });
  // Berserk: the transform (enter / leave) and the unlock
  wrap(bz, 'toggle', (on) => {
    if (on) { A.play('bz_enter', { follow: ppos }); A.duckFor(0.55, 0.35, 1.2); for (let i = 0; i < 3; i++) A.play('blood', { pos: P.pos.clone(), delay: 0.35 + i * 0.12 }); }
    else { A.play('bz_exit', { follow: ppos }); A.duckFor(0.3, 0.2, 0.8); }
  });
  { const r0 = bz.onReady; bz.onReady = (...a) => { A.play('bz_ready', { follow: ppos }); if (r0) return r0(...a); }; }
  // hits landed on anything (dummies, the Arbiter): edge + material, scaled by damage
  world.hitListeners.push((d, dmg, pos, kind) => {
    const p = (pos || d.pos).clone();
    if (kind === 'melee') {
      const heavy = dmg >= 110;
      if (d.isBoss) { A.play('hit_armor', { pos: p }); if (heavy) A.play('hit_heavy', { pos: p, gain: 0.55 }); }
      else { A.play(heavy ? 'hit_heavy' : 'hit_flesh', { pos: p }); if (Math.random() < 0.6) A.play('blood', { pos: p.clone().setY(P.pos.y), delay: 0.25 + Math.random() * 0.2 }); }
      if (heavy && once('hduck', 0.2)) A.duckFor(0.2, 0.05, 0.3);
    } else if (kind === 'wave') { if (once('wh' + world.dummies.indexOf(d), 0.05)) A.play('wave_hit', { pos: p }); }
    else if (kind === 'beam') { lungeCheck(); A.play('ice_impact', { pos: p, delay: 0.03 }); }
    else if (kind === 'impact' || kind === 'slash') { if (once('imp', 0.05)) A.play('hit_flesh', { pos: p }); }
  });
  // the player is struck
  wrap(combat, 'playerHit', function (hit, dmg, from, o = {}) {
    if (!(this.hp < this._hp0)) return;
    if (this.hp <= 0) return;   // die() has its own sound
    if (o.tick) { if (once('burn', 0.2)) A.play('burn_tick', { follow: ppos }); return; }
    const heavy = o.heavy || dmg >= 90;
    A.play(heavy ? 'hurt_heavy' : 'hurt', { follow: ppos });
    for (let i = 0; i < (heavy ? 3 : 1); i++) A.play('blood', { pos: P.pos.clone(), delay: 0.3 + i * 0.15 + Math.random() * 0.1 });
  }, function () { this._hp0 = this.hp; });
  wrap(combat, 'die', () => { A.play('player_death', { follow: ppos }); A.play('ui_died', { delay: 0.2 }); A.duckFor(0.5, 1.5, 2.0); });
  wrap(combat, 'felled', () => { A.play('ui_felled', { delay: 0.6 }); });
  if (photo && photo.toggle) wrap(photo, 'toggle', () => A.play('ui_click'));

  // ---------------------------------------------------------------- per frame
  function lungeCheck() {   // Lunging Strike frost lance ignition (also checked from its hit, which can land the same frame)
    const L = g.getLunge && g.getLunge();
    if (L) { if (L.act && L.act !== H.lungeAct) A.play('ice_lance', { follow: ppos }); H.lungeAct = L.act; }
  }
  const swingName = (a) => {
    const mv = a.mv, S = P.stance;
    if (/\/r_dash$/.test(a.key)) return null;   // its own streak sound
    if (S === 'gs') return (mv.dmg || 1) >= 2.2 || mv.splitter ? 'sw_gs_heavy' : 'sw_gs';
    return (mv.dmg || 1) >= 1.8 ? 'sw_dual_heavy' : 'sw_dual';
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
    else if (/^(stop|stop_run|pivot)$/.test(k)) A.play('foot_scuff', { pos: P.pos.clone(), gain: k === 'pivot' ? 0.6 : 0.8 });
  }
  function updatePlayer(dt) {
    const a = P.action;
    if (a !== H.act) { const prev = H.act ? H.act.key : null; H.act = a; H.sw = new Set(); H.charge = false; if (a) actionStart(a, prev); }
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
        A.play(name, { follow: ppos });
        if (P.berserk) A.play('sw_fire', { follow: ppos });
      });
    }
    // World Splitter: the hold - a growing hum while the blade drinks power
    const ch = a && a.mv.chop && a.charge && !a.charge.released && a.t > 0.6;
    if (ch && !H.charge) { H.charge = true; A.play('charge_start', { follow: ppos }); }
    A.loop('charge', 'charge_loop', ch ? 0.5 + 0.25 * (a.charge.tier || 0) : 0, { follow: ppos, rate: ch ? 0.85 + 0.12 * (a.charge.tier || 0) + 0.02 * a.charge.time : undefined, attack: 0.6, release: 0.08 });
    for (const ev of P.events) {
      if (ev.type === 'tier') { A.play(ev.tier >= 2 ? 'tier2' : 'tier1', { follow: ppos }); A.duckFor(0.25, 0.1, 0.5); }
      else if (ev.type === 'impact') { const gp = P.weapons.tipGroundPoint(world); A.play('splitter_impact' + Math.min(2, ev.tier | 0), { pos: gp.clone() }); A.duckFor(0.35 + 0.15 * ev.tier, 0.2 + 0.2 * ev.tier, 1.0 + 0.5 * ev.tier); }
    }
    // footsteps: the planted foot's contact rising edge (locomotion, attack footwork, landings out of rolls)
    const a2 = P.action, rolling = a2 && (a2.mv.roll || a2.mv.backstep || a2.mv.bzDash) && !(a2.mv.plantAt !== undefined && a2.t >= a2.mv.plantAt);
    for (const s of ['L', 'R']) {
      const F = P.feet[s], st = H.feet[s], c = F.contact ?? 1;
      if (st.on && c < 0.3) st.on = false;
      else if (!st.on && c > 0.62) {
        st.on = true;
        const sp = Math.hypot(P.vel.x, P.vel.z);
        if (!rolling && (sp > 0.35 || (a2 && a2.travelling))) {
          const run = sp > 4.0; A.play(run ? 'foot_run' : 'foot_walk', { pos: (F.pos.lengthSq() > 0 ? F.pos : P.pos).clone(), gain: Math.min(1.1, 0.55 + sp * 0.09) });
        }
      }
    }
    // lock-on
    if (P.lock !== H.lock) { if (P.lock && !H.lock) A.play('ui_lock'); else if (!P.lock && H.lock) A.play('ui_unlock'); H.lock = P.lock; }
    // Lunging Strike frost lance (bone form)
    lungeCheck();
    // Berserk: heartbeat + the body burning; bone form: soft ghostfire
    const alive = !combat.dead;
    const on = bz.active && alive;
    const left = on ? Math.max(0, bz.timer / bz.DURATION) : 1;
    A.loop('heart', 'bz_heart', on ? 0.6 + 0.4 * (1 - left) : 0, { rate: 1 + 0.45 * (1 - left), attack: 0.6, release: 0.5 });
    A.loop('burn', 'bz_burn', on ? 1 : 0, { follow: ppos, attack: 0.4, release: 0.6 });
    A.loop('ghost', 'ghost_loop', !bz.active && alive && !(P.action && /\/berserk$/.test(P.action.key)) ? 1 : 0, { follow: ppos, attack: 1.5, release: 0.3 });
    // corruption flame wall
    const W = fx.cx.wall;
    if (W && W.length) { const c = V(); for (const q of W) c.add(q.p); c.divideScalar(W.length); A.loop('wall', 'flame_wall', Math.min(1, W.length / 40), { pos: c }); }
    else A.loop('wall', 'flame_wall', 0);
    // UI panels
    if (hud.showHelp !== H.help || hud.showDebug !== H.dbg) { H.help = hud.showHelp; H.dbg = hud.showDebug; A.play('ui_click'); }
  }

  // ---------------------------------------------------------------- ambience per zone (cross-faded by the doorway blend)
  function updateAmbience(dt) {
    const k = g.getZoneK ? g.getZoneK() : 0; A.setZone(k);
    A.loop('amb_t', 'amb_temple', 1 - k, { attack: 1.5, release: 1.5 });
    A.loop('amb_s', 'amb_sanctum', k, { attack: 1.5, release: 1.5 });
    const B = H.boss; const wrath = B && g.arena && g.arena.active ? B.wrath || 0 : 0;
    A.loop('amb_w', 'amb_wrath', wrath * k, { attack: 2, release: 2 });
    const ar = g.arena;
    if (ar && ar.braziers) ar.braziers.forEach((b, i) => A.loop('braz' + i, 'brazier', (ar.active || ar.awake) ? 1 : 0, { pos: b, attack: 1.5, release: 1.0 }));
    // distant drips in the temple's dark
    H.dripT -= dt;
    if (H.dripT <= 0) {
      H.dripT = 1.5 + Math.random() * 5;
      if (k < 0.6 && A.lp) { const a = Math.random() * 6.28, r = 6 + Math.random() * 14; A.play('drip', { pos: { x: A.lp[0] + Math.cos(a) * r, y: A.lp[1] - 2 - Math.random() * 3, z: A.lp[2] + Math.sin(a) * r }, gain: (1 - k) * (0.5 + Math.random() * 0.5) }); }
    }
  }

  // ---------------------------------------------------------------- the Arbiter
  function attachBoss(B) {
    H.boss = B; const Bp = () => B.target.pos;
    const BS = H.b = { act: null, sw: new Set(), ev: new Set(), stage: -1, fire: false, blink: null, dis: false, feet: {}, wing: {}, beam: { from: V(), to: V() } };
    wrap(B, 'intro', () => { A.play('boss_intro', { pos: B.pos.clone().setY(B.pos.y + 4) }); BS.ev = new Set(); });
    wrap(B, 'slamFx', (r, c) => { A.play('boss_slam', { pos: c.clone() }); A.duckFor(0.3, 0.1, 0.6); });
    wrap(B, 'throwSpear', () => A.play('spear_throw', { follow: Bp }));
    wrap(B, 'detonate', (r, c, R, dmg, big) => { A.play(big ? 'holy_detonate' : 'holy_strike', { pos: c.clone() }); if (big) A.duckFor(0.3, 0.15, 0.7); });
    wrap(B, 'startIre', () => A.play('ire_gather', { follow: Bp }));
    wrap(B, 'ignite', () => A.play('rf_ignite', { follow: Bp }));
    wrap(B, 'startBlink', () => A.play('blink_out', { follow: Bp }));
    wrap(B, 'ascendFx', () => { A.play('phase_ascend', { pos: Bp().clone() }); A.duckFor(0.55, 0.6, 1.5); });
    wrap(B, 'die', () => { A.play('boss_death', { follow: Bp }); A.duckFor(0.4, 1.0, 2.0); BS.dis = false; });
    wrap(B, 'reset', () => { BS.dis = false; BS.stage = -1; });
    wrap(B.ground, 'telegraph', (r, pos, rad, dur) => A.play('sigil', { pos: pos.clone(), rate: Math.max(0.7, Math.min(2.2, 1.0 / Math.max(0.2, dur || 1))) }));
    wrap(B.beam, 'set', null, (from, to) => { BS.beam.from.copy(from); BS.beam.to.copy(to); });
    const meta = (clip) => (B.model.meta.clips[clip] || {}).hits || [];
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
        if (e === 'land') { A.play('boss_land', { pos: B.pos.clone() }); A.duckFor(0.5, 0.4, 1.4); } else A.play('holy_strike', { pos: B.pos.clone().setY(B.pos.y + 2) });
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
      if (stg !== BS.stage) { if (stg === 1) { A.play('ire_fire', { follow: Bp }); A.duckFor(0.3, 0.2, 0.8); } if (stg === 2) A.play('ire_end', { follow: Bp }); BS.stage = stg; }
      let near = null;
      if (stg === 1 && A.lp) {
        const f = BS.beam.from, t = BS.beam.to, d = V().subVectors(t, f), L2 = d.lengthSq() || 1;
        const q = V().set(A.lp[0], A.lp[1], A.lp[2]).sub(f); const u = Math.max(0, Math.min(1, q.dot(d) / L2)); near = f.clone().addScaledVector(d, u);
      }
      A.loop('ire', 'ire_loop', stg === 1 ? Math.max(0.2, S.I) : 0, { pos: near || undefined, attack: 0.1, release: 0.25 });
      // Righteous Fire aura
      A.loop('rf', 'rf_loop', B.fireOn && B.state !== 'dead' ? 1 : 0, { pos: B.pos.clone().setY(B.pos.y + 0.8), attack: 0.5, release: 0.8 });
      // death: the dissolve
      if (B.state === 'dead' && B.deathT > 2.9 && !BS.dis) { BS.dis = true; A.play('boss_dissolve', { follow: Bp }); }
      if (!B.model.root.visible || B.gone) { BS.prevWing = null; return; }
      // footsteps. Walk / run: the measured plant times of the cycles (his feet barely leave the floor in the walk, so
      // the plants are timed from the clip clock). Everything else: an ankle coming back down to its lowest height
      // (attack footwork, landings out of the flight clips).
      const cur = B.model.cur, cyc = cur && LOCO_STEPS[cur.name];
      if (cyc) {
        const dur = cur.clip.dur, t1 = cur.t % dur, t0 = BS.locoT ?? t1; BS.locoT = t1;
        for (const ts of cyc) if ((t0 < ts && t1 >= ts) || (t1 < t0 && (ts > t0 || ts <= t1))) A.play(cur.name === 'run_01' ? 'boss_step_run' : 'boss_step', { pos: B.pos.clone() });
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
        const w = B.model.B('WNG_' + s + '_wing_tip_1_jntBnd'); if (!w) continue;
        const y = w.getWorldPosition(V()).y - wr, W = BS.wing[s] || (BS.wing[s] = { y, up: false, t: 9 });
        const vy = dt > 0 ? (y - W.y) / dt : 0; W.y = y; W.t += dt;
        if (vy > 1.5) W.up = true;
        if (W.up && vy < -6.0 && W.t > 0.4) { W.up = false; W.t = 0; A.play('wing_flap', { pos: w.getWorldPosition(V()), gain: Math.min(1.25, 0.55 + (-vy - 6) * 0.03) }); }
      }
    };
  }

  // master volume: a small slider shown alongside the help (H / F1) and debug (` / F2) panels; persisted
  const vol = document.createElement('div'); vol.id = 'volctl';
  vol.innerHTML = '<span>Volume</span><input type="range" min="0" max="100" step="1"><b></b>';
  vol.style.cssText = 'position:fixed;right:22px;bottom:22px;z-index:40;display:none;align-items:center;gap:10px;padding:7px 14px;background:rgba(8,6,7,.62);border:1px solid rgba(200,180,170,.18);font:15px/1 "Cormorant Garamond","EB Garamond",Georgia,serif;letter-spacing:.08em;color:#d9cfc8;pointer-events:auto';
  const vin = vol.querySelector('input'), vtx = vol.querySelector('b'); vin.style.cssText = 'width:120px;accent-color:#b9a89c'; vtx.style.cssText = 'font-weight:400;min-width:2.2em;text-align:right';
  vin.value = Math.round(A.volume * 100);
  vin.addEventListener('input', () => { A.setVolume(vin.value / 100); A.play('ui_click'); });
  ['pointerdown', 'mousedown', 'keydown'].forEach((e) => vol.addEventListener(e, (ev) => ev.stopPropagation()));
  document.body.appendChild(vol);
  const volumeUI = () => { const t = Math.round(A.volume * 100) + ''; if (vtx.textContent !== t) vtx.textContent = t; };

  return {
    attachBoss,
    // call once per frame BEFORE main.js clears player.events
    update(dt, gdt, camera) {   // dt = real frame time, gdt = game time (0 while paused / photo mode)
      camera.updateMatrixWorld(); A.setListener(camera); volumeUI(); vol.style.display = hud.showDebug || hud.showHelp ? 'flex' : 'none';
      try { updatePlayer(gdt); updateAmbience(dt); if (H.boss && H.boss.audioUpdate && g.arena && g.arena.active && gdt > 0) H.boss.audioUpdate(gdt); }
      catch (e) { if (!H.err) { H.err = true; console.warn('audio hooks', e); } }
      A.update();
    },
  };
}
