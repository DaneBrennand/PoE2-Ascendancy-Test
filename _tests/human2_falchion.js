// left Falchion orientation: during twin attacks, measure the blade tip's velocity in the left hand's local frame
// (+x = the Falchion's curved edge in its current placement) and capture frames close on the left blade
export default async function (T) {
  const { G, THREE, sleep, cap, log } = T;
  const W = G.weapons; let hand = W.handL;
  await sleep(1.0);
  const click = (b) => { G.input.mouseBtn.add(b); G.input.mlatch.add(b); setTimeout(() => G.input.mouseBtn.delete(b), 120); };
  const tip = new THREE.Vector3(), prev = new THREE.Vector3(), inv = new THREE.Matrix4(), v = new THREE.Vector3();
  let sx = 0, sz = 0, sAll = 0, have = false, n = 0;
  const sample = () => { hand.updateWorldMatrix(true, false); tip.set(0, 0.9, 0).applyMatrix4(hand.matrixWorld);
    if (have) { v.copy(tip).sub(prev); const sp = v.length(); if (sp > 0.004) { inv.copy(hand.matrixWorld).invert(); v.transformDirection(inv); sx += v.x * sp; sz += v.z * sp; sAll += sp * sp; n++; } }
    prev.copy(tip); have = true; };
  window.__timeScale = 0.35;
  const runAtk = async (label) => {
    sx = sz = sAll = 0; n = 0; have = false; click(0);
    const t0 = performance.now(); let k = 0;
    while (performance.now() - t0 < 2600) { await T.frame(); sample(); if ((performance.now() - t0) > 300 + k * 450 && k < 4) { await cap(label + '_' + k); k++; } }
    await log(label, 'samples', n, 'signed swing along +x (edge side)', (sx / Math.max(1e-6, sAll)).toFixed(3), 'along z', (sz / Math.max(1e-6, sAll)).toFixed(3));
  };
  await runAtk('L_atk1'); await runAtk('L_atk2'); await runAtk('L_atk3');
  hand = W.handR; await sleep(1.5); await runAtk('R_atk1'); await runAtk('R_atk2'); await runAtk('R_atk3');
  // mid-swing freeze, camera looking down the left blade (is the edge or the flat leading?)
  hand = W.handL; await sleep(1.5); click(0); await sleep(0.55 / 0.35 * 0.35 + 0.2);
  G.photo.enter(); await sleep(0.3);
  const h = new THREE.Vector3().setFromMatrixPosition(hand.matrixWorld), ax = new THREE.Vector3(0, 1, 0).transformDirection(hand.matrixWorld);
  const tgt = h.clone().addScaledVector(ax, 0.5);
  for (const [i, d] of [[0, 0], [1, 1.57], [2, 3.14], [3, -1.57]].entries()) { G.photo.target.copy(tgt); G.photo.yaw = d[1]; G.photo.pitch = 0.35; G.photo.dist = 1.3; await sleep(0.4); await cap('freeze_' + i); }
  const ex = new THREE.Vector3(1, 0, 0).transformDirection(hand.matrixWorld), ez = new THREE.Vector3(0, 0, 1).transformDirection(hand.matrixWorld);
  await log('L hand axes world: blade', ax.toArray().map((v) => +v.toFixed(2)), 'edge(+x)', ex.toArray().map((v) => +v.toFixed(2)), 'flat(+z)', ez.toArray().map((v) => +v.toFixed(2)));
  G.photo.exit();
  window.__timeScale = 1;
}
