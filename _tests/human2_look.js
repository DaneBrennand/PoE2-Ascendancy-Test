// human face in game light + studio key; BeastShell silhouettes with the SSS alpha-0 occluders vs the old black occluders
export default async function (T) {
  const { G, THREE, sleep, cap, log } = T;
  const P = G.player, C = G.char, ph = G.photo, S = G.sssPass;
  await sleep(1.0);
  const f = P.facingVec(new THREE.Vector3()); const fy = Math.atan2(f.x, f.z);
  const bone = (n) => C.bones[C.meta.joints.indexOf(n)].getWorldPosition(new THREE.Vector3());
  ph.enter(); await sleep(0.4);
  const eyes = C.humanEyes.world(); const em = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
  const shot = async (name, tgt, dyaw, pitch, dist) => { ph.target.copy(tgt); ph.yaw = fy + dyaw; ph.pitch = pitch; ph.dist = dist; await sleep(0.45); await cap(name); };
  await shot('h_game_face', em.clone().add(new THREE.Vector3(0, -0.03, 0)), 0.35, 0.05, 0.55);
  await shot('h_game_bust', em.clone().add(new THREE.Vector3(0, -0.15, 0)), 0.35, 0.08, 1.4);
  await shot('h_game_dist', em.clone().add(new THREE.Vector3(0, -0.5, 0)), 0.3, 0.12, 3.2);
  const kl = new THREE.DirectionalLight(0xfff2e6, 3.0), kt = new THREE.Object3D(), hemi = new THREE.HemisphereLight(0x8090a0, 0x302820, 0.6);
  kl.position.copy(em).add(new THREE.Vector3(f.x * 3 + f.z * 1.5, 1.5, f.z * 3 - f.x * 1.5)); kt.position.copy(em); kl.target = kt; G.scene.add(kl, kt, hemi);
  await shot('h_studio_face', em.clone().add(new THREE.Vector3(0, -0.03, 0)), 0.5, 0.0, 0.3);
  await shot('h_studio_front', em.clone().add(new THREE.Vector3(0, -0.03, 0)), 0.15, 0.1, 0.45);
  // BeastShell silhouettes against the lit wall: new occluders, then the old opaque-black ones
  C.setHuman(false); C.skeleton.pose(); P.group.updateMatrixWorld(true); await sleep(0.3);
  const mid = bone('chest_jntBnd');
  const bsSet = async (tag) => {
    await shot(tag + '_helm', bone('head_jntBnd'), 0.6, 0.05, 0.7);
    await shot(tag + '_shoulder', bone('L_shoulder_jntBnd'), 1.2, 0.1, 0.8);
    await shot(tag + '_body', mid, 0.3, 0.05, 2.4);
  };
  await bsSet('bs_new');
  const newBlack = S.blackMat, newCut = S.black.bind(S), oldBlack = new THREE.MeshBasicMaterial({ color: 0x000000 }), oldCut = new Map();
  S.blackMat = oldBlack; S.black = (m) => { if (!(m.alphaTest > 0 && m.map)) return oldBlack; let b = oldCut.get(m); if (!b) { b = new THREE.MeshBasicMaterial({ color: 0, map: m.map, alphaTest: m.alphaTest, side: m.side }); oldCut.set(m, b); } return b; };
  await bsSet('bs_old');
  S.blackMat = newBlack; S.black = newCut;
  C.setHuman(true); G.scene.remove(kl, kt, hemi); ph.exit();
  await log('programs', G.renderer.info.programs.length);
}
