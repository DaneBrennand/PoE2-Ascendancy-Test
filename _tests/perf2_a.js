// perf2_a: human idle-after-load / run, Ascension (body streams + nova), bone idle / run / swing chain, X nova, bone World Splitter, revert
import { installProf, helpers, report } from './perf2_lib.js';
export default async function (T) {
  const { G, sleep, cap, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true); const P = installProf(T), H = helpers(T), Pl = G.player;
  await log('canvas', G.renderer.domElement.width + 'x' + G.renderer.domElement.height, 'timerExt', P.ext, 'progs', G.renderer.info.programs.length, 'passes', P.passNames.join(','));
  const prog0 = G.renderer.info.programs.length;
  await sleep(2);
  await report(T, P, 'human_idle', await P.measure(3, H.orbit)); await cap('a_human_idle');
  H.run(true); await report(T, P, 'human_run', await P.measure(3, H.orbit)); H.run(false); await sleep(0.8);
  await log('ascend start', G.ascend.start());
  await report(T, P, 'ascension', await P.measure(5));
  for (let i = 0; i < 80 && (G.ascend.active || Pl.action); i++) await sleep(0.1);
  await cap('a_bone_after'); await sleep(0.5);
  await report(T, P, 'bone_idle', await P.measure(3, H.orbit));
  H.run(true); await report(T, P, 'bone_run', await P.measure(3, H.orbit)); H.run(false); await sleep(0.8);
  await report(T, P, 'bone_swings', await P.measure(4, H.attackSpam(3))); await sleep(1.5);
  let nx = 0; for (let i = 0; i < 60 && !nx; i++) { if (Pl.buff()) nx++; else await sleep(0.05); } await log('nova cast', nx, G.xskill.log.slice(-1));
  await report(T, P, 'bone_x_nova', await P.measure(3)); await cap('a_nova'); await sleep(1.5);
  if (Pl.stance !== 'gs') { Pl.trySwap(); await sleep(1.8); }
  const od = Pl.input.down.bind(Pl.input); let hold = true; Pl.input.down = (b) => (b === 'heavy' ? hold : od(b));
  Pl.startAction('gs/splitter', { btn: 'heavy' }); const a = Pl.action;
  for (let i = 0; i < 120 && a && !(a.charge && a.charge.tier >= 3); i++) await sleep(0.05);
  hold = false; await log('splitter tier', a && a.charge && a.charge.tier);
  await report(T, P, 'bone_splitter', await P.measure(4)); await cap('a_splitter'); Pl.input.down = od;
  for (let i = 0; i < 40 && Pl.action; i++) await sleep(0.1); await sleep(0.5);
  await log('revert', G.ascend.revert());
  await report(T, P, 'revert', await P.measure(4));
  await log('programs start', prog0, 'end', G.renderer.info.programs.length);
}
