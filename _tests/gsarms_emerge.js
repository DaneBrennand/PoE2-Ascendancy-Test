// gsarms emerge: one ghost arm growing out of the floor, photographed every 0.1 s of arm time (photo mode freezes the game;
// the arm system is stepped by hand), then the hand opening -> closing close up. Muted.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T; const P = G.player;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  if (G.char.setHuman) G.char.setHuman(false); P.human = false; await sleep(1.0);
  const A = G.fx.cx.splitFx.arms, f = new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw));
  const p = P.pos.clone().addScaledVector(f, 3.0); p.y = G.world.groundAt(p.x, p.z, p.y + 2).y;
  const rt = new THREE.Vector3(f.z, 0, -f.x); const others = [];
  for (const k of [-1, 1]) { const q = p.clone().addScaledVector(rt, k * 1.4); q.y = G.world.groundAt(q.x, q.z, q.y + 2).y; const o = A.spawn(q, f.clone().negate(), { scale: 2.0 }); o.claw = 30; o.life = 40; o.t0 = A.time; others.push(o); }
  const a = A.spawn(p, f.clone().negate(), { scale: 2.0 }); a.claw = 30; a.life = 40; a.tiltX = a.tiltZ = 0; a.t0 = A.time;
  G.photo.enter(); const ph = document.getElementById('photo'); if (ph) ph.style.display = 'none';
  const Ph = G.photo; Ph.target.copy(p).setY(p.y + 0.85); Ph.dist = 4.6; Ph.pitch = 0.06; Ph.yaw = Math.atan2(f.x, f.z) + Math.PI + 1.25; Ph.updateCamera();
  for (let k = 0; k <= 14; k++) { if (k) A.update(0.1, G.camera); await frame(); await frame(); await cap('emerge_t' + (k * 0.1).toFixed(1)); }
  for (const g of [0, 0.35, 0.7, 1.0]) { A.dbg = { grip: g }; A.update(0.0, G.camera); const h = a.ww[2]; Ph.target.copy(h).setY(h.y + 0.15); Ph.dist = 1.1; Ph.updateCamera(); await frame(); await frame(); await cap('hand_grip' + g); }
  A.dbg = null; G.photo.exit(); a.claw = 0.1; for (const o of others) o.claw = 0.1; await sleep(1);
  await log('done');
}
