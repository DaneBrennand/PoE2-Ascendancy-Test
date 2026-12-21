// split2_measure: World Splitter (form + tier from the run id, e.g. split2_seq_bz2_1). Charges, releases, then steps
// the game frame by frame at a fixed 1/60 s (window.__fixedDt; frozen between steps) from just before the blade meets
// the floor: per frame, blade-vs-ground, impact point, the cut (origin / extension / opened) and the flame wall, plus a
// capture of every frame; top / side views (photo mode) at the contact frame and ~0.6 s later.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T;
  const P = G.player, W = G.world, cx = G.fx.cx, S = cx.scorchField;
  const origDown = P.input.down.bind(P.input); let hold = false;
  P.input.down = (b) => (b === 'heavy' ? hold : origDown(b));
  const f2 = (v) => v.toFixed(2);
  const m = /_(bz|bone)(\d)_/.exec(T.run + '_'); const [form, wantTier] = m ? [m[1], +m[2]] : ['bz', 2];
  const sp = G.MAP.spawn.clone(); let best = null;   // the flattest open 14 m run from the spawn
  for (let i = 0; i < 16; i++) { const yw = i / 16 * Math.PI * 2; let ok = true, v = 0; const g0 = W.groundAt(sp.x, sp.z, sp.y + 1).y;
    for (let d = -2; d <= 14; d += 0.5) { const x = sp.x + Math.sin(yw) * d, z = sp.z + Math.cos(yw) * d; const g = W.groundAt(x, z, g0 + 1.5).y; v += Math.abs(g - g0); if (W.hitSolid(new THREE.Vector3(x, g0 + 1.0, z))) ok = false; }
    if (ok && (!best || v < best.v)) best = { yw, v }; }
  const yaw0 = best ? best.yw : Math.PI;
  if ((form === 'bz') !== !!G.bz.active) { G.bz.toggle(P); await sleep(3); }
  if (P.stance !== 'gs') { P.trySwap(); await sleep(1.5); }
  P.pos.copy(sp); P.yaw = yaw0; await sleep(0.6); P.pos.copy(sp); P.yaw = yaw0; await sleep(0.4);
  hold = true; P.startAction('gs/splitter', { btn: 'heavy' });
  const a = P.action;
  for (let i = 0; i < 400 && !(a.charge && a.charge.tier >= wantTier); i++) await sleep(0.05);
  await sleep(0.2); hold = false;
  while (!(a.charge.released && a.t >= 7.25)) await frame();
  window.__fixedDt = 0; await frame();
  const step = () => new Promise((r) => { window.__fixedDt = 1 / 60; window.__afterRender = () => { window.__fixedDt = 0; window.__afterRender = null; r(); }; });
  await log(form, 'tier', a.charge.tier, 'pos', f2(P.pos.x), f2(P.pos.z), 'yaw', f2(P.yaw));
  let wv = null, impactF = -1;
  const views = async (tag) => {
    G.photo.enter(); const ph = document.getElementById('photo'); if (ph) ph.style.display = 'none';
    const o = wv.p0, fw = wv.fwd;
    G.photo.target.set(o.x + fw.x * 1.5, o.y - 2, o.z + fw.z * 1.5); G.photo.yaw = Math.atan2(fw.x, fw.z) + Math.PI + 0.001; G.photo.pitch = 1.5; G.photo.dist = 7;
    await frame(); await cap(`${form}${a.charge.tier}_top_${tag}`);
    G.photo.pitch = 0.35; G.photo.yaw = Math.atan2(fw.x, fw.z) + Math.PI * 0.5; G.photo.dist = 6; G.photo.target.set(o.x + fw.x * 1.0, o.y - 1.5, o.z + fw.z * 1.0);
    await frame(); await cap(`${form}${a.charge.tier}_side_${tag}`);
    G.photo.exit(); await frame(); await frame();
  };
  for (let f = 0; f < 60 && P.action === a; f++) {
    await step();
    const b = G.weapons.bladeSamples(9, a.splitLen)[0]; const dys = b.pts.map((p) => p.y - W.groundAt(p.x, p.z, p.y + 0.3).y);
    let cross = null; for (let i = 0; i < 8; i++) if (dys[i] > 0 && dys[i + 1] <= 0) { const k = dys[i] / (dys[i] - dys[i + 1]); cross = b.pts[i].clone().lerp(b.pts[i + 1], k); }
    const tip = b.pts[8];
    let line = `f${f} t=${a.t.toFixed(4)} hitstop=${G.fx.hitstop.toFixed(3)} tipDy=${f2(dys[8])} tip=(${f2(tip.x)},${f2(tip.z)})` + (cross ? ` cross=(${f2(cross.x)},${f2(cross.z)})` : '');
    if (a.impactDone && !wv) { wv = a.splitWave; impactF = f; line += ` IMPACT touch=(${f2(wv.p0.x)},${f2(wv.p0.z)}) fwd=(${f2(wv.fwd.x)},${f2(wv.fwd.z)}) facing=(${f2(Math.sin(P.yaw))},${f2(Math.cos(P.yaw))})`; }
    if (wv) { const s = S._live(wv.cut);
      if (s) line += ` cut start=(${f2(s.o.x)},${f2(s.o.z)}) back=${f2(s.K)} opened=${f2(S.opened(wv.cut))} age=${(S.time - s.t0).toFixed(3)}`;
      line += ` crescent=(${f2(wv.slot.m.position.x)},${f2(wv.slot.m.position.z)}) flamePts=${cx.wall.length}`; }
    await log(line);
    if (f < 26) await cap(`${form}${a.charge.tier}_f${String(f).padStart(2, '0')}`);
    if (wv && f === impactF) await views('contact');
    if (wv && f === impactF + 36) { await views('later'); break; }
  }
  window.__fixedDt = undefined;
  await sleep(1);
}
