// hair: close-ups (game light + neutral key; front / sides / back / backlit), motion strip (run, sharp turn, stop, jump,
// attack, roll) frozen at instants, sim stats, programs, perf
export default async function (T) {
  const { G, THREE, sleep, cap, log, key } = T;
  const P = G.player, C = G.char, ph = G.photo, H = C.hair;
  const p0 = G.renderer.info.programs.length;
  await log('hair sim', !!H, H && H.ok, H && H.skeleton.bones.length, 'programs', p0, 'human', P.human);
  if (H) { const t0 = performance.now(); for (let i = 0; i < 300; i++) H.update(1 / 60); await log('sim cost ms/frame (60 fps)', ((performance.now() - t0) / 300).toFixed(4)); H.reset(); }
  await sleep(1.0);
  const bone = (n) => C.bones[C.meta.joints.indexOf(n)].getWorldPosition(new THREE.Vector3());
  const fy = () => { const f = P.facingVec(new THREE.Vector3()); return Math.atan2(f.x, f.z); };
  const head = () => C.humanEyes.world()[0].clone().add(C.humanEyes.world()[1]).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.0, 0));
  const shot = async (name, dyaw, pitch, dist, absYaw) => { ph.target.copy(head()).add(new THREE.Vector3(0, -0.04, 0)); ph.yaw = absYaw ?? (fy() + dyaw); ph.pitch = pitch; ph.dist = dist; await sleep(0.45); await cap(name); };
  ph.enter(); await sleep(0.5);
  const sunDir = new THREE.Vector3(); G.scene.traverse((o) => { if (o.isDirectionalLight && o.castShadow) sunDir.subVectors(o.position, o.target.position).normalize(); });
  const back = Math.atan2(-sunDir.x, -sunDir.z);   // camera on the far side from the moon: looking into the light
  await shot('g01_front', 0.25, 0.05, 0.7); await shot('g02_side', 1.5, 0.05, 0.7); await shot('g03_back', Math.PI - 0.4, 0.15, 0.75);
  await shot('g04_sideR', -1.5, 0.05, 0.7); await shot('g05_backlit', 0, 0.05, 0.75, back);
  await log('programs after game-light shots', G.renderer.info.programs.length);
  const kl = new THREE.DirectionalLight(0xfff2e6, 3.0), kt = new THREE.Object3D(), hemi = new THREE.HemisphereLight(0x8090a0, 0x302820, 0.6);
  const f = P.facingVec(new THREE.Vector3()), hp = head();
  kl.position.copy(hp).add(new THREE.Vector3(f.x * 3 + f.z * 1.5, 2.0, f.z * 3 - f.x * 1.5)); kt.position.copy(hp); kl.target = kt; G.scene.add(kl, kt, hemi);
  await shot('s01_front', 0.25, 0.05, 0.7); await shot('s02_side', 1.5, 0.05, 0.7); await shot('s03_back', Math.PI - 0.4, 0.15, 0.75); await shot('s04_q34', 0.8, 0.25, 0.6);
  kl.position.copy(hp).add(new THREE.Vector3(-f.x * 3 + f.z * 0.8, 1.2, -f.z * 3 - f.x * 0.8));   // key behind the head: backlit / TT
  await shot('s05_backlit', 0.3, 0.05, 0.75); await shot('s06_backlit_side', 1.3, 0.05, 0.75);
  G.scene.remove(kl, kt, hemi);
  await shot('g06_gamecam_like', 0.0, 0.35, 2.8);
  ph.exit(); await sleep(0.8);
  const pm = G.renderer.info.programs.length; await log('programs before motion strip (after key-light variants)', pm);
  // ---- motion strip: freeze (photo mode) at instants, side + back views, sim stats each time
  const snap = async (tag) => { ph.enter(); await sleep(0.2); await shot('m_' + tag + '_side', 1.45, 0.08, 0.6); await shot('m_' + tag + '_back', Math.PI - 0.5, 0.12, 0.62);
    await log(tag, 'maxDev', H ? H.stats.maxDev.toFixed(3) : '-', 'action', P.action ? P.action.key : '-'); ph.exit(); await sleep(0.05); };
  await snap('00_idle');
  key('KeyW'); key('ShiftLeft'); await sleep(1.4); await snap('01_run');
  key('KeyW', false); key('KeyS'); await sleep(0.18); await snap('02_turn_a'); await sleep(0.2); await snap('03_turn_b');
  key('KeyS', false); key('ShiftLeft', false); await sleep(0.12); await snap('04_stop_a'); await sleep(0.25); await snap('05_stop_b'); await sleep(0.6); await snap('06_settled');
  if (typeof P.jump === 'function') { P.jump(); await sleep(0.22); await snap('07_jump_a'); await sleep(0.25); await snap('08_jump_b'); await sleep(0.6); await snap('09_land'); }
  const click = (b) => { G.input.mouseBtn.add(b); G.input.mlatch.add(b); setTimeout(() => G.input.mouseBtn.delete(b), 120); };
  click(0); await sleep(0.25); await snap('10_atk_a'); await sleep(0.25); await snap('11_atk_b'); await sleep(1.0);
  key('KeyW'); await sleep(0.4); key('Space'); await sleep(0.1); key('Space', false); await sleep(0.25); await snap('12_roll'); key('KeyW', false); await sleep(1.2); await snap('13_after');
  await cap('20_gameplay');
  await log('perf', await T.perf(2));
  await log('programs start/end', p0, G.renderer.info.programs.length, 'during motion strip +', G.renderer.info.programs.length - pm);
}
