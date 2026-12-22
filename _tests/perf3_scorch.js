// perf3_scorch: deterministic scorch marks (seeded Math.random, fixed-step clock) on the hub paving, fixed camera,
// captured at several ages - for an A/B of the scorch shader (default vs ?scunroll). Muted.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T; const P = G.player, rig = G.rig, W = G.world, S = G.fx.cx.scorchField;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const rigUpd = rig.update.bind(rig); let fixed = null;
  rig.update = (...a) => { if (fixed) { G.camera.position.copy(fixed[0]); G.camera.lookAt(fixed[1]); G.camera.updateMatrixWorld(); return; } return rigUpd(...a); };
  const sp = G.MAP.spawn.clone(); const gy = W.groundAt(sp.x, sp.z, sp.y + 1).y;
  // the player stands off to the side, out of the shot
  P.pos.set(sp.x + 6, sp.y, sp.z + 6); await sleep(1.0);
  const c = new THREE.Vector3(sp.x, gy, sp.z - 4);
  fixed = [new THREE.Vector3(c.x + 3.5, gy + 4.2, c.z + 6.5), c.clone()];
  await sleep(0.5);
  const step = (n) => new Promise((res) => { let k = 0; window.__fixedDt = 1 / 60; window.__afterRender = () => { if (++k >= n) { window.__fixedDt = 0; window.__afterRender = null; res(); } }; });   // exactly n game frames
  window.__fixedDt = 0; await frame(); await frame();
  const mr = Math.random; Math.random = rnd;
  try {
    S.addBurst(new THREE.Vector3(c.x - 1.5, gy, c.z), { radius: 1.6, heat: 1, life: 1, speed: 25 });
    S.addBurst(new THREE.Vector3(c.x + 2.0, gy, c.z + 1.0), { radius: 1.2, frost: true, heat: 1, life: 1, speed: 25 });
    S.addLine(new THREE.Vector3(c.x - 3, gy, c.z + 2.5), gy, new THREE.Vector3(1, 0, -0.35).normalize(), { speed: 30, halfWidth: 0.5, height: 1.5, length: 6 });
    for (const [n, age] of [[12, 'a0.2'], [30, 'a0.7'], [60, 'a1.7']]) { await step(n); await cap('scorch_' + age); }
  } finally { Math.random = mr; delete window.__fixedDt; fixed = null; }
  await log('programs', G.renderer.info.programs.length);
}
