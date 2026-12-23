// ready_iso (20:58): bone form with Berserk READY, isometric camera, swings + heavies: the cyan -> red fine-point streams
import { helpers } from './perf2_lib.js';
export default async function (T) {
  const { G, sleep, frame, cap } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const P = G.player, H = helpers(T); G.combat.grace = 99;
  G.char.setHuman(false); P.human = false; await sleep(2);
  G.rig.toggleMode(); await sleep(1.2);
  const spam = H.attackSpam(3);
  for (let i = 0; i < 400; i++) { G.bz.meter = 1; G.bz.ready = true; spam(); await frame(); if (i > 60 && i % 40 === 0) await cap('f' + i); }
}
