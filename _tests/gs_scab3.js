// gs_scab3: Montante back scabbard fit, idle human dual stance (sword stowed): for slices along the scabbard (local y),
// the gap from the slice's verts to the nearest body / outfit vertex and the slice's height. Muted.
export default async function (T) {
  const { G, THREE, sleep, log } = T; const C = G.char, W = G.weapons;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  G.combat.grace = 99; await sleep(1.5);
  const S = W.sheath.GS0; S.mesh.updateMatrixWorld(true); const g = S.mesh.geometry, n = g.attributes.position.count;
  const body = Object.values(C.humanMeshes).filter((m) => m && m.isSkinnedMesh && /Skin|Tunic|Gloves/.test(m.name || '') || (m && m.isSkinnedMesh));
  const bp = []; const q = new THREE.Vector3();
  for (const m of Object.values(C.humanMeshes)) { if (!m || !m.isSkinnedMesh) continue; m.skeleton.update(); const c = m.geometry.attributes.position.count, s2 = Math.max(1, Math.floor(c / 9000)); for (let i = 0; i < c; i += s2) { m.getVertexPosition(i, q); bp.push(q.clone().applyMatrix4(m.matrixWorld)); } }
  g.computeBoundingBox(); const bb = g.boundingBox; await log('scabbard local bbox', bb.min.toArray().map((x) => x.toFixed(3)).join(','), '->', bb.max.toArray().map((x) => x.toFixed(3)).join(','));
  const slices = {}; const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(g.attributes.position, i); const k = Math.round(v.y * 10) / 10; (slices[k] = slices[k] || []).push(v.clone().applyMatrix4(S.mesh.matrixWorld)); }
  const out = [];
  for (const k of Object.keys(slices).map(Number).sort((a, b) => a - b)) { const pts = slices[k].filter((_, i) => i % 3 === 0); let best = 9; for (const p of pts) for (const b of bp) { const d = p.distanceToSquared(b); if (d < best) best = d; }
    out.push(`y${k.toFixed(1)}: gap ${Math.sqrt(best).toFixed(3)} h ${(pts.reduce((s, p) => s + p.y, 0) / pts.length).toFixed(2)}`); }
  await log('scabbard', out.join(' | '));
  // the stowed Montante along its length (sampled every 0.1 m of its own y)
  const sw = W.hitems.GS0[0]; sw.updateMatrixWorld(true); const gg = sw.geometry, nn = gg.attributes.position.count; const sl2 = {};
  for (let i = 0; i < nn; i += 2) { v.fromBufferAttribute(gg.attributes.position, i); const k = Math.round(v.y * 5) / 5; (sl2[k] = sl2[k] || []).push(v.clone().applyMatrix4(sw.matrixWorld)); }
  const o2 = []; for (const k of Object.keys(sl2).map(Number).sort((a, b) => a - b)) { const pts = sl2[k].filter((_, i) => i % 4 === 0); let best = 9; for (const p of pts) for (const b of bp) { const d = p.distanceToSquared(b); if (d < best) best = d; } o2.push(`y${k.toFixed(1)} ${Math.sqrt(best).toFixed(3)}`); }
  await log('sword (stowed mode ' + W.hstow.GS0.mode + ')', o2.join(' | '));
  const { cap } = T; const P = G.player, rig = G.rig;
  const fwd = new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw)), r = new THREE.Vector3(fwd.z, 0, -fwd.x);
  const up = rig.update.bind(rig); rig.update = (...a) => { up(...a); G.camera.position.copy(P.pos).add(new THREE.Vector3(0, 1.45, 0)).addScaledVector(r, 1.6); G.camera.lookAt(P.pos.clone().add(new THREE.Vector3(0, 1.3, 0)).addScaledVector(fwd, -0.15)); G.camera.updateMatrixWorld(); };
  await sleep(0.5); await cap('side'); rig.update = up;
}
