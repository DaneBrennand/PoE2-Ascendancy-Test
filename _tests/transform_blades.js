// transform5: the bone blades materialise grip -> tip during the Ascension (twin swords and greatsword), close-ups
export default async function (T) {
  const { G, sleep, frame, cap, log, perf } = T;
  const A = G.ascend, P = G.player, R = G.rig, W = G.weapons;
  await log('human', P.human, 'real', A.real, 'programs', G.renderer.info.programs.length);
  const progs0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  const view = (yo, d, pt) => { R.yaw = P.yaw + yo; R.dist = d; R.pitch = pt; R.recenterT = 0; };
  // human weapon burned fraction (CPU twin of the mask) per slot, and the bone blade's reveal fraction
  const burnt = (k) => { const set = new Set(); for (const r of (W.hitems[k] || [])) r.traverse((x) => set.add(x)); let n = 0, b = 0; 
    for (const smp of A.samples[0]) if (smp.rigid && set.has(smp.o)) { n++; if (smp.f < A.__Fx) b++; } return n ? Math.round(100 * b / n) : -1; };
  const revp = (k) => { const v = W.mat(k).userData.rev.value, r = W.rev[k]; return !W.items[k].visible ? 0 : v > 50 ? 100 : Math.max(0, Math.round(100 * v / r.len)); };
  const st2 = () => `F ${A.TR.uTrFront.value.toArray().map((x) => x.toFixed(2)).join(',')} rig ${A.TR.uTrRig.value.toFixed(2)} | humanR ${burnt('R1')}% humanL ${burnt('L1')}% humanGS ${burnt('GS0')}% | boneR ${revp('R1')}% boneL ${revp('L1')}% boneGS ${revp('GS0')}% | hVis R${(W.hitems.R1||[]).some((o)=>o.visible)?1:0} L${(W.hitems.L1||[]).some((o)=>o.visible)?1:0} GS${(W.hitems.GS0||[]).some((o)=>o.visible)?1:0}`;
  const st = () => ['R1', 'L1', 'GS0', 'GSL'].map((k) => `${k}:${W.items[k].visible ? 'V' : '-'}${(W.mat(k).userData.rev.value > 50 ? 'ok' : W.mat(k).userData.rev.value.toFixed(2))}/h${(W.hitems[k] || []).some((o) => o.visible) ? 'V' : '-'}`).join(' ');
  async function run(tag, yo, d, pt, step, maxN, slow, dense0 = 1.7, dense1 = 3.25) {
    for (let i = 0; i < 40; i++) { view(yo, d, pt); await frame(); }
    await cap(tag + '_pre'); await log(tag, 'pre', st());
    window.__timeScale = slow; await frame();
    const ok = A.start(); await log(tag, 'start', ok, 'stance', P.stance);
    let next = 0, n = 0; const L = [];
    while (A.active && n < maxN) { view(yo, d, pt); await frame(); A.__Fx = A.TR.uTrRig.value;
      const dense = A.t > dense0 && A.t < dense1;   // every frame around the hand-off
      if (dense || A.t >= next) { const nm = `${tag}_${String(n).padStart(3, '0')}_t${A.t.toFixed(3)}`; await cap(nm); L.push(nm + ' ' + st2()); n++; if (A.t >= next) next += step; } }
    window.__timeScale = 1;
    for (let i = 0; i < 30; i++) { view(yo, d, pt); await frame(); }
    await cap(tag + '_after'); await log(tag, 'frames', n, 'human now', P.human, '\n  ' + L.join('\n  '), '\n  after', st());
  }
  // twin swords: front, close
  await run('D', 0.25, 2.0, -0.02, 0.12, 200, 0.05);
  await log('D boneStarted', A.boneStarted);
  // greatsword stance (human): stow the twins, Montante in the hands
  A.reset(); P.pos.x += 5; P.group.position.copy(P.pos);
  P.stance = 'gs'; W.setStance('gs', false); W.humanStance('gs', 0); await sleep(1.5);
  await run('Z', 0.6, 2.4, 0.0, 0.12, 200, 0.05);
  // the side view of the twins
  A.reset(); P.pos.x -= 5; P.group.position.copy(P.pos);
  P.stance = 'dual'; W.setStance('dual', false); W.humanStance('dual', 0); await sleep(1.5);
  await run('S', Math.PI / 2 + 0.2, 2.1, -0.05, 0.15, 200, 0.08);
  // head close-up: the hair burns away (no hard hide)
  A.reset(); P.pos.x += 5; P.group.position.copy(P.pos); await sleep(1.5);
  await run('H', 0.1, 1.25, 0.05, 0.1, 60, 0.06, 9, 9);
  await log('perf after', await perf(1.5));
  const nw = G.renderer.info.programs.filter((p) => !progs0.has(p.cacheKey)).map((p) => p.name);
  await log('new programs during play', nw.length, JSON.stringify(nw));
}
