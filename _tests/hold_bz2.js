// hold_bz2: the combined human -> Berserk transition (hold with Berserk ready): state log + frames every 0.25 s. Muted.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T; const P = G.player, bz = G.bz, I = G.input, C = G.combat, rig = G.rig;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  C.grace = 99; await sleep(1.5);
  const fixedCam = (fn) => { const up = rig.update.bind(rig); rig.update = (...a) => { up(...a); const c = fn(); if (c) { G.camera.position.copy(c[0]); G.camera.lookAt(c[1]); G.camera.updateMatrixWorld(); } }; return () => { rig.update = up; }; };
  const fwd = () => new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw));
  const at = (dy, back, side) => { const f = fwd(), r = new THREE.Vector3(f.z, 0, -f.x); return P.pos.clone().add(new THREE.Vector3(0, dy, 0)).addScaledVector(f, -back).addScaledVector(r, side); };
  let hold = false; const up = I.update.bind(I); I.update = (dt) => { up(dt); if (hold) I.state.berserk = true; };
  bz.meter = 1; bz.ready = true; await sleep(0.5);
  const p0 = at(1.5, -3.2, 1.0), l0 = at(1.1, 0, 0); const un = fixedCam(() => [p0, l0]);
  hold = true; await sleep(0.65); hold = false;
  for (let i = 0; i < 26; i++) { await sleep(0.25); const tag = 'f' + String(i).padStart(2, '0'); await cap(tag);
    await log(tag, 'human', P.human, 'active', bz.active, 'action', P.action && P.action.key, 'asc', G.ascend.active, 'red', G.THEME ? G.THEME.uThemeRed.value.toFixed(2) : (bz.chainRed || 0).toFixed(2)); }
  un();
}
