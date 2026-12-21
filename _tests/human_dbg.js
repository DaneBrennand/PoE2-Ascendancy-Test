// human face debug: hairline / brows / eyes - isolate layers under a neutral studio key
export default async function (T) {
  const { G, THREE, sleep, cap, log } = T;
  const P = G.player, C = G.char, ph = G.photo, M = C.humanMeshes;
  await sleep(1.0);
  const f = P.facingVec(new THREE.Vector3()); const fy = Math.atan2(f.x, f.z);
  ph.enter(); await sleep(0.4);
  const eyes = C.humanEyes.world(); const em = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
  const kl = new THREE.DirectionalLight(0xfff2e6, 3.0), kt = new THREE.Object3D(), hemi = new THREE.HemisphereLight(0x8090a0, 0x302820, 0.6);
  kl.position.copy(em).add(new THREE.Vector3(f.x * 3 + f.z * 1.5, 1.5, f.z * 3 - f.x * 1.5)); kt.position.copy(em); kl.target = kt; G.scene.add(kl, kt, hemi);
  const shot = async (name, dyaw, pitch, dist, dy = 0.02) => { ph.target.copy(em).add(new THREE.Vector3(0, dy, 0)); ph.yaw = fy + dyaw; ph.pitch = pitch; ph.dist = dist; await sleep(0.4); await cap(name); };
  await shot('a_all', 0.15, 0.1, 0.42);
  M.HumanScalp.visible = false; await shot('b_noscalp', 0.15, 0.1, 0.42); M.HumanScalp.visible = true;
  M.HumanHair.visible = false; await shot('c_nohair', 0.15, 0.1, 0.42); M.HumanHair.visible = true;
  M.HumanBrows.visible = false; await shot('d_nobrows', 0.15, 0.1, 0.42); M.HumanBrows.visible = true;
  await shot('e_eyes', 0.1, 0.02, 0.22, -0.005);
  await shot('f_eyes_side', 0.7, 0.02, 0.25, -0.005);
  await shot('g_eyes_left', -0.5, -0.05, 0.25, -0.005);
  await shot('h_far', 0.4, 0.1, 4.5, -0.6);
  await shot('i_far_back', Math.PI - 0.4, 0.1, 5.5, -0.6);
  G.scene.remove(kl, kt, hemi); ph.exit();
}
