// perf_sky: frame time at the gameplay camera (idle, 240 frames) and looking up at the sky (120 frames). Muted.
export default async function (T) {
  const { G, THREE, sleep, frame, log } = T; const P = G.player, rig = G.rig;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  G.combat.grace = 99; await sleep(3.0);
  const ft = async (n) => { const a = []; let t = performance.now(); for (let i = 0; i < n; i++) { await frame(); const n2 = performance.now(); a.push(n2 - t); t = n2; } a.sort((x, y) => x - y); return 'avg ' + (a.reduce((s, x) => s + x, 0) / n).toFixed(2) + ' p50 ' + a[n >> 1].toFixed(2) + ' p95 ' + a[Math.floor(n * 0.95)].toFixed(2); };
  await log('gameplay', await ft(240));
  await sleep(3); await log('gameplay again', await ft(240));
  { const a = []; let t = performance.now(); for (let i = 0; i < 300; i++) { await frame(); const n2 = performance.now(); if (n2 - t > 20) a.push(i + ':' + (n2 - t).toFixed(0)); t = n2; } await log('slow frames', a.join(' ')); }
  const up = rig.update.bind(rig);
  rig.update = (...a) => { up(...a); G.camera.position.copy(P.pos).add(new THREE.Vector3(0, 2, 0)); G.camera.lookAt(G.camera.position.clone().add(new THREE.Vector3(0.7, 0.45, 0.4))); G.camera.updateMatrixWorld(); };
  await sleep(0.5); await log('sky view', await ft(120));
  rig.update = up;
}
