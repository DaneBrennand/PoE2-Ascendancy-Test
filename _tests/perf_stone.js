// perf_stone: the gridded point-in-stone test must answer exactly like the all-shapes one (random points over the map,
// all the margins used), and how much faster it is
export default async function (T) {
  const { G, sleep, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true); await sleep(2);
  const W = G.world; let bad = 0, n = 0, inside = 0; const pts = [];
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const s of W.solids) { x0 = Math.min(x0, s.bounds[0]); x1 = Math.max(x1, s.bounds[1]); z0 = Math.min(z0, s.bounds[2]); z1 = Math.max(z1, s.bounds[3]); }
  for (let i = 0; i < 60000; i++) pts.push([x0 - 5 + Math.random() * (x1 - x0 + 10), -2 + Math.random() * 30, z0 - 5 + Math.random() * (z1 - z0 + 10), [0.25, 0.3, 0.6, 0][i % 4]]);
  for (const [x, y, z, m] of pts) { const a = W.inStone(x, y, z, m), b = W._inStoneAll(x, y, z, m); n++; if (a) inside++; if (a !== b) { bad++; if (bad < 6) await log('MISMATCH', x.toFixed(2), y.toFixed(2), z.toFixed(2), m, a, b); } }
  let t = performance.now(); for (const [x, y, z, m] of pts) W.inStone(x, y, z, m); const tg = performance.now() - t;
  t = performance.now(); for (const [x, y, z, m] of pts) W._inStoneAll(x, y, z, m); const ta = performance.now() - t;
  await log(`STONE n ${n} inside ${inside} mismatches ${bad}  grid ${tg.toFixed(1)} ms  all ${ta.toFixed(1)} ms  (x ${(ta / tg).toFixed(1)})  solids ${W.solids.length} occ ${W.occShapes.length}`);
}
