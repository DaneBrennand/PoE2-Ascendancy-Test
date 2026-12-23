// vol_moon: moonlight god rays + the sky behind moving geometry (ghosting). Gameplay view, a low view toward the moon
// between the columns, a wider elevated view toward the moon, and a sideways camera sweep past columns against the sky
// (captured mid-sweep). Muted.
export default async function (T) {
  const { G, THREE, sleep, cap } = T; const S = G.sky, P = G.player, rig = G.rig;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  G.combat.grace = 99; await sleep(2.5);
  const up = rig.update.bind(rig);
  const set = (fn) => { rig.update = (...a) => { up(...a); fn(G.camera); G.camera.updateMatrixWorld(); }; };
  await cap('game');
  const md = S.moonDir.clone(), h = md.clone().setY(0).normalize();
  set((c) => { c.position.copy(P.pos).add(new THREE.Vector3(0, 1.7, 0)).addScaledVector(h, -6); c.lookAt(c.position.clone().add(new THREE.Vector3(h.x, 0.25, h.z).normalize())); });
  await sleep(1.0); await cap('low_moon');
  set((c) => { c.position.copy(P.pos).add(new THREE.Vector3(0, 9, 0)).addScaledVector(h, -18); c.lookAt(P.pos.clone().addScaledVector(h, 6)); });
  await sleep(1.0); await cap('high_moon');
  let t0 = performance.now();
  set((c) => { const t = (performance.now() - t0) / 1000; const side = new THREE.Vector3(-h.z, 0, h.x);
    c.position.copy(P.pos).add(new THREE.Vector3(0, 2.2, 0)).addScaledVector(side, -6 + t * 6); c.lookAt(c.position.clone().add(new THREE.Vector3(-h.x, 0.35, -h.z))); });
  await sleep(1.0); await cap('sweep_a'); await sleep(0.4); await cap('sweep_b');
  rig.update = up;
}
