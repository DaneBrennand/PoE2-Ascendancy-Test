// boss2_obs: film the Arbiter's attacks frame by frame (fixed 1/60 steps) against a stationary probe player, and log
// the hit geometry: per frame the spear segment's distance to the player's capsule, every strike test, every ground
// mark (telegraph / crater / scar) and every damage call. ?atk=key:dist,... ?view=side|high|game ?every=6 ?ph=2
import { lib } from './boss2_lib.js';
export default async function (T) {
  const { G, THREE, sleep, frame, log } = T; const L = lib(T); const P = G.player, C = G.combat;
  const qs = new URLSearchParams(location.search);
  const list = (qs.get('atk') || 'thrust:3,sweep:3').split(',').map((s) => { const [k, d] = s.split(':'); return { k, d: +(d || 3) }; });
  const view = qs.get('view') || 'side', every = +(qs.get('every') || 6), cap0 = +(qs.get('cap0') || 0), ph = +(qs.get('ph') || 1);
  await L.warp(); L.god(true);
  const B = G.boss; L.B = B; const progs0 = G.renderer.info.programs.length;
  const V = () => new THREE.Vector3();
  // log ground marks + strikes + detonations
  const ev = []; const g = B.ground;
  for (const k of ['telegraph', 'crater', 'scar', 'slashMark']) { const f = g[k].bind(g); g[k] = (p, R, ...a) => { ev.push([k, +(B.act ? B.act.t : -1).toFixed(3), +p.x.toFixed(2), +p.z.toFixed(2), +(+R).toFixed(2), a.map((x) => +(+x).toFixed(2))]); return f(p, R, ...a); }; }
  const st = B.strike.bind(B); B.strike = (dmg, o) => { const r = st(dmg, o); ev.push(['strike', +(B.act ? B.act.t : -1).toFixed(3), r, JSON.stringify(o)]); return r; };
  const dt0 = B.detonate.bind(B); B.detonate = (c, R, dmg, big) => { const P2 = P.pos; ev.push(['detonate', +(B.act ? B.act.t : -1).toFixed(3), +c.x.toFixed(2), +c.z.toFixed(2), R, 'pd', +Math.hypot(P2.x - c.x, P2.z - c.z).toFixed(2)]); return dt0(c, R, dmg, big); };
  const think0 = B.think.bind(B);
  for (const k of ['lane']) { if (!g[k]) continue; const f = g[k].bind(g); g[k] = (a, b, hw, dur, I) => { ev.push([k, +(B.act ? B.act.t : -1).toFixed(3), +a.x.toFixed(2), +a.z.toFixed(2), +b.x.toFixed(2), +b.z.toFixed(2), hw, +dur.toFixed(3)]); return f(a, b, hw, dur, I); }; } let allowThink = false; B.think = (dt) => { if (allowThink) think0(dt); else { B.state = 'neutral'; } };
  if (ph === 2) { B.force('thrust'); B.act = null; B.phase = 2; B.finishPhase(); B.wrath = 1; G.arena.U.uCorrupt.value = 1; }
  const seg = (p0, p1, q0, q1) => { // closest distance between segments
    const d1 = p1.clone().sub(p0), d2 = q1.clone().sub(q0), r = p0.clone().sub(q0); const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r); let s, t;
    const c = d1.dot(r), b = d1.dot(d2), den = a * e - b * b; s = den > 1e-9 ? THREE.MathUtils.clamp((b * f - c * e) / den, 0, 1) : 0; t = (b * s + f) / e;
    if (t < 0) { t = 0; s = THREE.MathUtils.clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = THREE.MathUtils.clamp((b - c) / a, 0, 1); }
    return p0.clone().addScaledVector(d1, s).distanceTo(q0.clone().addScaledVector(d2, t)); };
  const perf = []; let n = 0;
  for (const { k, d } of list) {
    // stage: the boss at C-(0,0,4), the player d metres in front of him
    g.clear(); B.proj = []; B.ireS = null; B.act = null;
    const bx = L.C.x, bz = L.C.z - 4; B.pos.set(bx, L.C.y, bz); B.yaw = 0; B.hover = 0;
    L.place(bx, bz + d, Math.PI);
    const mid = new THREE.Vector3(bx, 1.2, bz + d * 0.5);
    const pz = bz + d;
    L.view = view === 'high' ? { eye: mid.clone().add(new THREE.Vector3(7, 11, -2)), at: mid.clone(), fov: 50 } : view === 'side' ? { eye: mid.clone().add(new THREE.Vector3(10.5 + d * 0.3, 2.6, 1.5)), at: mid.clone().setY(1.4), fov: 50 } : view === 'near' ? { eye: new THREE.Vector3(bx + 4.5, 4.2, pz + 5.5), at: new THREE.Vector3(bx, 0.6, pz - 1.5), fov: 55 } : null;
    L.hold(true); await frame();
    if (k === 'phase') { B.force('thrust'); B.act = null; B.state = 'neutral'; B.startPhase(); } else B.force(k);
    if (ph === 2) { B.phase = 2; B.wrath = 1; }
    const fr = []; ev.length = 0; L.hits.length = 0; let f = 0, done = -1;
    const t0 = performance.now();
    for (; f < 60 * 16; f++) {
      await L.step(1);
      const p0 = V(), p1 = V(); B.spearSeg(p0, p1);
      const q0 = new THREE.Vector3(P.pos.x, P.pos.y + 0.25, P.pos.z), q1 = new THREE.Vector3(P.pos.x, P.pos.y + 1.65, P.pos.z);
      fr.push([+(B.act ? B.act.t : -1).toFixed(3), +seg(p0, p1, q0, q1).toFixed(2), +p1.x.toFixed(2), +p1.y.toFixed(2), +p1.z.toFixed(2), +B.pos.x.toFixed(2), +B.pos.z.toFixed(2), +B.hover.toFixed(2), B.ireS ? B.ireS.stage : -1, +B.target.pos.y.toFixed(2), +(G.fx.hitstop || 0).toFixed(3)]);
      if (B.act && B.act.slamC && !B.act._lg && B.act.t >= 3.92) { B.act._lg = 1; ev.push(['slamCheck', +B.act.t.toFixed(3), 'pred', +B.act.slamC.x.toFixed(2), +B.act.slamC.z.toFixed(2), 'tip', +p1.x.toFixed(2), +p1.z.toFixed(2)]); }
      if (B.ireS && B.ireS.stage === 1 && f % 10 === 0) ev.push(['ire', +B.ireS.t.toFixed(2), 'reach', +(B.ireS.reach || 0).toFixed(2), 'dist', +B.dist().toFixed(2)]);
      if (f % every === 0 && f >= cap0) await L.snap(`${String(n).padStart(2, '0')}_${k}_${String(f).padStart(4, '0')}`, 640);
      if (done < 0 && !B.act && !B.ireS && !B.proj.length && !B._blink) done = f;
      if (done >= 0 && f > done + 40) break;
    }
    perf.push([k, f, ((performance.now() - t0) / f).toFixed(1) + 'ms/f']);
    await log('ATTACK', k, 'dist', d, 'frames', f);
    await log('EV', JSON.stringify(ev));
    await log('HITS', JSON.stringify(L.hits));
    await log('FR', JSON.stringify(fr));
    n++;
  }
  L.hold(false);
  await log('perf', JSON.stringify(perf));
  await log('programs', progs0, '->', G.renderer.info.programs.length);
}
