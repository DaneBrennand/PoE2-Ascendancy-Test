// final3: human Montante on the back (views), human swooshes (slow-mo), bone World Splitter while Berserk is READY
// (red streams in the ghostflame wall + arms). Muted.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T; const P = G.player, rig = G.rig, I = G.input;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const step = () => new Promise((r) => { window.__fixedDt = 1 / 60; window.__afterRender = () => { window.__fixedDt = 0; window.__afterRender = null; r(); }; });
  const fixedCam = (fn) => { const up = rig.update.bind(rig); rig.update = (...a) => { up(...a); const c = fn(); if (c) { G.camera.position.copy(c[0]); G.camera.lookAt(c[1]); G.camera.updateMatrixWorld(); } }; return () => { rig.update = up; }; };
  await log('back mount', JSON.stringify(G.weapons._backDbg || null));
  const fwd = () => new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw));
  const at = (dy, back, side) => { const f = fwd(), r = new THREE.Vector3(f.z, 0, -f.x); return P.pos.clone().add(new THREE.Vector3(0, dy, 0)).addScaledVector(f, -back).addScaledVector(r, side); };
  for (const [n, b, sd, h] of [['back', 1.8, 0, 1.7], ['back34', 1.4, 1.2, 1.8], ['side', 0.1, 1.9, 1.5], ['sideL', 0.1, -1.9, 1.5]]) {
    const un = fixedCam(() => [at(h, b, sd), at(1.25, 0, 0)]); await sleep(0.6); await cap('h_' + n); un(); }
  // human swooshes: gameplay-ish camera, frame-stepped
  const click = (b) => { I.mouseBtn.add(b); I.mlatch.add(b); setTimeout(() => I.mouseBtn.delete(b), 60); };
  const seq = async (tag, b) => { const un = fixedCam(() => [at(2.0, 3.0, 1.2), at(1.2, -0.4, 0)]); window.__fixedDt = 0; await frame(); click(b); for (let f = 1; f <= 40; f++) { await step(); if (f >= 8 && f % 3 === 0) await cap(`${tag}_${String(f).padStart(2, '0')}`); } window.__fixedDt = undefined; un(); await sleep(0.8); };
  await seq('hum_l1', 0); await seq('hum_l2', 0); await seq('hum_h', 2);
  // bone splitter, Berserk ready
  G.ascend.start(); while (G.ascend.active) await frame(); await sleep(0.8);
  G.bz.meter = 1; G.bz.ready = true; await sleep(1.2);
  if (P.stance !== 'gs') { P.trySwap(); await sleep(1.8); }
  const origDown = P.input.down.bind(P.input); let hold = false; P.input.down = (b) => (b === 'heavy' ? hold : origDown(b));
  P.splitCd = 0; hold = true; P.startAction('gs/splitter', { btn: 'heavy' }); const a = P.action;
  for (let i = 0; i < 300 && !(a && a.charge && a.charge.tier >= 2); i++) await sleep(0.05);
  await sleep(0.1); hold = false;
  for (let i = 0; i < 900 && !(a && a.charge && a.charge.released && a.impactDone); i++) await frame();
  await log('bone splitter (ready)', a && a.charge && a.charge.tier, a && a.impactDone, G.bz.ready, 'berserk', G.bz.active);
  const unS = fixedCam(() => [at(3.2, 4.0, 2.5), at(0.6, -6, 0)]); window.__fixedDt = 0; await frame();
  for (let f = 1; f <= 240; f++) { await step(); if (f % 40 === 0) await cap('bsplit_t' + (f / 60).toFixed(2)); }
  window.__fixedDt = undefined; unS();
  await log('split live pts', G.fx.cx.splitFx.pts.length, 'arms', G.fx.cx.splitFx.arms.pool.filter((q) => q.live).length);
}
