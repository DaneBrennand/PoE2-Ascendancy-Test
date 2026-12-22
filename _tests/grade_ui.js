// grade_ui: the Look panel in photo mode on the real GPU - opens photo mode, captures the panel, steps through the
// presets and sliders via the panel's own controls, checks uniforms, persistence, reset and that nothing compiles.
export default async function (T) {
  const { G, sleep, frame, cap, log } = T;
  const keys0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  const F = G.film, U = G.gradePass.uniforms;
  G.char.setHuman(false); G.player.human = false; await sleep(3.0);
  G.photo.enter(); await sleep(0.6); await cap('p0_panel_default');
  await log('default', JSON.stringify(F.s), 'ready', F.ready);
  const el = document.getElementById('gradeui'); await log('panel', !!el, el && getComputedStyle(el).display, el && JSON.stringify(el.getBoundingClientRect()));
  for (let i = 0; i < 3; i++) { el.querySelector('[data-step="1"]').click(); await frame(); await frame(); await cap('p1_look_' + F.look); await log('look', F.look, 'row', U.uFilmRow.value, 'k', U.uFilmK.value); }
  el.querySelector('[data-step="1"]').click(); await frame();   // back to Kodak 2383
  const slide = async (k, v) => { const r = el.querySelector(`[data-k="${k}"]`); r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); await frame(); await frame(); };
  await slide('vig', 0.4); await slide('ca', 3); await cap('p2_vig40_ca3');
  await log('vig', U.uVig.value, 'ca', U.uCAPx.value, 'stored', localStorage.getItem('bs_grade'));
  await slide('ev', 0.8); await slide('con', 1.3); await slide('sat', 0.3); await cap('p3_ev_con_sat');
  await log('expo', U.uExpo.value.toFixed(3), 'con', U.uContrast.value, 'sat', U.uSat.value);
  el.querySelector('[data-reset]').click(); await frame(); await frame(); await cap('p4_reset');
  await log('after reset', JSON.stringify(F.s), 'photo on', G.photo.on);
  G.photo.exit(); await sleep(0.5);
  await log('new programs', G.renderer.info.programs.filter((p) => !keys0.has(p.cacheKey)).length);
}
