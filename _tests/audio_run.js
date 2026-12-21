// audio: records the game's own WebAudio output (+ the canvas) during a scripted run - swings, hits, World Splitter,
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
  // ---- terrace: ambience, walk, sprint, stop, roll, backstep
  await sleep(3); M('walk'); key('KeyW'); await sleep(2.5); M('sprint'); key('ShiftLeft'); await sleep(2.2); key('ShiftLeft', false); key('KeyW', false); M('stop'); await sleep(1.2);
  M('roll'); key('KeyW'); await tap('Space'); await sleep(0.2); key('KeyW', false); await sleep(1.0); M('backstep'); await tap('Space'); await sleep(1.2); M('jump'); await tap('KeyX'); await sleep(1.8);
  // ---- the dummies: twin blades, greatsword
  const d = G.world.dummies.find((x) => !x.isBoss);
  P.pos.set(d.pos.x, d.pos.y - 1.25, d.pos.z + 2.0); P.vel.set(0, 0, 0); P.yaw = Math.PI; await sleep(0.6); M('lock'); await tap('Tab'); await sleep(0.5);
  for (let i = 0; i < 4; i++) { M('light'); await click(0); await sleep(0.5); }
  await sleep(0.6); M('heavy'); await click(2); await sleep(1.6);
  M('swap_gs'); await tap('KeyF'); await sleep(1.4);
  for (let i = 0; i < 2; i++) { M('gs_light'); await click(0); await sleep(0.9); }
  await sleep(0.4); M('gs_heavy'); await click(2); await sleep(1.8);
  await cap('a_gs');
  // ---- World Splitter (bone form): hold through the charge tiers, release, let the rend travel
  P.pos.set(d.pos.x, d.pos.y - 1.25, d.pos.z + 3.5); await sleep(0.3);
  M('splitter_hold'); key('KeyE'); I.mouseBtn.add(2); I.mlatch.add(2); await sleep(3.6); M('splitter_release'); I.mouseBtn.delete(2); key('KeyE', false);
  await sleep(1.0); await cap('b_splitter'); await sleep(3.4);
  // ---- Lunging Strike (twin blades, bone form)
  M('swap_dual'); await tap('KeyF'); await sleep(1.3); M('lunge'); key('KeyE'); await click(2); await sleep(0.3); key('KeyE', false); await sleep(0.6); await cap('c_lunge'); await sleep(2.0);
  M('buff'); await tap('KeyR'); await sleep(2.0); for (let i = 0; i < 2; i++) { M('buff_light'); await click(0); await sleep(0.55); } await sleep(0.8);
  // ---- Berserk: transform + flaming swings
  G.bz.meter = 1; G.bz.ready = true; M('berserk'); await tap('KeyV'); await sleep(3.5); await cap('d_berserk');
  for (let i = 0; i < 3; i++) { M('bz_light'); await click(0); await sleep(0.55); }
  await sleep(1.0);
  // ---- the Sanctum: warp, the Arbiter's intro + attacks
  M('warp'); await tap('KeyB'); await sleep(3.0);
  const B = G.sfx.boss; await log('boss', !!B, B && B.state);
  if (B) {
    if (!B.engaged) { M('boss_intro'); B.intro(); }
    await sleep(7.0); await cap('e_boss');
    for (const [k, t] of [['thrust', 2.6], ['heaven', 6.0], ['grand', 14.0], ['ire', 7.5]]) { if (G.combat.dead) break; M('boss_' + k); B.force(k); await sleep(t); }
    await cap('f_boss_end');
  }
  // ---- death: ragdoll impacts + YOU DIED
  if (!G.combat.dead) { M('death'); G.combat.playerHit(99999, P.pos.clone().setZ(P.pos.z - 1)); }
  await sleep(4.5); M('end');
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
