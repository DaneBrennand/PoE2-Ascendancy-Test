// Berserk ignition: record the game's output (silent on the speakers) around the transform, with the event times
export default async function (T) {
  const { G, sleep, log, key } = T;
  const A = G.audio, ctx = A.ctx, P = G.player;
  if (ctx.state !== 'running') { await ctx.resume().catch(() => {}); await sleep(0.3); }
  await log('audio', ctx.state, 'takes', A.count, 'failed', JSON.stringify(A.failed), 'scream', A.has('vo_bz_scream'));
  G.char.setHuman(false); G.player.human = false; await sleep(2.5);
  const mute = ctx.createGain(); mute.gain.value = 0; A.out.disconnect(); mute.connect(ctx.destination);
  const sp = ctx.createScriptProcessor(4096, 2, 2); const pcm = []; let t0 = null;
  sp.onaudioprocess = (e) => { if (t0 === null) t0 = e.playbackTime; pcm.push([new Float32Array(e.inputBuffer.getChannelData(0)), new Float32Array(e.inputBuffer.getChannelData(1))]); };
  A.out.connect(sp); sp.connect(mute);
  A.log = []; await sleep(0.8);
  G.bz.meter = 1; G.bz.ready = true;
  let flip = null, start = null, live = true;
  const watch = () => { if (!live) return; if (start === null && P.action && /\/berserk$/.test(P.action.key)) start = ctx.currentTime; if (flip === null && G.bz.active) flip = ctx.currentTime; requestAnimationFrame(watch); };
  requestAnimationFrame(watch);
  key('KeyV'); await sleep(0.12); key('KeyV', false);
  await sleep(5.0); live = false;
  const at = (n) => (A.log.find((e) => e[1] === n) || [])[0];
  await log('cast start', start && start.toFixed(3), 'eruption', flip && flip.toFixed(3), 'bz_gather', at('bz_gather'), 'bz_enter', at('bz_enter'), 'bz_hell', at('bz_hell'), 'bz_choir', at('bz_choir'), 'vo_bz_scream', at('vo_bz_scream'), 'active', G.bz.active);
  sp.disconnect(); A.out.disconnect(); A.out.connect(ctx.destination);
  const n = pcm.reduce((a, b) => a + b[0].length, 0), w = new DataView(new ArrayBuffer(44 + n * 4));
  const s = (o, x) => { for (let i = 0; i < x.length; i++) w.setUint8(o + i, x.charCodeAt(i)); };
  s(0, 'RIFF'); w.setUint32(4, 36 + n * 4, true); s(8, 'WAVE'); s(12, 'fmt '); w.setUint32(16, 16, true); w.setUint16(20, 1, true); w.setUint16(22, 2, true);
  w.setUint32(24, ctx.sampleRate, true); w.setUint32(28, ctx.sampleRate * 4, true); w.setUint16(32, 4, true); w.setUint16(34, 16, true); s(36, 'data'); w.setUint32(40, n * 4, true);
  let o = 44, pk = 0, clip = 0; for (const [L, R] of pcm) for (let i = 0; i < L.length; i++) for (const v of [L[i], R[i]]) { const a = Math.abs(v); if (a > pk) pk = a; if (a >= 0.999) clip++; w.setInt16(o, Math.max(-1, Math.min(1, v)) * 32767, true); o += 2; }
  await fetch(`/cap?run=${encodeURIComponent(T.run)}&name=audio.wav`, { method: 'POST', body: w.buffer });
  await fetch(`/cap?run=${encodeURIComponent(T.run)}&name=events.json`, { method: 'POST', body: JSON.stringify({ pcmT0: t0, flip, start, log: A.log }) });
  await log('drops', JSON.stringify(A.stats.drops));
  await log('peak dBFS', (20 * Math.log10(pk)).toFixed(2), 'clipped', clip);
}
