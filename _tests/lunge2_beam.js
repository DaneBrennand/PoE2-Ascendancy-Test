// lunge2: the rebuilt frost lance - at a dummy (behind + side), open air, into a column; boss beam for comparison
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T;
  const P = G.player, rig = G.rig;
  const progs0 = G.renderer.info.programs.length;
  const place = (x, z, yaw, camYaw = null, pitch = 0.2) => {
    const y = G.world.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z);
    const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.group.position.copy(p); G.skirt.inited = false;
    rig.yaw = (camYaw ?? yaw) + Math.PI; rig.pitch = pitch;
  };
  // captures are fired without awaiting the upload (the frame is grabbed right after its render)
  const lungeCap = async (tag, ts = [0.67, 0.74], after = [0.12, 0.35, 1.2]) => {
    P.startAction('dual/leap'); let i = 0; let t0 = null;
    for (let f = 0; f < 900; f++) {
      const a = P.action; const t = a ? a.t : 9;
      if (i < ts.length && t >= ts[i]) { cap(tag + '_' + i); i++; }
      if (t >= 0.74 && t0 === null) t0 = performance.now();
      if (t0 !== null && i - ts.length < after.length && performance.now() - t0 >= after[i - ts.length] * 1000) { cap(tag + '_z' + (i - ts.length)); i++; }
      if (i >= ts.length + after.length) break;
      await frame(); await frame();
    }
    await sleep(0.8);
  };
  const d0 = G.world.dummies[0].pos;
  await sleep(1);
  place(d0.x - 9, d0.z, Math.PI / 2); await sleep(1.2); await lungeCap('a_dummy');
  place(d0.x - 9, d0.z, Math.PI / 2, Math.PI / 2 + 0.75, 0.15); await sleep(1.2); await lungeCap('b_side');
  place(d0.x - 9, d0.z, Math.PI / 2, Math.PI / 2 + 0.3, 0.75); await sleep(1.2); await lungeCap('b_top', [0.7], [0.2, 0.6, 1.5]);
  place(d0.x - 9, d0.z + 1, -Math.PI / 2, -Math.PI / 2 + 0.5); await sleep(1.2); await lungeCap('c_open');
  place(d0.x - 9, d0.z + 5, Math.PI, Math.PI + 0.7, 0.15); await sleep(1.2); await lungeCap('d_col');
  place(d0.x - 9, d0.z - 5, 0, 0.9, 0.15); await sleep(1.2); await lungeCap('e_col2');
  await log('programs', progs0, '->', G.renderer.info.programs.length);
  G.startWarp(); await sleep(5);
  if (G.boss) { G.boss.force('ire'); await sleep(2.9); cap('z_boss'); await sleep(0.5); }
  await log('programs end', G.renderer.info.programs.length);
}
