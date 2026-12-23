// hum_ready: human form with Berserk ready - iris glow (close-up), red slash (frame-stepped swing), +20% damage and
// lifesteal numbers. Muted.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T; const P = G.player, rig = G.rig, C = G.combat, bz = G.bz, W = G.world, I = G.input;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const step = () => new Promise((r) => { window.__fixedDt = 1 / 60; window.__afterRender = () => { window.__fixedDt = 0; window.__afterRender = null; r(); }; });
  const fixedCam = (fn) => { const up = rig.update.bind(rig); rig.update = (...a) => { up(...a); const c = fn(); if (c) { G.camera.position.copy(c[0]); G.camera.lookAt(c[1]); G.camera.updateMatrixWorld(); } }; return () => { rig.update = up; }; };
  C.grace = 99; await sleep(1.5);
  const fwd = () => new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw));
  const at = (dy, back, side) => { const f = fwd(), r = new THREE.Vector3(f.z, 0, -f.x); return P.pos.clone().add(new THREE.Vector3(0, dy, 0)).addScaledVector(f, -back).addScaledVector(r, side); };
  // damage: hit a dummy directly, not ready vs ready
  const d = W.dummies[0]; let got = 0; const L = (dd, dmg) => { if (dd === d) got = dmg; }; W.hitListeners.push(L);
  bz.ready = false; bz.meter = 0.5; await frame(); await frame(); W.hitTarget(d, 100, d.pos.clone(), 'melee', P); const g0 = got;
  bz.meter = 1; bz.ready = true; await frame(); await frame(); C.hp = 500; W.hitTarget(d, 100, d.pos.clone(), 'melee', P); const g1 = got;
  await log('human: dmg 100 not ready ->', g0.toFixed(1), '| ready ->', g1.toFixed(1), '| hp 500 ->', C.hp.toFixed(1), '| uReady', G.THEME ? '' : '', 'readyMul', W.readyMul);
  await sleep(1.0);
  { const un = fixedCam(() => [at(1.68, -0.45, 0.06), at(1.66, 0, 0)]); await sleep(0.8); await cap('eyes_ready'); bz.ready = false; bz.meter = 0.5; await sleep(1.0); await cap('eyes_normal'); un(); }
  bz.meter = 1; bz.ready = true; await sleep(1.0);
  const click = (b) => { I.mouseBtn.add(b); I.mlatch.add(b); setTimeout(() => I.mouseBtn.delete(b), 60); };
  const un = fixedCam(() => [at(2.0, 3.0, 1.2), at(1.2, -0.4, 0)]); window.__fixedDt = 0; await frame(); click(0);
  for (let f = 1; f <= 46; f++) { await step(); if (f === 24 || f === 30 || f === 36 || f === 42) await cap('swing_' + f); }
  un(); delete window.__fixedDt;
  W.hitListeners.splice(W.hitListeners.indexOf(L), 1);
}
