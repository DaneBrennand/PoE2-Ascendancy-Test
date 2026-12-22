// ghostnova: the ghost-flame nova at the ascension's burst (gameplay cam + side), dense around the burst
export default async function (T) {
  const { G, sleep, frame, cap, log, perf } = T;
  const A = G.ascend, P = G.player, R = G.rig;
  const progs0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  const view = (yo, d, pt) => { R.yaw = P.yaw + yo; R.dist = d; R.pitch = pt; R.recenterT = 0; };
  async function run(tag, yo, d, pt) {
    for (let i = 0; i < 40; i++) { view(yo, d, pt); await frame(); }
    window.__timeScale = 0.08; A.start(); let n = 0, next = 0;
    while (A.active && n < 40) { view(yo, d, pt); await frame(); const dense = A.t > 1.85 && A.t < 2.7; if (A.t >= next || dense) { await cap(`${tag}_${String(n).padStart(2, '0')}_t${A.t.toFixed(2)}`); n++; next = A.t + (dense ? 0 : 0.3); } }
    window.__timeScale = 1; while (A.active) await frame(); for (let i = 0; i < 30; i++) await frame();
    await log(tag, 'frames', n, 'nova live', !!(G.fx.cx && G.fx.cx.novaS));
    A.reset(); for (let i = 0; i < 30; i++) await frame();
  }
  await run('N', 0.0, 4.5, 0.3);           // gameplay camera
  await run('S', Math.PI / 2, 5.5, 0.12);  // side
  await log('perf after', await perf(1.5));
  const nw = G.renderer.info.programs.filter((p) => !progs0.has(p.cacheKey)).map((p) => p.name);
  await log('new programs during play', nw.length, JSON.stringify(nw));
}
