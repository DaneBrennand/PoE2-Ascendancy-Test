// scabbard agent: the ascension with the twin swords seated in their hip scabbards and the Montante drawn (gs stance), then (2nd run) the Montante seated on the back: scabbards + blades must burn with the outfit. Based on transform_seq: the whole ascension as a frame sequence (every 0.15 s of game time, game slowed 4x for capture)
// from two angles, plus face / eyes close-ups and the ground blood. ?trproxy until the real human model lands.
export default async function (T) {
  const { G, sleep, frame, cap, log, perf } = T;
  const A = G.ascend, P = G.player, R = G.rig;
  await log('human', P.human, 'proxy', A.proxy, 'real', A.real, 'clip', !!P.clip('ascend'), 'programs', G.renderer.info.programs.length);
  const progs0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  let adj = 0, gain = 0.2, px = null; const hv = new T.THREE.Vector3();
  const view = (yo, d, pt, center = false) => { if (center) { A.J.head.getWorldPosition(hv); hv.project(G.camera); if (Math.abs(hv.x) < 1.5) { if (px !== null && Math.abs(hv.x) > Math.abs(px) + 0.03) gain = -gain; px = hv.x; adj += hv.x * gain; } } R.yaw = P.yaw + yo + adj; R.dist = d; R.pitch = pt; R.recenterT = 0; };
  async function run(tag, yo, d, pt, step, maxN = 40, slow = 0.25, center = false, viaKey = false) {
    adj = 0; px = null;
    for (let i = 0; i < 40; i++) { view(yo, d, pt, center); await frame(); }
    await cap(tag + '_pre');
    window.__timeScale = slow; await frame();
    let ok; if (viaKey) { T.key('KeyV'); await frame(); await frame(); T.key('KeyV', false); ok = A.active; } else ok = A.start(); await log(tag, 'start', ok, viaKey ? '(V key)' : '');
    let next = 0, n = 0;
    while (A.active && n < maxN) { view(yo, d, pt, center); await frame(); if (A.t >= next) { await cap(`${tag}_${String(n).padStart(2, '0')}_t${A.t.toFixed(2)}`); n++; next += step; } }
    window.__timeScale = 1;
    for (let i = 0; i < 30; i++) { view(yo, d, pt); await frame(); }
    await cap(tag + '_after'); await log(tag, 'frames', n, 'human now', P.human);
  }
  T.key('KeyF'); await frame(); T.key('KeyF', false); await sleep(2.0); await log('stance', P.stance, JSON.stringify(Object.fromEntries(Object.entries(G.weapons.hstow).map(([k, v]) => [k, v.mode]))));
  await run('S', Math.PI / 2 + 0.3, 2.6, -0.1, 0.12, 40, 0.1);   // left side: Commander on the left hip
  await log('scabbards visible after', Object.values(G.weapons.sheath).map((s) => s.mesh.visible).join(','));
  A.reset(); P.pos.x += 5; P.group.position.copy(P.pos); await sleep(1.5);
  await log('after reset human', P.human, 'stance', P.stance, 'scabbards visible', Object.values(G.weapons.sheath).map((s) => s.mesh.visible).join(','));
  T.key('KeyF'); await frame(); T.key('KeyF', false); await sleep(2.0);
  await run('B', Math.PI * 0.9, 2.8, 0.0, 0.12, 40, 0.1);   // back: Montante on the back (dual stance)
  const nw = G.renderer.info.programs.filter((p) => !progs0.has(p.cacheKey)).map((p) => p.name);
  await log('new programs during play', nw.length, JSON.stringify(nw));
}
