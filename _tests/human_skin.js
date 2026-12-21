// human skin: face / arm close-ups in the game light and under a temporary neutral studio key, SSS + transmission A/B
export default async function (T) {
  const { G, THREE, sleep, cap, log } = T;
  const { SSS } = await import('../src/character.js');
  const P = G.player, C = G.char, ph = G.photo;
  await sleep(1.0);
  const f = P.facingVec(new THREE.Vector3()); const fy = Math.atan2(f.x, f.z);
  const bone = (n) => C.bones[C.meta.joints.indexOf(n)].getWorldPosition(new THREE.Vector3());
  ph.enter(); await sleep(0.4);
  const eyes = C.humanEyes.world(); const em = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
  const shot = async (name, tgt, dyaw, pitch, dist) => { ph.target.copy(tgt); ph.yaw = fy + dyaw; ph.pitch = pitch; ph.dist = dist; await sleep(0.4); await cap(name); };
  const set = async (tag) => {
    await shot(tag + '_face', em.clone().add(new THREE.Vector3(0, -0.03, 0)), 0.3, 0.05, 0.6);
    await shot(tag + '_side', em.clone().add(new THREE.Vector3(0, -0.02, 0)), 1.5, 0.0, 0.65);
    await shot(tag + '_body', bone('chest_jntBnd'), 0.5, 0.05, 1.6);
  };
  await set('a_game');
  const key = new THREE.DirectionalLight(0xfff2e6, 3.0); const tgt = new THREE.Object3D(); G.scene.add(key, tgt);
  key.position.copy(em).add(new THREE.Vector3(f.x * 2 + f.z * 1.2, 1.0, f.z * 2 - f.x * 1.2)); tgt.position.copy(em); key.target = tgt;
  const hemi = new THREE.HemisphereLight(0x8090a0, 0x302820, 0.6); G.scene.add(hemi);
  await set('b_studio');
  const tr = SSS.uTransmit.value; SSS.uTransmit.value = 0; await set('c_studio_notrans'); SSS.uTransmit.value = tr;
  const st = G.sssPass.strength; G.sssPass.strength = 0; await set('d_studio_nosss'); G.sssPass.strength = st;
  // backlight (ears / fingers transmission)
  key.position.copy(em).add(new THREE.Vector3(-f.x * 2, 0.4, -f.z * 2)); key.intensity = 4; hemi.intensity = 0.25;
  await set('e_backlit');
  G.scene.remove(key, tgt, hemi); ph.exit();
  await log('programs', G.renderer.info.programs.length);
}
