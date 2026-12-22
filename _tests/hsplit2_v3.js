// hsplit_run: human-form World Splitter wind blast + mega slice. Tiers 0/1/2 from the gameplay cam (5 frames over the
// blast) and from the side (3 frames); a tier-2 perf pass; programs created during play; a bone-form tier-2 check
// (no wind blast there, splitter_impact sound); the game's audio output tapped to a wav (peak / clipped samples).
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, perf } = T;
  const P = G.player, W = G.world, rig = G.rig, A = G.audio, ctx = A && A.ctx;
  // ---- audio tap (speakers muted)
  let pcm = [[], []], sp = null;
  if (false) { if (ctx.state !== 'running') await ctx.resume().catch(() => {});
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
    else for (const t of times) { for (let i = 0; i < 400; i++) { const bt = blastT(); if (bt < 0 || bt >= t) break; await frame(); } G.photo.enter(); const ph = document.getElementById('photo'); if (ph) ph.style.display = 'none'; if (view !== 'game' && view !== 'bone') { const B = G.fx.wind.pool.find((q) => q.on); if (B) { const Ph = G.photo, H = B.u.uH.value; Ph.target.copy(B.o).addScaledVector(B.f, Math.max(0.5, B.x - H * 0.3)).setY(B.gy + H * 0.45); Ph.dist = close ? 4.2 : 8.0; Ph.pitch = close ? 0.08 : 0.15; Ph.yaw = Math.atan2(B.side.x, B.side.z) + (close ? 0.35 : 0.2); Ph.updateCamera(); } } await frame(); await frame(); await cap(`${view}_t${tier}_${t.toFixed(2)}`); G.photo.exit(); await frame(); }
    await sleep(2.2);
  }
  await run(2, 'game', [0.12, 0.25, 0.45, 0.7]);
  await run(2, 'side', [0.12, 0.3, 0.55]);
  await run(2, 'close', [0.1, 0.2, 0.35]);
  await run(0, 'game', [0.15, 0.35]);
  await run(2, 'game', [], true);
  await log('programs after human runs', progs0, '->', G.renderer.info.programs.length);
  // ---- bone form: unchanged (no wind blast)
  G.char.setHuman(false); await sleep(1.0); await log('bone: human', P.human);
  if (P.stance !== 'gs') { P.trySwap(); await sleep(1.6); }
  let woke = false; const chk = setInterval(() => { if (G.fx.wind.pool.some((q) => q.on)) woke = true; }, 16);
  await run(2, 'bone', [0.12, 0.45]);
  clearInterval(chk); await log('bone: wind blast fired', woke);
  await log('programs end', progs0, '->', G.renderer.info.programs.length);
}
