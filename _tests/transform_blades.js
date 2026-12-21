// transform5: the bone blades materialise grip -> tip during the Ascension (twin swords and greatsword), close-ups
export default async function (T) {
  const { G, sleep, frame, cap, log, perf } = T;
  const A = G.ascend, P = G.player, R = G.rig, W = G.weapons;
  await log('human', P.human, 'real', A.real, 'programs', G.renderer.info.programs.length);
  const progs0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  const view = (yo, d, pt) => { R.yaw = P.yaw + yo; R.dist = d; R.pitch = pt; R.recenterT = 0; };
  const st = () => ['R1', 'L1', 'GS0', 'GSL'].map((k) => `${k}:${W.items[k].visible ? 'V' : '-'}${(W.mat(k).userData.rev.value > 50 ? 'ok' : W.mat(k).userData.rev.value.toFixed(2))}/h${(W.hitems[k] || []).some((o) => o.visible) ? 'V' : '-'}`).join(' ');
  async function run(tag, yo, d, pt, step, maxN, slow) {
    for (let i = 0; i < 40; i++) { view(yo, d, pt); await frame(); }
    await cap(tag + '_pre'); await log(tag, 'pre', st());
    window.__timeScale = slow; await frame();
    const ok = A.start(); await log(tag, 'start', ok, 'stance', P.stance);
    let next = 0, n = 0; const L = [];
    while (A.active && n < maxN) { view(yo, d, pt); await frame(); if (A.t >= next) { await cap(`${tag}_${String(n).padStart(2, '0')}_t${A.t.toFixed(2)}`); L.push(A.t.toFixed(2) + ' ' + st()); n++; next += step; } }
    window.__timeScale = 1;
    for (let i = 0; i < 30; i++) { view(yo, d, pt); await frame(); }
    await cap(tag + '_after'); await log(tag, 'frames', n, 'human now', P.human, '\n  ' + L.join('\n  '), '\n  after', st());
  }
  // twin swords: front, close
  await run('D', 0.25, 2.0, -0.02, 0.07, 60, 0.07);
  await log('D boneStarted', A.boneStarted);
  // greatsword stance (human): stow the twins, Montante in the hands
  A.reset(); P.pos.x += 5; P.group.position.copy(P.pos);
  P.stance = 'gs'; W.setStance('gs', false); W.humanStance('gs', 0); await sleep(1.5);
  await run('Z', 0.6, 2.4, 0.0, 0.07, 60, 0.07);
  // the side view of the twins
  A.reset(); P.pos.x -= 5; P.group.position.copy(P.pos);
  P.stance = 'dual'; W.setStance('dual', false); W.humanStance('dual', 0); await sleep(1.5);
  await run('S', Math.PI / 2 + 0.2, 2.1, -0.05, 0.08, 50, 0.08);
  await log('perf after', await perf(1.5));
  const nw = G.renderer.info.programs.filter((p) => !progs0.has(p.cacheKey)).map((p) => p.name);
  await log('new programs during play', nw.length, JSON.stringify(nw));
}
