// boss_live (22:48): the fight as played - the AI runs on its own while a scripted player strafes, circles, runs off,
// closes in, zig-zags and gets behind him. The game's own camera. Per step: his yaw error and his BODY's facing error
// (hip forward, world) to the player, the act / clip; frames every 0.25 s.
import { lib } from './boss2_lib.js';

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
  const { G, THREE, sleep, log } = T; const L = lib(T), P = G.player;
  await L.warp(); L.god(true); const B = L.B = G.boss; await sleep(1.0);
  const S = sheets(T, G); S.cols = 6; const C = L.C, q = new THREE.Quaternion(), f = new THREE.Vector3();
  const ang = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const phases = (new URLSearchParams(location.search).get('phases') || '1,2').split(',').map(Number);
  const secs = +(new URLSearchParams(location.search).get('secs') || 40);
  for (const ph of phases) {
    B.force('thrust'); B.act = null; B.state = 'neutral'; B.phase = ph; B.cd = {}; B.hover = 0;
    B.pos.set(C.x, C.y, C.z - 4); B.yaw = 0; L.place(C.x, C.z + 4, Math.PI);
    const tr = []; let t = 0, a = 0, zig = 0;
    for (let n = 0; n < secs * 60; n++) {
      // (the scripted player lives in game time too: hit-stops and slow motion hold it like they hold him)
      const dt = (G.fx.hitstop > 0 ? 0.05 : 1) * (G.fx.post.slow > 0 ? 0.3 : 1) / 60; t += 1 / 60;
      // scripted path around wherever he is
      const bp = B.pos, rel = P.pos.clone().sub(bp).setY(0); let r = rel.length(); a = Math.atan2(rel.x, rel.z);
      let want; const seg = Math.floor(t / 6) % 6;
      if (seg === 0) { a += 4.2 / Math.max(3, r) * dt; want = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(5).add(bp); }
      else if (seg === 1) { want = bp.clone().add(rel.clone().normalize().multiplyScalar(Math.min(11, r + 5 * dt))); }
      else if (seg === 2) { a -= 4.5 / Math.max(3, r) * dt; want = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(9).add(bp); }
      else if (seg === 3) { zig += dt; const side = Math.sin(zig * 2.4) > 0 ? 1 : -1; const tg = new THREE.Vector3(rel.z, 0, -rel.x).normalize(); want = P.pos.clone().addScaledVector(tg, side * 5 * dt).addScaledVector(rel.clone().normalize(), r > 3 ? -4 * dt : 0); }
      else if (seg === 4) { a += 6 / Math.max(2.5, r) * dt; want = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(3.2).add(bp); }
      else { const back = new THREE.Vector3(-Math.sin(B.yaw), 0, -Math.cos(B.yaw)); want = bp.clone().addScaledVector(back, 3.5); }
      // move at most 6 m/s toward the path point, keep inside the arena
      const mv = want.sub(P.pos).setY(0); const ml = mv.length(); if (ml > 5 * dt) mv.multiplyScalar(5 * dt / ml);
      const np = P.pos.clone().add(mv); const dc = np.clone().sub(C).setY(0); if (dc.length() > 21) np.copy(C).add(dc.setLength(21));
      const pv = np.clone().sub(P.pos).divideScalar(Math.max(dt, 1e-4)); L.place(np.x, np.z, Math.atan2(-rel.x, -rel.z)); P.vel.copy(pv).setY(0);
      await L.step(1);
      const hip = B.model.B('hip_jntBnd'); hip.getWorldQuaternion(q); f.set(0, 0, 1).applyQuaternion(q);
      const toP = Math.atan2(P.pos.x - B.pos.x, P.pos.z - B.pos.z);
      const body = ang(Math.atan2(f.x, f.z) + 16.2 * Math.PI / 180 - toP), yawE = ang(B.yaw - toP);
      tr.push([+t.toFixed(2), seg, B.act ? B.act.key : (B.ireS ? 'ire' : B.strafe ? 'strafe' : B.state), B.model.cur ? B.model.cur.name : '-', +(B.model.cur ? B.model.cur.t : 0).toFixed(2), Math.round(yawE * 57.3), Math.round(body * 57.3), +B.dist().toFixed(1), +B.hover.toFixed(2)]);
      if (n % 360 === 0) S.begin(`p${ph}_${String(n / 360).padStart(2, '0')}`, 24);
      if (n % 15 === 0) { window.__fixedDt = 1e-6; const p = S.grab(t.toFixed(2) + ' ' + (B.act ? B.act.key : B.state) + ' ' + Math.round(body * 57.3)); await T.frame(); await p; }
      if (n % 360 === 359) await S.flush();
    }
    await log('LIVE ' + JSON.stringify({ ph, hits: L.hits.length, tr }));
    L.hits.length = 0;
  }
}
