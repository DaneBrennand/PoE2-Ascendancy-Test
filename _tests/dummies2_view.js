// dummies: the new medieval pells - close-ups (fixed camera), gameplay-distance view, and melee hit sequences in each
// form (human / bone / Berserk) with straw / splinter impacts and the sway (logged), no red flash.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T; const P = G.player, rig = G.rig, W = G.world;
  const progs0 = G.renderer.info.programs.length;
  const D = W.dummies.filter((d) => d.training);
  await log('dummies', D.length, D.map((d) => [d.group.position.x.toFixed(1), d.group.position.z.toFixed(1), d.group.rotation.y.toFixed(2)].join(',')).join(' | '));
  // fixed camera (rig paused)
  const rigUpd = rig.update.bind(rig); let fixed = null;
  rig.update = (...a) => { if (fixed) { G.camera.position.copy(fixed[0]); G.camera.lookAt(fixed[1]); G.camera.updateMatrixWorld(); return; } return rigUpd(...a); };
  const fwd = (d) => new THREE.Vector3(Math.sin(d.group.rotation.y), 0, Math.cos(d.group.rotation.y));
  const shot = (d, dist, h, side, th = 1.25) => { const f = fwd(d), r = new THREE.Vector3(f.z, 0, -f.x), b = d.group.position;
    fixed = [b.clone().addScaledVector(f, dist).addScaledVector(r, side).add(new THREE.Vector3(0, h, 0)), b.clone().add(new THREE.Vector3(0, th, 0))];
    // the player stands just behind the camera (the hub's key light follows the player), facing the dummy
    const pp = b.clone().addScaledVector(f, dist + 1.3).addScaledVector(r, side * 1.4); pp.y = W.groundAt(pp.x, pp.z, 50).y; tp(pp, Math.atan2(-f.x, -f.z)); };
  let tp = null; tp = (p, yaw) => { const dp = new THREE.Vector3().subVectors(p, P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = p.y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI - 0.75; rig.pitch = 0.1; rig.dist = 2.6; };
  // park the player out of the close-ups
  tp(new THREE.Vector3(D[0].group.position.x - 6, W.floorY, D[0].group.position.z + 6), 2.2); await sleep(0.8);
  for (let i = 0; i < D.length; i++) { shot(D[i], 1.9, 1.45, 0.7); await sleep(0.7); await cap('close_' + i); }
  shot(D[1], 1.05, 1.6, 0.25, 1.62); await sleep(0.5); await cap('close_head'); shot(D[0], 0.85, 1.85, -0.4, 1.8); await sleep(0.5); await cap('close_head2'); shot(D[2], -1.0, 1.4, 0.9, 1.3); await sleep(0.5); await cap('close_back_seam');
  shot(D[0], 1.1, 0.55, 0.5, 0.35); await sleep(0.3); await cap('close_foot');
  shot(D[2], 0.9, 1.15, -0.35, 1.0); await sleep(0.3); await cap('close_torso');
  // gameplay distance (normal rig, player approaching the group)
  fixed = null;
  { const c = new THREE.Vector3(); for (const d of D) c.add(d.group.position); c.multiplyScalar(1 / D.length);
    const p = new THREE.Vector3(c.x - 7, W.floorY, c.z + 1.5); tp(p, Math.atan2(c.x - p.x, c.z - p.z)); rig.yaw = P.yaw + Math.PI; rig.dist = 4.2; rig.pitch = 0.15; }
  await sleep(1.2); await cap('game_far');
  // hit sequences, per form
  const slow = async () => { key('KeyP'); await frame(); await frame(); key('KeyP', false); await frame(); };
  const swayMag = (d) => Math.hypot(d.pivot.rotation.x, d.pivot.rotation.z - (d.pivot.userData.lean || 0));
  const hits = async (tag, d, heavy = false) => {
    const f = fwd(d), p = d.group.position.clone().addScaledVector(f, 1.75); p.y = W.groundAt(p.x, p.z, 50).y;
    tp(p, Math.atan2(-f.x, -f.z)); rig.yaw = P.yaw + Math.PI - 1.1; rig.dist = 2.8; rig.pitch = 0.12; await sleep(0.8);
    const s0 = W.dummyFx.straw.P.filter((q) => q.on).length + W.dummyFx.splinters.P.filter((q) => q.on).length;
    await slow();
    if (heavy) G.input.mlatch.add(2); else G.input.mlatch.add(0);
    await frame();
    let peak = 0; const tl = [];
    for (let k = 0; k < 7; k++) { await sleep(0.45); const m = swayMag(d); peak = Math.max(peak, m); tl.push(m.toFixed(3)); await cap(tag + '_' + k); }
    await slow();
    await sleep(1.5); await cap(tag + '_settled');
    const s1 = W.dummyFx.straw.P.filter((q) => q.on).length + W.dummyFx.splinters.P.filter((q) => q.on).length, rest = W.dummyFx.straw.P.filter((q) => q.rest).length;
    await log(tag, 'bits spawned', s1 - s0, 'resting', rest, 'sway timeline', tl.join(' '), 'now', swayMag(d).toFixed(3), 'head', Math.hypot(d.head.rotation.x, d.head.rotation.z).toFixed(3));
  };
  // gameplay distance, real time (night): straw in flight off a light hit, human then bone
  const rt = async (tag, d) => { const f = fwd(d), p = d.group.position.clone().addScaledVector(f, 1.75); p.y = W.groundAt(p.x, p.z, 50).y;
    tp(p, Math.atan2(-f.x, -f.z)); rig.yaw = P.yaw + Math.PI - 0.9; rig.dist = 4.4; rig.pitch = 0.16; await sleep(0.9);
    G.input.mlatch.add(0); await frame(); const t0 = performance.now();
    for (const t of [0.22, 0.3, 0.38, 0.5, 0.7]) { while (performance.now() - t0 < t * 1000) await frame(); await cap(tag + '_' + Math.round(t * 100)); } await sleep(1.0); };
  G.setHumanFx(true); await rt('rt_human', D[3]);
  G.setHumanFx(true); await hits('human', D[0]);
  { fixed = null; shot(D[0], 1.6, 1.3, 1.3, 0.0); await sleep(0.5); await cap('straw_floor_human'); shot(D[0], -1.6, 1.3, 1.0, 0.0); await sleep(0.5); await cap('straw_floor_human_back'); fixed = null; }
  G.setHumanFx(false); await hits('bone', D[1]);
  await rt('rt_bone', D[3]);
  G.bz.ready = true; key('KeyV'); await frame(); await frame(); key('KeyV', false); await sleep(3.5);
  await log('berserk', G.bz.active);
  await hits('bz', D[2]);
  await hits('bz_heavy', D[3], true);
  // straw on the ground, close
  fixed = null; shot(D[2], 1.3, 0.9, 0.9, 0.2); await sleep(0.3); await cap('ground_straw');
  fixed = null; rig.update = rigUpd;
  await log('programs', G.renderer.info.programs.length, 'new during test', G.renderer.info.programs.length - progs0);
}
