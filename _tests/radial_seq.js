// Berserk ignition radial burst: frame-exact strip from the gameplay cam, on/off pair, cost, no new programs
export default async function (T) {
  const { G, sleep, frame, cap, log, perf, key } = T;
  const { bz, player: P, ascend: A, radialPass: RP, renderer: R } = G;
  const idle = async (n) => { for (let i = 0; i < n; i++) await frame(); };
  await sleep(1); A.start(); while (A.active) await frame(); await sleep(2);
  await log('rest perf', await perf(3), 'radial enabled', RP.enabled);
  const keys0 = new Set(R.info.programs.map((p) => p.cacheKey));
  // step the game by exactly dt for one captured frame, then freeze it
  const shot = async (name, dt) => { window.__fixedDt = dt; const p = cap(name); const f = window.__afterRender; window.__afterRender = () => { window.__fixedDt = 0; f(); }; await p; };
  for (let i = 0; i < 11; i++) bz.addSwing(); await sleep(1.5);
  window.__fixedDt = 1 / 60; P.startAction(P.stance + '/berserk', { blendIn: 0.15 });
  let guard = 0; while (!(P.action && P.action.mv.transformAt && P.action.t >= P.action.mv.transformAt - 0.06) && guard++ < 900) await frame();
  await shot('s_pre', 0);
  window.__fixedDt = 1 / 120; guard = 0; while (!bz.active && guard++ < 600) await frame();
  window.__fixedDt = 0; await frame();
  let t = RP.t; await log('triggered', bz.active, 'burst t', t.toFixed(3), 'dur', RP.dur, 'centre', RP.mat.uniforms.uCentre.value.toArray().map((x) => x.toFixed(2)));
  for (const at of [0.033, 0.066, 0.1, 0.15, 0.25, 0.4, 0.55, 0.75]) {
    while (t < at - 1e-3) { const d = Math.min(1 / 60, at - t); window.__fixedDt = d; const t0 = RP.t; await new Promise((r) => { window.__afterRender = () => { window.__afterRender = null; window.__fixedDt = 0; r(); }; }); t += d; }
    const tag = String(Math.round(at * 1000)).padStart(3, '0');
    await shot('s_' + tag + '_on', 0);
    const s = RP.strength; RP.strength = 0; await shot('s_' + tag + '_off', 0); RP.strength = s;
    await log(tag, 'amt', RP.mat.uniforms.uAmt.value.toFixed(2), 'wave', RP.mat.uniforms.uWave.value.toArray().map((x) => x.toFixed(2)), 'enabled', RP.enabled, 'lum', (await T.lum()).toFixed(1));
  }
  window.__fixedDt = undefined; await sleep(1.5);
  await log('after: enabled', RP.enabled, 'strength', RP.strength);
  const nw = R.info.programs.filter((p) => !keys0.has(p.cacheKey)).map((p) => p.name);
  await log('new programs at/after trigger', nw.length, JSON.stringify(nw));
  // frame time, Berserk active: without the burst, then with it held near full strength
  await log('berserk perf no burst', await perf(2.5));
  G.radialBurst(1, 600); await sleep(0.2); await log('berserk perf burst held', await perf(2.5));
  // isolated pass cost: 300 repeats, forced to finish by a readback
  const gl = R.getContext(), px = new Uint8Array(4), C = G.composer;
  const sync = () => { R.setRenderTarget(C.writeBuffer); R.readRenderTargetPixels(C.writeBuffer, 0, 0, 1, 1, new (C.writeBuffer.texture.type === T.THREE.HalfFloatType ? Uint16Array : Uint8Array)(4)); R.setRenderTarget(null); };
  await frame(); RP.mat.uniforms.uAmt.value = 1;
  sync(); let t0 = performance.now(); for (let i = 0; i < 300; i++) RP.render(R, C.writeBuffer, C.readBuffer); sync();
  await log('pass cost ms (GPU, per frame)', ((performance.now() - t0) / 300).toFixed(3), 'target', C.writeBuffer.width + 'x' + C.writeBuffer.height);
  RP.strength = 0;
}
