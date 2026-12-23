// side_roll (22:51): locked on to a dummy, stick sideways + Space must be a real side roll (human, then bone form).
// The game's camera; a frame every 3 steps through the roll and the recovery; logs the action and the facing.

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
  await sleep(1.5); const S = sheets(T, G); S.cols = 8;
  const tap = async (k, hold = 0.08) => { key(k); await sleep(hold); key(k, false); };
  for (const form of ['human', 'bone']) {
    if (form === 'bone') { G.char.setHuman(false); P.human = false; await sleep(1.0); }
    const d = G.world.dummies[0]; const p = d.pos.clone().add(new THREE.Vector3(0, 0, 3.2));
    const y = G.world.groundAt(p.x, p.z, 50).y; const dp = new THREE.Vector3(p.x, y, p.z).sub(P.pos); G.rig.pivot.add(dp); G.rig.anchor.add(dp); P.pos.set(p.x, y, p.z); P.vel.set(0, 0, 0); P.yaw = Math.PI; P.group.position.copy(P.pos);
    await sleep(0.6); if (!P.lock) await tap('Tab'); await sleep(0.6);
    await log(form + ' locked: ' + !!P.lock);
    for (const side of ['KeyD', 'KeyA']) {
      S.begin(`${form}_${side}`, 48); key(side); await sleep(0.25); key('Space'); await sleep(0.05); key('Space', false);
      const rec = [];
      for (let n = 0; n < 48 * 3; n++) {
        window.__fixedDt = 1 / 60; await frame(); window.__fixedDt = 1e-6;
        if (n % 3 === 0) { const a = P.action; const lab = (a ? a.key + ' ' + a.t.toFixed(2) : 'loco') + ' y' + Math.round(P.yaw * 57.3); rec.push(lab); const g = S.grab(lab); await frame(); await g; }
      }
      key(side, false); delete window.__fixedDt; await S.flush(); await log(form + ' ' + side + ': ' + rec.filter((_, i) => i % 4 === 0).join(' | '));
      await sleep(0.8);
    }
  }
}
