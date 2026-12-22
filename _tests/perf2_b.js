// perf2_b: Berserk (from bone form): transform, idle, run, attack chain (+waves), revert
import { installProf, helpers, report } from './perf2_lib.js';
export default async function (T) {
  const { G, sleep, cap, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true); const P = installProf(T), H = helpers(T), Pl = G.player, bz = G.bz;
  if (Pl.human) { G.char.setHuman(false); await sleep(1); }
  const prog0 = G.renderer.info.programs.length; await sleep(1.5);
  bz.ready = true; bz.meter = 1; Pl.startAction(Pl.stance + '/berserk', { blendIn: 0.15 });
  const keep = () => { if (bz.active) bz.timer = 10; };
  await report(T, P, 'berserk_transform', await P.measure(4, keep)); await sleep(1);
  await report(T, P, 'berserk_idle', await P.measure(3, () => { keep(); H.orbit(); })); await cap('b_bz_idle');
  H.run(true); await report(T, P, 'berserk_run', await P.measure(3, () => { keep(); H.orbit(); })); H.run(false);
  await report(T, P, 'berserk_attacks', await P.measure(6, () => { keep(); H.attackSpam(3, true)(); })); await cap('b_bz_attacks');
  await sleep(1.5); bz.timer = 0.01;
  await report(T, P, 'berserk_revert', await P.measure(4));
  await log('programs start', prog0, 'end', G.renderer.info.programs.length);
}
