// jump_cheek (17:35): jumps at the top of the grand staircase by the braziers (the user's screenshot spot): the right
// cheek wall (x X0+11.8..14.4, 0.8 m above the steps, a ~6 m drop outside). Slow motion: 1/24 s steps, side-on
// camera that follows. Cases: steps -> cheek wall (up), cheek wall -> steps (down), cheek wall -> off the outside.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T; const P = G.player, W = G.world, rig = G.rig;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  const X0 = -24, z = -3.0;
  const tp = (x, yaw) => { const y = W.groundAt(x, z, 30).y; const p = new THREE.Vector3(x, y, z); const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI; rig.pitch = 0.15; };
  let side = false; const oR = G.composer.render.bind(G.composer);
  G.composer.render = (...a) => { if (side) { const c = G.camera, p = P.group.position; c.position.set(p.x, p.y + 0.9, p.z + 4.5); c.lookAt(p.x, p.y + 0.8, p.z); c.updateMatrixWorld(); } return oR(...a); };
  const V = (o) => o.getWorldPosition(new THREE.Vector3());
  await log('heights steps', W.groundAt(X0 + 10, z, 30).y.toFixed(2), 'cheek', W.groundAt(X0 + 13.1, z, 30).y.toFixed(2), 'outside', W.groundAt(X0 + 16, z, 30).y.toFixed(2));
  // [tag, start x, yaw, edge x (jump 0.6 m before it)]
  const cases = [['up', X0 + 7.5, Math.PI / 2, X0 + 11.8], ['down', X0 + 14.2, -Math.PI / 2, X0 + 11.8], ['off', X0 + 12.0, Math.PI / 2, X0 + 14.4]];
  for (const [tag, x0, yaw, edge] of cases) {
    tp(x0, yaw); await sleep(0.8);
    key('KeyW');   // (the run-up with the normal camera behind: W moves along the facing)
    for (let i = 0; i < 400 && Math.abs(P.pos.x - edge) > 0.6; i++) await frame();
    window.__timeScale = 0; await frame();
    const ok = P.tryJump(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), 1); side = true;   // side-on from the take-off
    await log(tag, 'take-off at', (P.pos.x - edge).toFixed(2), 'm from the edge, speed', Math.hypot(P.vel.x, P.vel.z).toFixed(2));
    let lines = [];
    for (let i = 0; i < 36; i++) {
      await cap(tag + '_' + String(i).padStart(2, '0'), 0.75);
      let acc = 0, last = performance.now(); window.__timeScale = 1;
      while (acc < 1000 / 24 - 4) { await frame(); const n = performance.now(); acc += n - last; last = n; }
      window.__timeScale = 0; await frame();
      if (i === 12) key('KeyW', false);
      const hp = V(P.b.hip); const s = (sd) => { const b = P.b[sd], h = V(b.thigh), k = V(b.knee), a = V(b.ankle); return (h.distanceTo(a) / (h.distanceTo(k) + k.distanceTo(a))).toFixed(2) + '@' + (a.y - hp.y).toFixed(2); };
      lines.push(i + (P.jumpAir ? 'A' : 'G') + ' x' + (P.pos.x - X0).toFixed(2) + ' y' + P.pos.y.toFixed(2) + ' L' + s('L') + ' R' + s('R'));
    }
    window.__timeScale = 1; key('KeyW', false); side = false;
    await log(tag, 'jump', !!ok); await log(lines.join(' | '));
    await sleep(0.8);
  }
  G.composer.render = oR;
}
