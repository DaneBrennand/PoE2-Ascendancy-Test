// human base form: spawn, photo-mode close-ups (face / skin SSS / hair / weapons), A-pose, BeastShell toggle, walk / run / attacks
export default async function (T) {
  const { G, THREE, sleep, cap, log, key } = T;
  const P = G.player, C = G.char, ph = G.photo, W = G.weapons;
  await log('human', P.human, C.isHuman, 'mats', C.humanMats.map((m) => m.name), 'progs', G.renderer.info.programs.length);
  await sleep(1.5); await cap('00_spawn');
  const f = P.facingVec(new THREE.Vector3()); const fy = Math.atan2(f.x, f.z);
  const shot = async (name, tgt, dyaw, pitch, dist) => { ph.target.copy(tgt); ph.yaw = fy + dyaw; ph.pitch = pitch; ph.dist = dist; await sleep(0.5); await cap(name); };
  const bone = (n) => C.bones[C.meta.joints.indexOf(n)].getWorldPosition(new THREE.Vector3());
  ph.enter(); await sleep(0.5);
  const eyes = C.humanEyes.world(); const em = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
  await log('eyes', eyes.map((v) => v.toArray().map((x) => +x.toFixed(3))), 'r', C.humanEyes.radius.toFixed(3));
  const mid = bone('hip_jntBnd').add(bone('neck_jntBnd')).multiplyScalar(0.5).setY(bone('hip_jntBnd').y - 0.05);
  await shot('01_front', mid, 0, 0.05, 3.3);
  await shot('02_back', mid, Math.PI, 0.05, 3.3);
  await shot('03_q34', mid, 0.7, 0.15, 2.6);
  await shot('04_face', em.clone().add(new THREE.Vector3(0, -0.03, 0)), 0.25, 0.05, 0.62);
  await shot('05_face_side', em.clone().add(new THREE.Vector3(0, -0.02, 0)), 1.45, 0.05, 0.7);
  await shot('06_hair_back', em.clone().add(new THREE.Vector3(0, 0.02, 0)), Math.PI - 0.5, 0.2, 0.8);
  await shot('07_hands', bone('R_wrist_jntBnd'), -0.6, 0.2, 1.2);
  await shot('08_feet', bone('L_ankle_jntBnd').add(bone('R_ankle_jntBnd')).multiplyScalar(0.5), 0.4, 0.25, 1.0);
  // the same views under a temporary neutral studio key (evaluation only; the game's light is the moody hub key)
  const key = new THREE.DirectionalLight(0xfff2e6, 3.0); const kt = new THREE.Object3D(); const hemi = new THREE.HemisphereLight(0x8090a0, 0x302820, 0.6);
  key.position.copy(mid).add(new THREE.Vector3(f.x * 3 + f.z * 1.5, 2.0, f.z * 3 - f.x * 1.5)); kt.position.copy(mid); key.target = kt; G.scene.add(key, kt, hemi);
  await shot('s01_front', mid, 0, 0.05, 3.3); await shot('s02_back', mid, Math.PI, 0.05, 3.3); await shot('s03_q34', mid, 0.7, 0.15, 2.6);
  await shot('s04_face', em.clone().add(new THREE.Vector3(0, -0.03, 0)), 0.3, 0.05, 0.6); await shot('s05_side', em.clone().add(new THREE.Vector3(0, -0.02, 0)), 1.5, 0.0, 0.65);
  await shot('s06_hair', em.clone().add(new THREE.Vector3(0, 0.02, 0)), Math.PI - 0.5, 0.2, 0.8); await shot('s07_hands', bone('R_wrist_jntBnd'), -0.6, 0.2, 1.2);
  await shot('s08_feet', bone('L_ankle_jntBnd').add(bone('R_ankle_jntBnd')).multiplyScalar(0.5), 0.4, 0.25, 1.0);
  C.skeleton.pose(); P.group.updateMatrixWorld(true); await sleep(0.3);
  await shot('s10_apose_front', mid, 0, 0.0, 3.4); await shot('s11_apose_side', mid, Math.PI / 2, 0.0, 3.4);
  G.scene.remove(key, kt, hemi);
  // A-pose (bind)
  C.skeleton.pose(); P.group.updateMatrixWorld(true); await sleep(0.3);
  await shot('10_apose_front', mid, 0, 0.0, 3.4);
  await shot('11_apose_side', mid, Math.PI / 2, 0.0, 3.4);
  C.setHuman(false); await sleep(0.3);
  await shot('12_apose_bs', mid, 0, 0.0, 3.4);
  C.setHuman(true); await sleep(0.3);
  ph.exit(); await sleep(1.0);
  // toggling back and forth (no new programs)
  const p0 = G.renderer.info.programs.length;
  for (let i = 0; i < 4; i++) { C.setHuman(i % 2 === 1); await sleep(0.25); }
  await log('programs before/after toggles', p0, G.renderer.info.programs.length, 'human now', C.isHuman);
  await cap('13_after_toggle');
  key('KeyW'); await sleep(1.6); await cap('20_walk'); key('ShiftLeft'); await sleep(1.4); await cap('21_run'); key('ShiftLeft', false); key('KeyW', false); await sleep(1.2);
  const click = (b) => { G.input.mouseBtn.add(b); G.input.mlatch.add(b); setTimeout(() => G.input.mouseBtn.delete(b), 120); };
  click(0); await sleep(0.32); await cap('22_dual_atk1'); await sleep(0.4); click(0); await sleep(0.32); await cap('23_dual_atk2'); await sleep(1.5);
  key('KeyF'); await sleep(0.1); key('KeyF', false); await sleep(2.0); await log('stance', W.stance); await cap('24_gs_idle');
  click(0); await sleep(0.4); await cap('25_gs_atk1'); await sleep(1.6);
  // World Splitter (skill + heavy, hold to charge): the Worldcutter grows out of the Montante
  key('KeyE'); G.input.mouseBtn.add(2); G.input.mlatch.add(2);
  for (let i = 0; i < 6; i++) { await sleep(0.7); await log('tier', W.tier, 'GS1', W.hitems.GS1[0].visible, 'GS2', W.hitems.GS2[0].visible); if (i === 2 || i === 5) await cap('26_splitter_charge_' + i); }
  ph.enter(); await sleep(0.4); await shot('27_wc_close', bone('R_wrist_jntBnd').add(new THREE.Vector3(0, 0.8, 0)), 0.9, 0.1, 3.6); ph.exit();
  G.input.mouseBtn.delete(2); key('KeyE', false); await sleep(0.9); await cap('28_splitter_release'); await sleep(2.5);
  await log('perf', await T.perf(2));
  await log('programs end', G.renderer.info.programs.length);
}
