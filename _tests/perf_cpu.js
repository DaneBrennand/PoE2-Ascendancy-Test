// perf_cpu (18:24): CPU sampling profiles (the job's DevTools Profiler) over the main play situations - no wrapping
// instrumentation, so the profile is the game as it runs. Each window: "PROF+ tag" ... 4 s ... "PROF- tag", plus the
// frame-time stats measured in the same window.
import { helpers } from './perf2_lib.js';
import { lib } from './boss2_lib.js';
export default async function (T) {
  const { G, sleep, frame, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const H = helpers(T), Pl = G.player, rig = G.rig; G.combat.grace = 99;
  const win = async (tag, secs, during) => {
    await log('PROF+ ' + tag); await sleep(0.4);
    const ts = []; let last = performance.now(); const end = last + secs * 1000;
    while (performance.now() < end) { if (during) during(); await frame(); const n = performance.now(); ts.push(n - last); last = n; }
    await log('PROF- ' + tag); ts.sort((a, b) => a - b);
    await log('WIN ' + tag + ' frames ' + ts.length + ' avg ' + (ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(2) + ' p95 ' + ts[Math.floor(ts.length * 0.95)].toFixed(2) + ' calls ' + G.renderer.info.render.calls);
    await sleep(0.6);
  };
  await sleep(3);
  await win('hub_idle', 4, H.orbit);
  rig.toggleMode(); await sleep(1.5);
  H.run(true); await win('iso_run', 4, H.orbit); H.run(false); await sleep(0.5);
  rig.toggleMode(); await sleep(1.0);
  G.char.setHuman(false); Pl.human = false; await sleep(1.5);
  await win('bone_swings', 4, H.attackSpam(3)); await sleep(1.0);
  G.bz.meter = 1; G.bz.ready = true; await sleep(0.5); Pl.startAction(Pl.stance + '/berserk', { blendIn: 0.15 }); await sleep(4.5); G.bz.timer = 30;
  await win('bz_swings', 4, () => { G.bz.timer = 30; H.attackSpam(3)(); });
  const L = lib(T); await L.warp(); L.god(true); await sleep(1.5);
  const B = G.boss; B.pos.set(L.C.x, L.C.y, L.C.z - 4); L.place(L.C.x, L.C.z + 4, Math.PI); await sleep(0.5);
  let k = 0; const atks = ['sweep', 'heaven', 'swoop', 'ire'];
  await win('boss_fight', 5, () => { if (!B.act && !B.ireS) { try { B.force(atks[k++ % atks.length]); } catch (e) {} } });
}
