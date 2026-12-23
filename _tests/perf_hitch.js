// perf_hitch: frame-time distribution from rAF timestamps (no instrumentation), and the spacing of the long frames
// (a periodic system shows up as a fixed period)
export default async function (T) {
  const { G, sleep, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  await sleep(4);
  const run = async (tag, secs) => {
    const ts = []; await new Promise((res) => { const t0 = performance.now(); const f = (t) => { ts.push(t); if (t - t0 < secs * 1000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    const d = []; for (let i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
    const s = [...d].sort((a, b) => a - b), q = (p) => s[Math.floor(s.length * p)].toFixed(2);
    const hist = {}; for (const x of d) { const b = x < 7.5 ? '<7.5' : x < 9 ? '7.5-9' : x < 12 ? '9-12' : x < 17.5 ? '12-17.5' : x < 25 ? '17.5-25' : x < 40 ? '25-40' : '40+'; hist[b] = (hist[b] || 0) + 1; }
    const longI = []; for (let i = 0; i < d.length; i++) if (d[i] > 12) longI.push(i);
    const gaps = []; for (let i = 1; i < longI.length; i++) gaps.push(longI[i] - longI[i - 1]);
    await log(`HITCH ${tag} n ${d.length} avg ${(d.reduce((a, b) => a + b, 0) / d.length).toFixed(2)} p50 ${q(0.5)} p90 ${q(0.9)} p95 ${q(0.95)} p99 ${q(0.99)} max ${s[s.length - 1].toFixed(1)} hist ${JSON.stringify(hist)}`);
    await log(`  long frames at ${longI.slice(0, 40).join(',')}`);
    await log(`  long gaps ${gaps.slice(0, 40).join(',')}`);
    await log(`  first 60 dts ${d.slice(0, 60).map((x) => x.toFixed(1)).join(' ')}`);
  };
  await run('hub_still', 6);
  G.rig.toggleMode(); await sleep(2); await run('iso_still', 6); G.rig.toggleMode(); await sleep(2);
}
