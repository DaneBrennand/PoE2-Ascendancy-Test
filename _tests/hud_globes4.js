// hud_globes4: the surface at rest (must be still) and after a hit (pour + swing + ripples settling) - the game frozen,
// the health globe stepped by hand 1/30 s per frame (&hudpr=2). Muted.
export default async function (T) {
  const { G, sleep, log, run } = T; const C = G.combat, P = G.player, H = G.hud, Gl = H.hpGlobe;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const shot = (name, F) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null;
    const gc = G.renderer.domElement, s = gc.width / innerWidth, r = F.el.getBoundingClientRect();
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = F.pxW; c.height = F.pxH;
    g.drawImage(gc, r.left * s, r.top * s, r.width * s, r.height * s, 0, 0, c.width, c.height); F.render(); g.drawImage(F.canvas, 0, 0);
    c.toBlob((b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${name}.jpg`, { method: 'POST', body: b }).then(res, res), 'image/jpeg', 0.9); }; });
  C.grace = 99; const hold = () => { C.hurtT = -99; C.manaDelay = 99; C.esDelay = 99; };
  C.hp = 700; C.hpChip = 700; hold(); await sleep(3.0); hold();
  window.__fixedDt = 1e-6;
  const step = (n, fill, ghost) => { for (let i = 0; i < n; i++) Gl.update(1 / 30, { fill, ghost, low: false, arc: 0, arcOn: false }, H.pr); };
  const log2 = []; let k = 0;
  for (let i = 0; i < 8; i++) { step(1, 0.7, 0.7); await shot('f' + String(k++).padStart(3, '0'), Gl.f); log2.push(['rest', Math.max(...Gl.sh.map(Math.abs)).toFixed(4)]); }
  C.hp = 420; C.hpChip = 700;   // a heavy hit: 70 % -> 42 %
  for (let i = 0; i < 75; i++) { step(1, 0.42, 0.7); await shot('f' + String(k++).padStart(3, '0'), Gl.f); if (i % 5 === 0) log2.push(['hit+' + (i / 30).toFixed(2), Gl.lvl.toFixed(3), Math.max(...Gl.sh.map(Math.abs)).toFixed(4)]); }
  delete window.__fixedDt;
  await log(JSON.stringify(log2));
}
