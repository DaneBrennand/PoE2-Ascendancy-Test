// perf2_c: hub vs arena (human idle in the Sanctum), boss fight phase
import { installProf, helpers, report } from './perf2_lib.js';
export default async function (T) {
  const { G, sleep, cap, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true); const P = installProf(T), H = helpers(T), Pl = G.player;
  const prog0 = G.renderer.info.programs.length;
  G.startWarp(); await sleep(4);
  await log('zone', G.zone, 'boss', !!G.boss);
  await report(T, P, 'arena_idle', await P.measure(3, H.orbit)); await cap('c_arena');
  const B = G.boss; const bp = () => (B && B.model ? B.model.root.position : Pl.pos);
  const go = () => { const b = bp(); H.faceTo(b); const d = Math.hypot(b.x - Pl.pos.x, b.z - Pl.pos.z); T.key('KeyW', d > 3.2); G.combat.hp = G.combat.maxHp; };
  await report(T, P, 'boss_fight', await P.measure(8, () => { go(); H.attackSpam(3)(); })); await cap('c_fight');
  T.key('KeyW', false);
  await log('programs start', prog0, 'end', G.renderer.info.programs.length);
}
