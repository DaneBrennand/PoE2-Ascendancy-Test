// hud_globes: the new bottom HUD (health / shield globe, mana / spirit globe, the frame's Berserk + stun bars) composited
// over the game at several states; logs the resource rules (mana spent by waves / nova, shield soaking, stun filling).
export default async function (T) {
  const { G, THREE, sleep, log, run } = T; const C = G.combat, bz = G.bz, P = G.player, H = G.hud;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const frames = () => [H.frame.f, H.boss.f, H.hpGlobe.f, H.mpGlobe.f];
  const shot = (name, crop = null) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null;
    const gc = G.renderer.domElement, s = gc.width / innerWidth;
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = gc.width; c.height = gc.height; g.drawImage(gc, 0, 0);
    for (const F of frames()) { const o = +getComputedStyle(F.el).opacity; if (o < 0.01) continue; F.render(); const r = F.el.getBoundingClientRect(); g.globalAlpha = o; g.drawImage(F.canvas, r.left * s, r.top * s, r.width * s, r.height * s); g.globalAlpha = 1; }
    let out = c;
    if (crop) { const k = document.createElement('canvas'); k.width = Math.round(c.width * crop[2]); k.height = Math.round(c.height * crop[3]); k.getContext('2d').drawImage(c, c.width * crop[0], c.height * crop[1], k.width, k.height, 0, 0, k.width, k.height); out = k; }
    out.toBlob((b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${name}.jpg`, { method: 'POST', body: b }).then(res, res), 'image/jpeg', 0.92); }; });
  const bottom = [0, 0.66, 1, 0.34], left = [0, 0.62, 0.3, 0.38], right = [0.7, 0.62, 0.3, 0.38];
  await log('sizes', 'phud', H.frame.el.clientWidth, 'hp', H.hpGlobe.el.clientWidth, 'x', H.hpGlobe.el.clientHeight, 'canvas', H.hpGlobe.f.pxW, 'inner', innerWidth, innerHeight);
  G.input.device = 'pad'; G.input.padType = 'xbox';
  await sleep(1.0);
  await shot('01_human_full'); await shot('01_human_full_bottom', bottom);
  // bone form: the shield fills up (arc) - capture while it is filling and full
  G.char.setHuman(false); P.human = false; C.es = 0; await sleep(1.2); await shot('02_bone_es_filling_L', left);
  await sleep(3.0); await log('bone es', C.es.toFixed(0), '/', C.maxEs);
  await shot('03_bone_full'); await shot('03_bone_full_L', left); await shot('03_bone_full_R', right);
  // damage: shield soaks first, then health; stun builds
  C.grace = 0; C.playerHit(220, P.pos.clone().add(new THREE.Vector3(0, 0, 2)), {}); await log('after 220 hit', 'es', C.es.toFixed(0), 'hp', C.hp.toFixed(0), 'stun', C.stun.toFixed(2));
  C.grace = 0; C.staggerLock = 0; C.playerHit(300, P.pos.clone().add(new THREE.Vector3(0, 0, 2)), { heavy: true }); await log('after 300 heavy', 'es', C.es.toFixed(0), 'hp', C.hp.toFixed(0), 'stun', C.stun.toFixed(2), 'stunnedT', C.stunnedT.toFixed(2));
  C.grace = 99;
  await sleep(0.08); await shot('04_hit_slosh_L', left); await sleep(0.5); await shot('05_after_hit'); await shot('05_after_hit_bottom', bottom);
  // mana: spend it down (waves) - the level drops and pours
  const m0 = C.mana; let waves = 0; for (let i = 0; i < 6; i++) if (G.fx.waveSlash(P, 1, { power: 1, blade: 0 })) waves++;
  await log('mana', m0.toFixed(0), '->', C.mana.toFixed(0), 'waves fired', waves);
  await sleep(0.15); await shot('06_mana_spent_R', right);
  C.mana = 4; C.manaDelay = 99; const ok = G.fx.waveSlash(P, 1, { power: 1, blade: 0 }); await log('wave with 4 mana fired?', !!ok, 'blink', C.manaBlink.toFixed(2));
  await sleep(0.1); await shot('07_mana_empty_blink_R', right);
  C.manaDelay = 0; await sleep(1.5); await log('mana regen after 1.5s', C.mana.toFixed(1));
  C.hp = 300; C.hpChip = 520; C.chipT = -99; C.manaDelay = 99; C.mana = 45; await sleep(0.8); await shot('08_mid_levels'); await shot('08_mid_bottom', bottom);
  // Berserk meter (bottom bar) and stun (top bar)
  bz.meter = 0.6; C.stun = 0.55; C.stunT = -99; await sleep(0.6); await shot('09_bars_bottom', bottom);
  bz.meter = 1; bz.ready = true; await sleep(1.0); await shot('10_bz_ready_bottom', bottom);
  // health regen
  C.hurtT = 9; C.chipT = 0; const h0 = C.hp; await sleep(2.0); await log('hp regen 2s', h0.toFixed(0), '->', C.hp.toFixed(0));
  await log('perf', await T.perf(3));
  const t0 = performance.now(); for (let i = 0; i < 60; i++) { H.hpGlobe.f.render(); H.mpGlobe.f.render(); H.hpGlobe.f.r.getContext().finish(); H.mpGlobe.f.r.getContext().finish(); } await log('globes render x60 (incl finish) ms', (performance.now() - t0).toFixed(1));
}
