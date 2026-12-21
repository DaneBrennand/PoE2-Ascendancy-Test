// face seam / nostril line isolation: default, no transmission, no SSS, no GTAO, lighting-only, normals
export default async function (T) {
  const { G, THREE, sleep, cap, log } = T;
  const { SSS } = await import('../src/character.js');
  const P = G.player, C = G.char, ph = G.photo;
  await sleep(1.0);
  const f = P.facingVec(new THREE.Vector3()); const fy = Math.atan2(f.x, f.z);
  ph.enter(); await sleep(0.4);
  const eyes = C.humanEyes.world(); const em = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
  const kl = new THREE.DirectionalLight(0xfff2e6, 3.0), kt = new THREE.Object3D(), hemi = new THREE.HemisphereLight(0x8090a0, 0x302820, 0.6);
  kl.position.copy(em).add(new THREE.Vector3(f.x * 3 + f.z * 1.5, 1.5, f.z * 3 - f.x * 1.5)); kt.position.copy(em); kl.target = kt; G.scene.add(kl, kt, hemi);
  const shot = async (name) => { ph.target.copy(em).add(new THREE.Vector3(0, -0.03, 0)); ph.yaw = fy + 0.5; ph.pitch = 0.0; ph.dist = 0.3; await sleep(0.4); await cap(name); };
  await shot('a_default');
  const tr = SSS.uTransmit.value; SSS.uTransmit.value = 0; await shot('b_notrans'); SSS.uTransmit.value = tr;
  const st = G.sssPass.strength; G.sssPass.strength = 0; await shot('c_nosss'); G.sssPass.strength = st;
  const pass = G.composer.passes.find((p) => p.constructor && p.constructor.name === 'GTAOPass'); if (pass) { pass.enabled = false; await shot('d_noao'); pass.enabled = true; }
  G.debugView.set('lighting'); await shot('e_lighting'); G.debugView.set('normals'); await shot('f_normals'); G.debugView.set('off');
  G.scene.remove(kl, kt, hemi); ph.exit();
}
