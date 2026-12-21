// lunge2: what makes the warm orb at the impact? same column strike with parts switched off
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T;
  const P = G.player, rig = G.rig, LB = G.lunge;
  const place = (x, z, yaw, camYaw = null, pitch = 0.2) => {
    const y = G.world.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z);
    const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.group.position.copy(p); G.skirt.inited = false;
    rig.yaw = (camYaw ?? yaw) + Math.PI; rig.pitch = pitch;
  };
  const d0 = G.world.dummies[0].pos;
  const run = async (tag) => {
    place(d0.x - 9, d0.z + 5, Math.PI, Math.PI + 0.7, 0.15); await sleep(1.0);
    P.startAction('dual/leap'); let done = false;
    for (let f = 0; f < 900 && P.action; f++) { if (!done && P.action.t >= 0.69) { cap(tag); done = true; } await frame(); }
    await sleep(1.0);
  };
  const det = LB.detonate.bind(LB);
  await sleep(1);
  await run('e0_normal');
  LB.detonate = () => {}; await run('e1_nodetonate'); LB.detonate = det;
  G.fx.gp.enabled = false; await run('e2_noparticles'); G.fx.gp.enabled = true;
  LB.beam.mesh.visible = false; await run('e3_nolance'); LB.beam.mesh.visible = true;
  const hl = LB.beam.hitLight, L1 = LB.beam.light; hl.distance = 0.001; L1.distance = 0.001; await run('e4_nolights'); hl.distance = 9; L1.distance = 14;
  await log('done');
}
