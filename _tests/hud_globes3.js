// hud_globes3: the liquid's motion - the game clock frozen, the globes' own clock stepped 1/12 s per capture (run with
// &hudpr=2). Both globes at ~60 %, bone form. Muted.
export default async function (T) {
  const { G, sleep, log, run } = T; const C = G.combat, P = G.player, H = G.hud;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const shot = (name, F) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null;
    const gc = G.renderer.domElement, s = gc.width / innerWidth, r = F.el.getBoundingClientRect();
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = F.pxW; c.height = F.pxH;
    g.drawImage(gc, r.left * s, r.top * s, r.width * s, r.height * s, 0, 0, c.width, c.height); F.render(); g.drawImage(F.canvas, 0, 0);
    c.toBlob((b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${name}.jpg`, { method: 'POST', body: b }).then(res, res), 'image/jpeg', 0.9); }; });
  G.char.setHuman(false); P.human = false; C.grace = 99; await sleep(1.0);
  const hold = () => { C.hurtT = -99; C.manaDelay = 99; C.esDelay = 99; };
  C.hp = 600; C.hpChip = 600; C.mana = 62; C.manaChip = 62; C.es = 200; hold(); await sleep(2.5); hold();
  window.__fixedDt = 1e-6;
  for (let i = 0; i < 36; i++) {
    const tt = 20 + i / 12;
    for (const [n, Gl] of [['hp', H.hpGlobe], ['mp', H.mpGlobe]]) { Gl.t = tt; const u = Gl.orb.material.uniforms; u.time.value = tt; Gl.arc.material.uniforms.time.value = tt; await shot(n + '_' + String(i).padStart(2, '0'), Gl.f); }
  }
  delete window.__fixedDt;
  const t0 = performance.now(); for (let i = 0; i < 60; i++) { H.hpGlobe.f.render(); H.mpGlobe.f.render(); H.hpGlobe.f.r.getContext().finish(); H.mpGlobe.f.r.getContext().finish(); } await log('globes render x60 (incl finish) ms', (performance.now() - t0).toFixed(1), 'px', H.hpGlobe.f.pxW);
}
