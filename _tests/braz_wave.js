// braz_wave: (14:17/14:20) the torch braziers at the grand staircase (foot + top), and the bone-form standing heavy
// (dash_skill) sending a wave on its first slash as well as its follow-up (counts fx.waveSlash calls). Muted.
export default async function (T) {
  const { G, THREE, sleep, cap, log } = T; const P = G.player, rig = G.rig, M = G.MAP;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  await sleep(1.5); G.char.setHuman(false); P.human = false; await sleep(0.8);
  let n = 0; const ws = G.fx.waveSlash.bind(G.fx); G.fx.waveSlash = (...a) => { n++; return ws(...a); };
  for (const S of ['dual', 'gs']) {
    if (P.stance !== S) { P.trySwap(); await sleep(1.8); }
    // first slash only (one press), then both
    n = 0; P.action = null; P.startAction(S + '/dash_skill'); await sleep(1.6); await log(S, 'dash_skill one press: waves', n);
  }
  const up = rig.update.bind(rig);
  const set = (fn) => { rig.update = (...a) => { up(...a); fn(G.camera); G.camera.updateMatrixWorld(); }; };
  set((c) => { c.position.set(M.X0 + 6, M.F + 4.5, M.stair.zFoot + 16); c.lookAt(M.X0, M.F + 3, M.stair.zFoot - 6); });
  await sleep(1.5); await cap('stairs_foot');
  set((c) => { c.position.set(M.X0 + 3, 2.6, M.stylo.z1 + 6); c.lookAt(M.X0, 1.5, M.stylo.z1 - 4); });
  await sleep(1.5); await cap('stairs_top');
  rig.update = up;
  await log('programs', G.renderer.info.programs.length);
}
