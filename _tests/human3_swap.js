// human weapon swap: frame strips through both directions (stepped manually under photo mode = exact frames, free
// camera), stowed close-ups (hips / back), then gameplay-camera idle / run / attack frames for the grip check
export default async function (T) {
  const { G, THREE, sleep, cap, log, key } = T;
  const P = G.player, C = G.char, ph = G.photo, W = G.weapons;
  await sleep(1.0);
  const bone = (n) => C.bones[C.meta.joints.indexOf(n)].getWorldPosition(new THREE.Vector3());
  const step = (n, dt = 1 / 30) => { for (let i = 0; i < n; i++) { P.update(dt, G.camera); G.skirt.update(dt); W.update(dt); } P.group.updateMatrixWorld(true); };
  const f = P.facingVec(new THREE.Vector3()); const fy = Math.atan2(f.x, f.z);
  const view = (tgt, dyaw, pitch, dist) => { ph.target.copy(tgt); ph.yaw = fy + dyaw; ph.pitch = pitch; ph.dist = dist; };
  const progs0 = G.renderer.info.programs.length;
  ph.enter(); await sleep(0.4);
  const kl = new THREE.DirectionalLight(0xfff2e6, 2.6), kt = new THREE.Object3D(), hemi = new THREE.HemisphereLight(0x8090a0, 0x302820, 0.7);
  const em = bone('chest_jntBnd'); kl.position.copy(em).add(new THREE.Vector3(f.x * 3 + f.z * 1.5, 2.0, f.z * 3 - f.x * 1.5)); kt.position.copy(em); kl.target = kt; G.scene.add(kl, kt, hemi);
  const chest = () => bone('spine_2_jntBnd');
  // stowed close-ups in the dual stance: Montante on the back
  view(chest(), Math.PI * 0.8, 0.15, 1.6); await sleep(0.3); await cap('00_dual_back');
  view(bone('hip_jntBnd'), 0.6, 0.1, 1.4); await sleep(0.3); await cap('01_dual_front');
  const strip = async (tag) => {
    P.trySwap(); await log(tag, 'start stance', P.stance, 'weap stance', W.stance);
    for (let fr = 0; fr <= 38; fr++) {
      step(1);
      if (fr % 3 === 0) { view(chest(), 1.1, 0.12, 2.2); await sleep(0.12); await cap(tag + '_side_' + String(fr).padStart(2, '0'));
        view(chest(), Math.PI * 0.85, 0.2, 2.4); await sleep(0.12); await cap(tag + '_back_' + String(fr).padStart(2, '0')); }
      if (fr % 6 === 0) await log(tag, fr, JSON.stringify(Object.fromEntries(Object.entries(W.hstow).map(([k, v]) => [k, +v.s.toFixed(2)]))), 'act', P.action && P.action.key);
    }
    step(12);
  };
  await strip('A_dual2gs');
  view(bone('hip_jntBnd'), 0.6, 0.1, 1.4); await sleep(0.3); await cap('10_gs_hips');
  view(bone('hip_jntBnd'), -0.6, 0.1, 1.4); await sleep(0.3); await cap('11_gs_hips_r');
  await strip('B_gs2dual');
  view(chest(), Math.PI * 0.8, 0.15, 1.6); await sleep(0.3); await cap('20_dual_back_after');
  // grip close-ups (dual idle)
  view(bone('R_wrist_jntBnd'), -0.4, 0.2, 1.1); await sleep(0.3); await cap('30_grip_R');
  view(bone('L_wrist_jntBnd'), 0.6, 0.2, 1.1); await sleep(0.3); await cap('31_grip_L');
  view(bone('R_wrist_jntBnd'), 0.3, 0.05, 0.9); await sleep(0.3); await cap('32_grip_R_front');
  view(bone('L_wrist_jntBnd'), -0.3, 0.05, 0.9); await sleep(0.3); await cap('33_grip_L_front');
  G.scene.remove(kl, kt, hemi);
  ph.exit(); await sleep(0.8);
  // gameplay camera: idle, run, attack (dual), then swap in real time
  await cap('40_game_idle');
  key('KeyW'); key('ShiftLeft'); await sleep(1.3); await cap('41_game_run'); key('ShiftLeft', false); key('KeyW', false); await sleep(1.0);
  const click = (b) => { G.input.mouseBtn.add(b); G.input.mlatch.add(b); setTimeout(() => G.input.mouseBtn.delete(b), 120); };
  click(0); await sleep(0.3); await cap('42_game_atk'); await sleep(1.2);
  key('KeyF'); await sleep(0.1); key('KeyF', false);
  for (let i = 0; i < 6; i++) { await sleep(0.2); await cap('43_game_swap_' + i); }
  await sleep(1.0); await cap('44_game_gs');
  await log('programs', progs0, '->', G.renderer.info.programs.length, 'stance', P.stance);
}
