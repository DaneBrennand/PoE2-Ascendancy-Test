// boss2_perf: real-time frame cost through the Arbiter's attacks (no captures): per attack avg / p95 / max frame time,
// shader programs before/after (must not grow during the fight). The player is a stationary probe (takes no damage).
import { lib } from './boss2_lib.js';
export default async function (T) {
  const { G, THREE, sleep, frame, log, perf } = T; const L = lib(T); const P = G.player;
  await L.warp(); L.god(true);
  const B = G.boss; L.B = B;
  const think0 = B.think.bind(B); B.think = () => { B.state = 'neutral'; };
  await sleep(1.0);
  const progs0 = G.renderer.info.programs.length;
  const out = [];
  const qs = new URLSearchParams(location.search);
  const list = (qs.get('atk') || 'thrust:3,sweep:3,swoop:9,heaven:9,ire:8,grand:3').split(',').map((s) => { const [k, d] = s.split(':'); return { k, d: +d }; });
  for (const { k, d } of list) {
    B.ground.clear(); B.proj = []; B.ireS = null; B.act = null;
    const bx = L.C.x, bz = L.C.z - 4; B.pos.set(bx, L.C.y, bz); B.yaw = 0;
    L.place(bx, bz + d, Math.PI);
    await frame();
    B.force(k);
    const ts = []; let last = performance.now(); const t0 = last;
    while (performance.now() - t0 < 16000) { await frame(); const n = performance.now(); ts.push(n - last); last = n; if (!B.act && !B.ireS && !B.proj.length && n - t0 > 1500) break; }
    ts.sort((a, b) => a - b);
    out.push([k, ts.length, +(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(2), +ts[Math.floor(ts.length * 0.95)].toFixed(2), +ts[ts.length - 1].toFixed(2)]);
    await log('PERF', k, 'frames', ts.length, 'avg', out[out.length - 1][2], 'p95', out[out.length - 1][3], 'max', out[out.length - 1][4], 'programs', G.renderer.info.programs.length);
    await sleep(0.8);
  }
  await log('programs', progs0, '->', G.renderer.info.programs.length);
}
