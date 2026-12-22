// Berserk-ready red accents on bone attacks: twin + greatsword lights and a wave skill, not ready vs ready; &bone
export default async function (T) {
  const { G, sleep, frame, cap, log, key } = T;
  const { bz, player: P, rig: R, input: I } = G;
  const keys0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  const view = () => { R.yaw = P.yaw + 1.25; R.dist = 4.2; R.pitch = 0.22; R.recenterT = 0; };
  const step = async () => { view(); await frame(); };
  const set = (v) => { if (v) { for (let i = 0; i < 11; i++) bz.addSwing(); } else { bz.ready = false; bz.meter = 0; bz.swings = 0; } };
  const idle = async (s) => { window.__timeScale = 1; const e = performance.now() + s * 1000; while (performance.now() < e) await step(); };
  const act = async (tag, name, times) => {
    await idle(0.8); window.__timeScale = 0.08; await frame();
    P.startAction(name, { blendIn: 0.1 }); let i = 0;
    for (let f = 0; f < 2500 && i < times.length; f++) { await step(); const a = P.action; if (!a) break; if (a.t >= times[i]) { await cap(`${tag}_${i}`); await log(tag, i, name, a.t.toFixed(2), 'uReady', G.gradePass.uniforms.uEyeReady.value.toFixed(2), 'eyeK', (bz.eyeK || 0).toFixed(2)); i++; } }
    window.__timeScale = 0.6; while (P.action) await step(); window.__timeScale = 1;
  };
  const light = async (tag) => {
    await idle(0.8); window.__timeScale = 0.08; await frame();
    I.mouseBtn.add(0); I.mlatch.add(0); await step(); await step(); I.mouseBtn.delete(0);
    const a0 = P.action; if (!a0) return log(tag, 'no action');
    const h = a0.mv.hits[0]; const times = [h[0] + 0.04, (h[0] + h[1]) / 2 + 0.05, h[1] + 0.06]; let i = 0;
    for (let f = 0; f < 1500 && i < 3 && P.action; f++) { await step(); if (P.action && P.action.t >= times[i]) { await cap(`${tag}_${i}`); await log(tag, i, a0.key, (P.action ? P.action.t : -1).toFixed(2)); i++; } }
    window.__timeScale = 0.6; while (P.action) await step(); window.__timeScale = 1;
  };
  await idle(1.5);
  for (const st of ['dual', 'gs']) {
    if (P.stance !== st) { key('KeyF'); await step(); await step(); key('KeyF', false); await idle(2); }
    for (const v of [false, true]) {
      set(v); await idle(0.8); const t = st + (v ? '_on' : '_off');
      await light(t + '_light'); set(v);
      await act(t + '_wave', st + '/lacerate', [1.45, 2.75, 2.95]);
    }
  }
  const nw = G.renderer.info.programs.filter((p) => !keys0.has(p.cacheKey)).map((p) => p.name);
  await log('new programs during play', nw.length, JSON.stringify(nw), 'total', G.renderer.info.programs.length, 'stance', P.stance);
}
