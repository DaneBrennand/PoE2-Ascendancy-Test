// flames: the Ascension's burn - flames cling to the outfit, only embers drift; gameplay cam + side + front
export default async function (T) {
  const { G, frame, cap, log } = T;
  const A = G.ascend, P = G.player, R = G.rig;
  const view = (yo, d, pt) => { R.yaw = P.yaw + yo; R.dist = d; R.pitch = pt; R.recenterT = 0; };
  for (const [tag, yo, d, pt] of [['G', 0, 4.5, 0.3], ['S', Math.PI / 2, 4.2, 0.1], ['F', Math.PI * 0.9, 4.0, 0.05]]) {
    if (!P.human) { A.reset(); for (let i = 0; i < 20; i++) await frame(); }
    for (let i = 0; i < 30; i++) { view(yo, d, pt); await frame(); }
    window.__timeScale = 0.15; A.start(); A.flRej = 0; let n = 0, next = 0.6;
    while (A.active && n < 14) { view(yo, d, pt); await frame(); if (A.t >= next) { await cap(`${tag}_${String(n).padStart(2, '0')}_t${A.t.toFixed(2)}`); n++; next += 0.18; } }
    window.__timeScale = 1; while (A.active) await frame();
    await log(tag, 'frames', n, 'off-body flame samples rejected', A.flRej);
  }
}
