// floor_ab: the moonward view where the floor reads lit inside the walls' shadow: shafts off / env off / both. Muted.
export default async function (T) {
  const { G, THREE, sleep, cap, log } = T; const S = G.sky, P = G.player, rig = G.rig;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  G.combat.grace = 99; await sleep(2.5);
  const up = rig.update.bind(rig);
  const dir = new THREE.Vector3(S.moonDir.x, 0.12, S.moonDir.z).normalize();
  rig.update = (...a) => { up(...a); G.camera.position.copy(P.pos).add(new THREE.Vector3(0, 0.7 + 2.5, 0)).addScaledVector(dir.clone().setY(0).normalize(), -4); G.camera.lookAt(G.camera.position.clone().add(dir)); G.camera.updateMatrixWorld(); };
  const V = G.volLight, sh = V.shaft, envI = G.scene.environmentIntensity;
  await sleep(0.8); await cap('a_all');
  V.shaft = 0; await sleep(0.6); await cap('b_noshaft');
  V.shaft = sh; G.scene.environmentIntensity = 0; await sleep(0.6); await cap('c_noenv');
  V.shaft = 0; await sleep(0.6); await cap('d_neither');
  V.shaft = sh; G.scene.environmentIntensity = envI; V.enabled = false; await sleep(0.6); await cap('e_novol');
  V.enabled = true;
  let sn = null; G.scene.traverse((o) => { if (o.isDirectionalLight && o.castShadow) sn = o; });
  const I0 = sn.intensity; sn.intensity = 0; await sleep(0.6); await cap('f_nomoon'); sn.intensity = I0;
  const sc = sn.shadow.camera; await log('moon light', sn.position.toArray().map((x) => x.toFixed(1)).join(','), 'target', sn.target.position.toArray().map((x) => x.toFixed(1)).join(','), 'cam', sc.left.toFixed(1), sc.right.toFixed(1), sc.top.toFixed(1), sc.far.toFixed(1), 'map', !!sn.shadow.map, sn.shadow.mapSize.x, 'autoUpdate', G.renderer.shadowMap.autoUpdate, 'needsUpdate', sn.shadow.needsUpdate, 'keyDir', S.keyDir.toArray().map((x) => x.toFixed(3)).join(','));
  // view straight down onto the floor near a pillar from above to see the pillar's shadow
  rig.update = (...a) => { up(...a); G.camera.position.copy(P.pos).add(new THREE.Vector3(0, 14, 0)); G.camera.lookAt(P.pos); G.camera.updateMatrixWorld(); };
  await sleep(0.8); await cap('g_top');
  rig.update = up;
}
