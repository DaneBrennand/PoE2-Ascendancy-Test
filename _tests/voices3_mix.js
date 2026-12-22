// voices run (derived from audio_run.js): records the game's own WebAudio output (+ the canvas) during a scripted run - swings, hits, World Splitter,
// Lunging Strike, Berserk, the Arbiter's attacks, a death - while logging every sound event and test marker on the
// AudioContext clock. The game is silent on the speakers during the test (output routed to the recorders only).
// Uploads: ingame.webm (video + audio), audio.wav (raw PCM, 16-bit stereo), events.json.
export default async function (T) {
  const { G, sleep, log, key, cap } = T;
  const A = G.audio, ctx = A.ctx, I = G.input, P = G.player;
  await log('audio ok', A.ok, 'state', ctx && ctx.state, 'sr', ctx && ctx.sampleRate, 'takes', A.count, 'decodeMs', Math.round(A.loadMs || 0), 'load', JSON.stringify(window.__loadT));
  if (!A.ok) throw new Error('no audio');
  if (ctx.state !== 'running') { await ctx.resume().catch(() => {}); await sleep(0.3); await log('resumed ->', ctx.state); }
  A.out.disconnect();
  const dest = ctx.createMediaStreamDestination(); A.out.connect(dest);
  const sp = ctx.createScriptProcessor(4096, 2, 2); const pcm = [[], []]; let pcmT0 = null;
  sp.onaudioprocess = (e) => { if (pcmT0 === null) pcmT0 = e.playbackTime; for (let c = 0; c < 2; c++) pcm[c].push(new Float32Array(e.inputBuffer.getChannelData(c))); };
  A.out.connect(sp); const mute = ctx.createGain(); mute.gain.value = 0; sp.connect(mute); mute.connect(ctx.destination);
  // 'before' tap: the same run without the mix EQ (same glue output and voice, same volume and limiter)
  const dm = ctx.createGain(); dm.gain.value = A.volume; const dl = ctx.createDynamicsCompressor();
  for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) dl[k].value = A.limiter[k].value;
  const spd = ctx.createScriptProcessor(4096, 2, 2); const dry = []; spd.onaudioprocess = (e) => dry.push([new Float32Array(e.inputBuffer.getChannelData(0)), new Float32Array(e.inputBuffer.getChannelData(1))]);
  A.glue.connect(dm); A.voiceOut.connect(dm); dm.connect(dl); dl.connect(spd); spd.connect(mute);
  const stream = new MediaStream([...G.renderer.domElement.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const mime = ['video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5e6, audioBitsPerSecond: 192000 }); const parts = [];
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const sp2 = ctx.createScriptProcessor(4096, 2, 2); const stem = []; sp2.onaudioprocess = (e) => stem.push(new Float32Array(e.inputBuffer.getChannelData(0)));
  A.voiceOut.connect(sp2); sp2.connect(mute);
  await log('GAME.audio.voiceGain', G.audio.voiceGain, 'voice bus separate', A.bus.voice !== A.bus.sfx);
  A.log = []; const M = (s) => { A.log.push([+ctx.currentTime.toFixed(3), '#' + s]); };
  rec.start(1000); const recT0 = ctx.currentTime; M('rec_start');
  const tap = async (k, hold = 0.12) => { key(k); await sleep(hold); key(k, false); };
  const click = async (b, hold = 0.1) => { I.mouseBtn.add(b); I.mlatch.add(b); await sleep(hold); I.mouseBtn.delete(b); };
  // ---- voices per form: the same swing / action script for human, bone and Berserk; counts per section
  const count = (from) => { const c = {}; for (const [, n] of A.log.slice(from)) if (n[0] !== '#' && /^(sw_|swk_|vo_|hurt|death|player_death)/.test(n)) c[n] = (c[n] || 0) + 1; return c; };
  const script = async (tag) => {
    const from = A.log.length;
    for (let r = 0; r < 4; r++) { for (let i = 0; i < 4; i++) { M(tag + '_light'); await click(0); await sleep(0.55); } await sleep(1.6); }
    for (let i = 0; i < 2; i++) { M(tag + '_heavy'); await click(2); await sleep(2.0); }
    await log(tag, 'swings+voices', JSON.stringify(count(from)));
    for (let i = 0; i < 3; i++) { M(tag + '_roll'); key('KeyW'); await tap('Space'); await sleep(0.2); key('KeyW', false); await sleep(1.0); M(tag + '_jump'); await tap('KeyX'); await sleep(1.6); }
    M(tag + '_hit'); G.combat.playerHit(15, P.pos.clone().setZ(P.pos.z - 1)); await sleep(1.8);
    await log(tag, 'all', JSON.stringify(count(from)), 'hp', Math.round(G.combat.hp));
  };
  G.char.setHuman(true); await sleep(1.0); await script('human');
  M('transform'); G.ascend.start(); await sleep(9.0); await log('transformed, human', G.player.human);
  G.char.setHuman(false); await sleep(1.0); await script('bone');
  G.bz.meter = 1; G.bz.ready = true; M('berserk'); await tap('KeyV'); await sleep(3.5); await log('berserk', !!G.bz.active);
  G.bz.timer = 999; await script('bz'); await log('berserk still', !!G.bz.active);
  M('death'); G.combat.playerHit(99999, P.pos.clone().setZ(P.pos.z - 1)); await sleep(4.0); M('end');
  await log('death', JSON.stringify(count(A.log.length - 8)));
  { sp2.disconnect(); const n = stem.reduce((a, b) => a + b.length, 0), w = new DataView(new ArrayBuffer(44 + n * 2));
    const t = (o, x) => { for (let i = 0; i < x.length; i++) w.setUint8(o + i, x.charCodeAt(i)); };
    t(0, 'RIFF'); w.setUint32(4, 36 + n * 2, true); t(8, 'WAVE'); t(12, 'fmt '); w.setUint32(16, 16, true); w.setUint16(20, 1, true); w.setUint16(22, 1, true);
    w.setUint32(24, ctx.sampleRate, true); w.setUint32(28, ctx.sampleRate * 2, true); w.setUint16(32, 2, true); w.setUint16(34, 16, true); t(36, 'data'); w.setUint32(40, n * 2, true);
    let o = 44, pk = 0; for (const b of stem) for (const v of b) { pk = Math.max(pk, Math.abs(v)); w.setInt16(o, Math.max(-1, Math.min(1, v)) * 32767, true); o += 2; }
    await fetch(`/cap?run=${encodeURIComponent(T.run)}&name=voice_stem.wav`, { method: 'POST', body: w.buffer });
    const vl = A.log.filter((e) => e[3] === 'voice'), other = A.log.filter((e) => e[1][0] !== '#' && e[3] !== 'voice' && /^vo_/.test(e[1]));
    await log('voice stem peak', pk.toFixed(3), 'voice events', vl.length, 'vo_ off the voice bus', other.length, 'rate min/max', Math.min(...vl.map((e) => e[4])), Math.max(...vl.map((e) => e[4])));
    await log('voice durations', JSON.stringify([...new Set(vl.map((e) => e[1] + '#' + e[2] + ':' + e[5]))]));
  }
  // ---- stop + upload
  await new Promise((r) => { rec.onstop = r; rec.stop(); });
  sp.disconnect(); A.out.disconnect(); A.out.connect(ctx.destination);
  { spd.disconnect(); const n = dry.reduce((a, b) => a + b[0].length, 0), w = new DataView(new ArrayBuffer(44 + n * 4));
    const t = (o, x) => { for (let i = 0; i < x.length; i++) w.setUint8(o + i, x.charCodeAt(i)); };
    t(0, 'RIFF'); w.setUint32(4, 36 + n * 4, true); t(8, 'WAVE'); t(12, 'fmt '); w.setUint32(16, 16, true); w.setUint16(20, 1, true); w.setUint16(22, 2, true);
    w.setUint32(24, ctx.sampleRate, true); w.setUint32(28, ctx.sampleRate * 4, true); w.setUint16(32, 4, true); w.setUint16(34, 16, true); t(36, 'data'); w.setUint32(40, n * 4, true);
    let o = 44, pk = 0; for (const [L, R] of dry) for (let i = 0; i < L.length; i++) for (const v of [L[i], R[i]]) { pk = Math.max(pk, Math.abs(v)); w.setInt16(o, Math.max(-1, Math.min(1, v)) * 32767, true); o += 2; }
    await fetch(`/cap?run=${encodeURIComponent(T.run)}&name=before.wav`, { method: 'POST', body: w.buffer });
    await log('before-EQ peak', pk.toFixed(4)); }
  const webm = new Blob(parts, { type: mime });
  await fetch(`/cap?run=${encodeURIComponent(T.run)}&name=ingame.webm`, { method: 'POST', body: webm });
  const n = pcm[0].reduce((a, b) => a + b.length, 0), out = new DataView(new ArrayBuffer(44 + n * 4));
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); out.setUint32(4, 36 + n * 4, true); ws(8, 'WAVE'); ws(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true);
  out.setUint32(24, ctx.sampleRate, true); out.setUint32(28, ctx.sampleRate * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true); ws(36, 'data'); out.setUint32(40, n * 4, true);
  let o = 44, clip = 0, pk = 0; for (let k = 0; k < pcm[0].length; k++) { const L = pcm[0][k], R = pcm[1][k]; for (let i = 0; i < L.length; i++) { for (const v of [L[i], R[i]]) { const a = Math.abs(v); if (a > pk) pk = a; if (a >= 0.999) clip++; out.setInt16(o, Math.max(-1, Math.min(1, v)) * 32767, true); o += 2; } } }
  await fetch(`/cap?run=${encodeURIComponent(T.run)}&name=audio.wav`, { method: 'POST', body: out.buffer });
  await fetch(`/cap?run=${encodeURIComponent(T.run)}&name=events.json`, { method: 'POST', body: JSON.stringify({ pcmT0, recT0, sr: ctx.sampleRate, log: A.log }) });
  const counts = {}; for (const [, nm] of A.log) if (nm[0] !== '#') counts[nm] = (counts[nm] || 0) + 1;
  await log('pcm seconds', (n / ctx.sampleRate).toFixed(1), 'peak', pk.toFixed(4), 'clipped samples', clip, 'webm MB', (webm.size / 1e6).toFixed(1));
  await log('sound counts', JSON.stringify(counts));
  await log('voices now', A.voices.length);
}
