// nova3 (from xnova2_cmp): all five novas, no hair - soft flame bodies.
// xnova2: the X skill's small nova vs the Ascension / Berserk-ignition nova - same cameras, frame-exact at matching
// fractions of each nova's reach (k = R / Rmax); bone then Berserk; gameplay + close cams; frame time while X novas fly
export default async function (T) {
  const { G, sleep, frame, cap, log, perf } = T;
  const A = G.ascend, P = G.player, R = G.rig, cx = G.fx.cx, bz = G.bz, X = G.xskill;
  const progs0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  const view = (yo, d, pt) => { R.yaw = P.yaw + yo; R.dist = d; R.pitch = pt; R.recenterT = 0; };
  const KS = [0.12, 0.3, 0.55];
  const CAMS = { g: [0, 6, 0.32], c: [2.6, 3.6, 0.14] };
  async function strip(tag, key, cam) {   // a nova just launched (cx[key]): step frame-exact to each k and capture
    let i = 0; const seen = cx[key];
    for (const kk of KS) {
      let g = 0; while (cx[key] === seen && cx[key] && cx[key].R / cx[key].Rmax < kk && g++ < 600) { window.__fixedDt = 1 / 120; view(...cam); await frame(); }
      window.__fixedDt = 0; view(...cam); await cap(`${tag}_${i++}_k${kk}`);
      { const RB = key === 'miniS' ? cx.gfMini : cx.gfNova; if (RB) await log(tag, kk, 'ribbons vis', RB.mesh.visible, 'live', RB.hist.filter((h) => h.length > 1).length, 'cols', RB.hist.reduce((a, h) => a + h.length, 0), 'uRed', RB.U.uRed ? RB.U.uRed.value : '-'); }
    }
    window.__fixedDt = 1 / 60; let g = 0; while (cx[key] === seen && g++ < 600) await frame();
  }
  const settle = async (cam, n = 30) => { for (let i = 0; i < n; i++) { view(...cam); await frame(); } };
  // ---- bone: Ascension nova (gameplay cam) then X novas
  await settle(CAMS.g); window.__fixedDt = 1 / 60; A.start(); let g = 0; while (!cx.novaS && g++ < 3000) { view(...CAMS.g); await frame(); }
  await strip('asc_g', 'novaS', CAMS.g);
  window.__fixedDt = undefined; while (A.active) await frame(); await sleep(0.5);
  A.reset(); for (let i = 0; i < 30; i++) await frame();
  await settle(CAMS.c); window.__fixedDt = 1 / 60; A.start(); g = 0; while (!cx.novaS && g++ < 3000) { view(...CAMS.c); await frame(); }
  await strip('asc_c', 'novaS', CAMS.c);
  window.__fixedDt = undefined; while (A.active) await frame(); await sleep(1.0);
  await log('bone: human', P.human, 'berserk', !!P.berserk);
  for (const c of ['g', 'c']) { await settle(CAMS[c]); window.__fixedDt = 1 / 60; X.nova(P, false); await strip('xb_' + c, 'miniS', CAMS[c]); window.__fixedDt = undefined; await sleep(0.6); }
  for (const [c, ms] of [['g', 180], ['c', 260]]) { await settle(CAMS[c], 10); X.nova(P, false); const t0 = performance.now(); while (performance.now() - t0 < ms) { view(...CAMS[c]); await frame(); } await cap('xb_rt_' + c); await sleep(0.6); }   // real-time (60+ fps) look
  { const fr = []; for (let r = 0; r < 3; r++) { X.nova(P, false); fr.push(await perf(0.7)); } await log('perf bone X nova', JSON.stringify(fr)); }
  await log('perf idle bone', JSON.stringify(await perf(1.0)));
  // ---- Berserk: ignition nova (gameplay cam) then red X novas
  for (let i = 0; i < 11; i++) bz.addSwing(); await sleep(1.0);
  window.__fixedDt = 1 / 60; P.startAction(P.stance + '/berserk', { blendIn: 0.15 });
  g = 0; while (!(bz.active && cx.novaS) && g++ < 3000) { view(...CAMS.g); await frame(); }
  await strip('bzn_g', 'novaS', CAMS.g);
  window.__fixedDt = undefined; await sleep(2.5); P.action = null;
  await log('bz active', bz.active, 'berserk', !!P.berserk);
  for (const c of ['g', 'c']) { await settle(CAMS[c]); window.__fixedDt = 1 / 60; X.nova(P, true); await strip('xz_' + c, 'miniS', CAMS[c]); window.__fixedDt = undefined; await sleep(0.6); }
  for (const [c, ms] of [['c', 260]]) { await settle(CAMS[c], 10); X.nova(P, true); const t0 = performance.now(); while (performance.now() - t0 < ms) { view(...CAMS[c]); await frame(); } await cap('xz_rt_' + c); await sleep(0.6); }
  { const fr = []; for (let r = 0; r < 3; r++) { X.nova(P, true); fr.push(await perf(0.7)); } await log('perf bz X nova', JSON.stringify(fr)); }
  // Berserk EXIT nova (gameplay + close)
  await sleep(0.6); await settle(CAMS.g, 10); window.__fixedDt = 1 / 60; bz.toggle(P); await strip('bzx_g', 'novaS', CAMS.g); window.__fixedDt = undefined; await sleep(1.0);
  await log('after exit bz active', bz.active);
  for (const [c, ms] of [['g', 180], ['c', 260]]) { await settle(CAMS[c], 10); X.nova(P, false); const t0 = performance.now(); while (performance.now() - t0 < ms) { view(...CAMS[c]); await frame(); } await cap('xb2_rt_' + c); await sleep(0.6); }
  await log('xlog', JSON.stringify(X.log.slice(-4)));
  const nw = G.renderer.info.programs.filter((p) => !progs0.has(p.cacheKey)).map((p) => p.name);
  await log('programs', G.renderer.info.programs.length, 'new during test', nw.length, JSON.stringify(nw));
}
