// grip check: twin swords + Montante in the hands, close-ups under a neutral key (frozen idle)
export default async function (T) {
  const { G, THREE, sleep, cap } = T;
  const P = G.player, C = G.char, ph = G.photo;
  await sleep(1.0);
  const bone = (n) => C.bones[C.meta.joints.indexOf(n)].getWorldPosition(new THREE.Vector3());
  const f = P.facingVec(new THREE.Vector3()); const fy = Math.atan2(f.x, f.z);
  const view = (tgt, dyaw, pitch, dist) => { ph.target.copy(tgt); ph.yaw = fy + dyaw; ph.pitch = pitch; ph.dist = dist; };
  const shots = async (tag) => {
    ph.enter(); await sleep(0.4);
    const kl = new THREE.DirectionalLight(0xfff2e6, 2.6), kt = new THREE.Object3D(), hemi = new THREE.HemisphereLight(0x8090a0, 0x302820, 0.7);
    const c = bone('chest_jntBnd'); kl.position.copy(c).add(new THREE.Vector3(f.x * 3 + f.z * 1.5, 2.0, f.z * 3 - f.x * 1.5)); kt.position.copy(c); kl.target = kt; G.scene.add(kl, kt, hemi);
    view(bone('R_wrist_jntBnd'), 0.3, 0.05, 1.0); await sleep(0.3); await cap(tag + '_R_front');
    view(bone('R_wrist_jntBnd'), -1.2, 0.05, 1.0); await sleep(0.3); await cap(tag + '_R_side');
    view(bone('L_wrist_jntBnd'), -0.3, 0.05, 1.0); await sleep(0.3); await cap(tag + '_L_front');
    view(bone('L_wrist_jntBnd'), 1.2, 0.05, 1.0); await sleep(0.3); await cap(tag + '_L_side');
    view(bone('chest_jntBnd'), 0.2, 0.1, 2.6); await sleep(0.3); await cap(tag + '_full');
    G.scene.remove(kl, kt, hemi); ph.exit(); await sleep(0.5);
  };
  await shots('dual');
  G.input.keys.add('KeyF'); G.input.latch.add('KeyF'); await sleep(0.1); G.input.keys.delete('KeyF'); await sleep(2.2);
  await shots('gs');
}
