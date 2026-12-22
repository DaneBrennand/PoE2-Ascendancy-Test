// perf_s: hitch hunt - warp to the Sanctum and back, frame-time windows after each warp (worst frame breakdown)
import { installProf, helpers, report } from './perf_lib.js';
export default async function (T) {
  const { G, sleep, log } = T; const P = installProf(T), H = helpers(T);
  await report(T, P, 'hub_load', await P.measure(4, H.orbit));
  for (let i = 0; i < 2; i++) { G.startWarp(); await sleep(1.2); await report(T, P, 'warp' + i + '_' + G.zone, await P.measure(5, H.orbit)); }
}
