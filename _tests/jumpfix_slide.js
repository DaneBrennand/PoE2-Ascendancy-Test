// jumpfix: foot slide at jump take-off (pressed mid-stride, either foot planted) and through the landing settle.
// Per frame, per foot: toe joint and heel (sole point under the ankle) world positions. A point is "down" while it is
// within 4 cm of the ground under it (and the body is not airborne); slide = largest horizontal travel of the point
// from where it first touched within one continuous down-run (>= 3 frames). Split into take-off (before the first
// airborne frame) and landing (after touchdown). Lifted steps: per step, the peak toe/heel height.
export default async function (T) {
  const { G, THREE, sleep, frame, log, key } = T; const P = G.player, W = G.world, rig = G.rig;
  const progs0 = G.renderer.info.programs.length;
  await log('human', !!P.human);
  const tp = (x, y, z, yaw, behind = true) => { const p = new THREE.Vector3(x, y, z); const dp = new THREE.Vector3().subVectors(p, P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + (behind ? Math.PI : Math.PI / 2); rig.pitch = 0.12; };
  let rec = null; const v = new THREE.Vector3(), q = new THREE.Quaternion(), hv0 = new THREE.Vector3(0, -0.085, 0);
  const shL = P.J ? P.J('L_shoulder_jntBnd') : null, shR = P.J ? P.J('R_shoulder_jntBnd') : null, thL = P.J ? P.J('L_thigh_jntBnd') : null, thR = P.J ? P.J('R_thigh_jntBnd') : null;
  const yawOf = (a, b) => { const p = a.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3())); const f = new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw)); const r = new THREE.Vector3(-f.z, 0, f.x); return Math.atan2(p.dot(f), p.dot(r)) * 57.3; };
  const tick = () => { if (rec && shL) { rec.tw = rec.tw || []; rec.tw.push(Math.round(yawOf(shL, shR)) + '/' + Math.round(yawOf(thL, thR))); }
    if (rec) { const r = { y: P.pos.y, key: P.action ? P.action.key.split('/').pop() : '-', at: P.action ? +P.action.t.toFixed(2) : 0, air: P.jumpAir ? 1 : 0, pm: (P.planterMode || '-')[0] };
      for (const s of ['L', 'R']) { const b = P.b[s], F = P.feet[s];
        b.toe.getWorldPosition(v); r['t' + s] = [v.x, v.y, v.z, W.groundAt(v.x, v.z, v.y + 0.3).y];
        b.ankle.getWorldPosition(v); b.ankle.getWorldQuaternion(q); const h = (F.hv || hv0).clone().applyQuaternion(q).add(v); r['h' + s] = [h.x, h.y, h.z, W.groundAt(h.x, h.z, h.y + 0.3).y];
        r['k' + s] = (F.lock ? 'L' : '-') + (F.step ? 'S' : F.rstep ? 'R' : '') + (F.phase ? F.phase[0] : '') + (+F.w).toFixed(1); }
      rec.push(r); } requestAnimationFrame(tick); };
  tick();
  const analyse = (name) => {
    const out = { name }; const iAir = rec.findIndex((r) => r.air); let iLand = -1; if (iAir >= 0) for (let i = iAir; i < rec.length; i++) if (!rec[i].air) { iLand = i; break; }
    out.n = rec.length; out.apex = +(Math.max(...rec.map((r) => r.y)) - rec[0].y).toFixed(2); out.airT = iLand > 0 ? iLand - iAir : -1; out.air = iAir; out.land = iLand;
    for (const s of ['L', 'R']) for (const pt of ['t', 'h']) {
      const k = pt + s; let run = null; const worst = { pre: 0, land: 0 }, tr = {};
      for (let i = 0; i < rec.length; i++) { const r = rec[i]; const [x, y, z, g] = r[k]; const down = !r.air && y - g < 0.04 && y - g > -0.03;   // (a point >3 cm below the surface under it is a ground-query artefact at a block / stair edge)
        if (down && run && Math.abs(g - run.g) > 0.05) run = null;   // ground under the point changed (step / block edge): a new contact
        if (down) { if (!run) run = { x, z, g, n: 0, i0: i, tr: [] }; run.n++; const d = Math.hypot(x - run.x, z - run.z);
          run.tr.push(i + ':' + r.key + '@' + r.at + ':' + r['k' + s] + r.pm + ':d' + (d * 100).toFixed(1) + ':h' + ((y - g) * 100).toFixed(1));
          const ph = (iAir < 0 || i < iAir) ? 'pre' : 'land';
          if (run.n >= 3 && d > worst[ph]) { worst[ph] = d; { const L = run.tr, st = Math.max(1, Math.ceil(L.length / 22)); tr[ph] = L.filter((_, j) => j % st === 0 || j === L.length - 1).join(' '); } } } else run = null; }
      out[k] = [+(worst.pre * 100).toFixed(1), +(worst.land * 100).toFixed(1)]; if (worst.pre > 0.02) out[k + '_preTr'] = tr.pre; if (worst.land > 0.02) out[k + '_landTr'] = tr.land;
    }
    // landing steps: lifted segments of a foot after touchdown (toe and heel both above 4 cm at some point), peak lift
    if (iLand >= 0) for (const s of ['L', 'R']) { const segs = []; let seg = null;
      for (let i = iLand; i < rec.length; i++) { const r = rec[i]; const ht = r['t' + s][1] - r['t' + s][3], hh = r['h' + s][1] - r['h' + s][3]; const up = Math.min(ht, hh) > 0.01;
        if (up) { if (!seg) seg = { i0: i, pk: 0, x0: r['h' + s][0], z0: r['h' + s][2] }; seg.pk = Math.max(seg.pk, Math.min(ht, hh)); seg.x1 = r['h' + s][0]; seg.z1 = r['h' + s][2]; }
        else if (seg) { segs.push('@' + (seg.i0 - iLand) + ' lift' + (seg.pk * 100).toFixed(1) + ' move' + (Math.hypot(seg.x1 - seg.x0, seg.z1 - seg.z0) * 100).toFixed(1)); seg = null; } }
      if (seg) segs.push('@' + (seg.i0 - iLand) + ' lift' + (seg.pk * 100).toFixed(1) + ' (open)');
      out['steps' + s] = segs.join(' '); }
    out.keys = [...new Set(rec.map((r) => r.key))].join('>'); if (rec.tw) out.twist = rec.tw.filter((_, i) => i % 6 === 0).join(' ');
    return out;
  };
  // waits (max secs) until exactly `side` is planted and the other foot is mid-swing (planter lock)
  const waitPhase = async (side, secs = 1.2) => { const o = side === 'L' ? 'R' : 'L'; const t0 = performance.now();
    while (performance.now() - t0 < secs * 1000) { await frame(); const F = P.feet[side], Fo = P.feet[o];
      if (F.lock && !Fo.lock && (P.b[o].toe.getWorldPosition(v).y - W.groundAt(v.x, v.z, v.y + 0.3).y) > 0.05) return true; }
    return false; };
  const all = [];
  const run = async (name, setup, side, secs, release) => {
    await setup(); let ok = true; if (side) ok = await waitPhase(side);
    rec = []; P.jump(); const t0 = performance.now();
    while (performance.now() - t0 < secs * 1000) await frame();
    const res = analyse(name + (side ? '_' + side : '')); res.phaseOk = ok; rec = null; if (release) release(); all.push(res); await log(JSON.stringify(res)); await sleep(0.6); };
  const S = { x: -24, y: -6.4, z: 39 };
  const up = () => { for (const k of ['KeyW', 'ShiftLeft', 'ControlLeft']) key(k, false); };
  if (P.stance !== 'dual') { P.trySwap(); await sleep(1.0); }
  await run('stand', async () => { tp(S.x, S.y, S.z, Math.PI); await sleep(0.8); }, null, 2.0);
  for (const side of ['L', 'R']) await run('walk', async () => { tp(S.x, S.y, S.z - 1, Math.PI); await sleep(0.7); key('KeyW'); key('ControlLeft'); await sleep(0.9); }, side, 2.2, up);
  for (const side of ['L', 'R']) await run('run', async () => { tp(S.x, S.y, S.z - 1, Math.PI); await sleep(0.7); key('KeyW'); await sleep(1.1); }, side, 2.0, up);
  for (const side of ['L', 'R']) await run('sprint', async () => { tp(S.x, S.y, S.z - 2, Math.PI); await sleep(0.7); key('KeyW'); key('ShiftLeft'); await sleep(1.4); }, side, 2.0, up);
  for (const side of ['L', 'R']) await run('stairs', async () => { tp(-24, W.groundAt(-24, 23.5, 0).y, 23.5, Math.PI); await sleep(0.7); key('KeyW'); await sleep(0.7); }, side, 2.0, up);
  let ez = 34; for (let z = 34; z > 30; z -= 0.02) { if (W.groundAt(14, z, 0).y > -6.0) { ez = z; break; } }
  const topY = W.groundAt(14, 31, 0).y;
  for (const side of ['L', 'R']) await run('offblock', async () => { tp(14, topY, ez - 1.25, 0); await sleep(0.7); key('KeyW'); key('ControlLeft'); await sleep(0.25); }, side, 2.2, up);
  for (const side of ['L', 'R']) await run('ontoblock', async () => { tp(14, -6.4, ez + 1.4, Math.PI); await sleep(0.7); key('KeyW'); key('ControlLeft'); await sleep(0.5); }, side, 2.2, up);
  const sum = all.map((r) => r.name + ' apex ' + r.apex + ' pre[tL ' + r.tL[0] + ' hL ' + r.hL[0] + ' tR ' + r.tR[0] + ' hR ' + r.hR[0] + '] land[tL ' + r.tL[1] + ' hL ' + r.hL[1] + ' tR ' + r.tR[1] + ' hR ' + r.hR[1] + '] stepsL ' + (r.stepsL || '') + ' | stepsR ' + (r.stepsR || '') + (r.phaseOk === false ? ' PHASE?' : ''));
  await log('SUMMARY\n' + sum.join('\n'));
  await log('programs new', G.renderer.info.programs.length - progs0);
}
