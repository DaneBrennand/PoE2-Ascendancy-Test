// loadperf: load-stage timings, GPU / backend string, program count, then uncapped frame times (the job launches Chrome with
// vsync / frame-rate limit off) in: hub idle, hub walk, bone idle, Berserk swings, Sanctum boss fight. Muted.
export default async function (T) {
  const { G, sleep, frame, log, perf, key } = T; const P = G.player, I = G.input;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const gl = G.renderer.getContext(); const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  await log('gpu', dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?');
  await log('loadT', JSON.stringify(window.__loadT || {}), 'programs', G.renderer.info.programs.length);
  if (window.__loadInfo) { const L = window.__loadInfo; await log('stages', JSON.stringify(L.stages)); await log('late programs', (L.late || []).length, JSON.stringify((L.late || []).slice(0, 12))); }
  { const gl = G.renderer.getContext(); const T2 = window.__progTimes; const rows = [];
    for (const p of G.renderer.info.programs) { const fs = gl.getShaderSource(p.fragmentShader) || '', vs = gl.getShaderSource(p.vertexShader) || '';
      rows.push([T2 && T2.has(p) ? Math.round(T2.get(p)) : -1, p.name, fs.length, vs.length, (p.cacheKey || '').slice(0, 60)]); }
    rows.sort((a, b) => b[0] - a[0]); await log('PROGS', JSON.stringify(rows)); }
  await log('stuck', JSON.stringify(window.__progStuck || null));
  if (window.__loadInfo) await log('slow draws', JSON.stringify((window.__loadInfo.slow || []).sort((a, b) => b[0] - a[0]).slice(0, 40)), 'n', (window.__loadInfo.slow || []).length, 'sum', (window.__loadInfo.slow || []).reduce((s, r) => s + r[0], 0));
  if (location.search.includes('lponly')) return;
  await sleep(1.5);
  const pf = async (tag, s = 3) => { const r = await perf(s); await log('perf', tag, JSON.stringify(r)); };
  await pf('hub idle');
  key('KeyW'); await sleep(0.5); await pf('hub walk', 2.5); key('KeyW', false);
  G.ascend.start(); while (G.ascend.active) await frame(); await sleep(1);
  await pf('bone idle');
  G.bz.meter = 1; G.bz.ready = true; await sleep(0.4); key('KeyV'); await sleep(0.12); key('KeyV', false);
  for (let i = 0; i < 80 && !G.bz.active; i++) await sleep(0.1); await sleep(2.5); G.bz.timer = G.bz.DURATION;
  const swing = (async () => { for (let i = 0; i < 10; i++) { I.mouseBtn.add(0); I.mlatch.add(0); await frame(); I.mouseBtn.delete(0); await sleep(0.32); } })();
  await pf('berserk swings', 3); await swing;
  G.startWarp(); await sleep(7); key('KeyW'); await sleep(5); key('KeyW', false); await sleep(3);
  await pf('sanctum boss', 4);
  await log('programs end', G.renderer.info.programs.length);
}
