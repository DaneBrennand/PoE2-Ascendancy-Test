// globe_look: both globes at 75 %, a few stills over time (the game frozen, globes stepped by hand). Muted.
export default async function (T) {
  const { G, sleep, log, run } = T; const C = G.combat, H = G.hud;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const shot = (name, F) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null;
    const gc = G.renderer.domElement, s = gc.width / innerWidth, r = F.el.getBoundingClientRect();
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = F.pxW; c.height = F.pxH;
    g.drawImage(gc, r.left * s, r.top * s, r.width * s, r.height * s, 0, 0, c.width, c.height); F.render(); g.drawImage(F.canvas, 0, 0);
    c.toBlob((b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${name}.jpg`, { method: 'POST', body: b }).then(res, res), 'image/jpeg', 0.92); }; });
  C.grace = 99; await sleep(3.0);
  window.__fixedDt = 1e-6;
  const v = { fill: 0.75, ghost: 0.75, low: false, arc: 0, arcOn: false };
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < 30; i++) { H.hpGlobe.update(1 / 30, v, H.pr); H.mpGlobe.update(1 / 30, v, H.pr); }
    await shot('hp_' + k, H.hpGlobe.f); await shot('mp_' + k, H.mpGlobe.f);
  }
  // motion: 8 frames 1/15 s apart
  for (let k = 0; k < 8; k++) { H.hpGlobe.update(1 / 15, v, H.pr); H.mpGlobe.update(1 / 15, v, H.pr); await shot('hpm_' + k, H.hpGlobe.f); await shot('mpm_' + k, H.mpGlobe.f); }
  delete window.__fixedDt;
  // cost: time 60 renders of each globe
  const t0 = performance.now(); for (let i = 0; i < 60; i++) { H.hpGlobe.update(1 / 60, v, H.pr); H.hpGlobe.f.render(); } { const gl = H.hpGlobe.f.r.getContext(); const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
  const t1 = performance.now(); await log('hp globe render ms/frame (approx)', ((t1 - t0) / 60).toFixed(2), 'pr', H.pr, 'px', H.hpGlobe.f.pxW, H.hpGlobe.f.pxH);
}
