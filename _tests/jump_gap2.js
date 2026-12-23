// jump_gap2 (17:27): the user's gap - the west test pieces: the slope's block (top F+1.42, x ox-11.75..-8.25) and the
// stair dais (top F+2.55, x ox-5..+5) with the channel between. Slow motion: game time stepped 1/24 s per frame, a
// side-on camera. Cases: run-jump block -> dais, run-jump dais -> block, standing jump off the block into the channel.
// Per frame: leg stretch (hip->ankle / full length), knee flip (knee behind the hip->ankle line), ankle snap
// (ankle move relative to the hip > 12 cm in one 1/24 s step). Captures every 3rd frame.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T; const P = G.player, W = G.world, rig = G.rig;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  const ox = W.floorY !== undefined ? null : null;
  // find the block and the dais by probing heights along x at the block's z
  let bx = null; const zB = 30 - 8.75;
  for (let x = -120; x < 60; x += 0.25) { const y = W.groundAt(x, zB, 30).y; if (Math.abs(y - (W.floorY + 1.42)) < 0.03) { bx = x; break; } }
  if (bx === null) { await log('block not found', W.floorY); return; }
  const blockW = bx, blockE = bx + 3.5, daisW = blockE + 3.25;   // ox-11.75, ox-8.25, ox-5
  await log('block x', blockW.toFixed(2), '..', blockE.toFixed(2), 'dais x from', daisW.toFixed(2), 'tops', W.groundAt(blockE - 0.5, zB, 30).y.toFixed(2), W.groundAt(daisW + 0.5, zB, 30).y.toFixed(2), 'channel', W.groundAt(blockE + 1.5, zB, 30).y.toFixed(2));
  const tp = (x, z, yaw) => { const y = W.groundAt(x, z, 30).y; const p = new THREE.Vector3(x, y, z); const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI; rig.pitch = 0.15; };
  let side = null; const oR = G.composer.render.bind(G.composer);
  G.composer.render = (...a) => { if (side) { const c = G.camera, p = P.group.position; c.position.set(p.x, p.y + 1.1, p.z + 4.2); c.lookAt(p.x, p.y + 0.7, p.z); c.updateMatrixWorld(); } return oR(...a); };
  const V = (o) => o.getWorldPosition(new THREE.Vector3());
  const legInfo = (sd) => { const b = P.b[sd], h = V(b.thigh), k = V(b.knee), a = V(b.ankle); const f = new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw));
    const m = h.clone().lerp(a, 0.5); return { s: h.distanceTo(a) / (h.distanceTo(k) + k.distanceTo(a)), kf: k.clone().sub(m).dot(f), rel: a.clone().sub(V(P.b.hip)) }; };
  const cases = [['d2b', daisW + 7.5, -Math.PI / 2, daisW], ['b2d', blockE - 3.3, Math.PI / 2, blockE]];
  for (const [tag, x0, yaw, run] of cases) {
    tp(x0, zB, yaw); await sleep(0.8);
    side = { y: P.pos.y + 1.0 };
    key('KeyW'); key('ShiftLeft');
    for (let i = 0; i < 300 && Math.abs(P.pos.x - run) > 0.7; i++) await frame();   // run up to 0.7 m from the edge
    window.__timeScale = 0; await frame();
    const jok = P.tryJump(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), 1); await log(tag, 'jump started', !!jok, 'at', (P.pos.x - run).toFixed(2), 'speed', Math.hypot(P.vel.x, P.vel.z).toFixed(2));
    let worstS = 0, flips = 0, snaps = 0, prev = null, lines = [];
    for (let i = 0; i < 40; i++) {
      if (i % 2 === 0) await cap(tag + '_' + String(i).padStart(2, '0'), 0.75);
      let acc = 0, last = performance.now(); window.__timeScale = 1;
      while (acc < 1000 / 24 - 4) { await frame(); const n = performance.now(); acc += n - last; last = n; }
      window.__timeScale = 0; await frame();
      if (i === 14) { key('KeyW', false); key('ShiftLeft', false); }
      const L = legInfo('L'), R = legInfo('R');
      for (const q of [L, R]) { worstS = Math.max(worstS, q.s); if (q.kf < -0.05) flips++; }
      if (prev) for (const [q, p] of [[L, prev.L], [R, prev.R]]) if (q.rel.distanceTo(p.rel) > 0.12) snaps++;
      prev = { L, R };
      lines.push(i + ':' + (P.jumpAir ? 'air' : 'gnd') + ' y' + P.pos.y.toFixed(2) + ' s' + L.s.toFixed(2) + '/' + R.s.toFixed(2) + ' k' + L.kf.toFixed(2) + '/' + R.kf.toFixed(2));
    }
    window.__timeScale = 1; key('KeyW', false); key('ShiftLeft', false); side = null;
    await log(tag, 'worst stretch', worstS.toFixed(3), 'knee flips', flips, 'snaps', snaps, 'end y', P.pos.y.toFixed(2));
    await log(lines.join(' | '));
    await sleep(0.8);
  }
  G.composer.render = oR;
}
