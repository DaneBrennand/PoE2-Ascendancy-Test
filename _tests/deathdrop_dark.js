export default async function (T) {
  const { G, THREE, sleep, cap, log, frame } = T; const W = G.weapons, DD = G.deathDrop, C = G.combat;
  await sleep(1); G.char.setHuman(false); G.player.stance = 'dual'; W.setStance('dual', false); await sleep(1);
  C.die(new THREE.Vector3(0.8, 0.6, -1.2)); await sleep(3.2);
  const ms = []; for (const b of DD.bodies) b.group.traverse((m) => m.isMesh && ms.push(m));
  await log('meshes', ms.map((m) => [m.name, m.material.name, m.material.side, m.material.metalness, m.material.roughness, m.receiveShadow, m.castShadow, !!m.material.userData.sscs]));
  await log('up', DD.bodies.map((b) => [b.key, ...[[1, 0, 0], [0, 0, 1]].map((a) => +new THREE.Vector3(...a).applyQuaternion(b.q).y.toFixed(2))]));
  await cap('a_as_is');
  for (const m of ms) m.receiveShadow = false; await frame(); await cap('b_noReceive');
  for (const m of ms) m.receiveShadow = true;
  // other face up
  for (const b of DD.bodies) { b.group.rotateY(Math.PI); b.group.updateMatrixWorld(true); b.apply = () => {}; } await frame(); await cap('c_flipped');
}
