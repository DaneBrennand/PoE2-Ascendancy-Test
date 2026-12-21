// hair physics: motion strip frozen at instants (photo mode), close side / back views of the head, sim stats
export default async function (T) {
  const { G, THREE, sleep, cap, log, key } = T;
  const P = G.player, C = G.char, ph = G.photo, H = C.hair;
  const p0 = G.renderer.info.programs.length;
  await log('hair sim', !!H, H && H.ok, 'programs', p0);
  if (H) { const t0 = performance.now(); for (let i = 0; i < 300; i++) H.update(1 / 60); await log('sim cost ms/frame', ((performance.now() - t0) / 300).toFixed(4)); H.reset(); }
  await sleep(1.0);
  const fy = () => { const f = P.facingVec(new THREE.Vector3()); return Math.atan2(f.x, f.z); };
  const head = () => { const e = C.humanEyes.world(); return e[0].clone().add(e[1]).multiplyScalar(0.5); };
  const shot = async (name, dyaw, pitch, dist) => { ph.target.copy(head()).add(new THREE.Vector3(0, -0.06, 0)); ph.yaw = fy() + dyaw; ph.pitch = pitch; ph.dist = dist; await sleep(0.3); await cap(name); };
  const dev = () => H ? H.P.filter((p) => !p.pin).map((p) => (p.x.distanceTo(p.t) * 100).toFixed(1)).join(' ') : '-';
  const snap = async (tag, views = 2) => { ph.enter(); await sleep(0.15); await shot(tag + '_s', 1.5, 0.05, 0.55); if (views > 1) await shot(tag + '_b', Math.PI - 0.35, 0.1, 0.6);
    await log(tag, 'act', P.action ? P.action.key : '-', 'dev cm', dev()); ph.exit(); await sleep(0.03); };
  await snap('00_idle');
  key('KeyW'); key('ShiftLeft'); await sleep(1.4); await snap('01_run');
  key('KeyW', false); key('KeyS'); await sleep(0.15); await snap('02_turn_a'); await sleep(0.2); await snap('03_turn_b'); await sleep(0.3); await snap('04_turn_c');
  key('KeyS', false); key('ShiftLeft', false); await sleep(0.1); await snap('05_stop_a'); await sleep(0.2); await snap('06_stop_b'); await sleep(0.35); await snap('07_stop_c'); await sleep(1.0); await snap('08_settled');
  if (typeof P.jump === 'function') { P.jump(); await sleep(0.2); await snap('09_jump_a'); await sleep(0.25); await snap('10_jump_b'); await sleep(0.3); await snap('11_jump_c'); await sleep(0.8); }
  const click = (b) => { G.input.mouseBtn.add(b); G.input.mlatch.add(b); setTimeout(() => G.input.mouseBtn.delete(b), 120); };
  click(0); await sleep(0.2); await snap('12_atk_a'); await sleep(0.2); await snap('13_atk_b'); await sleep(0.25); await snap('14_atk_c'); await sleep(1.0);
  key('KeyW'); await sleep(0.4); key('Space'); await sleep(0.1); key('Space', false); await sleep(0.3); await snap('15_roll'); key('KeyW', false); await sleep(1.2);
  // warp-like teleport: the sim must snap, not stream across the map
  P.pos.x += 12; P.group.position.x += 12; await sleep(0.4); await snap('16_teleported', 1);
  await log('perf', await T.perf(2));
  await log('programs start/end', p0, G.renderer.info.programs.length);
}
