// the Berserk-ready flash, frame by frame (game time stepped slowly): gameplay cam behind, front, close; &bone
export default async function (T) {
  const { G, frame, cap, log } = T;
  const { bz, player: P, rig: R } = G;
  const keys0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  const U = G.gradePass.uniforms;
  const set = (v) => { if (v) { for (let i = 0; i < 11 && !bz.ready; i++) bz.addSwing(); } else { bz.ready = false; bz.meter = 0; bz.swings = 0; } };
  const run = async (tag, yo, d, pt) => {
    const view = async () => { R.yaw = P.yaw + yo; R.dist = d; R.pitch = pt; R.recenterT = 0; await frame(); };
    window.__timeScale = 1; set(false); const e = performance.now() + 1500; while (performance.now() < e) await view();
    window.__timeScale = 0.04; await view(); await cap(tag + '_00'); set(true);
    let t = 0;
    for (const at of [0.03, 0.07, 0.15, 0.3, 0.5, 0.9]) {
      window.__timeScale = 1; for (let f = 0; f < 200 && bz.flashT < at - 0.02; f++) { window.__timeScale = bz.flashT < at - 0.08 ? 0.6 : 0.15; await view(); }
      window.__timeScale = 0.04; await view(); const n = tag + '_' + String(Math.round(at * 100)).padStart(2, '0'); await cap(n);
      await log(n, 't', bz.flashT.toFixed(3), 'flash', U.uEyeFlash.value.toFixed(2), 'eyeReady', U.uEyeReady.value.toFixed(2));
    }
    window.__timeScale = 1;
  };
  await run('behind', Math.PI + 0.25, 4.2, 0.18);
  await run('front', 0.3, 4.2, 0.18);
  await run('close', 0.25, 1.4, 0.05);
  await log('new programs during play', G.renderer.info.programs.filter((p) => !keys0.has(p.cacheKey)).length, 'total', G.renderer.info.programs.length);
}
