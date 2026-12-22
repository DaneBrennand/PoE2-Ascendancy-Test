// perf_b: bone form + Berserk scenarios (idle, attacks, transform, idle/run/attack chains/wave spam, World Splitter tier 3)
import { installProf, helpers, report } from './perf_lib.js';
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T; const P = installProf(T), H = helpers(T), Pl = G.player, bz = G.bz;
  if (Pl.human) { G.char.setHuman(false); await sleep(1); }
  await log('canvas', G.renderer.domElement.width + 'x' + G.renderer.domElement.height, 'human', Pl.human);
  await sleep(1); await cap('b_bone_idle');
  await report(T, P, 'bone_idle', await P.measure(3, H.orbit));
  await report(T, P, 'bone_attacks', await P.measure(4, H.attackSpam(3, true)));
  bz.ready = true; bz.meter = 1; bz.readyBurst = 1; await sleep(0.5);
  await report(T, P, 'bone_berserk_ready_attacks', await P.measure(4, () => { bz.ready = true; H.attackSpam(3, true)(); })); await cap('b_ready');
  await sleep(1.2);
  bz.ready = true; bz.meter = 1; Pl.startAction(Pl.stance + '/berserk', { blendIn: 0.15 });
  const keep = () => { if (bz.active) bz.timer = 10; };
  await report(T, P, 'berserk_transform', await P.measure(3, keep)); await cap('b_bz_in');
  await report(T, P, 'berserk_idle', await P.measure(3, () => { keep(); H.orbit(); })); await cap('b_bz_idle');
  H.run(true); await report(T, P, 'berserk_run', await P.measure(3, () => { keep(); H.orbit(); })); H.run(false);
  await report(T, P, 'berserk_attacks_waves', await P.measure(6, () => { keep(); H.attackSpam(3, true)(); })); await cap('b_bz_attacks');
  await sleep(1); keep();
  // World Splitter tier 3 (greatsword)
  if (Pl.stance !== 'gs') { Pl.trySwap(); for (let i = 0; i < 30; i++) { keep(); await sleep(0.05); } await sleep(1.2); }
  const od = Pl.input.down.bind(Pl.input); let hold = true; Pl.input.down = (b) => (b === 'heavy' ? hold : od(b));
  Pl.startAction('gs/splitter', { btn: 'heavy' }); const a = Pl.action;
  for (let i = 0; i < 200 && a && !(a.charge && a.charge.tier >= 3); i++) { keep(); await sleep(0.05); }
  hold = false; await log('splitter tier', a && a.charge && a.charge.tier);
  await report(T, P, 'berserk_splitter_t3', await P.measure(4, keep)); await cap('b_splitter');
  Pl.input.down = od;
  await log('programs end', G.renderer.info.programs.length);
}
