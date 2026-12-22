// headscab: (1) human form - the Montante + scabbard on the back (back / 3/4 / side views, standing + walking);
// (2) bone + Berserk form - the eye glows vs the skull / visor sockets in close-up while the head moves (swings, a roll),
// stepped at fixed 1/60. Muted.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T; const P = G.player, rig = G.rig, I = G.input;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const step = () => new Promise((r) => { window.__fixedDt = 1 / 60; window.__afterRender = () => { window.__fixedDt = 0; window.__afterRender = null; r(); }; });
  const fixedCam = (fn) => { const up = rig.update.bind(rig); rig.update = (...a) => { up(...a); const c = fn(); if (c) { G.camera.position.copy(c[0]); G.camera.lookAt(c[1]); G.camera.updateMatrixWorld(); } }; return () => { rig.update = up; }; };
  await log('back mount', JSON.stringify(G.weapons._backDbg || null));
  const fwd = () => new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw));
  const at = (dy, back, side) => { const f = fwd(), r = new THREE.Vector3(f.z, 0, -f.x); return P.pos.clone().add(new THREE.Vector3(0, dy, 0)).addScaledVector(f, -back).addScaledVector(r, side); };
  // (1) human back
  for (const [n, b, sd, h] of [['back', 1.8, 0, 1.7], ['back34', 1.4, 1.2, 1.8], ['side', 0.1, 1.9, 1.5], ['backhigh', 1.6, 0.3, 2.6]]) {
    const un = fixedCam(() => [at(h, b, sd), at(1.35, 0, 0)]); await sleep(0.6); await cap('h_' + n); un(); }
  { const un = fixedCam(() => [at(1.9, 2.4, 0.6), at(1.2, 0, 0)]); key('KeyW'); await sleep(1.0); await cap('h_walk1'); await sleep(0.37); await cap('h_walk2'); key('KeyW', false); un(); }
  // (2) bone eyes
  G.ascend.start(); while (G.ascend.active) await frame(); await sleep(1.0);
  const head = G.spirit ? G.spirit.head : null;
  const faceCam = () => { const h = new THREE.Vector3(); (G.spirit.head).getWorldPosition(h); const f = fwd(), r = new THREE.Vector3(f.z, 0, -f.x); return [h.clone().addScaledVector(f, 0.75).addScaledVector(r, 0.3).add(new THREE.Vector3(0, 0.05, 0)), h]; };
  const seq = async (tag, act) => { const un = fixedCam(faceCam); window.__fixedDt = 0; await frame(); await act(); for (let f = 1; f <= 48; f++) { await step(); if (f % 6 === 0) await cap(`${tag}_${String(f).padStart(2, '0')}`); } window.__fixedDt = undefined; un(); await sleep(0.8); };
  const click = (b) => { I.mouseBtn.add(b); I.mlatch.add(b); setTimeout(() => I.mouseBtn.delete(b), 60); };
  if (G.spirit) { await seq('bone_swing', async () => click(0)); await seq('bone_heavy', async () => click(2)); }
  else await log('no G.spirit');
  // Berserk
  G.bz.meter = 1; G.bz.ready = true; await sleep(0.5); key('KeyV'); await sleep(0.12); key('KeyV', false);
  for (let i = 0; i < 80 && !G.bz.active; i++) await sleep(0.1);
  await sleep(3.0); G.bz.timer = G.bz.DURATION; await log('berserk', G.bz.active);
  if (G.spirit) { await seq('bz_swing', async () => click(0)); }
}
