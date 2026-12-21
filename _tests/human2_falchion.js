// left Falchion orientation: during twin attacks, measure the blade tip's velocity in the left hand's local frame
// (+x = the Falchion's curved edge in its current placement) and capture frames close on the left blade
export default async function (T) {
  const { G, THREE, sleep, cap, log } = T;
  const W = G.weapons, hand = W.handL;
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
  await runAtk('atk1'); await runAtk('atk2'); await runAtk('atk3');
  window.__timeScale = 1;
}
