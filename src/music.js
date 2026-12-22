// Boss music: the user's own track "The Arbiter of Divinity", streamed in 16 s Opus chunks (tools/audio/gen_music.py)
// and scheduled back to back on the audio clock - sample-exact, so the baked loop (bar 262 s -> bar 22 s, 120 bars)
// is seamless and nothing hitches. Only the chunks about to play are decoded (~6 MB of PCM at a time, not ~100 MB);
// the encoded chunks (6 MB) are fetched in the background once the game is running, never during the load.
// Graph: chunk sources -> play gain (fade in / out, one per playthrough) -> duck -> music bus (volume) -> master.
// The music bypasses the foley's glue compressor, mix EQ and duck: it sits below the limiter's threshold so swings,
// impacts and voices ride on top of it.
const LEVEL = 0.5;          // bus gain at music volume 1 (the track is mastered loud: ~-20 dBFS RMS, peaks -1 dBFS)
const AHEAD = 6;            // seconds of music kept scheduled ahead of the play head
export class Music {
  constructor(A, base = 'assets/audio/') {
    this.A = A; this.base = base; this.ok = A.ok; this.state = 'idle'; this.enc = []; this.dec = new Map(); this.log = [];
    this.volume = Math.max(0, Math.min(1, parseFloat(localStorage.getItem('bs_music') ?? '0.7'))); if (!Number.isFinite(this.volume)) this.volume = 0.7;
    if (!this.ok) return;
    const ctx = A.ctx;
    this.bus = ctx.createGain(); this.bus.gain.value = this.volume * LEVEL; this.bus.connect(A.master);
    this.duckG = ctx.createGain(); this.duckG.connect(this.bus);
  }
  _l(...a) { const e = [+(this.A.ctx ? this.A.ctx.currentTime : 0).toFixed(2), ...a]; this.log.push(e); if (this.log.length > 200) this.log.shift(); if (this.A.debug) console.info('music:', ...a); }
  setVolume(v) { this.volume = Math.max(0, Math.min(1, v)); localStorage.setItem('bs_music', String(this.volume)); if (this.ok) this.bus.gain.setTargetAtTime(this.volume * LEVEL, this.A.ctx.currentTime, 0.05); }
  // background fetch of every encoded chunk (in order: the first ones are needed first)
  prefetch() {
    if (!this.ok || this._pf) return this._pf; const get = async (u) => { for (let i = 1; ; i++) { try { const r = await fetch(this.base + u); if (!r.ok) throw new Error(r.status + ' ' + u); return r; } catch (e) { if (i >= 3) throw e; await new Promise((r) => setTimeout(r, 400 * i)); } } };
    return (this._pf = (async () => {
      try {
        this.man = await (await get('music_arbiter.json')).json(); this._l('manifest', this.man.files.length, 'chunks');
        for (let k = 0; k < this.man.files.length; k++) { this.enc[k] = await (await get(this.man.files[k])).arrayBuffer(); if (this.state === 'playing') this._pump(); }
        this._l('fetched all');
      } catch (e) { console.warn('music: fetch failed', e); this._l('fetch failed', String(e)); }
    })());
  }
  _decode(k) {
    if (this.dec.has(k)) return this.dec.get(k); if (!this.enc[k]) return null;
    const P = this.A.ctx.decodeAudioData(this.enc[k].slice(0)).then((b) => {
      const M = this.man, want = (k === M.files.length - 1 ? M.end - k * M.chunk : M.chunk) + 2 * M.pad;
      if (b.length !== want) this._l('chunk', k, 'decoded', b.length, 'expected', want);   // (Opus pre-skip not trimmed would show here)
      P.buf = b; return b;
    }).catch((e) => { this._l('decode failed', k, String(e)); P.failed = true; });
    this.dec.set(k, P); return P;
  }
  // start a playthrough from the top (boss appears); restarts cleanly if one is still fading out
  start(fadeIn = 0.6, from = 0) {   // from: track seconds (tests: start just before the loop point)
    if (!this.ok) return; this.prefetch();
    if (this.state === 'playing') return;
    if (this.cur && !this.cur.dead) this._kill(this.cur, 1.5);   // (a playthrough still fading out keeps its own fade: the new one crossfades in over it)
    const ctx = this.A.ctx, g = ctx.createGain(); g.gain.value = 0; g.connect(this.duckG);
    this.cur = { g, srcs: [], pos: Math.max(0, Math.round(from * ctx.sampleRate)), t: 0, fadeIn, started: false };
    this.state = 'playing'; this._l('start'); this._pump();
  }
  // fade out and stop (boss felled / player died / fight reset)
  stop(fade = 3.5, why = '') {
    if (!this.ok || !this.cur || this.state !== 'playing') return; this.state = 'fading'; this._l('stop', fade, why);
    this._kill(this.cur, fade); const c = this.cur; setTimeout(() => { if (this.cur === c) { this.cur = null; this.state = 'idle'; this.dec.clear(); this._l('stopped'); } }, (fade + 0.3) * 1000);
  }
  // equal-power fade (cosine) from the current level to silence, then the sources stop - never a hard cut
  _kill(c, fade) {
    const ctx = this.A.ctx, t = ctx.currentTime, g = c.g.gain, v0 = g.value; fade = Math.max(0.05, fade);
    g.cancelScheduledValues(t); const n = 64, curve = new Float32Array(n); for (let i = 0; i < n; i++) curve[i] = v0 * Math.cos(i / (n - 1) * Math.PI / 2);
    try { g.setValueCurveAtTime(curve, t + 0.005, fade); } catch (e) { g.setValueAtTime(v0, t); g.linearRampToValueAtTime(0, t + fade); }
    for (const s of c.srcs) try { s.stop(t + fade + 0.1); } catch (e) {} c.dead = true; c.stopAt = t + fade + 0.1;
    this._l('fade', v0.toFixed(2), '-> 0 over', fade);
  }
  // subtle dip under the biggest hits / phase changes only (AudioEngine.duckFor forwards the large ones)
  duck(amount, hold = 0.2, release = 1.0) {
    if (!this.ok) return; const d = Math.min(0.3, amount * 0.35), g = this.duckG.gain, t = this.A.ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(1 - d, t + 0.04); g.setValueAtTime(1 - d, t + 0.04 + hold); g.linearRampToValueAtTime(1, t + 0.04 + hold + release);
  }
  // keep AHEAD seconds scheduled: each piece is the rest of a chunk (or up to the loop end), placed exactly where the
  // previous one ends (times kept in whole samples of the context clock)
  _pump() {
    const c = this.cur, M = this.man, ctx = this.A.ctx; if (!c || c.dead || !M || ctx.state !== 'running') return;
    const sr = ctx.sampleRate;
    for (let guard = 0; guard < 4; guard++) {
      if (c.started && c.t / sr - ctx.currentTime > AHEAD) break;
      const k = Math.floor(c.pos / M.chunk), P = this._decode(k);
      if (!P) break;                                   // not fetched yet
      if (!P.buf) { if (!P.failed) P.then(() => this._pump()); else { c.pos = Math.min(M.end, (k + 1) * M.chunk); if (c.pos >= M.end) c.pos = M.loop; } break; }
      this._decode(Math.floor(Math.min(M.end - 1, (k + 1) * M.chunk) / M.chunk));   // decode the next one ahead
      if (!c.started) {   // first piece: from now (a beat late is fine), fading in
        c.t = Math.ceil((ctx.currentTime + 0.05) * sr); c.started = true; const t0 = c.t / sr;
        c.g.gain.setValueAtTime(0, t0); c.g.gain.linearRampToValueAtTime(1, t0 + c.fadeIn); this._l('first chunk at', t0.toFixed(2));
      }
      const off = c.pos - k * M.chunk, len = Math.min(M.chunk, M.end - k * M.chunk) - off;
      const s = ctx.createBufferSource(); s.buffer = P.buf; s.connect(c.g);
      s.start(c.t / sr, (M.pad + off) / sr, len / sr);
      c.srcs.push(s); s.onended = () => { const i = c.srcs.indexOf(s); if (i >= 0) c.srcs.splice(i, 1); };
      c.t += len; c.pos += len;
      if (c.pos >= M.end) { c.pos = M.loop; this.loops = (this.loops || 0) + 1; c.loops = (c.loops || 0) + 1; this._l('loop scheduled at', (c.t / sr).toFixed(2)); }
      // chunks behind the play head are dropped (they decode again next time round)
      for (const kk of this.dec.keys()) if (kk !== k && kk !== Math.floor(c.pos / M.chunk) && kk !== Math.floor(c.pos / M.chunk) + 1) this.dec.delete(kk);
    }
  }
  update() { if (this.ok && this.state === 'playing') this._pump(); }
  // play position in track seconds (tests / overlay)
  get position() { const c = this.cur, M = this.man; if (!c || !M || !c.started) return -1; const sr = this.A.ctx.sampleRate; const ahead = c.t - this.A.ctx.currentTime * sr; let p = c.pos - ahead; if (p < M.loop && c.loops) p += M.end - M.loop; return p / sr; }
}
