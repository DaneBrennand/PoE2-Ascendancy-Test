// Audio engine (WebAudio). Every sound is decoded during the loading screen; play() is allocation-light and never
// decodes. Graph:  voice (buffer -> gain -> panner) -> bus (sfx / big / ui / amb) -> glue comp -> mix EQ -> master -> limiter -> ceiling
//                 character voice -> 'voice' bus -> its own limiter -> voiceGain -> gentler EQ -> master (separate from the foley chain)
//                                                \-> reverb sends (temple hall + sanctum, cross-faded by the zone blend)
// sfx and amb pass through a duck gain that big impacts pull down for a moment. Positional sounds use an equal-power
// PannerNode with inverse distance roll-off; the listener follows the camera. Loops fade in/out smoothly.
// Tuning lives in SFX below (per sound: bus, gain, pitch / gain randomisation, voice limit, reverb send, distance).
const DEF = { bus: 'sfx', gain: 1, rv: 0.04, gv: 0.12, max: 6, rev: 0.22, ref: 6, pos: true };
export const SFX = {
  // player locomotion
  foot_walk: { gain: 0.32, max: 4, rev: 0.12, rv: 0.06, gv: 0.2 }, foot_run: { gain: 0.4, max: 4, rev: 0.12, rv: 0.06, gv: 0.2 },
  foot_scuff: { gain: 0.35, max: 2 }, land: { gain: 0.8, max: 2 }, roll: { gain: 0.75, max: 2 }, backstep: { gain: 0.65, max: 2 }, sidestep: { gain: 0.65, max: 2 },
  // blades
  // bone / Berserk swings: the heavy, oomphy sets (no random pitch on any swing: user, no whip-like pitched-up swings)
  sw_dual: { gain: 1.0, max: 6, rv: 0 }, sw_dual_heavy: { gain: 1.1, max: 4, rv: 0 }, sw_gs: { gain: 1.15, max: 4, rv: 0 }, sw_gs_heavy: { gain: 1.2, max: 3, rev: 0.3, rv: 0 },
  // human swings: dry, crisp steel - only the takes the user picked
  swk_dual: { gain: 1.0, max: 6, rv: 0, gv: 0.08, rev: 0.05 }, swk_dual_heavy: { gain: 1.1, max: 4, rv: 0, gv: 0.08, rev: 0.05 }, swk_gs: { gain: 1.1, max: 4, rv: 0, gv: 0.08, rev: 0.06 }, swk_gs_heavy: { gain: 1.15, max: 3, rv: 0, gv: 0.08, rev: 0.07 },
  // character voices per form (audiohooks.js voice()): their own 'voice' bus, one line at a time, natural speed (rv: under 0.2 semitone)
  vo_human_atk: { gain: 0.75, max: 1, bus: 'voice', gv: 0.06, rv: 0.01, rev: 0.1 }, vo_human_heavy: { gain: 0.8, max: 1, bus: 'voice', gv: 0.06, rv: 0.01, rev: 0.12 },
  vo_bone_atk: { gain: 0.8, max: 1, bus: 'voice', gv: 0.06, rv: 0.01, rev: 0.18 }, vo_bone_heavy: { gain: 0.85, max: 1, bus: 'voice', gv: 0.06, rv: 0.01, rev: 0.22 }, vo_bone_breath: { gain: 0.7, max: 1, bus: 'voice', gv: 0.06, rv: 0.01, rev: 0.12 }, vo_bone_hurt: { gain: 0.9, max: 1, bus: 'voice', gv: 0.06, rv: 0.01, rev: 0.18 }, vo_bone_death: { gain: 1.0, max: 1, bus: 'voice', gv: 0.06, rv: 0, rev: 0.3 },
  vo_bz_atk: { gain: 0.85, max: 1, bus: 'voice', gv: 0.06, rv: 0.01, rev: 0.2 }, vo_bz_heavy: { gain: 0.9, max: 1, bus: 'voice', gv: 0.06, rv: 0.01, rev: 0.25 }, vo_bz_breath: { gain: 0.75, max: 1, bus: 'voice', gv: 0.06, rv: 0.01, rev: 0.14 }, vo_bz_hurt: { gain: 0.95, max: 1, bus: 'voice', gv: 0.06, rv: 0.01, rev: 0.2 }, vo_bz_death: { gain: 1.0, max: 1, bus: 'voice', gv: 0.06, rv: 0, rev: 0.35 },
  vo_bz_scream: { gain: 1.0, max: 1, bus: 'voice', gv: 0, rv: 0, rev: 0.4 },
  vo_human_hurt: { gain: 0.9, max: 1, bus: 'voice', rv: 0.01, rev: 0.1 }, vo_human_death: { gain: 1.0, max: 1, bus: 'voice', rv: 0, rev: 0.2 }, vo_human_scream: { gain: 0.9, max: 1, bus: 'voice', rv: 0, rev: 0.35 },
  hurt_body: { gain: 1.0, max: 3, rv: 0.06, down: true }, hurt_heavy_body: { gain: 1.05, max: 2, rv: 0.05, down: true }, death_body: { gain: 1.0, max: 1 },
  // human-form weapon swap: gear shuffle, blades into / out of the leather
  weapon_swap_gear: { gain: 0.7, max: 2, rv: 0.05, rev: 0.08 }, weapon_swap_sheathe: { gain: 0.7, max: 3, rv: 0.06, rev: 0.08 }, weapon_swap_draw: { gain: 0.7, max: 3, rv: 0.06, rev: 0.08 },
  sw_fire: { gain: 0.55, max: 4, rv: 0 }, bz_dash: { gain: 0.9, max: 2 }, r_dash: { gain: 0.95, max: 2 },
  swap_rip: { gain: 0.8, max: 2 }, swap_snap: { gain: 0.8, max: 2 }, stance: { gain: 0.5, max: 2 },
  // impacts
  hit_flesh: { gain: 1.0, max: 5, rv: 0.08, down: true }, hit_armor: { gain: 1.0, max: 5, rv: 0.06, rev: 0.3, down: true }, hit_heavy: { gain: 1.1, max: 3, rev: 0.32, down: true },
  wave_launch: { gain: 0.75, max: 5 }, wave_hit: { gain: 0.8, max: 4 }, cx_explode: { gain: 1.0, max: 3, rev: 0.35, bus: 'big' },
  scorch: { gain: 0.45, max: 3 }, frost: { gain: 0.4, max: 3 }, blood: { gain: 0.35, max: 4, rv: 0.1 },
  // big arts
  charge_start: { gain: 0.7, max: 1 }, charge_loop: { gain: 0.55, max: 1, rv: 0, gv: 0 }, tier1: { gain: 0.9, max: 1, rev: 0.35, bus: 'big', rv: 0 }, tier2: { gain: 1.0, max: 1, rev: 0.4, bus: 'big', rv: 0 },
  splitter_impact0: { gain: 1.0, max: 1, rev: 0.4, bus: 'big', rv: 0.02 }, splitter_impact1: { gain: 1.0, max: 1, rev: 0.45, bus: 'big', rv: 0.02 }, splitter_impact2: { gain: 1.0, max: 1, rev: 0.5, bus: 'big', rv: 0.02 },
  // human form World Splitter: the big mega slice (steel cleave + deep whoosh / air rip into a stone crack, boom, debris and the wind blast's rush; tools/audio/gen_hsplit.py); fixed pitch
  hsplit_impact0: { gain: 1.0, max: 1, rev: 0.35, bus: 'big', rv: 0, gv: 0.04 }, hsplit_impact1: { gain: 1.0, max: 1, rev: 0.4, bus: 'big', rv: 0, gv: 0.04 }, hsplit_impact2: { gain: 1.0, max: 1, rev: 0.45, bus: 'big', rv: 0, gv: 0.04 },
  ice_lance: { gain: 0.9, max: 2, rev: 0.35 }, ice_impact: { gain: 0.8, max: 3 },
  // player hurt / death
  hurt: { gain: 0.9, max: 3 }, hurt_heavy: { gain: 1.0, max: 2 }, burn_tick: { gain: 0.5, max: 3 }, player_death: { gain: 1.0, max: 1, bus: 'big' },
  // Berserk / bone form
  bz_gather: { gain: 0.85, max: 1, rv: 0 }, bz_enter: { gain: 0.9, max: 1, bus: 'big', rev: 0.3, rv: 0 }, bz_hell: { gain: 1.0, max: 1, bus: 'big', rev: 0.3, rv: 0, gv: 0 }, bz_choir: { gain: 0.95, max: 1, bus: 'big', rev: 0.45, rv: 0, gv: 0 }, bz_exit: { gain: 0.85, max: 1, bus: 'big', rev: 0.35, rv: 0 },
  bz_heart: { gain: 0.55, max: 1, pos: false, rev: 0, rv: 0, gv: 0 }, bz_burn: { gain: 0.32, max: 1, rv: 0, gv: 0, rev: 0.1 }, bz_ready: { gain: 0.7, max: 1, rv: 0 },
  ghost_loop: { gain: 0.16, max: 1, rv: 0, gv: 0, rev: 0.15 }, flame_wall: { gain: 0.6, max: 1, rv: 0, gv: 0, ref: 8 },
  // the Arbiter
  boss_step: { gain: 0.75, max: 3, ref: 9, rv: 0.05 }, boss_step_run: { gain: 0.85, max: 3, ref: 9, rv: 0.05 }, wing_flap: { gain: 0.8, max: 3, ref: 10 },
  boss_swing: { gain: 1.1, max: 3, ref: 10, down: true }, boss_thrust: { gain: 1.05, max: 3, ref: 10, down: true }, boss_slam: { gain: 1.0, max: 2, ref: 12, rev: 0.4, bus: 'big' }, boss_dive: { gain: 0.95, max: 1, ref: 12 },
  spear_throw: { gain: 0.95, max: 2, ref: 12 }, holy_strike: { gain: 0.9, max: 6, ref: 12, rev: 0.4 }, holy_detonate: { gain: 1.0, max: 2, ref: 14, rev: 0.45, bus: 'big' },
  sigil: { gain: 0.55, max: 6, ref: 8 }, boss_cast: { gain: 0.8, max: 2, ref: 12, rev: 0.35 },
  ire_gather: { gain: 0.9, max: 1, ref: 12, rev: 0.4, rv: 0 }, ire_fire: { gain: 1.0, max: 1, ref: 14, rev: 0.4, bus: 'big', rv: 0 }, ire_loop: { gain: 0.75, max: 1, ref: 10, rv: 0, gv: 0, rev: 0.3 }, ire_end: { gain: 0.8, max: 1, ref: 12, rv: 0 },
  rf_ignite: { gain: 0.95, max: 1, ref: 12, rev: 0.35, rv: 0 }, rf_loop: { gain: 0.6, max: 1, ref: 7, rv: 0, gv: 0 },
  blink_out: { gain: 0.85, max: 1, ref: 12, rv: 0 }, phase_rise: { gain: 0.9, max: 1, ref: 14, rev: 0.4, rv: 0 }, phase_ascend: { gain: 1.0, max: 1, ref: 16, rev: 0.5, bus: 'big', rv: 0 },
  boss_flinch: { gain: 0.8, max: 2, ref: 10 }, boss_knockdown: { gain: 1.0, max: 1, ref: 12, rev: 0.35 }, boss_death: { gain: 1.0, max: 1, ref: 16, rev: 0.5, bus: 'big', rv: 0 }, boss_dissolve: { gain: 0.8, max: 1, ref: 14, rev: 0.5, rv: 0 },
  fog_rise: { gain: 1.0, max: 1, ref: 10, rev: 0.35, rv: 0, gv: 0 }, fog_dissolve: { gain: 0.8, max: 1, ref: 10, rev: 0.4, rv: 0, gv: 0 }, fog_hum: { gain: 0.3, max: 1, ref: 4, rv: 0, gv: 0, rev: 0.12 },   // the fog wall (gen_fog.py)
  boss_intro: { gain: 0.9, max: 1, ref: 16, rev: 0.45, rv: 0 }, boss_land: { gain: 1.0, max: 1, ref: 16, rev: 0.5, bus: 'big', rv: 0 },
  // UI (not positional, dry)
  ui_lock: { bus: 'ui', pos: false, rev: 0, gain: 0.6, rv: 0.02 }, ui_unlock: { bus: 'ui', pos: false, rev: 0, gain: 0.5, rv: 0.02 }, ui_click: { bus: 'ui', pos: false, rev: 0, gain: 0.5 },
  ui_died: { bus: 'ui', pos: false, rev: 0.15, gain: 0.9, rv: 0, gv: 0 }, ui_felled: { bus: 'ui', pos: false, rev: 0.2, gain: 0.85, rv: 0, gv: 0 },
  // ambience
  amb_terrace: { bus: 'amb', pos: false, rev: 0, gain: 0.2, rv: 0, gv: 0 }, amb_sanctum: { bus: 'amb', pos: false, rev: 0, gain: 0.38, rv: 0, gv: 0 }, amb_wrath: { bus: 'amb', pos: false, rev: 0, gain: 0.55, rv: 0, gv: 0 },
  brazier: { bus: 'amb', gain: 0.32, max: 8, ref: 3, rv: 0, gv: 0, rev: 0.15 },
  // v3: current systems
  blade_clang_stone: { gain: 0.85, max: 4, rv: 0.07, rev: 0.3 }, blade_scrape: { gain: 0.7, max: 4, rv: 0.08, rev: 0.22 },   // blade striking / grinding on stone (contact.js; played only if the bank has them)
  dummy_hit: { gain: 1.0, max: 5, rv: 0.08, down: true },
  hit_dummy: { gain: 1.0, max: 5, rv: 0.08, down: true }, hit_bone: { gain: 0.95, max: 3, rv: 0.06, down: true }, jump: { gain: 0.75, max: 2 }, land_heavy: { gain: 0.9, max: 2 },
  x_nova: { gain: 0.95, max: 1, rev: 0.32, bus: 'big', rv: 0, gv: 0 }, x_nova_bz: { gain: 1.0, max: 1, rev: 0.35, bus: 'big', rv: 0, gv: 0 },   // X skill (gen_xskill.py): fixed takes, no random pitch
  x_warcry: { gain: 0.95, max: 1, bus: 'voice', rev: 0.3, rv: 0, gv: 0 }, x_blast: { gain: 0.9, max: 1, rev: 0.3, bus: 'big', rv: 0, gv: 0 },
  buff_frost: { gain: 0.9, max: 1, rev: 0.3 }, buff_flame: { gain: 0.9, max: 1, rev: 0.3 }, buff_frost_loop: { gain: 0.3, max: 1, rv: 0, gv: 0 }, buff_flame_loop: { gain: 0.3, max: 1, rv: 0, gv: 0 },
  rift_loop: { gain: 0.85, max: 2, ref: 9, rv: 0, gv: 0, rev: 0.3 }, rift_break: { gain: 0.9, max: 3, ref: 9, rev: 0.35 }, debris: { gain: 0.7, max: 4, ref: 9, rev: 0.3 }, crater: { gain: 0.55, max: 4, rev: 0.3 },
  lance_loop: { gain: 0.7, max: 1, ref: 8, rv: 0, gv: 0, rev: 0.3 }, lance_explode: { gain: 1.0, max: 2, ref: 10, rev: 0.4, bus: 'big' },
  lance_fire: { gain: 0.95, max: 2, ref: 8, rv: 0, gv: 0, rev: 0.32, bus: 'big' }, lance_fire_bz: { gain: 1.0, max: 2, ref: 8, rv: 0, gv: 0, rev: 0.36, bus: 'big' },   // Lunging Strike beam: one sound per cast (gen_lance.py) body_fall: { gain: 0.8, max: 4, rv: 0.06 },
  holy_flash: { gain: 0.9, max: 2, ref: 14, rev: 0.45 }, ui_warp: { bus: 'ui', pos: false, rev: 0, gain: 0.45, rv: 0, gv: 0 }, ui_tick: { bus: 'ui', pos: false, rev: 0, gain: 0.4, rv: 0.05 },
  // the transformation (human -> bone form): layers for the transform module - audio.play('transform_*', { follow }) - or
  // the whole timeline via GAME.sfx.transformSequence(); positional on the body
  transform_burn: { gain: 0.95, max: 2, rev: 0.3 }, transform_sizzle: { gain: 0.55, max: 1, rv: 0, gv: 0 }, transform_sizzle_hit: { gain: 0.6, max: 3 },
  transform_tear: { gain: 1.0, max: 3, rv: 0.06 }, transform_gore: { gain: 1.0, max: 2, rev: 0.3, bus: 'big' }, transform_splash: { gain: 0.6, max: 8, rv: 0.1 },
  transform_bone: { gain: 0.9, max: 4, rv: 0.08 }, transform_whoosh: { gain: 1.0, max: 1, rev: 0.4, bus: 'big', rv: 0.02 }, transform_eyes: { gain: 0.9, max: 1, rev: 0.4, rv: 0 },
  transform_scream: { gain: 0.8, max: 1, rev: 0.35, rv: 0 },
};
const MAX_VOICES = 56;
const fin = (x, d) => (Number.isFinite(x) ? x : d);   // a NaN handed to an AudioParam throws and takes the whole call with it
const finPos = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);

// the global mix tone (user: a gentle mid scoop, punchier, less high-mid / treble-heavy): low end up, the low-mid body
// kept, a wide cut through the mids / high-mids, the top left as it is. The voice gets about half.
export const MIX_EQ = {
  fx: [['lowshelf', 130, 2.5], ['peaking', 230, 1.0, 0.9], ['peaking', 1900, -4.5, 0.6]], trim: -1.5,
  voice: [['lowshelf', 130, 1.2], ['peaking', 230, 0.5, 0.9], ['peaking', 1900, -2.2, 0.6]], voiceTrim: -0.8,
};
function ceilingCurve(knee, max) {
  const n = 4097, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x); c[i] = Math.sign(x) * (a <= knee ? a : knee + (max - knee) * Math.tanh((a - knee) / (max - knee))); }
  return c;
}

// synthetic room impulse response: early reflections + a decorrelated stereo tail, highs dying faster than lows
function makeIR(ctx, dur, pre, bright, seed) {
  const sr = ctx.sampleRate, n = Math.floor(dur * sr), ir = ctx.createBuffer(2, n, sr);
  let s = seed >>> 0; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c); let lo = 0;
    const tLo = dur / 6.9 * 1.15, tHi = dur / 6.9 * 0.45;
    for (let i = 0; i < n; i++) {
      const t = i / sr; if (t < pre) continue;
      const w = rnd(); lo += (w - lo) * 0.08;   // one-pole low band
      const on = Math.min(1, (t - pre) / 0.02);
      d[i] = on * (lo * 2.2 * Math.exp(-t / tLo) + (w - lo) * bright * Math.exp(-t / tHi)) * 0.5;
    }
    for (let k = 0; k < 10; k++) { const i = Math.floor((pre + Math.abs(rnd()) * 0.08) * sr); d[i] += rnd() * 0.6; }   // early reflections
  }
  return ir;
}

export class AudioEngine {
  constructor() {
    const AC = /[?&]noaudio\b/.test(location.search) ? null : (window.AudioContext || window.webkitAudioContext);   // ?noaudio: run silent
    this.ok = !!AC; this.buffers = {}; this.voices = []; this.loops = new Map(); this.followers = []; this._last = {};
    this.volume = Math.max(0, Math.min(1, fin(parseFloat(localStorage.getItem('bs_volume') ?? '0.8'), 0.8))); this.muted = false; this.loaded = false;
    this.stats = { plays: 0, drops: {}, stolen: 0, recent: [] };   // diagnostics (?audiolog overlay, tests)
    if (!this.ok) return;
    const ctx = this.ctx = new AC({ latencyHint: 'interactive', sampleRate: 48000 })   // = the files' rate: no resampling on decode;
    // master chain: glue compression -> mix EQ -> volume -> brick-wall-ish limiter -> ceiling
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -2.5; this.limiter.knee.value = 0; this.limiter.ratio.value = 20; this.limiter.attack.value = 0.002; this.limiter.release.value = 0.12;
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    // whatever still overshoots the limiter is rounded off: straight below 0.75, never above -1 dBFS
    this.out = ctx.createWaveShaper(); this.out.curve = ceilingCurve(0.75, 0.89);
    const chain = (bands, trim) => {   // [type, Hz, dB, Q] biquads made once, then a level trim for the headroom the lifts use
      const nodes = bands.map(([type, f, g, q]) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = g; if (q) b.Q.value = q; return b; });
      const t = ctx.createGain(); t.gain.value = Math.pow(10, trim / 20); nodes.push(t);
      for (let i = 1; i < nodes.length; i++) nodes[i - 1].connect(nodes[i]);
      return { in: nodes[0], out: t };
    };
    this.glue = ctx.createDynamicsCompressor(); this.glue.threshold.value = -16; this.glue.knee.value = 8; this.glue.ratio.value = 2.5; this.glue.attack.value = 0.008; this.glue.release.value = 0.22;
    this.eq = chain(MIX_EQ.fx, MIX_EQ.trim); this.glue.connect(this.eq.in); this.eq.out.connect(this.master);
    this.master.connect(this.limiter); this.limiter.connect(this.out); this.out.connect(ctx.destination);
    // buses (sfx + amb are ducked by big impacts)
    this.duck = ctx.createGain(); this.duck.connect(this.glue);
    this.bus = {};
    for (const [k, g, to] of [['sfx', 1, this.duck], ['amb', 0.8, this.duck], ['big', 1, this.glue], ['ui', 0.9, this.glue]]) { const b = ctx.createGain(); b.gain.value = g; b.connect(to); this.bus[k] = b; }
    // the character's voice is its own track: own volume and limiter, straight to the master - it does not pass the foley's
    // duck or glue compressor, so swings and impacts can't pump it (GAME.audio.voiceGain)
    this.voiceComp = ctx.createDynamicsCompressor(); this.voiceComp.threshold.value = -9; this.voiceComp.knee.value = 3; this.voiceComp.ratio.value = 12; this.voiceComp.attack.value = 0.003; this.voiceComp.release.value = 0.15;
    this.voiceOut = ctx.createGain(); this.voiceOut.gain.value = this._voiceGain ?? 1; this.voiceComp.connect(this.voiceOut); this.voiceEq = chain(MIX_EQ.voice, MIX_EQ.voiceTrim); this.voiceOut.connect(this.voiceEq.in); this.voiceEq.out.connect(this.master);
    this.bus.voice = ctx.createGain(); this.bus.voice.connect(this.voiceComp);
    // reverbs: the open terrace (night air, a short slap off the columns / parapets) and the Grand Temple's walled
    // sanctum (stone enclosure, longer), blended by the zone
    this.rev = [makeIR(ctx, 1.4, 0.04, 0.45, 11), makeIR(ctx, 2.8, 0.018, 0.8, 23)].map((ir) => {
      const c = ctx.createConvolver(); c.buffer = ir; const g = ctx.createGain(); c.connect(g); g.connect(this.glue); return { c, g };
    });
    this.revIn = ctx.createGain(); this.revIn.gain.value = 0.55; for (const r of this.rev) this.revIn.connect(r.c);
    this.vrev = this.rev.map((r) => { const c = ctx.createConvolver(); c.buffer = r.c.buffer; const g = ctx.createGain(); c.connect(g); g.connect(this.voiceComp); return { c, g }; });
    this.voiceRevIn = ctx.createGain(); this.voiceRevIn.gain.value = 0.55; for (const r of this.vrev) this.voiceRevIn.connect(r.c);
    this.setZone(0);
    // Browsers start audio suspended until a user gesture, and can suspend / interrupt it again later: try to resume on
    // every kind of input and whenever the page comes back (a gamepad is polled in update() - it fires no events)
    const resume = () => { if (ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {}); };
    for (const e of ['pointerdown', 'pointerup', 'mousedown', 'click', 'keydown', 'keyup', 'touchstart', 'touchend', 'focus', 'pageshow']) addEventListener(e, resume, { capture: true });
    for (const e of ['visibilitychange', 'pointerlockchange', 'fullscreenchange']) document.addEventListener(e, resume, { capture: true });
    ctx.addEventListener('statechange', () => { console.info('audio: context', ctx.state); if (ctx.state !== 'running' && !document.hidden) resume(); });
    this._resume = resume;
    this.debug = /[?&]audiolog\b/.test(location.search);
    resume();
  }
  // the sounds come packed in ~36 s atlases (mono one-shots / stereo beds) that are fetched + decoded two at a time
  // and sliced into per-sound buffers as each arrives (a dozen requests, small decode spikes, overlaps the whole load).
  // A file that fails is retried; if it still fails only its own takes are missing.
  async load(base = 'assets/audio/') {
    if (!this.ok) return;
    const t0 = performance.now();
    const retry = async (what, fn) => {
      for (let i = 1; ; i++) {
        try { return await fn(); } catch (e) { console.warn('audio:', what, 'failed, try', i, e); if (i >= 3) throw e; await new Promise((r) => setTimeout(r, 300 * i)); }
      }
    };
    const get = async (url, cache) => { const r = await fetch(url, { cache }); if (!r.ok) throw new Error(`${r.status} ${url}`); return r; };
    const man = await retry('manifest', async () => (await get(base + 'manifest.json', 'no-store')).json());
    const sr = this.ctx.sampleRate; let count = 0;
    const staged = {}; for (const [name, list] of Object.entries(man.sounds)) staged[name] = { takes: new Array(list.length), left: list.length };
    let next = 0; this.failed = [];
    const worker = async () => {
      while (next < man.files.length) {
        const fi = next++;
        let src = null;
        try { src = await retry(man.files[fi], async () => this.ctx.decodeAudioData(await (await get(base + man.files[fi], 'no-cache')).arrayBuffer())); }
        catch (e) { this.failed.push(man.files[fi]); }
        for (const [name, list] of Object.entries(man.sounds)) list.forEach(([f, off, dur], j) => {
          if (f !== fi) return;
          const S = staged[name];
          if (src) {
            const i0 = Math.round(off * sr), n = Math.max(1, Math.min(Math.round(dur * sr), src.length - i0));
            const b = this.ctx.createBuffer(src.numberOfChannels, n, sr);
            for (let c = 0; c < src.numberOfChannels; c++) b.copyToChannel(src.getChannelData(c).subarray(i0, i0 + n), c);
            S.takes[j] = b; count++;
          }
          if (--S.left === 0) this.buffers[name] = S.takes.filter(Boolean);   // published only when complete: play() never sees a hole
        });
      }
    };
    await Promise.all([worker(), worker()]);
    this.loadMs = performance.now() - t0; this.count = count; this.loaded = true;
  }
  setMuted(m) { this.muted = !!m; if (this.ok) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03); return this.muted; }
  toggleMute() { return this.setMuted(!this.muted); }
  setVolume(v) { this.volume = Math.max(0, Math.min(1, v)); localStorage.setItem('bs_volume', String(this.volume)); if (this.ok) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03); }
  // zone blend 0 = open terrace, 1 = inside the Grand Temple (sanctum): the reverb character follows (equal power)
  setZone(k) {
    if (!this.ok) return; this.zoneK = k; const t = this.ctx.currentTime;
    this.rev[0].g.gain.setTargetAtTime(Math.cos(k * Math.PI / 2) * 0.55, t, 0.1);
    this.rev[1].g.gain.setTargetAtTime(Math.sin(k * Math.PI / 2) * 0.8, t, 0.1);
    this.vrev[0].g.gain.setTargetAtTime(Math.cos(k * Math.PI / 2) * 0.55, t, 0.1);
    this.vrev[1].g.gain.setTargetAtTime(Math.sin(k * Math.PI / 2) * 0.8, t, 0.1);
  }
  get voiceGain() { return this._voiceGain ?? 1; }
  set voiceGain(v) { this._voiceGain = Math.max(0, Math.min(2, v)); if (this.ok) this.voiceOut.gain.setTargetAtTime(this._voiceGain, this.ctx.currentTime, 0.03); }
  // pull sfx + ambience down for a moment under a huge impact (the impact itself rides the 'big' bus)
  duckFor(amount = 0.45, hold = 0.25, release = 0.8) {
    if (!this.ok) return; amount = Math.max(0, Math.min(0.9, fin(amount, 0.3))); hold = Math.max(0, fin(hold, 0.2)); release = Math.max(0.05, fin(release, 0.8)); const g = this.duck.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(1 - amount, t + 0.02);
    g.setValueAtTime(1 - amount, t + 0.02 + hold); g.linearRampToValueAtTime(1, t + 0.02 + hold + release);
    if (this.music && amount >= 0.4) this.music.duck(amount, hold, release);   // the boss music dips only under the biggest moments, and only a little
  }
  // (00:20) focus (the player's head) + maxD: a camera pulled far out (the isometric view, 12-34 m) hears from no further
  // than maxD from the player along its own line of sight - the mix stays as loud as the third-person camera's
  setListener(cam, focus = null, maxD = 6.5) {
    if (!this.ok) return; const L = this.ctx.listener, e = cam.matrixWorld.elements, t = this.ctx.currentTime;
    const p = [e[12], e[13], e[14]], f = [-e[8], -e[9], -e[10]], u = [e[4], e[5], e[6]];
    if (focus) { const dx = p[0] - focus.x, dy = p[1] - focus.y, dz = p[2] - focus.z, d = Math.hypot(dx, dy, dz); if (d > maxD) { const k = maxD / d; p[0] = focus.x + dx * k; p[1] = focus.y + dy * k; p[2] = focus.z + dz * k; } }
    if (![...p, ...f, ...u].every(Number.isFinite)) return;
    if (L.positionX) { L.positionX.setValueAtTime(p[0], t); L.positionY.setValueAtTime(p[1], t); L.positionZ.setValueAtTime(p[2], t);
      L.forwardX.setValueAtTime(f[0], t); L.forwardY.setValueAtTime(f[1], t); L.forwardZ.setValueAtTime(f[2], t); L.upX.setValueAtTime(u[0], t); L.upY.setValueAtTime(u[1], t); L.upZ.setValueAtTime(u[2], t); }
    else { L.setPosition(...p); L.setOrientation(...f, ...u); }
    this.lp = p;
  }
  has(name) { return !!(this.buffers[name] && this.buffers[name].length); }
  // diagnostics: every play() call, dropped ones with the reason (repeats of the same line are counted, not listed)
  _note(name, status) {
    const st = this.stats, last = st.recent[st.recent.length - 1];
    if (status === 'ok') st.plays++; else st.drops[status] = (st.drops[status] || 0) + 1;
    if (last && status !== 'ok' && last.name === name && last.status === status) { last.n++; return; }
    st.recent.push({ t: +(performance.now() / 1000).toFixed(2), name, status, n: 1 }); if (st.recent.length > 20) st.recent.shift();
  }
  // one-shot or loop. opts: pos (Vector3-like), follow (Object3D | Vector3 | () => Vector3), gain, rate, delay, loop, fadeIn, var (variant index)
  play(name, opts = {}) {
    if (!this.ok) return null;
    if (!this.has(name)) { this._note(name, this.loaded ? 'no such sound' : 'not loaded yet'); return null; }
    if (this.ctx.state !== 'running' && !opts.loop) { this._resume(); this._note(name, 'context ' + this.ctx.state); return null; }   // nothing queues up while suspended
    try { const v = this._start(name, opts); this._note(name, 'ok'); return v; }
    catch (e) { this._note(name, 'error'); if (!(this._errs || (this._errs = new Set())).has(name)) { this._errs.add(name); console.warn('audio: play failed', name, e); } return null; }
  }
  _start(name, opts) {
    const ctx = this.ctx;
    const S = { ...DEF, ...(SFX[name] || {}) };
    const list = this.buffers[name];
    let vi = opts.var ?? Math.floor(Math.random() * list.length);
    if (list.length > 2 && vi === this._last[name]) vi = (vi + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;   // never the same take twice in a row
    this._last[name] = vi;
    const isVoice = S.bus === 'voice';   // the character's voice is outside the foley's voice stealing, both ways
    const t0 = ctx.currentTime + Math.max(0, fin(opts.delay, 0));
    const src = ctx.createBufferSource(); src.buffer = list[vi]; src.loop = !!opts.loop;
    const rate = fin(opts.rate, 1) * (S.down ? 1 - Math.random() * (S.rv || 0) : 1 + (Math.random() * 2 - 1) * (S.rv || 0)); src.playbackRate.value = rate;   // weapons / hits only ever vary downward (heavier, never thinner)
    // voice limits, per sound then global, counted at the moment this one starts: sounds scheduled for later (delay) are
    // never cancelled to make room, and one finished by then does not count
    if (!opts.loop) {
      const at = (v) => !v.loop && v.t0 <= t0 && v.t1 > t0;
      const same = this.voices.filter((v) => v.name === name && at(v));
      if (same.length >= S.max) { same[0].stop(0.03, t0); this.stats.stolen++; }
      if (!isVoice) {
        const busy = this.voices.filter((v) => v.bus !== 'voice' && (v.loop || at(v)));
        if (busy.length >= MAX_VOICES) { let o = null; for (const v of busy) if (!v.loop && (!o || v.t1 < o.t1)) o = v; if (o) { o.stop(0.03, t0); this.stats.stolen++; } }   // the one closest to finished
      }
    }
    const g = ctx.createGain(); const gain = fin(opts.gain, 1) * S.gain * (1 + (Math.random() * 2 - 1) * (S.gv || 0));
    if (opts.fadeIn) { g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + opts.fadeIn); } else g.gain.value = gain;
    src.connect(g);
    let out = g, pan = null;
    const positional = S.pos && (opts.pos || opts.follow) && opts.pos !== false;
    if (positional) {
      pan = ctx.createPanner(); pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse'; pan.refDistance = S.ref; pan.rolloffFactor = 1.0; pan.maxDistance = 500;
      g.connect(pan); out = pan;
    }
    out.connect(this.bus[opts.bus || S.bus]);
    const send = opts.rev ?? S.rev; let sg = null;
    if (send > 0) { sg = ctx.createGain(); sg.gain.value = send; out.connect(sg); sg.connect(isVoice ? this.voiceRevIn : this.revIn); }
    const v = { name, bus: opts.bus || S.bus, src, g, pan, sg, loop: !!opts.loop, gain, follow: opts.follow || null, ended: false, t0, t1: opts.loop ? Infinity : t0 + list[vi].duration / Math.max(0.05, rate) };
    if (this.log) { this.log.push(isVoice ? [+t0.toFixed(3), name, vi, 'voice', +rate.toFixed(4), +list[vi].duration.toFixed(3)] : [+t0.toFixed(3), name, vi]); if (this.log.length > 4000) this.log.shift(); }   // event log (tests): context time, sound, take
    v.setPos = (p) => { if (!pan || !finPos(p)) return; const t = ctx.currentTime; if (pan.positionX) { pan.positionX.setTargetAtTime(p.x, t, 0.02); pan.positionY.setTargetAtTime(p.y, t, 0.02); pan.positionZ.setTargetAtTime(p.z, t, 0.02); } else pan.setPosition(p.x, p.y, p.z); };
    v.setGain = (x, tc = 0.08) => { v.gain = fin(x, 0) * S.gain; g.gain.setTargetAtTime(v.gain, ctx.currentTime, tc); };
    v.setRate = (r, tc = 0.1) => src.playbackRate.setTargetAtTime(fin(r, 1), ctx.currentTime, tc);
    v.stop = (fade = 0.08, when = 0) => {
      if (v.ended) return; v.ended = true; const t = Math.max(ctx.currentTime, when);
      g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(t > ctx.currentTime ? v.gain : g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + fade);
      try { src.stop(t + fade + 0.02); } catch (e) {}
      this._drop(v);
    };
    if (pan) { const f0 = this._fpos(opts.follow) || opts.pos, p0 = finPos(f0) ? f0 : { x: fin(this.lp && this.lp[0], 0), y: fin(this.lp && this.lp[1], 0), z: fin(this.lp && this.lp[2], 0) }; if (pan.positionX) { pan.positionX.value = p0.x; pan.positionY.value = p0.y; pan.positionZ.value = p0.z; } else pan.setPosition(p0.x, p0.y, p0.z); }
    src.onended = () => { v.ended = true; this._drop(v); try { g.disconnect(); if (pan) pan.disconnect(); if (sg) sg.disconnect(); } catch (e) {} };
    src.start(t0, opts.offset ?? (opts.loop ? Math.random() * list[vi].duration : 0));
    this.voices.push(v);
    return v;
  }
  _drop(v) { const i = this.voices.indexOf(v); if (i >= 0) this.voices.splice(i, 1); }
  _fpos(f) { if (!f) return null; if (typeof f === 'function') return f(); if (f.isObject3D) return f.getWorldPosition(this._tmp || (this._tmp = f.position.clone())); return f; }
  // managed loop: call every frame with a target gain (0 = off); it fades in/out and starts/stops itself
  loop(key, name, target, opts = {}) {
    if (!this.ok) return null;
    let L = this.loops.get(key);
    if (target > 0.001 && (!L || L.v.ended)) {
      const v = this.play(name, { ...opts, loop: true, gain: 0.0001 });
      if (!v) return null; L = { v, cur: 0 }; this.loops.set(key, L);
    }
    if (!L) return null;
    const tc = target > L.cur ? (opts.attack ?? 0.25) : (opts.release ?? 0.35);
    L.cur = target; L.v.setGain(Math.max(0, target), tc);
    if (opts.rate) L.v.setRate(opts.rate);
    if (opts.pos) L.v.setPos(opts.pos);
    if (target <= 0.001 && !L.v.ended) { L.v.stop(tc * 3); this.loops.delete(key); }
    return L.v;
  }
  stopAll(fade = 0.3) { for (const v of [...this.voices]) v.stop(fade); this.loops.clear(); }
  update() {
    if (!this.ok) return;
    for (const v of this.voices) if (v.follow && v.pan) { const p = this._fpos(v.follow); if (p) v.setPos(p); }
    if (this.music) this.music.update();
    this._health();
    if (this.debug) this._overlay();
  }
  // once a frame: gamepad-only play never fires an input event, and a context can claim to be running while its clock
  // has stopped (output device lost); say so on screen while there is no sound
  _health() {
    const ctx = this.ctx, now = performance.now();
    if (ctx.state !== 'running') { const pads = navigator.getGamepads ? navigator.getGamepads() : []; for (const p of pads) if (p && p.buttons.some((b) => b.pressed)) { this._resume(); break; } }
    if (now - (this._hT || 0) > 2000) {
      if (this._hT && now - this._hT < 4000 && ctx.state === 'running' && ctx.currentTime === this._hC) { console.warn('audio: clock stalled, restarting the context'); this._note('(context)', 'clock stalled'); ctx.suspend().then(() => ctx.resume()).catch(() => {}); }
      this._hT = now; this._hC = ctx.currentTime;
    }
    const why = this.loaded && !document.hidden && ctx.state !== 'running' ? 'Sound is paused - click or press a key' : '';
    if (why !== (this._why || '')) {
      this._why = why;
      if (!this._hint) { const d = this._hint = document.createElement('div'); d.style.cssText = 'position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:45;padding:7px 16px;background:rgba(8,6,7,.7);border:1px solid rgba(200,180,170,.25);font:15px/1.2 Georgia,serif;color:#d9cfc8;pointer-events:none'; document.body.appendChild(d); }
      this._hint.textContent = why; this._hint.style.display = why ? 'block' : 'none';
    }
  }
  snapshot() {
    const ctx = this.ctx, t = ctx.currentTime, per = {}; for (const k of Object.keys(this.bus)) per[k] = { playing: 0, scheduled: 0 };
    for (const v of this.voices) { const b = per[v.bus]; if (b) b[v.t0 > t ? 'scheduled' : 'playing']++; }
    const gains = { master: this.master.gain.value, duck: this.duck.gain.value, voiceOut: this.voiceOut.gain.value }; for (const k of Object.keys(this.bus)) gains[k] = this.bus[k].gain.value;
    return { state: ctx.state, time: t, loaded: this.loaded, takes: this.count, failed: this.failed, volume: this.volume, muted: this.muted, gains, voices: per, loops: [...this.loops.keys()], stolen: this.stats.stolen, plays: this.stats.plays, drops: { ...this.stats.drops }, recent: this.stats.recent.slice() };
  }
  _overlay() {
    const now = performance.now(); if (now - (this._oT || 0) < 200) return; this._oT = now;
    if (!this._ov) { const d = this._ov = document.createElement('pre'); d.style.cssText = 'position:fixed;right:10px;top:10px;z-index:60;margin:0;padding:8px 10px;background:rgba(0,0,0,.78);color:#cfe8cf;font:11px/1.35 Consolas,monospace;pointer-events:none;white-space:pre'; document.body.appendChild(d); }
    const s = this.snapshot(), takes = (p) => ['dual', 'dual_heavy', 'gs', 'gs_heavy'].map((k) => (this.buffers[p + k] || []).length).join('/');
    this._ov.textContent = [
      `audio ${s.state}  t ${s.time.toFixed(1)}  loaded ${s.loaded} takes ${s.takes} failed ${(s.failed || []).join(',') || '-'}`,
      `${location.host}  swing takes: human ${takes('swk_')}  bone ${takes('sw_')}`,
      `volume ${Math.round(s.volume * 100)}${s.muted ? '  MUTED (N)' : ''}  ` + Object.entries(s.gains).map(([k, v]) => `${k} ${v.toFixed(2)}`).join('  '),
      'voices ' + Object.entries(s.voices).map(([k, v]) => `${k} ${v.playing}+${v.scheduled}`).join('  ') + `  loops ${s.loops.length}  stolen ${s.stolen}`,
      ...(this.music ? [`music ${this.music.state}  pos ${this.music.position.toFixed(1)} s  loops ${this.music.loops || 0}  vol ${Math.round(this.music.volume * 100)}  bus ${this.music.ok ? this.music.bus.gain.value.toFixed(2) : '-'}`] : []),
      `played ${s.plays}  dropped ${Object.entries(s.drops).map(([k, v]) => `${k}: ${v}`).join(', ') || '0'}`,
      ...s.recent.map((r) => `${String(r.t).padStart(8)}  ${r.name}${r.n > 1 ? ' x' + r.n : ''}${r.status === 'ok' ? '' : '  DROPPED: ' + r.status}`),
    ].join('\n');
  }
}
