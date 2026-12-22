// Berserk-ready red accents on bone attacks: twin + greatsword lights and a wave skill, not ready vs ready; &bone
export default async function (T) {
  const { G, sleep, frame, cap, log, key } = T;
  const { bz, player: P, rig: R, input: I } = G;
  const keys0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  const view = () => { R.yaw = P.yaw + Math.PI + 0.3; R.dist = 5.5; R.pitch = 0.3; R.recenterT = 0; };
  const step = async () => { view(); await frame(); };
  const set = (v) => { if (v) { for (let i = 0; i < 11; i++) bz.addSwing(); } else { bz.ready = false; bz.meter = 0; bz.swings = 0; } };
  const idle = async (s) => { window.__timeScale = 1; const e = performance.now() + s * 1000; while (performance.now() < e) await step(); };
  const act = async (tag, name, times) => {
    await idle(0.6); P.startAction(name, { blendIn: 0.1 }); let i = 0;
    for (let f = 0; f < 3000 && i < times.length; f++) { const a = P.action; window.__timeScale = a && a.t < times[i] - 0.15 ? 0.5 : 0.08; await step(); const b = P.action; if (!b) break; if (b.t >= times[i]) { await cap(`${tag}_${i}`); await log(tag, i, name, b.t.toFixed(2), 'uReady', (bz.eyeK || 0).toFixed(2)); i++; } }
    window.__timeScale = 0.7; while (P.action) await step(); window.__timeScale = 1;
  };
  const nw = () => G.renderer.info.programs.filter((p) => !keys0.has(p.cacheKey)).map((p) => p.name);
  await idle(1.5);
  for (const v of [false, true]) {
    const t = v ? 'wvon' : 'wvoff';
    set(v); await act(t + '_lac', 'gs/lacerate', [2.72, 2.8, 2.92]);
  }
  await log('new programs so far', nw().length, 'total', G.renderer.info.programs.length);
}
