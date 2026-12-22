// novacmp: the Ascension's ghostflame nova vs the Berserk ignition nova, same camera, frame-exact at matching nova ages
export default async function (T) {
  const { G, sleep, frame, cap, log, perf } = T;
  const A = G.ascend, P = G.player, R = G.rig, cx = G.fx.cx, bz = G.bz;
  const progs0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  const view = (yo, d, pt) => { R.yaw = P.yaw + yo; R.dist = d; R.pitch = pt; R.recenterT = 0; };
  const AGES = [0.03, 0.08, 0.14, 0.22, 0.32, 0.45, 0.62, 0.85];
  async function strip(tag, yo, d, pt) {   // nova just launched: step frame-exact to each age and capture
    let i = 0; const seen = cx.novaS;
    for (const at of AGES) {
      let g = 0; while (cx.novaS === seen && cx.novaS && cx.novaS.t < at && g++ < 400) { window.__fixedDt = 1 / 120; view(yo, d, pt); await frame(); }
      window.__fixedDt = 0; view(yo, d, pt); await cap(`${tag}_${String(i++).padStart(2, '0')}_a${at.toFixed(2)}`);
    }
    await log(tag, 'R at end', cx.novaS ? cx.novaS.R.toFixed(2) : 'done');
  }
  async function ascendTo(yo, d, pt) {
    for (let i = 0; i < 30; i++) { view(yo, d, pt); await frame(); }
    window.__fixedDt = 1 / 60; A.start(); let g = 0; while (!cx.novaS && g++ < 2000) { view(yo, d, pt); await frame(); }
    await log('ascension nova at A.t', A.t.toFixed(2));
  }
  async function finishAsc() { window.__fixedDt = undefined; while (A.active) await frame(); for (let i = 0; i < 30; i++) await frame(); }
  await ascendTo(0, 6, 0.32); await strip('G', 0, 6, 0.32); await finishAsc();   // ghost: gameplay-ish cam
  await log('back to human for a 2nd view'); A.reset(); for (let i = 0; i < 30; i++) await frame();
  await ascendTo(2.6, 5, 0.12); await strip('GF', 2.6, 5, 0.12); await finishAsc();   // ghost: front 3/4
  // Berserk ignition nova, same gameplay cam
  for (let i = 0; i < 11; i++) bz.addSwing(); await sleep(1.0);
  window.__fixedDt = 1 / 60; P.startAction(P.stance + '/berserk', { blendIn: 0.15 });
  let g = 0; while (!(bz.active && cx.novaS) && g++ < 2000) { view(0, 6, 0.32); await frame(); }
  await log('berserk nova', !!cx.novaS);
  await strip('B', 0, 6, 0.32);
  window.__fixedDt = undefined; await sleep(1.0);
  await log('perf', await perf(1.5));
  const nw = G.renderer.info.programs.filter((p) => !progs0.has(p.cacheKey)).map((p) => p.name);
  await log('new programs during play', nw.length, JSON.stringify(nw));
}
