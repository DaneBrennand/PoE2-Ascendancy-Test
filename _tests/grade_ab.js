// grade_ab: film-look A/B on the real GPU. Per scene (human hub, bone hub, sanctum + boss fire, Berserk in the sanctum):
// game time frozen, the same frame captured with every look at full strength (any strength = a linear blend offline).
// Plus the grade pass's own GPU cost (look off vs on) and the program count (no compiles during play).
export default async function (T) {
  const { G, sleep, frame, cap, log, key, perf } = T;
  const keys0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  const looks = ['off', 'kodak2383', 'fuji3513', 'vision500t'];
  await log('film ready', G.film.ready, 'look', G.film.look, 'k', G.film.k);
  const sweep = async (tag) => {
    window.__timeScale = 0; await frame(); await frame();
    for (const l of looks) { G.film.set(l, 1, false); await frame(); await frame(); await cap(tag + '_' + l); }
    window.__timeScale = 1;
  };
  const gl = G.renderer.getContext(), px = new Uint8Array(4);
  const cost = async (l) => {   // the grade pass alone, 120 times, synced by a 1-px readback
    G.film.set(l, 1, false); const gp = G.gradePass, C = G.composer; await frame();
    const run = (n) => { for (let i = 0; i < n; i++) gp.render(G.renderer, C.writeBuffer, C.readBuffer, 0.016, false); G.renderer.setRenderTarget(C.writeBuffer); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    run(10); const t0 = performance.now(); run(120); return +((performance.now() - t0) / 120).toFixed(4);
  };
  await sleep(2.0); await sweep('a_human');
  G.char.setHuman(false); G.player.human = false; await sleep(3.0); await sweep('b_bone');
  for (let r = 0; r < 3; r++) await log('grade pass ms/run', 'off', await cost('off'), 'kodak2383', await cost('kodak2383'), 'fuji3513', await cost('fuji3513'));
  G.film.set('off', 1, false); await log('perf off', JSON.stringify(await perf(2)));
  G.film.set('kodak2383', 1, false); await log('perf 2383', JSON.stringify(await perf(2)));
  G.startWarp(); const e = performance.now() + 15000;
  while (performance.now() < e && !(G.arena.active && document.getElementById('veil').style.opacity < 0.05)) await sleep(0.2);
  await sleep(1.5); await sweep('c_arena');
  if (G.boss) { try { G.boss.force('grand'); await sleep(2.0); await sweep('d_boss_grand1'); await sleep(3.1); await sweep('e_boss_grand2'); } catch (e) { await log('boss', String(e)); } }
  G.bz.meter = 1; G.bz.ready = true; key('KeyV'); await sleep(0.12); key('KeyV', false);
  await sleep(6.0); await sweep('f_berserk'); await log('bz active', G.bz.active);
  await log('new programs during play', G.renderer.info.programs.filter((p) => !keys0.has(p.cacheKey)).length, 'total', G.renderer.info.programs.length);
}
