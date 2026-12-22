// detransform2 fx: (1) Ascension flames - cloth burns orange at its front, flames on the bared flesh flash white-hot then
// turn cyan ghostflame, orange / cyan embers; frame-exact (60 fps steps, time held for each capture), front + 3/4 close.
// (2) Revert blood streams spiralling back in (close + gameplay cam).
export default async function (T) {
  const { G, frame, cap, log } = T;
  const A = G.ascend, P = G.player, R = G.rig;
  const base = location.href.replace(/index\.html.*$/, ''); const TM = await import(new URL('src/transform.js', base).href), TL = TM.TL;
  const view = (yo, d, pt) => { R.yaw = P.yaw + yo; R.dist = d; R.pitch = pt; R.recenterT = 0; };
  const step = async (yo, d, pt) => { window.__fixedDt = 1 / 60; view(yo, d, pt); await frame(); };
  const shot = async (nm, yo, d, pt) => { window.__fixedDt = 0; view(yo, d, pt); await frame(); await cap(nm); };
  async function asc(tag, yo, d, pt, t0, t1, dtc) {
    if (!P.human) { A.reset(); for (let i = 0; i < 20; i++) await frame(); }
    for (let i = 0; i < 30; i++) { view(yo, d, pt); await frame(); }
    A.start(); A.flRej = 0; let n = 0, next = t0;
    while (A.active && A.t < t1) { await step(yo, d, pt); if (A.t >= next) { await shot(`${tag}_${String(n).padStart(2, '0')}_t${(A.t - TL.BURST).toFixed(2)}`, yo, d, pt); n++; next += dtc; } }
    window.__fixedDt = undefined; while (A.active) await frame();
    await log(tag, 'frames', n, 'off-body rejected', A.flRej);
  }
  await asc('F', Math.PI * 0.92, 2.7, 0.08, TL.ignite[0] + 0.3, TL.BURST + 0.7, 0.1);   // front
  await asc('Q', Math.PI * 0.6, 2.4, 0.15, TL.BURST - 0.9, TL.BURST + 0.5, 0.1);       // 3/4 close
  for (const [tag, yo, d, pt] of [['RB', 0.5, 3.0, 0.15], ['RG', 0, 6.0, 0.4]]) {
    for (let i = 0; i < 200 && !A.canRevert(); i++) await frame();
    for (let i = 0; i < 20; i++) { view(yo, d, pt); await frame(); }
    const ok = A.revert(); let n = 0, next = 0.05;
    while (A.reverting && A.t < 1.6) { await step(yo, d, pt); if (A.t >= next) { await shot(`${tag}_${String(n).padStart(2, '0')}_t${A.t.toFixed(2)}`, yo, d, pt); n++; next += 0.1; } }
    window.__fixedDt = undefined; while (A.reverting) await frame();
    await log(tag, 'revert', ok, 'frames', n);
    if (tag === 'RB') { A.start(); while (A.active) await frame(); }
  }
}
