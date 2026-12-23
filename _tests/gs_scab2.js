// gs_scab2: does the back socket (aux_Back_attachment) wander off the upper back in greatsword moves? Its position in
// the chest bone's frame through idle / attacks / dodge, the scabbard gap, captures at the worst moment. Muted.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T; const P = G.player, C = G.char, W = G.weapons, I = G.input;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  G.combat.grace = 99; await sleep(1.0); if (P.stance !== 'gs') { P.trySwap(); await sleep(2.0); }
  const J = (n) => C.bones[C.meta.joints.indexOf(n)]; const aux = J('aux_Back_attachment'), ch = J('chest_jntBnd');
  const rel = () => { aux.updateWorldMatrix(true, false); ch.updateWorldMatrix(true, false); return new THREE.Vector3().setFromMatrixPosition(aux.matrixWorld).applyMatrix4(ch.matrixWorld.clone().invert()); };
  const r0 = rel(); let worst = 0, wk = '';
  const click = (b) => { I.mouseBtn.add(b); I.mlatch.add(b); setTimeout(() => I.mouseBtn.delete(b), 60); };
  const watch = async (tag, n) => { for (let i = 0; i < n; i++) { await frame(); const d = rel().distanceTo(r0); if (d > worst) { worst = d; wk = tag + ' ' + (P.action && P.action.key) + ' t' + (P.action ? P.action.t.toFixed(2) : ''); if (d > 0.08) { await cap('worst_' + tag); } } } };
  await watch('idle', 60);
  for (const b of [0, 0, 0, 2]) { click(b); await watch('atk' + b, 50); }
  await log('aux in chest frame at rest', r0.toArray().map((x) => x.toFixed(3)).join(','), '| worst drift', worst.toFixed(3), 'm at', wk);
}
