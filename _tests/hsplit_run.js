// hsplit_run: human-form World Splitter wind blast + mega slice. Tiers 0/1/2 from the gameplay cam (5 frames over the
// blast) and from the side (3 frames); a tier-2 perf pass; programs created during play; a bone-form tier-2 check
// (no wind blast there, splitter_impact sound); the game's audio output tapped to a wav (peak / clipped samples).
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, perf } = T;
  const P = G.player, W = G.world, rig = G.rig, A = G.audio, ctx = A && A.ctx;
  // ---- audio tap (speakers muted)
  let pcm = [[], []], sp = null;
  if (A && A.ok) { if (ctx.state !== 'running') await ctx.resume().catch(() => {});
    A.limiter.disconnect(); sp = ctx.createScriptProcessor(4096, 2, 2); sp.onaudioprocess = (e) => { for (let c = 0; c < 2; c++) pcm[c].push(new Float32Array(e.inputBuffer.getChannelData(c))); };
    A.limiter.connect(sp); const mute = ctx.createGain(); mute.gain.value = 0; sp.connect(mute); mute.connect(ctx.destination); A.log = []; }
  const M = (s) => { if (A && A.log) A.log.push([+ctx.currentTime.toFixed(3), '#' + s]); };
  const progs0 = G.renderer.info.programs.length;
  await log('human', P.human, 'wind', !!G.fx.wind, 'programs', progs0);
  const origDown = P.input.down.bind(P.input); let hold = false;
  P.input.down = (b) => (b === 'heavy' ? hold : origDown(b));
  if (P.stance !== 'gs') { P.trySwap(); await sleep(1.6); }
  const sp0 = G.MAP.spawn.clone(); let best = null;
  for (let i = 0; i < 16; i++) { const yw = i / 16 * Math.PI * 2; let ok = true, v = 0; const g0 = W.groundAt(sp0.x, sp0.z, sp0.y + 1).y;
    for (let d = -2; d <= 14; d += 0.5) { const x = sp0.x + Math.sin(yw) * d, z = sp0.z + Math.cos(yw) * d; const g = W.groundAt(x, z, g0 + 1.5).y; v += Math.abs(g - g0); if (W.hitSolid(new THREE.Vector3(x, g0 + 1.0, z))) ok = false; }
    if (ok && (!best || v < best.v)) best = { yw, v }; }
  const yaw0 = best ? best.yw : Math.PI;
  const blastT = () => { const b = G.fx.wind.pool.find((q) => q.on); return b ? b.t : -1; };
  async function run(tier, view, times, doPerf = false) {
    P.pos.copy(sp0); P.vel.set(0, 0, 0); P.yaw = yaw0; P.action = null;
    const side = view === 'side' || view === 'close', close = view === 'close';
    rig.yaw = yaw0 + Math.PI + (side ? 1.45 : 0.3); rig.pitch = side ? 0.22 : 0.38; rig.dist = rig.distCur = close ? 3.6 : side ? 6.0 : 4.75; if (close) { rig.yaw = yaw0 + Math.PI + 1.15; rig.pitch = 0.12; } if (rig.snap) rig.snap(P, rig.yaw, rig.pitch);
    await sleep(0.7);
    M(`t${tier}_${view}`);
    hold = true; P.startAction('gs/splitter', { btn: 'heavy' }); const a = P.action;
    for (let i = 0; i < 400 && !(a.charge && a.charge.tier >= tier); i++) await sleep(0.05);
    await sleep(0.1); hold = false;
    for (let i = 0; i < 600 && !(a.charge && a.charge.released && a.impactDone); i++) await frame();
    M(`t${tier}_impact`);
    if (doPerf) { const r = await perf(1.0); await log('perf tier', tier, JSON.stringify(r)); }
    else for (const t of times) { for (let i = 0; i < 400; i++) { const bt = blastT(); if (bt < 0 || bt >= t) break; await frame(); } G.photo.enter(); const ph = document.getElementById('photo'); if (ph) ph.style.display = 'none'; await frame(); await frame(); await cap(`${view}_t${tier}_${t.toFixed(2)}`); G.photo.exit(); await frame(); }
    await sleep(2.2);
  }
  for (const tier of [0, 1, 2]) await run(tier, 'game', [0.03, 0.12, 0.25, 0.45, 0.7]);
  for (const tier of [0, 1, 2]) await run(tier, 'side', [0.08, 0.25, 0.5]);
  await run(2, 'close', [0.05, 0.12, 0.22]);
  await run(2, 'game', [], true);
  await log('programs after human runs', progs0, '->', G.renderer.info.programs.length);
  // particle subkind check: 4.03 / 4.07 visible (and plain 4.0 dust, for the report)
  if (/dust/.test(T.run)) { const c = P.pos.clone().add(new THREE.Vector3(Math.sin(yaw0) * 3, 0.6, Math.cos(yaw0) * 3)); rig.yaw = yaw0 + Math.PI; rig.pitch = 0.3; if (rig.snap) rig.snap(P, rig.yaw, rig.pitch);
    await sleep(0.5); const l0 = await T.lum();
    for (const k of [4.0, 4.03, 4.07]) { for (let i = 0; i < 400; i++) G.fx.gp.emit(c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.2, (Math.random() - 0.5) * 2)), new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.1, (Math.random() - 0.5) * 0.4), 1.5, k, 0.08);
      await sleep(0.35); const l = await T.lum(); await cap(`dust_${k}`); await log('dust kind', k, 'lum', l0.toFixed(4), '->', l.toFixed(4)); await sleep(1.8); } }
  // ---- bone form: unchanged (no wind blast)
  G.char.setHuman(false); await sleep(1.0); await log('bone: human', P.human);
  if (P.stance !== 'gs') { P.trySwap(); await sleep(1.6); }
  let woke = false; const chk = setInterval(() => { if (G.fx.wind.pool.some((q) => q.on)) woke = true; }, 16);
  await run(2, 'bone', [0.12, 0.45]);
  clearInterval(chk); await log('bone: wind blast fired', woke);
  await log('programs end', progs0, '->', G.renderer.info.programs.length);
  // ---- audio out
  if (sp) {
    sp.disconnect(); A.limiter.disconnect(); A.limiter.connect(ctx.destination);
    const n = pcm[0].reduce((a, b) => a + b.length, 0), out = new DataView(new ArrayBuffer(44 + n * 4));
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); out.setUint32(4, 36 + n * 4, true); ws(8, 'WAVE'); ws(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true);
    out.setUint32(24, ctx.sampleRate, true); out.setUint32(28, ctx.sampleRate * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true); ws(36, 'data'); out.setUint32(40, n * 4, true);
    let o = 44, clip = 0, pk = 0; for (let k = 0; k < pcm[0].length; k++) { const L = pcm[0][k], R = pcm[1][k]; for (let i = 0; i < L.length; i++) { for (const v of [L[i], R[i]]) { const q = Math.abs(v); if (q > pk) pk = q; if (q >= 0.999) clip++; out.setInt16(o, Math.max(-1, Math.min(1, v)) * 32767, true); o += 2; } } }
    await fetch(`/cap?run=${encodeURIComponent(T.run)}&name=audio.wav`, { method: 'POST', body: out.buffer });
    await fetch(`/cap?run=${encodeURIComponent(T.run)}&name=events.json`, { method: 'POST', body: JSON.stringify({ sr: ctx.sampleRate, log: A.log }) });
    const counts = {}; for (const [, nm] of A.log) if (nm[0] !== '#') counts[nm] = (counts[nm] || 0) + 1;
    await log('pcm s', (n / ctx.sampleRate).toFixed(1), 'peak', pk.toFixed(4), 'clipped', clip, 'sounds', JSON.stringify(counts));
  }
}
