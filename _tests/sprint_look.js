// sprint_look (01:50): sprinting in isometric cursor mode while the cursor sweeps round: head / chest / hips layers,
// the lean, per-frame jumps; close contact sheet
export default async function (T) {
  const { G, THREE, sleep, frame, log, key } = T; const P = G.player, I = G.input;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  await sleep(1.5); const human = new URLSearchParams(location.search).get('form') !== 'bone'; G.char.setHuman(human); P.human = human; await sleep(1.0);
  if (G.rig.mode !== 'iso') G.rig.toggleMode(); I.device = 'kbm'; I.cursorSeen = true;
  const cam = G.camera, el = G.renderer.domElement, v = new THREE.Vector3(); let ang = 0;
  const place = () => { const r = el.getBoundingClientRect(); v.set(P.pos.x + Math.sin(ang) * 5, P.pos.y, P.pos.z + Math.cos(ang) * 5).project(cam); I.cx = r.left + (v.x + 1) / 2 * r.width; I.cy = r.top + (1 - v.y) / 2 * r.height; };
  const d0 = G.world.dummies[0];
  P.pos.copy(d0.pos).add(new THREE.Vector3(-6, 0, -6)); P.pos.y = G.world.groundAt(P.pos.x, P.pos.z, 50).y; P.vel.set(0, 0, 0); P.group.position.copy(P.pos);
  const camF = () => { const f = new THREE.Vector3(); cam.getWorldDirection(f); return Math.atan2(f.x, f.z); };
  const f0 = camF(); ang = f0; for (let n = 0; n < 90; n++) { place(); window.__fixedDt = 1 / 60; await frame(); }
  const cv = document.createElement('canvas'), cx = cv.getContext('2d'), W = 260, H = 260, cols = 12; let n0 = 0; const N = 150;
  cv.width = cols * W; cv.height = Math.ceil(N / 3 / cols) * H; cx.fillStyle = '#000'; cx.fillRect(0, 0, cv.width, cv.height);
  const grab = (lab) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null; v.set(P.pos.x, P.pos.y + 0.9, P.pos.z).project(cam);
    const px = (v.x + 1) / 2 * el.width, py = (1 - v.y) / 2 * el.height, S = el.height * 0.36, x = (n0 % cols) * W, y = Math.floor(n0 / cols) * H;
    cx.drawImage(el, px - S / 2, py - S / 2, S, S, x, y, W, H); v.set(P.pos.x + Math.sin(ang) * 1.3, P.pos.y, P.pos.z + Math.cos(ang) * 1.3).project(cam);
    cx.fillStyle = '#f33'; cx.fillRect(((v.x + 1) / 2 * el.width - px + S / 2) / S * W + x - 3, ((1 - v.y) / 2 * el.height - py + S / 2) / S * H + y - 3, 6, 6);
    cx.fillStyle = '#ff0'; cx.font = '12px monospace'; cx.fillText(lab, x + 3, y + 13); n0++; res(); }; });
  const q = new THREE.Quaternion(); const wyaw = (b) => { b.getWorldQuaternion(q); const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q); return Math.atan2(f.x, f.z); };
  const deg = (x) => Math.round(x * 180 / Math.PI); const ad = (a, b) => ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  key('KeyW'); key('ShiftLeft'); const tr = []; let last = null, jumps = 0;
  for (let n = 0; n < N; n++) {
    ang = f0 + (n < 30 ? 0 : n < 70 ? -1.5 * (n - 30) / 40 : n < 110 ? -1.5 + 3.0 * (n - 70) / 40 : 1.5 + 1.6 * (n - 110) / 40);   // ahead, sweep left, right, then behind
    place(); window.__fixedDt = 1 / 60; await frame();
    const hy = wyaw(P.b.hip), cy = wyaw(P.b.chest), hd = wyaw(P.b.head), A = P.aimT || {};
    if (last) { const j = Math.max(Math.abs(ad(last[0], hy)), Math.abs(ad(last[1], cy)), Math.abs(ad(last[2], hd))); if (j > 0.1) jumps++; }
    last = [hy, cy, hd];
    if (n % 3 === 0) tr.push(`${n} cur ${deg(ad(P.yaw, ang))} hip ${deg(ad(P.yaw, hy))} chest ${deg(ad(P.yaw, cy))} head ${deg(ad(P.yaw, hd))} sw ${(A.sw || 0).toFixed(2)} lean ${(P.aimLean || 0).toFixed(2)} spr ${P.sprinting ? 1 : 0} sp ${P.speed.toFixed(1)}`);
    if (n % 3 === 0) { window.__fixedDt = 1e-6; const g = grab(`${n} c${deg(ad(P.yaw, ang))}`); await frame(); await g; }
  }
  key('KeyW', false); key('ShiftLeft', false); delete window.__fixedDt;
  await new Promise((res) => cv.toBlob((b) => fetch(`/cap?run=${encodeURIComponent(T.run)}&name=sprint_look.jpg`, { method: 'POST', body: b }).then(res, res), 'image/jpeg', 0.85));
  await log('frames with a >5.7 deg bone jump: ' + jumps + '\n' + tr.join('\n'));
}
