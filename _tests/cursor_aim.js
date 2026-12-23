// cursor_aim (00:37): keyboard + mouse in the isometric camera, the arrow cursor steering the facing. A scripted cursor
// circles the character: head only -> chest + hips -> past them (the pivot with shuffle steps) -> flicked behind ->
// strafing with WASD -> an attack toward the cursor. Per-frame trace (aim / body yaw, twist layers, pivot, feet) +
// close contact sheets cropped round the character from the game's own camera.
export default async function (T) {
  const { G, THREE, sleep, frame, log, key } = T; const P = G.player, I = G.input;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  await sleep(1.5);
  const human = new URLSearchParams(location.search).get('form') !== 'bone';
  G.char.setHuman(human); P.human = human; await sleep(1.0);
  const d = G.world.dummies[0]; const p = d.pos.clone().add(new THREE.Vector3(5, 0, 5));
  const y = G.world.groundAt(p.x, p.z, 50).y; const dp = new THREE.Vector3(p.x, y, p.z).sub(P.pos); G.rig.pivot.add(dp); G.rig.anchor.add(dp); P.pos.set(p.x, y, p.z); P.vel.set(0, 0, 0); P.group.position.copy(P.pos);
  if (G.rig.mode !== 'iso') G.rig.toggleMode(); if (!G.rig.isoZoom && G.rig.toggleIsoZoom) G.rig.toggleIsoZoom();
  I.device = 'kbm'; I.cursorSeen = true;
  const cam = G.camera, el = G.renderer.domElement, v = new THREE.Vector3();
  let ang = 0, R = 4.0;
  const place = () => { const r = el.getBoundingClientRect(); v.set(P.pos.x + Math.sin(ang) * R, P.pos.y, P.pos.z + Math.cos(ang) * R).project(cam); I.cx = r.left + (v.x + 1) / 2 * r.width; I.cy = r.top + (1 - v.y) / 2 * r.height; };
  // settle facing the cursor
  ang = P.yaw; for (let n = 0; n < 120; n++) { place(); window.__fixedDt = 1 / 60; await frame(); }
  await log('cursorMode ' + I.cursorMode + ' aim ' + !!P.aim + ' chain ' + (P.aimChain ? P.aimChain.map((i) => G.lib.joints[i]).join('>') : 'none'));
  const y0 = P.yaw;
  // sheets: crop round the character
  const cv = document.createElement('canvas'), cx = cv.getContext('2d'), W = 300, H = 300; let n0 = 0, name = '', cols = 10;
  const begin = (nm, count) => { name = nm; n0 = 0; cv.width = cols * W; cv.height = Math.ceil(count / cols) * H; cx.fillStyle = '#000'; cx.fillRect(0, 0, cv.width, cv.height); };
  const grab = (lab) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null;
    const r = el.getBoundingClientRect(), sx = el.width / r.width; v.set(P.pos.x, P.pos.y + 0.9, P.pos.z).project(cam);
    const px = (v.x + 1) / 2 * el.width, py = (1 - v.y) / 2 * el.height, S = el.height * 0.42;
    const x = (n0 % cols) * W, yy = Math.floor(n0 / cols) * H; cx.drawImage(el, px - S / 2, py - S / 2, S, S, x, yy, W, H);
    // the cursor tip (red) and its ground point
    v.set(P.pos.x + Math.sin(ang) * 1.2, P.pos.y, P.pos.z + Math.cos(ang) * 1.2).project(cam); const qx = ((v.x + 1) / 2 * el.width - px + S / 2) / S * W + x, qy = ((1 - v.y) / 2 * el.height - py + S / 2) / S * H + yy;
    cx.fillStyle = '#f33'; cx.fillRect(qx - 3, qy - 3, 6, 6);
    cx.fillStyle = '#ff0'; cx.font = '13px monospace'; cx.fillText(lab, x + 3, yy + 14); n0++; res(); }; });
  const flush = () => new Promise((res) => cv.toBlob((b) => fetch(`/cap?run=${encodeURIComponent(T.run)}&name=${encodeURIComponent(name)}.jpg`, { method: 'POST', body: b }).then(res, res), 'image/jpeg', 0.85));
  const deg = (x) => Math.round(x * 180 / Math.PI);
  const tr = []; let slideMax = 0; const fp = { L: null, R: null };
  async function run(label, frames, fn, every = 4) {
    begin(label, Math.ceil(frames / every)); fp.L = fp.R = null;   // (frames between segments run in real time)
    for (let n = 0; n < frames; n++) {
      fn && fn(n / frames, n); place(); window.__fixedDt = 1 / 60; await frame();
      const A = P.aimT || {}; const rel = (P.yaw - y0), aimRel = ang - y0;
      for (const s of ['L', 'R']) { const F = P.feet[s]; if (F.lock && !F.step && !F.rstep) { if (fp[s]) slideMax = Math.max(slideMax, Math.hypot(F.pos.x - fp[s].x, F.pos.z - fp[s].z)); fp[s] = (fp[s] || new THREE.Vector3()).copy(F.pos); } else fp[s] = null; }
      if (n % 3 === 0) tr.push(`${label} ${n} aim ${deg(aimRel)} body ${deg(rel)} hd ${deg(A.head || 0)} sp ${deg(A.spine || 0)} hp ${deg(A.hip || 0)} w ${(A.w || 0).toFixed(2)} piv ${A.piv ? 1 : 0} rate ${(A.rate || 0).toFixed(1)} L ${P.feet.L.step ? 'S' : P.feet.L.lock ? 'p' : '-'} R ${P.feet.R.step ? 'S' : P.feet.R.lock ? 'p' : '-'} act ${P.action ? P.action.key : '-'} sp ${P.speed.toFixed(2)}`);
      if (n % every === 0) { window.__fixedDt = 1e-6; const g = grab(`${n} a${deg(ang - y0)} b${deg(P.yaw - y0)}${A.piv ? ' P' : ''}`); await frame(); await g; }
    }
    delete window.__fixedDt; await flush(); await log(label + ' planted-foot slide max ' + slideMax.toFixed(4) + ' m/frame'); slideMax = 0;
  }
  const a0 = ang;
  await run('1_head', 90, (u) => { ang = a0 + 0.7 * Math.min(1, u * 1.5); });
  await run('2_chest_hips', 90, (u) => { ang = a0 + 0.7 + 0.6 * Math.min(1, u * 1.5); });
  await run('3_past_pivot', 120, (u) => { ang = a0 + 1.3 + 0.9 * Math.min(1, u * 1.6); });
  await run('4_flick_behind', 100, (u, n) => { if (n === 0) ang = a0 + 2.2 - 2.9; });
  await run('5_slow_circle', 240, (u) => { ang = a0 - 0.7 + u * Math.PI * 2; }, 6);
  await run('6_strafe', 120, (u, n) => { if (n === 0) { key('KeyD'); } if (n === 70) { key('KeyD', false); key('KeyW'); } });
  key('KeyW', false);
  await run('7_attack', 90, (u, n) => { if (n === 0) ang += 1.2; if (n === 5) { G.input.mlatch.add(0); } });
  await log(tr.join('\n'));
  await log('planted foot slide max (m/frame) ' + slideMax.toFixed(4));
  I.cursorSeen = false;
}
