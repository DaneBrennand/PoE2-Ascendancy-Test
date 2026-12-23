// sprint_turn (01:54): sprinting on the keyboard, a new WASD direction mid-sprint (W -> W+A -> W -> W+D -> D): the
// travel heading per frame (should bend over smoothly, no step) + the body's yaw, in cursor mode (iso) and third-person
export default async function (T) {
  const { G, THREE, sleep, frame, log, key } = T; const P = G.player, I = G.input;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  await sleep(1.5); G.char.setHuman(true); P.human = true; await sleep(1.0);
  const deg = (x) => Math.round(x * 180 / Math.PI); const ad = (a, b) => ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  for (const mode of ['iso', 'third']) {
    if (G.rig.mode !== mode) G.rig.toggleMode(); I.device = 'kbm'; I.cursorSeen = mode === 'iso';
    const d0 = G.world.dummies[0]; P.pos.copy(d0.pos).add(new THREE.Vector3(-8, 0, -8)); P.pos.y = G.world.groundAt(P.pos.x, P.pos.z, 50).y; P.vel.set(0, 0, 0); P.group.position.copy(P.pos);
    for (let n = 0; n < 60; n++) { window.__fixedDt = 1 / 60; await frame(); }
    key('KeyW'); key('ShiftLeft'); const tr = []; let h0 = null, maxStep = 0;
    for (let n = 0; n < 200; n++) {
      if (n === 50) key('KeyA'); if (n === 100) key('KeyA', false); if (n === 130) key('KeyD'); if (n === 160) key('KeyW', false);
      window.__fixedDt = 1 / 60; await frame();
      const h = Math.atan2(P.vel.x, P.vel.z); if (h0 !== null && P.speed > 1) maxStep = Math.max(maxStep, Math.abs(ad(h0, h))); h0 = h;
      if (n % 3 === 0) tr.push(`${n} head ${deg(h)} yaw ${deg(P.yaw)} sp ${P.speed.toFixed(1)} tw ${(P.sprintTurnW || 0).toFixed(2)} act ${P.action ? P.action.key : '-'}`);
    }
    key('KeyW', false); key('KeyA', false); key('KeyD', false); key('ShiftLeft', false); delete window.__fixedDt;
    await log(`== ${mode}: max heading step ${(maxStep * 180 / Math.PI).toFixed(1)} deg/frame\n` + tr.join('\n')); await sleep(0.6);
  }
}
