// hud_globes2: close-ups of the two globes at their own canvas resolution (run with &hudpr=3): mid levels, a big drop
// (the pour + slosh) frame by frame, low health, mana refused flicker. Muted.
export default async function (T) {
  const { G, sleep, log, run } = T; const C = G.combat, P = G.player, H = G.hud;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const shot = (name, F) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null;
    const gc = G.renderer.domElement, s = gc.width / innerWidth, r = F.el.getBoundingClientRect();
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = F.pxW; c.height = F.pxH;
    g.drawImage(gc, r.left * s, r.top * s, r.width * s, r.height * s, 0, 0, c.width, c.height); F.render(); g.drawImage(F.canvas, 0, 0);
    c.toBlob((b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${name}.jpg`, { method: 'POST', body: b }).then(res, res), 'image/jpeg', 0.93); }; });
  await log('globe canvas', H.hpGlobe.f.pxW, 'x', H.hpGlobe.f.pxH);
  G.char.setHuman(false); P.human = false; C.grace = 99; await sleep(1.0);
  const hold = () => { C.hurtT = -99; C.manaDelay = 99; C.esDelay = 99; };
  C.hp = 560; C.hpChip = 560; C.mana = 42; C.manaChip = 42; C.es = 170; hold(); await sleep(2.0); hold();
  for (let i = 0; i < 3; i++) { await shot('a_mid_hp_' + i, H.hpGlobe.f); await shot('a_mid_mp_' + i, H.mpGlobe.f); await sleep(0.3); hold(); }
  // a big drop: 85% -> 35% health in one blow (chip lingers), frames every ~70 ms
  C.hp = 850; C.hpChip = 850; hold(); await sleep(1.5); hold(); C.hp = 350; C.chipT = 0;
  for (let i = 0; i < 10; i++) { await shot('b_drop_' + String(i).padStart(2, '0'), H.hpGlobe.f); await sleep(0.05); hold(); }
  await sleep(1.0); hold(); await shot('b_drop_settled', H.hpGlobe.f);
  // low health (pulse) and a near-empty mana orb
  C.hp = 150; C.hpChip = 150; C.mana = 8; C.manaChip = 8; hold(); await sleep(1.5); hold();
  await shot('c_low_hp', H.hpGlobe.f); await shot('c_low_mp', H.mpGlobe.f);
  C.manaBlink = 0.7; await sleep(0.05); await shot('d_blink_mp', H.mpGlobe.f);
  // human form: the shield arc empties away
  G.char.setHuman(true); P.human = true; C.hp = 700; C.hpChip = 700; hold(); await sleep(1.5); hold(); await shot('e_human_hp', H.hpGlobe.f);
}
