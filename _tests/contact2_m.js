// contact2 marks: blade scuffs seen from the ordinary gameplay camera in the real night light (no test lamps)
import { lib } from './contact2_lib.js';
export default async function (T) {
  const { G, sleep, frame, cap, log } = T; const P = G.player, C = G.contact; const L = lib(T);
  await L.form('h');
  const scene = async (tag, S, move, x, z, yaw, camYaw, pitch = 0.3, dist = 4.0) => {
    await L.stance(S); L.tp(x, z, yaw, camYaw, pitch, dist); await sleep(0.6);
    const l0 = C.log.length; P.startAction(move); const a = P.action;
    for (let f = 0; f < 600 && P.action === a; f++) await frame();
    await sleep(0.8); L.tp(x, z, yaw, camYaw, pitch, dist); await sleep(0.8);   // back to rest, the camera settled
    await cap('m_' + tag); await log(tag, JSON.stringify(C.log.slice(l0).map((e) => [e.hard, e.p])));
  };
  await scene('wall', 'dual', 'dual/light_a', 11, 37.2, Math.PI, 1.25, 0.22, 4.6);
  await scene('column', 'gs', 'gs/light_a', -9, 13.5, 0, Math.PI - 1.25, 0.2, 4.6);
  await scene('floor', 'gs', 'gs/lacerate', -24, 30, 0, Math.PI - 0.9, 0.45, 4.75);
  await scene('stairs', 'dual', 'dual/light_b', -24, 9.4, Math.PI, 0.6, 0.3, 4.75);
  G.startWarp(); for (let i = 0; i < 40 && !(G.arena.active && +document.getElementById('veil').style.opacity < 0.05); i++) await sleep(0.5);
  if (G.boss) G.boss.update = () => {};
  await scene('pillar', 'gs', 'gs/light_a', -24 + 25.2 - 1.75, -58.6, Math.PI / 2, Math.PI / 2 + Math.PI - 1.25, 0.2, 4.6);
}
