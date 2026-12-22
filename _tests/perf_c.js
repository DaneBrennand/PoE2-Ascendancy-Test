// perf_c: Sanctum boss fight (human + berserk) and death with weapon drop
import { installProf, helpers, report } from './perf_lib.js';
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T; const P = installProf(T), H = helpers(T), Pl = G.player;
  G.startWarp(); await sleep(3.5);
  await log('zone', G.zone, 'boss', !!G.boss);
  await report(T, P, 'sanctum_idle', await P.measure(3, H.orbit)); await cap('c_sanctum');
  const B = G.boss; const bp = () => (B && B.model ? B.model.root.position : Pl.pos);
  const go = () => { const b = bp(); H.faceTo(b); const d = Math.hypot(b.x - Pl.pos.x, b.z - Pl.pos.z); T.key('KeyW', d > 3.2); G.combat.hp = G.combat.maxHp; };
  await report(T, P, 'boss_fight', await P.measure(8, () => { go(); H.attackSpam(3)(); })); await cap('c_fight');
  T.key('KeyW', false);
  G.combat.die(new THREE.Vector3(0, 0.5, 1.7));
  await report(T, P, 'death_weapon_drop', await P.measure(4)); await cap('c_death');
  await log('programs end', G.renderer.info.programs.length);
}
