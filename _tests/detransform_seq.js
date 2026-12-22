// detransform: bone form -> human (hold V), front / back / close / gameplay cam, plus repeated ascend <-> revert cycles
export default async function (T) {
  const { G, sleep, frame, cap, log, perf } = T;
  const A = G.ascend, P = G.player, R = G.rig, W = G.weapons, C = G.char;
  const progs0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  const du = () => { const sl = G.hud.frame && G.hud.frame.slots && G.hud.frame.slots.find((x) => x.id === 'du'); return sl ? sl.icon : '?'; };
  const view = (yo, d, pt) => { R.yaw = P.yaw + yo; R.dist = d; R.pitch = pt; R.recenterT = 0; };
  const vis = () => `human ${P.human} isHuman ${C.isHuman} hSet ${C.humanSet && C.humanSet.visible} bSet ${C.beastSet && C.beastSet.visible} boneR ${W.items.R1.visible} hR ${(W.hitems.R1 || []).some((o) => o.visible)} rig ${A.TR.uTrRig.value.toFixed(2)} F ${A.TR.uTrFront.value.toArray().map((x) => x.toFixed(2)).join(',')}`;
  async function ascendNow(fast = true) { window.__timeScale = 1; A.start(); while (A.active) await frame(); for (let i = 0; i < 30; i++) await frame(); }
  async function holdRevert(tag, yo, d, pt, step, slow, capHold = false) {
    for (let i = 0; i < 40; i++) { view(yo, d, pt); await frame(); }
    await cap(tag + '_pre');
    T.key('KeyV'); let holdMax = 0; const t0 = performance.now();
    while (!A.reverting && performance.now() - t0 < 2000) { view(yo, d, pt); await frame(); holdMax = Math.max(holdMax, P.revertHold || 0); if (capHold && holdMax > 0.45 && holdMax < 0.8) { await cap(tag + '_holdring'); capHold = false; } }
    T.key('KeyV', false);
    await log(tag, 'revert started', A.reverting, 'after ms', Math.round(performance.now() - t0), 'hold ring max', holdMax.toFixed(2), 'HUD', du());
    window.__timeScale = slow; let n = 0, next = 0; const L = [];
    while (A.reverting && n < 80) { view(yo, d, pt); await frame(); if (A.t >= next) { const nm = `${tag}_${String(n).padStart(2, '0')}_t${A.t.toFixed(2)}`; await cap(nm); L.push(nm + ' ' + vis()); n++; next += step; } }
    window.__timeScale = 1; for (let i = 0; i < 30; i++) { view(yo, d, pt); await frame(); }
    await cap(tag + '_after'); await log(tag, 'frames', n, '\n  ' + L.join('\n  '), '\n  after', vis(), 'HUD', du());
  }
  await log('start', vis(), 'HUD', du());
  await ascendNow(); await log('ascended', vis(), 'HUD', du());
  // tap V in bone form without Berserk ready: nothing happens (no revert on a tap)
  T.key('KeyV'); await frame(); await frame(); T.key('KeyV', false); for (let i = 0; i < 10; i++) await frame(); await log('tap: reverting?', A.reverting, 'human', P.human);
  await holdRevert('F', 0.35, 3.0, -0.06, 0.07, 0.06, true);   // front 3/4
  await ascendNow(); await holdRevert('B', Math.PI * 0.85, 3.0, 0.0, 0.1, 0.1);   // back
  await ascendNow(); await holdRevert('C', 0.2, 1.7, 0.02, 0.08, 0.07);    // close
  await ascendNow(); R.dist = 4.5; R.pitch = 0.3; for (let i = 0; i < 40; i++) await frame();
  { // gameplay camera: untouched rig
    T.key('KeyV'); const t0 = performance.now(); while (!A.reverting && performance.now() - t0 < 2000) await frame(); T.key('KeyV', false);
    let n = 0; while (A.reverting) { await frame(); if (n % 6 === 0) await cap(`G_${String(n / 6 | 0).padStart(2, '0')}`); n++; }
    for (let i = 0; i < 30; i++) await frame(); await cap('G_after');
  }
  // cycles: ascend <-> revert at full speed, check for leaks / drift
  const sc0 = G.scene.children.length, p0 = P.pos.clone();
  for (let c = 0; c < 3; c++) {
    await ascendNow();
    T.key('KeyV'); const t0 = performance.now(); while (!A.reverting && performance.now() - t0 < 2000) await frame(); T.key('KeyV', false);
    while (A.reverting) await frame(); for (let i = 0; i < 20; i++) await frame();
    await log('cycle', c, vis(), 'HUD', du(), 'scene', G.scene.children.length, 'drift', P.pos.distanceTo(p0).toFixed(3), 'canAscend', A.canStart());
  }
  await log('scene children before/after cycles', sc0, G.scene.children.length);
  await cap('Z_final');
  await log('perf after', await perf(1.5));
  const nw = G.renderer.info.programs.filter((p) => !progs0.has(p.cacheKey)).map((p) => p.name);
  await log('new programs during play', nw.length, JSON.stringify(nw));
}
