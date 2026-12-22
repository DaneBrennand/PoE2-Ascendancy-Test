// perf_a: human form scenarios (idle, run, attacks, dummy hits w/ straw, Ascension transform)
import { installProf, helpers, report } from './perf_lib.js';
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T; const P = installProf(T), H = helpers(T), Pl = G.player;
  await log('canvas', G.renderer.domElement.width + 'x' + G.renderer.domElement.height, 'timerExt', P.ext, 'passes', P.passNames.join(','));
  await sleep(1.5);
  await cap('a_idle'); await report(T, P, 'human_idle', await P.measure(3, H.orbit));
  H.run(true); await report(T, P, 'human_run', await P.measure(3, H.orbit)); H.run(false);
  await report(T, P, 'human_attacks', await P.measure(4, H.attackSpam(3)));
  await sleep(1);
  const d = G.world.dummies[0].group.position; Pl.pos.set(d.x, Pl.pos.y, d.z + 1.4); Pl.group.position.copy(Pl.pos); H.faceTo(d); G.rig.snap && G.rig.snap(Pl, Pl.yaw + Math.PI, 0.2); await sleep(0.8);
  await report(T, P, 'human_dummy_hits', await P.measure(4, () => { H.faceTo(d); H.attackSpam(3)(); })); await cap('a_dummy');
  await sleep(1.5);
  const st = { done: false }; G.ascend.start();
  await report(T, P, 'ascension', await P.measure(5)); await cap('a_after_ascension');
  await log('programs end', G.renderer.info.programs.length);
}
