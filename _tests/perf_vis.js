// perf_vis (perf pass): the same moments captured on the live build and the optimised one, for a side-by-side look -
// the sky / clouds still and under a fast turn (cloud checkerboard), bone-form trails, Berserk swings + blood,
// Berserk dash afterimages, the boss fight (boss shown again after its hidden matrix skip)
import { helpers } from './perf2_lib.js';
import { lib } from './boss2_lib.js';
export default async function (T) {
  const { G, sleep, frame, cap, key, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const H = helpers(T), Pl = G.player, rig = G.rig; G.combat.grace = 99;
  await sleep(4);
  rig.pitch = -0.25; await sleep(2.5); await cap('a_sky');
  for (let i = 0; i < 20; i++) { if (G.input) G.input.mouseDX += 14; await frame(); } await cap('b_sky_turn');
  await sleep(1.5); rig.pitch = 0.25; await sleep(1.0);
  G.char.setHuman(false); Pl.human = false; await sleep(2);
  const spam = H.attackSpam(3); for (let i = 0; i < 70; i++) { spam(); await frame(); } await cap('c_bone_trail');
  for (let i = 0; i < 25; i++) { spam(); await frame(); } await cap('d_bone_trail2');
  await sleep(1.5);
  G.bz.meter = 1; G.bz.ready = true; await sleep(0.5); Pl.startAction(Pl.stance + '/berserk', { blendIn: 0.15 }); await sleep(4.5); G.bz.timer = 30;
  for (let i = 0; i < 80; i++) { G.bz.timer = 30; spam(); await frame(); } await cap('e_bz_swing');
  await sleep(1.2); await cap('f_bz_blood');
  const dash = async (dir) => { G.bz.meter = 1; key(dir); await sleep(0.05); key('Space'); await sleep(0.09); key('Space', false); };
  await dash('KeyD'); for (let i = 0; i < 4; i++) await frame(); await cap('g_dash'); key('KeyD', false); await sleep(1);
  const L = lib(T); await L.warp(); L.god(true); await sleep(2.5);
  const B = G.boss; B.pos.set(L.C.x, L.C.y, L.C.z - 4); L.place(L.C.x, L.C.z + 4, Math.PI); await sleep(1.0); await cap('h_boss');
  try { B.force('heaven'); } catch (e) {} await sleep(1.4); await cap('i_boss_atk');
  await log('done');
}
