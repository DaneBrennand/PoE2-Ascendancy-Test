// sky_final: the authored night - gameplay view twice 6 s apart (cloud shadows drifting), a high wide view of the
// floor, and two sky views (toward the moon / away). Muted.
export default async function (T) {
  const { G, THREE, sleep, cap, log } = T; const S = G.sky, P = G.player, rig = G.rig;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  G.combat.grace = 99; await sleep(2.5);
  const up = rig.update.bind(rig);
  const set = (fn) => { rig.update = (...a) => { up(...a); fn(G.camera); G.camera.updateMatrixWorld(); }; };
  set((c) => { c.position.copy(P.pos).add(new THREE.Vector3(-14, 22, -10)); c.lookAt(P.pos.clone().add(new THREE.Vector3(0, 0, 6))); });
  await sleep(0.8); await cap('top_a'); await sleep(6); await cap('top_b');
  rig.update = up; await sleep(0.6); await cap('game');
  const md = S.moonDir.clone();
  set((c) => { c.position.copy(P.pos).add(new THREE.Vector3(0, 3.2, 0)).addScaledVector(md.clone().setY(0).normalize(), -4); c.lookAt(c.position.clone().add(new THREE.Vector3(md.x, 0.3, md.z).normalize())); });
  await sleep(0.8); await cap('sky_moon');
  set((c) => { c.position.copy(P.pos).add(new THREE.Vector3(0, 3.2, 0)); c.lookAt(c.position.clone().add(new THREE.Vector3(-md.x, 0.45, -md.z).normalize())); });
  await sleep(0.8); await cap('sky_away');
  rig.update = up;
}
