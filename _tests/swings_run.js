// swings run (derived from audio_run.js): records the game's own WebAudio output (+ the canvas) during a scripted run - swings, hits, World Splitter,
// Lunging Strike, Berserk, the Arbiter's attacks, a death - while logging every sound event and test marker on the
// AudioContext clock. The game is silent on the speakers during the test (output routed to the recorders only).
// Uploads: ingame.webm (video + audio), audio.wav (raw PCM, 16-bit stereo), events.json.
export default async function (T) {
  const { G, sleep, log, key, cap } = T;
  const A = G.audio, ctx = A.ctx, I = G.input, P = G.player;
  await log('audio ok', A.ok, 'state', ctx && ctx.state, 'sr', ctx && ctx.sampleRate, 'takes', A.count, 'decodeMs', Math.round(A.loadMs || 0), 'load', JSON.stringify(window.__loadT));
  if (!A.ok) throw new Error('no audio');
  if (ctx.state !== 'running') { await ctx.resume().catch(() => {}); await sleep(0.3); await log('resumed ->', ctx.state); }
  A.limiter.disconnect();
  const dest = ctx.createMediaStreamDestination(); A.limiter.connect(dest);
  const sp = ctx.createScriptProcessor(4096, 2, 2); const pcm = [[], []]; let pcmT0 = null;
  sp.onaudioprocess = (e) => { if (pcmT0 === null) pcmT0 = e.playbackTime; for (let c = 0; c < 2; c++) pcm[c].push(new Float32Array(e.inputBuffer.getChannelData(c))); };
  A.limiter.connect(sp); const mute = ctx.createGain(); mute.gain.value = 0; sp.connect(mute); mute.connect(ctx.destination);
  const stream = new MediaStream([...G.renderer.domElement.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const mime = ['video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5e6, audioBitsPerSecond: 192000 }); const parts = [];
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  A.log = []; const M = (s) => { A.log.push([+ctx.currentTime.toFixed(3), '#' + s]); };
  rec.start(1000); const recT0 = ctx.currentTime; M('rec_start');
  const tap = async (k, hold = 0.12) => { key(k); await sleep(hold); key(k, false); };
  const click = async (b, hold = 0.1) => { I.mouseBtn.add(b); I.mlatch.add(b); await sleep(hold); I.mouseBtn.delete(b); };
  // ---- basic swings (human then bone) + the human weapon swap, standing in the open
  const hold = (n) => A.log.filter((e) => e[1] === n).length;
  const combo = async (tag) => {
    for (let i = 0; i < 4; i++) { M(tag + '_light'); await click(0); await sleep(0.6); }
    await sleep(0.8); M(tag + '_heavy'); await click(2); await sleep(2.0);
  };
  const swap = async (tag) => { M(tag + '_swap'); await tap('KeyF'); await sleep(2.0); };
  G.char.setHuman(true); await sleep(1.5); await log('human', P.human, 'stance', P.stance);
  await combo('h_' + P.stance); await swap('h'); await combo('h_' + P.stance); await swap('h'); await swap('h'); await swap('h');
  await cap('a_human');
  G.char.setHuman(false); await sleep(1.5); await log('human', P.human, 'stance', P.stance);
  await combo('b_' + P.stance); await swap('b'); await combo('b_' + P.stance); M('end'); await sleep(1.0);
  await log('gear', hold('weapon_swap_gear'), 'sheathe', hold('weapon_swap_sheathe'), 'draw', hold('weapon_swap_draw'), 'sw', hold('sw_dual'), hold('sw_dual_heavy'), hold('sw_gs'), hold('sw_gs_heavy'));
  await log('sw takes', A.buffers.sw_dual.length, A.buffers.sw_dual_heavy.length, A.buffers.sw_gs.length, A.buffers.sw_gs_heavy.length);
  // ---- stop + upload
  await new Promise((r) => { rec.onstop = r; rec.stop(); });
  sp.disconnect(); A.limiter.disconnect(); A.limiter.connect(ctx.destination);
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
