// the Berserk-ready flash, frame by frame (frozen game time): gameplay cam behind, front, close. Run with extra='&bone'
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
    // exact envelope times: game time frozen, the flash clock (and the 0.4 s red ease) set directly
    for (const ms of [30, 65, 200, 400, 900]) {
      window.__timeScale = 0; bz.flashT = ms / 1000; bz.eyeLin = Math.min(1, ms / 400); await view(); await view();
      const n = tag + '_' + String(Math.round(ms / 10)).padStart(2, '0'); await cap(n);
      await log(n, 't', bz.flashT.toFixed(3), 'flash', U.uEyeFlash.value.toFixed(2), 'eyeReady', U.uEyeReady.value.toFixed(2));
    }
    window.__timeScale = 1;
  };
  await run('behind', Math.PI + 0.25, 4.2, 0.18);
  await run('front', 0.3, 4.2, 0.18);
  await run('side', Math.PI / 2, 4.2, 0.18);
  await run('sideclose', Math.PI / 2, 1.4, 0.05);
  await run('behindclose', Math.PI + 0.25, 1.6, 0.12);
  await run('close', 0.25, 1.4, 0.05);
  await log('new programs during play', G.renderer.info.programs.filter((p) => !keys0.has(p.cacheKey)).length, 'total', G.renderer.info.programs.length);
}
