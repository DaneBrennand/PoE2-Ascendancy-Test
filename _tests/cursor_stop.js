// cursor_stop (01:19; ?sprint=1 01:33: sprint starts): isometric cursor mode - walking / strafing / backpedalling / sprinting and coming to a stop with
// the cursor held at various angles. Per frame (fixed 1/60): root yaw, hip + chest world yaw and hip position, flagged
// when a frame jumps; contact sheets round the stop.
export default async function (T) {
  const { G, THREE, sleep, frame, log, key } = T; const P = G.player, I = G.input;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  await sleep(1.5); const human = new URLSearchParams(location.search).get('form') !== 'bone'; G.char.setHuman(human); P.human = human; await sleep(1.0);
  if (G.rig.mode !== 'iso') G.rig.toggleMode(); I.device = 'kbm'; I.cursorSeen = true;
  const cam = G.camera, el = G.renderer.domElement, v = new THREE.Vector3(); let ang = 0;
  const place = () => { const r = el.getBoundingClientRect(); v.set(P.pos.x + Math.sin(ang) * 5, P.pos.y, P.pos.z + Math.cos(ang) * 5).project(cam); I.cx = r.left + (v.x + 1) / 2 * r.width; I.cy = r.top + (1 - v.y) / 2 * r.height; };
  const d0 = G.world.dummies[0];
  const cv = document.createElement('canvas'), cx = cv.getContext('2d'), W = 260, H = 260, cols = 12; let n0 = 0;
  const grab = (lab) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null; v.set(P.pos.x, P.pos.y + 0.9, P.pos.z).project(cam);
    const px = (v.x + 1) / 2 * el.width, py = (1 - v.y) / 2 * el.height, S = el.height * 0.36, x = (n0 % cols) * W, y = Math.floor(n0 / cols) * H;
    cx.drawImage(el, px - S / 2, py - S / 2, S, S, x, y, W, H); cx.fillStyle = '#ff0'; cx.font = '12px monospace'; cx.fillText(lab, x + 3, y + 13); n0++; res(); }; });
  const q = new THREE.Quaternion(), e = new THREE.Euler(), hp = new THREE.Vector3();
  const wyaw = (b) => { b.getWorldQuaternion(q); const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q); return Math.atan2(f.x, f.z); };
  const deg = (x) => Math.round(x * 1800 / Math.PI) / 10;
  const ad = (a, b) => ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  // each case: keys held, cursor angle relative to the camera's forward
  const camF = () => { const f = new THREE.Vector3(); cam.getWorldDirection(f); return Math.atan2(f.x, f.z); };
  const SP = new URLSearchParams(location.search).get('sprint');
  const CASES = SP ? [['sp_same', ['KeyW', 'ShiftLeft'], 0, 50, 0], ['sp_side', ['KeyD', 'ShiftLeft'], 0, 50, 0], ['sp_strafe_then', ['KeyD'], 0, 60, 25], ['sp_back_then', ['KeyS'], 0, 60, 25], ['sp_diag_then', ['KeyW', 'KeyD'], 0, 60, 25]]
    : [['fwd', ['KeyW'], 0, 70], ['strafe', ['KeyD'], 0, 70], ['back', ['KeyS'], 0, 70], ['diag', ['KeyW', 'KeyA'], 0.6, 70], ['side_walk', ['KeyW'], 1.4, 70], ['sprint', ['KeyW', 'ShiftLeft'], 1.6, 80], ['short_tap', ['KeyD'], 0, 12]];
  for (const [name, keys, rel, hold, shiftAt] of CASES) {
    P.pos.copy(d0.pos).add(new THREE.Vector3(4, 0, 6)); P.pos.y = G.world.groundAt(P.pos.x, P.pos.z, 50).y; P.vel.set(0, 0, 0); P.group.position.copy(P.pos);
    ang = camF() + rel; for (let n = 0; n < 90; n++) { place(); window.__fixedDt = 1 / 60; await frame(); }
    cv.width = cols * W; cv.height = Math.ceil((hold + 70) / 2 / cols) * H; cx.fillStyle = '#000'; cx.fillRect(0, 0, cv.width, cv.height); n0 = 0;
    for (const k of keys) key(k);
    let last = null; const flags = []; const tr = [];
    for (let n = 0; n < hold + 70; n++) {
      if (n === hold) { for (const k of keys) key(k, false); key('ShiftLeft', false); }
      if (shiftAt && n === shiftAt) key('ShiftLeft');
      place(); window.__fixedDt = 1 / 60; await frame();
      const hy = wyaw(P.b.hip), chy = wyaw(P.b.chest); P.b.hip.getWorldPosition(hp);
      const cur = { y: P.yaw, hy, chy, x: hp.x, z: hp.z };
      if (last) { const dy = deg(ad(last.y, cur.y)), dh = deg(ad(last.hy, cur.hy)), dc = deg(ad(last.chy, cur.chy)), dp = Math.hypot(cur.x - last.x, cur.z - last.z);
        const A = P.aimT || {};
        tr.push(`${n} root ${dy} hip ${dh} chest ${dc} move ${(dp * 100).toFixed(1)}cm sp ${P.speed.toFixed(2)} act ${P.action ? P.action.key : '-'} piv ${A.piv ? 1 : 0} w ${(A.w || 0).toFixed(2)}`);
        if (Math.abs(dh) > 4 || Math.abs(dc) > 5 || Math.abs(dy) > 4 || dp > 0.09) flags.push(tr[tr.length - 1]); }
      last = cur;
      if ((SP ? n < 50 : n >= hold - 20) && n % 2 === 0) { window.__fixedDt = 1e-6; const g = grab(`${n - hold}`); await frame(); await g; }
    }
    delete window.__fixedDt;
    await new Promise((res) => cv.toBlob((b) => fetch(`/cap?run=${encodeURIComponent(T.run)}&name=${name}.jpg`, { method: 'POST', body: b }).then(res, res), 'image/jpeg', 0.85));
    await log(`== ${name}: ${flags.length} jumpy frames\n` + flags.join('\n') + '\n-- trace:\n' + (SP ? tr.slice(0, 50) : tr.slice(hold - 6, hold + 50)).join('\n'));
    await sleep(0.5);
  }
}
