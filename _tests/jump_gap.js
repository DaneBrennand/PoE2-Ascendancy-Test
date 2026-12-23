// jump_gap (16:03): find gaps (high - drop >= 0.8 m for 0.7-1.8 m - high again) and run-jump across them; per frame log each
// leg's stretch (hip->ankle / full length) and the knee's side (a flip = the knee pointing backward), plus a few captures.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T; const P = G.player, W = G.world, rig = G.rig;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  const gaps = [];
  for (let x = -90; x <= 90 && gaps.length < 3; x += 1.5) for (let z = -90; z <= 90 && gaps.length < 3; z += 1.5) for (const [dx, dz] of [[1, 0], [0, 1]]) {
    const h = []; for (let i = 0; i <= 30; i++) h.push(W.groundAt(x + dx * i * 0.1, z + dz * i * 0.1, 30).y);
    const h0 = h[0]; if (Math.abs(h[30] - h0) > 0.3 || Math.abs(h[1] - h0) > 0.05) continue;
    let a = -1, b = -1; for (let i = 1; i < 30; i++) { if (a < 0 && h[i] < h0 - 0.8) a = i; if (a >= 0 && b < 0 && h[i] > h0 - 0.3) b = i; }
    if (a > 0 && b > a && (b - a) >= 7 && (b - a) <= 18 && a <= 8 && b < 28) { gaps.push({ x, z, dx, dz, a, b, y: h0 }); break; }
  }
  await log('gaps', JSON.stringify(gaps));
  const tp = (x, y, z, yaw) => { const p = new THREE.Vector3(x, y, z); const dp = new THREE.Vector3().subVectors(p, P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI * 0.5; rig.pitch = 0.2; };
  const L = (sd) => { const b = P.b[sd], th = b.thigh.getWorldPosition(new THREE.Vector3()), kn = b.knee.getWorldPosition(new THREE.Vector3()), an = b.ankle.getWorldPosition(new THREE.Vector3());
    return { s: th.distanceTo(an) / (th.distanceTo(kn) + kn.distanceTo(an)), an }; };
  let gi = 0;
  for (const g of gaps) {
    const yaw = Math.atan2(g.dx, g.dz);
    for (const run of [true, false]) {
      // start ~3.5 m (run) / 0.3 m (standing) before the edge, facing across
      const back = run ? 3.5 : 0.35, ex = g.x + g.dx * (g.a * 0.1), ez = g.z + g.dz * (g.a * 0.1);
      tp(ex - g.dx * back, W.groundAt(ex - g.dx * back, ez - g.dz * back, g.y + 1).y, ez - g.dz * back, yaw); await sleep(0.8);
      const cam = G.camera.position.clone(); const fwd = new THREE.Vector3(); // hold W toward the yaw via the camera: set the rig yaw behind the player
      rig.yaw = yaw + Math.PI; await sleep(0.3);
      if (run) { key('KeyW'); await sleep(0.55); } P.jump();
      let worst = 0, flips = 0, n = 0;
      for (let f = 0; f < 110; f++) { await frame(); n++;
        for (const sd of ['L', 'R']) { const l = L(sd); if (l.s > worst) worst = l.s; if (l.s > 0.995) flips++; }
        if (f % 9 === 0 && f < 60) await cap('g' + gi + (run ? 'run' : 'std') + '_' + String(f).padStart(3, '0'));
        if (run && f === 40) key('KeyW', false);
      }
      key('KeyW', false);
      await log('gap', gi, run ? 'run' : 'stand', 'worst stretch', worst.toFixed(3), 'straight frames', flips, 'end y', P.pos.y.toFixed(2), 'start y', g.y.toFixed(2));
      await sleep(0.6);
    }
    gi++;
  }
}
