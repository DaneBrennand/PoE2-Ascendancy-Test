// bone_dash (00:23): bone form dodges are the Berserk slashing dashes (no afterimages); + the listener check in the
// isometric camera (00:20: the listener stays within 6.5 m of the player's head)

// contact sheets: frames drawn small into one canvas, posted as one jpeg per sheet
function sheets(T, G) {
  const S = { cv: document.createElement('canvas'), n: 0, cols: 6, w: 320, h: 180 };
  S.cx = S.cv.getContext('2d');
  S.begin = (name, count) => { S.name = name; S.n = 0; const rows = Math.ceil(count / S.cols); S.cv.width = S.cols * S.w; S.cv.height = rows * S.h; S.cx.fillStyle = '#000'; S.cx.fillRect(0, 0, S.cv.width, S.cv.height); };
  S.grab = (label) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null; const src = G.renderer.domElement, x = (S.n % S.cols) * S.w, y = Math.floor(S.n / S.cols) * S.h;
    S.cx.drawImage(src, x, y, S.w, S.h); S.cx.fillStyle = '#ff0'; S.cx.font = '14px monospace'; S.cx.fillText(label, x + 4, y + 16); S.n++; res(); }; });
  S.flush = () => new Promise((res) => S.cv.toBlob((b) => { fetch(`/cap?run=${encodeURIComponent(T.run)}&name=${encodeURIComponent(S.name)}.jpg`, { method: 'POST', body: b }).then(res, res); }, 'image/jpeg', 0.82));
  return S;
}
export default async function (T) {
  const { G, THREE, sleep, frame, log, key } = T; const P = G.player;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  await sleep(1.5); G.char.setHuman(false); P.human = false; await sleep(1.0);
  const S = sheets(T, G); S.cols = 8;
  const d = G.world.dummies[0]; const p = d.pos.clone().add(new THREE.Vector3(0, 0, 4));
  const y = G.world.groundAt(p.x, p.z, 50).y; const dp = new THREE.Vector3(p.x, y, p.z).sub(P.pos); G.rig.pivot.add(dp); G.rig.anchor.add(dp); P.pos.set(p.x, y, p.z); P.vel.set(0, 0, 0); P.yaw = Math.PI; P.group.position.copy(P.pos);
  await sleep(0.6);
  for (const [name, keys, lock] of [['fwd', ['KeyW'], false], ['back', [], false], ['side', ['KeyD'], true]]) {
    if (lock && !P.lock) { key('Tab'); await sleep(0.08); key('Tab', false); await sleep(0.4); }
    S.begin('bone_' + name, 32); for (const k of keys) key(k); await sleep(0.2); key('Space'); await sleep(0.05); key('Space', false);
    const rec = [];
    for (let n = 0; n < 32 * 3; n++) { window.__fixedDt = 1 / 60; await frame(); window.__fixedDt = 1e-6; if (n % 3 === 0) { const a = P.action; const lab = a ? a.key + ' ' + a.t.toFixed(2) : 'loco'; rec.push(lab); const g = S.grab(lab); await frame(); await g; } }
    for (const k of keys) key(k, false); delete window.__fixedDt; await S.flush(); await log(name + ': ' + rec.filter((_, i) => i % 4 === 0).join(' | ')); await sleep(0.8);
  }
  // the listener in iso
  if (G.rig.mode !== 'iso') G.rig.toggleMode(); await sleep(2.0);
  const lp = G.audio.lp; await log('iso cam dist ' + G.camera.position.distanceTo(P.pos).toFixed(1) + ' listener dist ' + (lp ? Math.hypot(lp[0] - P.pos.x, lp[1] - P.pos.y - 1.5, lp[2] - P.pos.z).toFixed(2) : 'none'));
  G.rig.toggleMode();
}
