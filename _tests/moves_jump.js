// moves: jump on flat ground (standing, walking hop, running), onto a 0.8 m block, off it, up the stairs.
// Logs: take-off/landing heights, airtime, apex, per-foot slide while planted (toe within 4 cm of the ground, not airborne),
// new shader programs (must stay 0). Frames from the side.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T; const P = G.player, W = G.world, rig = G.rig;
  const progs0 = G.renderer.info.programs.length;
  const plays = {}; if (G.audio && G.audio.play) { const op = G.audio.play.bind(G.audio); G.audio.play = (n, o) => { plays[n] = (plays[n] || 0) + 1; return op(n, o); }; const ol = G.audio.loop.bind(G.audio); G.audio.loop = (k, n, t, o) => { if (t > 0) plays['loop:' + n] = (plays['loop:' + n] || 0) + 1; return ol(k, n, t, o); }; }
  const tp = (x, y, z, yaw, behind = false) => { const p = new THREE.Vector3(x, y, z); const dp = new THREE.Vector3().subVectors(p, P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + (behind ? Math.PI : Math.PI / 2); rig.pitch = 0.12; };
  // per-frame recorder
  let rec = null; const v = new THREE.Vector3();
  const tick = () => { if (rec) { const r = { t: performance.now() / 1000, key: P.action ? P.action.key : '-', air: P.jumpAir ? 1 : 0, y: P.pos.y, cy: G.camera.position.y, at: P.action ? +P.action.t.toFixed(3) : 0, pm: P.planterMode, pw: +P.planterW.toFixed(2) };
      for (const s of ['L', 'R']) { P.b[s].toe.getWorldPosition(v); r[s] = [v.x, v.y, v.z, W.groundAt(v.x, v.z, v.y + 0.3).y]; { const A = P.b[s].ankle.getWorldPosition(new THREE.Vector3()); r['A' + s] = [A.x, A.z, P.feet[s].pos.x, P.feet[s].pos.z]; } r['k' + s] = (P.feet[s].lock ? 'L' : '-') + (P.feet[s].step || P.feet[s].rstep ? 'S' : '') + (P.feet[s].phase ? P.feet[s].phase[0] : '') + (+P.feet[s].w).toFixed(1); }  rec.push(r); } requestAnimationFrame(tick); };
  tick();
  const analyse = (name) => {
    const out = { name }; let apex = -1e9, y0 = rec[0].y, tAir0 = null, tAir1 = null;
    for (const r of rec) { apex = Math.max(apex, r.y); if (r.air && tAir0 === null) tAir0 = r.t; if (!r.air && tAir0 !== null && tAir1 === null) tAir1 = r.t; }
    out.apex = +(apex - y0).toFixed(2); { let ca = -1e9; for (const r of rec) ca = Math.max(ca, r.cy); out.camRise = +(ca - rec[0].cy).toFixed(2); } out.airtime = tAir1 && tAir0 ? +(tAir1 - tAir0).toFixed(2) : null; out.endY = +rec[rec.length - 1].y.toFixed(2);
    for (const s of ['L', 'R']) { let worst = 0, run = null, where = '';
      for (const r of rec) { const [x, y, z, g] = r[s]; const down = !r.air && y - g < 0.04;
        if (down) { if (!run) run = { x, z, n: 0, k: r.key, tr: [], ax: r['A' + s][0], az: r['A' + s][1] }; run.n++; const d = Math.hypot(x - run.x, z - run.z); run.tr.push(r.key.split('/').pop() + '@' + r.at + ':' + r['k' + s] + ':' + r.pm[0] + r.pw + ':d' + (d * 100).toFixed(1) + ':h' + ((y - g) * 100).toFixed(1) + ':a' + (Math.hypot(r['A' + s][0] - run.ax, r['A' + s][1] - run.az) * 100).toFixed(1) + ':p' + (Math.hypot(r['A' + s][2] - r['A' + s][0], r['A' + s][3] - r['A' + s][1]) * 100).toFixed(1)); if (run.n >= 3 && d > worst) { worst = d; where = r.key; out['trace' + s] = run.tr.slice(0, 16).join(' '); } } else run = null; }
      out['slide' + s] = +(worst * 100).toFixed(1) + 'cm@' + where; }
    out.keys = [...new Set(rec.map((r) => r.key))].join('>');
    return out;
  };
  const run = async (name, setup, act, secs, caps = []) => {
    await setup(); await sleep(0.6); rec = []; const t0 = performance.now() / 1000;
    const pending = caps.slice();
    act();
    while (performance.now() / 1000 - t0 < secs) { await frame(); const el = performance.now() / 1000 - t0; if (pending.length && el >= pending[0]) { pending.shift(); cap(name + '_' + el.toFixed(2)); await frame(); await frame(); } }
    const res = analyse(name); rec = null; await log(JSON.stringify(res)); return res;
  };
  const S = { x: -24, y: -6.4, z: 39 };
  // 1. standing jump (flat), both stances
  for (const st of ['dual', 'gs']) {
    await run('stand_' + st, async () => { tp(S.x, S.y, S.z, Math.PI); if (P.stance !== st) { P.trySwap(); await sleep(1.0); } }, () => P.jump(), 2.2);
  }
  // 2. running jump (sprint), dual
  if (P.stance !== 'dual') { P.trySwap(); await sleep(1.0); }
  await run('run', async () => { tp(S.x, S.y, S.z - 2, Math.PI, true); await sleep(0.2); key('KeyW'); key('ShiftLeft'); await sleep(1.6); }, () => P.jump(), 1.8);
  await sleep(0.6); key('KeyW', false); key('ShiftLeft', false); await sleep(0.8);
  // 3. walking hop onto the 0.8 m block at (14, 31), from the +z side
  let ez = 34; for (let z = 34; z > 30; z -= 0.02) { if (W.groundAt(14, z, 0).y > -6.0) { ez = z; break; } }
  await log('block edge z', ez.toFixed(2), 'top', W.groundAt(14, ez - 0.3, 0).y.toFixed(2));
  await run('onto_block', async () => { tp(14, -6.4, ez + 0.95, Math.PI, true); await sleep(0.3); }, () => { key('KeyW'); G.input.update(0); P.jump(); setTimeout(() => key('KeyW', false), 700); }, 2.0);
  key('KeyW', false); await sleep(1.0);
  await log('on block: y', P.pos.y.toFixed(2));
  // 4. off the block (jump forward down to the floor)
  await run('off_block', async () => { tp(14, W.groundAt(14, 31, 0).y, 31, 0, true); await sleep(0.3); key('KeyW'); key('ControlLeft'); await sleep(0.3); }, () => { P.jump(); }, 2.0);
  key('ControlLeft', false);
  key('KeyW', false); await sleep(0.8);
  // 5. running jump up the stairs (x -24, z 22 -> -z is up the steps)
  await run('stairs', async () => { tp(-24, W.groundAt(-24, 23, 0).y, 23, Math.PI, true); await sleep(0.2); key('KeyW'); await sleep(1.2); }, () => P.jump(), 1.8);
  key('KeyW', false); await sleep(0.5);
  // capture sequences in slow motion (P toggles 0.25x): standing jump side view, running jump camera follow
  const slow = async () => { key('KeyP'); await frame(); await frame(); key('KeyP', false); await frame(); };
  await slow();
  await run('seq_stand', async () => { tp(S.x, S.y, S.z, Math.PI); rig.dist = 3.2; rig.pitch = 0.05; }, () => P.jump(), 5.2, [0.2, 0.9, 1.4, 1.9, 2.4, 2.9, 3.4, 4.0, 4.8]);
  await run('seq_run', async () => { tp(S.x, S.y, S.z - 2, Math.PI); rig.yaw = Math.PI + Math.PI; key('KeyW'); key('ShiftLeft'); await sleep(4.5); }, () => P.jump(), 4.5, [0.3, 1.0, 1.6, 2.2, 2.8, 3.6]);
  key('KeyW', false); key('ShiftLeft', false); await slow(); await sleep(0.5);
  await log('sounds played', JSON.stringify(plays), 'audio', !!G.audio);
  await log('programs', G.renderer.info.programs.length, 'new', G.renderer.info.programs.length - progs0);
}
