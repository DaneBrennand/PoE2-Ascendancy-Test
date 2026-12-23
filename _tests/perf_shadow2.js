// perf_shadow2: the moon shadow's dirty-rect redraw - GPU time vs the full map every frame, the redrawn share of the
// map, and exactness: after play, photo mode freezes the frame; the frozen frame is captured as the dirty-rect map left
// it, then again after a forced full re-render - the two must match
import { installProf, helpers } from './perf2_lib.js';
import { lib } from './boss2_lib.js';
export default async function (T) {
  const { G, sleep, frame, cap, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const P = installProf(T), H = helpers(T), Pl = G.player; G.combat.grace = 99; const SD = window.__sunShadow; await sleep(3);
  const run = async (tag, during) => {
    let ar = 0, n = 0; const d2 = () => { if (during) during(); ar += SD.area || 0; n++; };
    SD.forceFull = false; const a = await P.measure(2.5, d2); const area = ar / n;
    SD.forceFull = true; const b = await P.measure(2.5, during); SD.forceFull = false;
    await log(`SHADOW2 ${tag} dirty-rect ${a.gpu.shadow} ms (avg redrawn ${(area * 100).toFixed(1)}% of map, frame gpu ${a.gpuAvg}) | full ${b.gpu.shadow} ms (gpu ${b.gpuAvg})`);
  };
  const exact = async (tag, during) => {
    for (let i = 0; i < 90; i++) { if (during) during(); await frame(); }
    G.photo.enter(); for (let i = 0; i < 4; i++) await frame(); await cap(tag + '_rect'); for (let i = 0; i < 4; i++) await frame(); await cap(tag + '_rect2');
    SD.ok = false; for (let i = 0; i < 4; i++) await frame(); await cap(tag + '_full'); G.photo.exit ? G.photo.exit() : G.photo.leave && G.photo.leave(); await sleep(0.5);
  };
  H.run(true); await run('hub_run', H.orbit); H.run(false); await sleep(0.3);
  G.char.setHuman(false); Pl.human = false; await sleep(1.5);
  await run('bone_swings', H.attackSpam(3));
  await exact('bone', H.attackSpam(3));
  const L = lib(T); await L.warp(); L.god(true); await sleep(2);
  const B = G.boss; B.pos.set(L.C.x, L.C.y, L.C.z - 4); L.place(L.C.x, L.C.z + 4, Math.PI); await sleep(0.5);
  let k = 0; const atks = ['sweep', 'heaven', 'swoop', 'ire']; const bf = () => { if (!B.act && !B.ireS) { try { B.force(atks[k++ % atks.length]); } catch (e) {} } };
  await run('boss', bf);
  await exact('boss', bf);
}
