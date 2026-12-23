// jump_blocks (17:49): two solid blocks with a height difference and a gap, built here on open paving (the avenue,
// z = 30): A (x -10..-1 from X0, 1.0 m tall, the run-up) and B (x +0.8..+6, 1.8 m tall), a 1.8 m gap between. Run-jump
// A -> B (up) and B -> A (down). Slow motion: game time stepped 1/24 s per frame; side-on camera at hip height from the
// take-off. Per frame: on ground / air, height, each leg's stretch and the ankle height relative to the hip.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T; const P = G.player, W = G.world, rig = G.rig;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  const X0 = -24, Z = 30, F = W.floorY;
  const blocks = [{ x0: X0 - 10, x1: X0 - 1, h: 1.0 }, { x0: X0 + 0.8, x1: X0 + 6, h: 1.8 }];
  for (const b of blocks) {
    W.addSolid({ x: (b.x0 + b.x1) / 2, z: Z, y: F, w: b.x1 - b.x0, d: 3, h: b.h }, null);   // collider (ground for the feet)
    const m = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, b.h, 3), W.matWall); m.position.set((b.x0 + b.x1) / 2, F + b.h / 2, Z); m.castShadow = m.receiveShadow = true; G.scene.add(m);
  }
  await sleep(1.0);
  await log('heights A', (W.groundAt(X0 - 5, Z, 30).y - F).toFixed(2), 'gap', (W.groundAt(X0, Z, 30).y - F).toFixed(2), 'B', (W.groundAt(X0 + 3, Z, 30).y - F).toFixed(2));
  const tp = (x, yaw) => { const y = W.groundAt(x, Z, 30).y; const p = new THREE.Vector3(x, y, Z); const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI; rig.pitch = 0.15; };
  let side = null; const oR = G.composer.render.bind(G.composer);
  G.composer.render = (...a) => { if (side) { const c = G.camera, p = P.group.position; c.position.set(p.x, side.y, Z + 6.0); c.lookAt(p.x, side.y - 0.2, Z); c.updateMatrixWorld(); } return oR(...a); };
  const V = (o) => o.getWorldPosition(new THREE.Vector3());
  const cases = [['up', X0 - 8.5, Math.PI / 2, X0 - 1], ['down', X0 + 5.6, -Math.PI / 2, X0 + 0.8]];
  for (const [tag, x0, yaw, edge] of cases) {
    tp(x0, yaw); await sleep(0.8);
    key('KeyW');   // run-up with the normal camera behind (W runs along the facing)
    for (let i = 0; i < 400 && Math.abs(P.pos.x - edge) > 0.55; i++) await frame();
    window.__timeScale = 0; await frame();
    const ok = P.tryJump(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), 1);
    side = { y: F + 2.3 };
    await log(tag, 'jump', !!ok, 'take-off', (P.pos.x - edge).toFixed(2), 'm from the edge, speed', Math.hypot(P.vel.x, P.vel.z).toFixed(2));
    const lines = [];
    for (let i = 0; i < 34; i++) {
      await cap(tag + '_' + String(i).padStart(2, '0'), 0.8);
      let acc = 0, last = performance.now(); window.__timeScale = 1;
      while (acc < 1000 / 24 - 4) { await frame(); const n = performance.now(); acc += n - last; last = n; }
      window.__timeScale = 0; await frame();
      if (i === 10) key('KeyW', false);
      const hp = V(P.b.hip); const s = (sd) => { const b = P.b[sd], h = V(b.thigh), k = V(b.knee), a = V(b.ankle); return (h.distanceTo(a) / (h.distanceTo(k) + k.distanceTo(a))).toFixed(2) + '@' + (a.y - hp.y).toFixed(2); };
      lines.push(i + (P.jumpAir ? 'A' : 'G') + ' x' + (P.pos.x - X0).toFixed(2) + ' y' + (P.pos.y - F).toFixed(2) + ' L' + s('L') + ' R' + s('R'));
    }
    window.__timeScale = 1; key('KeyW', false); side = null;
    await log(lines.join(' | '));
    await sleep(0.8);
  }
  G.composer.render = oR;
}
