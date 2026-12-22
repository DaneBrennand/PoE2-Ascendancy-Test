// envdetail: fixed-camera views of the environment surfaces (paving close / mid, terrace wall, temple facade + stairs,
// columns, sanctum floor) for the weathering pass, plus timing and program counts
const MAP = { X0: -24, F: -6.4 }, ARENA_C = { x: -24, z: -58.6 };
export default async function (T) {
  const { G, THREE, sleep, cap, log, perf } = T; const P = G.player, rig = G.rig;
  await log('programs start', G.renderer.info.programs.length);
  const rigUpd = rig.update.bind(rig); let fixed = null;
  rig.update = (...a) => { if (fixed) { G.camera.position.copy(fixed[0]); G.camera.lookAt(fixed[1]); G.camera.updateMatrixWorld(); return; } return rigUpd(...a); };
  const tp = (p, yaw) => { const dp = new THREE.Vector3().subVectors(p, P.pos); rig.pivot.add(dp); rig.anchor.add(dp); P.pos.copy(p); P.visualY = p.y; P.vel.set(0, 0, 0); P.yaw = yaw; P.group.position.copy(p); G.skirt.inited = false; };
  const V = (x, y, z) => new THREE.Vector3(x, y, z), X = MAP.X0, F = MAP.F;
  const shots = [
    ['paving_close', V(X + 3, F + 1.5, 30), V(X + 3, F, 26.5), V(X + 3, F, 31)],
    ['paving_mid', V(X - 10, F + 2.2, 40), V(X - 4, F, 28), V(X - 10, F, 41)],
    ['terrace_wall', V(X + 36, F + 1.7, 30), V(X + 48, F + 2.5, 25), V(X + 35, F, 31)],
    ['facade_stairs', V(X + 6, F + 2.0, 22), V(X, F + 6, -10), V(X + 6, F, 23)],
    ['stairs_close', V(X + 4, F + 1.6, 12), V(X + 4, F + 1.5, 6), V(X + 4, F, 13)],
    ['wall_low', V(X - 30, F + 1.6, -10), V(X - 30, F + 3, -17), V(X - 30, F, -9)],
    ['sanctum_far', V(ARENA_C.x - 2, 1.7, ARENA_C.z + 30), V(ARENA_C.x + 4, -1, ARENA_C.z - 10), V(ARENA_C.x - 2, 0, ARENA_C.z + 31)],
    ['plaza_far', V(X + 30, F + 1.7, 44), V(X - 20, F - 1, 0), V(X + 30, F, 45)],
    ['sanctum', V(ARENA_C.x + 6, 2.2, ARENA_C.z + 14), V(ARENA_C.x, 0, ARENA_C.z), V(ARENA_C.x + 6, 0, ARENA_C.z + 15)],
  ];
  await sleep(1.0); await cap('00_spawn');
  for (const [n, c, t, pp] of shots) { tp(pp, 0); fixed = [c, t]; await sleep(0.9); await cap(n); }
  fixed = null; tp(new THREE.Vector3(-24, -6.4, 39), Math.PI); await sleep(1.0);
  await log('perf', await perf(3));
  await log('programs end', G.renderer.info.programs.length, 'textures', G.renderer.info.memory.textures);
}
