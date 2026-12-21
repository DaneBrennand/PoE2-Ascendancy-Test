// transform agent: the whole ascension as a frame sequence (every 0.15 s of game time, game slowed 4x for capture)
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
  await log('perf idle', await perf(1.5));
  const du = () => { const sl = G.hud.frame && G.hud.frame.slots && G.hud.frame.slots.find((x) => x.id === 'du'); return sl ? sl.icon : '?'; };
  await log('HUD D-up while human:', du());
  await run('A', 0.35, 3.0, -0.08, 0.06, 70, 0.06, false, true);   // front 3/4, low: dense frames (the pelvis reveal)
  await log('HUD D-up after the ascension:', du());   // the real input: V                // front 3/4: full body
  A.reset(); P.pos.x += 5; P.group.position.copy(P.pos); await sleep(1.5);
  await run('B', Math.PI * 0.8, 3.6, 0.32, 0.15);      // back 3/4, a little higher
  A.reset(); P.pos.x -= 5; P.group.position.copy(P.pos); await sleep(1.5);
  await run('S', Math.PI / 2, 2.8, -0.2, 0.1, 45, 0.1);   // side, low angle
  A.reset(); P.pos.x -= 5; P.group.position.copy(P.pos); await sleep(1.5);
  await run('F', 0.0, 2.0, 0.16, 0.2, 30, 0.25, true);   // face / eyes close-up, head kept centred
  A.reset(); P.pos.x += 10; P.group.position.copy(P.pos); await sleep(1.5);
  await run('Q', Math.PI, 4.75, 0.22, 0.15, 40, 0.15, false, true);   // gameplay camera (behind, default distance), V key
  for (let i = 0; i < 20; i++) { view(0.6, 3.0, 1.0); await frame(); }
  await cap('G_ground_top');
  P.pos.x += 5; P.group.position.copy(P.pos); for (let i = 0; i < 60; i++) { view(0.3, 2.4, 0.75); await frame(); } await cap('G_ground_B');
  // play after: the bone form plays on - Berserk (V) still works
  G.bz.ready = true; G.bz.meter = 1; await sleep(0.3); T.key('KeyV'); await frame(); await frame(); T.key('KeyV', false);
  for (let i = 0; i < 40; i++) { view(0.5, 3.4, 0.15); await frame(); } await sleep(1.6); await cap('P_berserk'); await log('berserk after ascension', G.bz.active, 'action', P.action && P.action.key);
  await log('perf after', await perf(1.5));
  const nw = G.renderer.info.programs.filter((p) => !progs0.has(p.cacheKey)).map((p) => p.name);
  await log('new programs during play', nw.length, JSON.stringify(nw));
}
