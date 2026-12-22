// perf_bh: Berserk hitch check WITHOUT the profiler (plain rAF frame times): transform, idle, attack chains + waves, World Splitter t3
import { helpers } from './perf_lib.js';
export default async function (T) {
  const { G, sleep, log, frame } = T; const H = helpers(T), Pl = G.player, bz = G.bz;
  const win = async (tag, secs, during) => { const ts = []; let last = performance.now(); const end = last + secs * 1000; const big = [];
    while (performance.now() < end) { if (during) during(); await frame(); const n = performance.now(); const d = n - last; ts.push(d); if (d > 34) big.push(`#${ts.length}:${d.toFixed(0)}`); last = n; }
    ts.sort((a, b) => a - b); await log('HB', tag, 'n', ts.length, 'avg', (ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(2), 'p95', ts[Math.floor(ts.length * 0.95)].toFixed(1), 'p99', ts[Math.floor(ts.length * 0.99)].toFixed(1), 'max', ts[ts.length - 1].toFixed(1), 'hitches>34ms', big.join(' ')); };
  const p0 = G.renderer.info.programs.length;
  if (Pl.human) { G.char.setHuman(false); await sleep(1); }
  await win('bone_attacks', 4, H.attackSpam(3, true));
  bz.ready = true; bz.meter = 1; Pl.startAction(Pl.stance + '/berserk', { blendIn: 0.15 }); const keep = () => { if (bz.active) bz.timer = 10; };
  await win('berserk_transform', 4, keep);
  await win('berserk_idle', 3, () => { keep(); H.orbit(); });
  H.run(true); await win('berserk_run', 3, () => { keep(); H.orbit(); }); H.run(false);
  await win('berserk_attacks_waves', 8, () => { keep(); H.attackSpam(3, true)(); });
  await sleep(1); keep();
  if (Pl.stance !== 'gs') { Pl.trySwap(); for (let i = 0; i < 30; i++) { keep(); await sleep(0.05); } await sleep(1.2); }
  const od = Pl.input.down.bind(Pl.input); let hold = true; Pl.input.down = (b) => (b === 'heavy' ? hold : od(b));
  Pl.startAction('gs/splitter', { btn: 'heavy' }); const a = Pl.action;
  for (let i = 0; i < 200 && a && !(a.charge && a.charge.tier >= 3); i++) { keep(); await sleep(0.05); }
  hold = false; await win('berserk_splitter_t3', 5, keep); Pl.input.down = od;
  bz.timer = 0.01; await win('berserk_revert', 4);
  await log('programs start', p0, 'end', G.renderer.info.programs.length);
}
