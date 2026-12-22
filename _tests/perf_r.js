// perf_r: bone run, bone + Berserk dummy hits, Berserk revert (timer runs out)
import { installProf, helpers, report } from './perf_lib.js';
export default async function (T) {
  const { G, sleep, cap, log } = T; const P = installProf(T), H = helpers(T), Pl = G.player, bz = G.bz;
  if (Pl.human) { G.char.setHuman(false); await sleep(1); }
  await log('canvas', G.renderer.domElement.width + 'x' + G.renderer.domElement.height, 'window', innerWidth + 'x' + innerHeight);
  await sleep(1);
  H.run(true); await report(T, P, 'bone_run', await P.measure(3, H.orbit)); H.run(false); await sleep(0.8);
  const d = G.world.dummies[0].group.position; const toDummy = async () => { Pl.pos.set(d.x, Pl.pos.y, d.z + 1.4); Pl.group.position.copy(Pl.pos); H.faceTo(d); G.rig.snap && G.rig.snap(Pl, Pl.yaw + Math.PI, 0.2); await sleep(0.8); };
  await toDummy();
  await report(T, P, 'bone_dummy_hits', await P.measure(4, () => { H.faceTo(d); H.attackSpam(3)(); })); await cap('r_bone_dummy');
  await sleep(1);
  bz.ready = true; bz.meter = 1; Pl.startAction(Pl.stance + '/berserk', { blendIn: 0.15 }); await sleep(4);
  const keep = () => { if (bz.active) bz.timer = 10; }; keep(); await toDummy(); keep();
  await report(T, P, 'berserk_dummy_hits', await P.measure(5, () => { keep(); H.faceTo(d); H.attackSpam(3, true)(); })); await cap('r_bz_dummy');
  await sleep(1.5); bz.timer = 0.01;
  await report(T, P, 'berserk_revert', await P.measure(4)); await cap('r_revert');
  await log('active after revert', bz.active, 'programs end', G.renderer.info.programs.length);
}
