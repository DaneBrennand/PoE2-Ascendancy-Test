// gs_scab: the Montante back scabbard in human form - gap to the body / outfit (nearest skinned vertex), its sway angles,
// side + back views, with the greatsword drawn and stowed. Muted.
export default async function (T) {
  const { G, THREE, sleep, cap, log } = T; const P = G.player, C = G.char, W = G.weapons, rig = G.rig;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  G.combat.grace = 99; await sleep(1.0);
  await log('humanMeshes', Object.keys(C.humanMeshes || {}).join(','), 'stance', P.stance, 'backDbg', JSON.stringify(W._backDbg || null));
  const body = Object.entries(C.humanMeshes || {}).filter(([n, m]) => m && m.isSkinnedMesh && m.visible !== false).map(([n, m]) => [n, m]);
  const near = () => {
    const S = W.sheath.GS0; S.mesh.updateMatrixWorld(true); const g = S.mesh.geometry, n = g.attributes.position.count, st = Math.max(1, Math.floor(n / 300));
    const sp = []; const v = new THREE.Vector3(); for (let i = 0; i < n; i += st) sp.push(v.fromBufferAttribute(g.attributes.position, i).clone().applyMatrix4(S.mesh.matrixWorld));
    let best = 9, who = '';
    for (const [nm, m] of body) { m.skeleton.update(); const c = m.geometry.attributes.position.count, s2 = Math.max(1, Math.floor(c / 6000)); const q = new THREE.Vector3();
      for (let i = 0; i < c; i += s2) { m.getVertexPosition(i, q); q.applyMatrix4(m.matrixWorld); for (const p of sp) { const d = p.distanceTo(q); if (d < best) { best = d; who = nm; } } } }
    return { gap: +best.toFixed(3), who, th: S.th.toArray().map((x) => +x.toFixed(3)) };
  };
  const fixedCam = (fn) => { const up = rig.update.bind(rig); rig.update = (...a) => { up(...a); const c = fn(); if (c) { G.camera.position.copy(c[0]); G.camera.lookAt(c[1]); G.camera.updateMatrixWorld(); } }; return () => { rig.update = up; }; };
  const fwd = () => new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw));
  const at = (dy, back, side) => { const f = fwd(), r = new THREE.Vector3(f.z, 0, -f.x); return P.pos.clone().add(new THREE.Vector3(0, dy, 0)).addScaledVector(f, -back).addScaledVector(r, side); };
  const views = async (tag) => { for (const [n, b, sd] of [['side', 0.0, 2.2], ['back34', 1.8, 1.3]]) { const un = fixedCam(() => [at(1.4, b, sd), at(1.25, 0, 0)]); await sleep(0.5); await cap(tag + '_' + n); un(); } };
  await log(P.stance, 'GS0 mode', W.hstow.GS0.mode, JSON.stringify(near())); await views(P.stance);
  P.trySwap(); await sleep(2.0);
  await log(P.stance, 'GS0 mode', W.hstow.GS0.mode, JSON.stringify(near())); await views(P.stance);
}
