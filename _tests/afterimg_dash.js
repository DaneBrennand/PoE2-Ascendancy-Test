// Berserk afterimages: dash left/right across the view; gameplay-camera frames, then the same moment frozen (photo mode) close up
export default async function (T) {
  const { G, sleep, frame, cap, perf, log, key } = T; const P = G.player;
  G.char.setHuman(false); P.human = false; await sleep(2);
  G.bz.meter = 1; G.bz.ready = true; key('KeyV'); await sleep(0.12); key('KeyV', false); await sleep(6);
  await log('berserk', G.bz.active, 'programs', G.renderer.info.programs.length);
  const dash = async (dir) => { G.bz.meter = 1; key(dir); await sleep(0.05); key('Space'); await sleep(0.09); key('Space', false); };
  const ghostsOn = () => G.scene.children.filter((c) => c.visible && c.isGroup && c.children[0]?.isSkinnedMesh && c.children[0].material.colorWrite === false).length;
  const waitG = async (n) => { const t = performance.now(); while (ghostsOn() < n && performance.now() - t < 1500) await frame(); };
  for (const [i, dir] of ['KeyA', 'KeyD'].entries()) {
    await dash(dir); await waitG(3); await cap(`${i}_game_a`); await waitG(6); await sleep(0.04); await cap(`${i}_game_b`);
    key(dir, false); await sleep(1.6);
  }
  for (const [i, dir] of ['KeyA', 'KeyD', 'KeyA'].entries()) {
    await sleep(i ? 0 : 1.5); const p0 = P.pos.clone(); await dash(dir); await waitG(i === 2 ? 4 : 7); G.photo.enter(); key(dir, false); await frame();
    const d = P.pos.clone().sub(p0).setY(0); if (d.length() < 0.05) d.set(1, 0, 0); d.normalize();
    const c = G.camera.position.clone().sub(P.pos); let side = new T.THREE.Vector3(d.z, 0, -d.x); if (side.dot(c) < 0) side.negate();
    const ph = G.photo; ph.target.copy(P.pos).addScaledVector(d, -0.9); ph.target.y = P.pos.y + 1.0;
    ph.yaw = Math.atan2(side.x, side.z) + [0, 0.35, -0.5][i]; ph.pitch = 0.08; ph.dist = [3.4, 2.2, 1.7][i];
    await sleep(0.3); await cap(`${2 + i}_close`); await log('frozen', i, ghostsOn(), d.toArray().map((v) => +v.toFixed(2)));
    const hid = G.scene.children.filter((c) => c.visible && c.isGroup && c.children[0]?.isSkinnedMesh && c.children[0].material.colorWrite === false);
    hid.forEach((g) => (g.visible = false)); await sleep(0.3); await cap(`${2 + i}_noghost`); hid.forEach((g) => (g.visible = true));
    G.photo.exit(); await sleep(1.6);
  }
  G.bz.meter = 1; key('KeyA'); await sleep(0.05); 
  const pf = perf(3); for (let k = 0; k < 4; k++) { await dash(k % 2 ? 'KeyA' : 'KeyD'); await sleep(0.6); key('KeyA', false); key('KeyD', false); }
  await log('perf dashing', await pf);
  await log('programs end', G.renderer.info.programs.length);
}
