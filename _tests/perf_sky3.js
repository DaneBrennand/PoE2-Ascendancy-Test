// perf_sky3: the cloud pass's GPU time in the same view: tiled checkerboard on / off, clouds off, depth skip off
import { installProf, helpers, report } from './perf2_lib.js';
export default async function (T) {
  const { G, sleep, log, cap } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const P = installProf(T), H = helpers(T), S = G.sky, rig = G.rig; await sleep(3);
  const run = async (tag) => { const r = await P.measure(2.5); await log(`SKY ${tag} gpu ${r.gpuAvg} sky ${r.gpu['01_SkyPrePass']} render ${r.gpu['02_RenderPass']}`); };
  for (const view of ['up', 'hub', 'iso']) {
    if (view === 'up') { rig.pitch = -0.3; await sleep(1.5); }
    if (view === 'hub') { rig.pitch = 0.2; await sleep(1.0); }
    if (view === 'iso') { rig.toggleMode(); await sleep(1.5); }
    if (S.cU.uCheck) S.cU.uCheck.value = 1; await run(view + ' check'); await cap(view + '_check');
    if (S.cU.uCheck) S.cU.uCheck.value = 0; await sleep(0.3); await run(view + ' full'); await cap(view + '_full');
    if (S.cU.uCheck) S.cU.uCheck.value = 1; const sc = S.s.clouds; S.s.clouds = 0; await sleep(0.2); await run(view + ' noclouds'); S.s.clouds = sc; await sleep(0.3);
  }
}
