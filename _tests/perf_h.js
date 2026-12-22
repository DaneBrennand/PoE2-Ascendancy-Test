// perf_h: hitch check WITHOUT the profiler (plain rAF frame times): after load, after warps; frames > 40 ms listed
export default async function (T) {
  const { G, sleep, log, frame } = T;
  const win = async (tag, secs) => { const ts = []; let last = performance.now(); const end = last + secs * 1000; const big = [];
    while (performance.now() < end) { await frame(); const n = performance.now(); const d = n - last; ts.push(d); if (d > 40) big.push(`#${ts.length}:${d.toFixed(0)}`); last = n; }
    ts.sort((a, b) => a - b); await log(tag, 'n', ts.length, 'avg', (ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(2), 'p95', ts[Math.floor(ts.length * 0.95)].toFixed(1), 'max', ts[ts.length - 1].toFixed(1), 'hitches>40ms', big.join(' ')); };
  await win('after_load', 5);
  for (let i = 0; i < 3; i++) { G.startWarp(); await win('warp' + i, 5); }
}
