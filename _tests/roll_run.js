// roll_run: (user 14:17) roll while moving - the feet must flow into the run without snapping / re-stepping. Runs with W
// held, taps Space (roll), keeps W held 2.2 s. Per frame: each ankle's world jump in that frame compared with the body's,
// the planter state, re-steps started. Reports the worst relative jump (a snap) and the re-step count, 3 trials.
export default async function (T) {
  const { G, THREE, sleep, frame, log, key } = T; const P = G.player;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  await sleep(1.5); G.char.setHuman(false); P.human = false; await sleep(0.8);
  const v = new THREE.Vector3();
  const tap = async (k, hold = 0.1) => { key(k); await sleep(hold); key(k, false); };
  for (let trial = 0; trial < 3; trial++) {
    key('KeyW'); await sleep(1.4);
    const prev = { L: null, R: null }, prevA = { L: null, R: null }; let worstX = 0, worstXT = ''; let pp = P.pos.clone(); let worst = 0, worstT = '', rsteps = 0, nf = 0; const wasR = { L: false, R: false }; const tr = [];
    const t0 = performance.now(); tap('Space');
    while (performance.now() - t0 < 2600) {
      await frame(); nf++;
      const body = P.pos.clone().sub(pp); pp = P.pos.clone();
      for (const s of ['L', 'R']) { P.b[s].ankle.getWorldPosition(v); const F = P.feet[s];
        if (prev[s]) { const j = Math.hypot(v.x - prev[s].x - body.x, v.z - prev[s].z - body.z); const tag = (P.action ? P.action.key.split('/').pop() + '@' + P.action.t.toFixed(2) : 'loco') + ' pw' + (+P.planterW).toFixed(2) + (P.planterMode || '')[0];
          if (j > worst) { worst = j; worstT = s + ' ' + tag; } if (j > 0.06) tr.push(s + (j * 100).toFixed(0) + 'cm ' + tag); }
        if (F.dbgA && prevA[s] && prev[s]) { const ja = Math.hypot(F.dbgA.x - prevA[s].x - body.x, F.dbgA.z - prevA[s].z - body.z), js = Math.hypot(v.x - prev[s].x - body.x, v.z - prev[s].z - body.z);
          if (js - ja > worstX) { worstX = js - ja; worstXT = s + ' ' + (P.action ? P.action.key.split('/').pop() + '@' + P.action.t.toFixed(2) : 'loco') + ' pw' + (+P.planterW).toFixed(2); } }
        if (F.dbgA) prevA[s] = F.dbgA.clone();
        prev[s] = v.clone(); if (F.rstep && !wasR[s]) rsteps++; wasR[s] = !!F.rstep; }
    }
    key('KeyW', false); await sleep(1.0);
    await log(`trial ${trial}: worst per-frame foot jump vs body ${(worst * 100).toFixed(1)} cm (${worstT}), re-steps ${rsteps}, frames ${nf}; worst jump beyond the animation's own ${(worstX * 100).toFixed(1)} cm (${worstXT})`);
    await log('  jumps>6cm: ' + tr.slice(0, 14).join(' | '));
  }
}
