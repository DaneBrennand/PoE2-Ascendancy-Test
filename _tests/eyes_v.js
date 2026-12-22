// eyes: bone-form eyes not-ready (cyan) -> Berserk ready (red glint + cyan split) -> active -> back; run with &bone
export default async function (T) {
  const { G, sleep, frame, cap, log, key, THREE } = T;
  const { bz, player: P, rig: R, photo } = G;
  const keys0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  const U = G.gradePass.uniforms;
  const head = () => { const e = G.spirit.eyes[0].p.clone().add(G.spirit.eyes[1].p).multiplyScalar(0.5).project(G.camera); return [+(e.x * 0.5 + 0.5).toFixed(4), +(0.5 - e.y * 0.5).toFixed(4)]; };
  const shot = async (n) => { await cap(n); await log('F', n, JSON.stringify(head()), 'eyeK', (bz.eyeK || 0).toFixed(2), 'uR', U.uEyeReady.value.toFixed(2), 'size', U.uEyeSize.value.toFixed(3), 'bzk', bz.k.toFixed(2), 'ready', bz.ready, 'active', bz.active); };
  const view = async (yo, d, pt, n = 30) => { for (let i = 0; i < n; i++) { R.yaw = P.yaw + yo; R.dist = d; R.pitch = pt; R.recenterT = 0; await frame(); } };
  const close = async (n, yo = 0.25, d = 0.75) => { photo.enter(); const t = G.spirit.eyes[0].p.clone().add(G.spirit.eyes[1].p).multiplyScalar(0.5); photo.target.copy(t); photo.yaw = P.yaw + yo; photo.pitch = 0.03; photo.dist = d; await frame(); await frame(); await shot(n); photo.exit(); await frame(); };
  const game = async (n) => { await view(0.3, 4.2, 0.18); await shot(n); };
  const set = (v) => { if (v) { for (let i = 0; i < 11; i++) bz.addSwing(); } else { bz.ready = false; bz.meter = 0; bz.swings = 0; } };
  await sleep(2); await log('human', P.human, 'programs', keys0.size);
  await game('a_off_game'); await close('a_off_close');
  // transition in (game slowed), 0.4 s ease
  await view(0.25, 1.5, 0.05, 40);
  const trans = async (tag, v) => { window.__timeScale = 0.12; await frame(); await shot(tag + '0'); set(v); let next = 0.1, t0 = bz.t, i = 1; while (i <= 4) { await view(0.25, 1.5, 0.05, 1); if (bz.t - t0 >= next) { await shot(tag + i); i++; next += 0.1; } } window.__timeScale = 1; };
  await trans('in', true);
  await sleep(1.8); await game('b_ready_game'); await close('b_ready_close'); await close('b_ready_side', 1.0); await close('b_ready_mid', 0.25, 2.0);
  await view(Math.PI * 0.85, 3.5, 0.1); await shot('b_ready_back');
  await view(0.25, 1.5, 0.05, 40); await trans('out', false);
  await sleep(0.6); await close('c_off_again');
  set(true); await sleep(1.8); await view(0.3, 4.2, 0.18);
  window.__timeScale = 0.2; await frame(); key('KeyV'); await frame(); await frame(); key('KeyV', false);
  let i = 0, t0 = bz.t, last = -1;
  for (let f = 0; f < 900 && i < 6; f++) { await view(0.3, 4.2, 0.18, 1); if (bz.active && bz.t - last > 0.14) { await shot('act' + i); i++; last = bz.t; } }
  window.__timeScale = 1; await sleep(2.5); await game('d_berserk_game'); await close('d_berserk_close');
  // power down
  bz.timer = 0; for (let f = 0; f < 600 && bz.active; f++) await view(0.3, 4.2, 0.18, 1); await sleep(1.5); await game('e_after_game'); await close('e_after_close');
  // human form: unaffected even with the meter full
  G.ascend.reset(); set(true); await sleep(1.5); await close('h_human_ready'); 
  const nw = G.renderer.info.programs.filter((p) => !keys0.has(p.cacheKey)).map((p) => p.name);
  await log('new programs during play', nw.length, JSON.stringify(nw), 'total', G.renderer.info.programs.length);
}
