// perf_base (18:24): the performance baseline - GPU time per pass, CPU per system, draw calls, across the main play
// situations. Same framing / scripted input every run so builds compare: hub third-person idle + run, isometric idle
// + run (the cut-away), bone-form swings (particles), Berserk swings, the boss fight (Sanctum, boss attacking).
import { installProf, helpers, report } from './perf2_lib.js';
import { lib } from './boss2_lib.js';
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const P = installProf(T), H = helpers(T), Pl = G.player, rig = G.rig; G.combat.grace = 99;
  await log('canvas', G.renderer.domElement.width + 'x' + G.renderer.domElement.height, 'pr', G.renderer.getPixelRatio(), 'timerExt', P.ext, 'progs', G.renderer.info.programs.length);
  await log('passes', P.passNames.join(','));
  await sleep(2.5);
  await report(T, P, 'hub_idle', await P.measure(3, H.orbit)); await cap('hub_idle');
  H.run(true); await report(T, P, 'hub_run', await P.measure(3, H.orbit)); H.run(false); await sleep(0.6);
  rig.toggleMode(); await sleep(1.5);
  await report(T, P, 'iso_idle', await P.measure(3)); await cap('iso_idle');
  H.run(true); await report(T, P, 'iso_run', await P.measure(3, H.orbit)); H.run(false); await sleep(0.6);
  rig.toggleMode(); await sleep(1.2);
  G.char.setHuman(false); Pl.human = false; await sleep(1.5);
  await report(T, P, 'bone_swings', await P.measure(4, H.attackSpam(3))); await cap('bone_swings'); await sleep(1.0);
  G.bz.meter = 1; G.bz.ready = true; await sleep(0.5); Pl.startAction(Pl.stance + '/berserk', { blendIn: 0.15 }); await sleep(4.5); G.bz.timer = 30;
  await report(T, P, 'bz_swings', await P.measure(4, () => { G.bz.timer = 30; H.attackSpam(3)(); })); await cap('bz_swings');
  await sleep(1.5);
  const L = lib(T); await L.warp(); L.god(true); await sleep(1.5);
  const B = G.boss; B.pos.set(L.C.x, L.C.y, L.C.z - 4); L.place(L.C.x, L.C.z + 4, Math.PI); await sleep(0.5);
  let k = 0; const atks = ['sweep', 'heaven', 'swoop', 'ire'];
  await report(T, P, 'boss_fight', await P.measure(8, () => { if (!B.act && !B.ireS) { try { B.force(atks[k++ % atks.length]); } catch (e) {} } })); await cap('boss_fight');
  await log('programs end', G.renderer.info.programs.length);
}
