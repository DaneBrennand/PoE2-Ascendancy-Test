// perf_shadow3: dirty-rect moon shadow vs full map, INTERLEAVED (alternating every 0.6 s, 6 rounds each) so GPU clock /
// warm-up drift does not favour either: whole-frame GPU, shadow pass, scene pass
import { installProf, helpers } from './perf2_lib.js';
import { lib } from './boss2_lib.js';
export default async function (T) {
  const { G, sleep, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const P = installProf(T), H = helpers(T), Pl = G.player; G.combat.grace = 99; const SD = window.__sunShadow; await sleep(4);
  const ab = async (tag, during) => {
    const acc = { r: [0, 0, 0, 0], f: [0, 0, 0, 0] };
    for (let i = 0; i < 12; i++) { const full = i % 2 === 1; SD.forceFull = full; await sleep(0.1); const m = await P.measure(0.6, during); const a = acc[full ? 'f' : 'r'];
      a[0] += m.gpuAvg; a[1] += m.gpu.shadow || 0; a[2] += m.gpu['02_RenderPass'] || 0; a[3]++; }
    SD.forceFull = false; const s = (a) => `gpu ${(a[0] / a[3]).toFixed(2)} shadow ${(a[1] / a[3]).toFixed(2)} render ${(a[2] / a[3]).toFixed(2)}`;
    await log(`SHADOW3 ${tag} | rect ${s(acc.r)} | full ${s(acc.f)}`);
  };
  await ab('hub_idle', H.orbit);
  H.run(true); await ab('hub_run', H.orbit); H.run(false); await sleep(0.3);
  G.rig.toggleMode(); await sleep(1); await ab('iso_idle'); G.rig.toggleMode(); await sleep(1);
  G.char.setHuman(false); Pl.human = false; await sleep(1.5);
  await ab('bone_swings', H.attackSpam(3));
  const L = lib(T); await L.warp(); L.god(true); await sleep(2);
  const B = G.boss; B.pos.set(L.C.x, L.C.y, L.C.z - 4); L.place(L.C.x, L.C.z + 4, Math.PI); await sleep(0.5);
  let k = 0; const atks = ['sweep', 'heaven', 'swoop', 'ire'];
  await ab('boss', () => { if (!B.act && !B.ireS) { try { B.force(atks[k++ % atks.length]); } catch (e) {} } });
}
