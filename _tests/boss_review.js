// boss_review (21:49): the Arbiter's whole repertoire stepped at 1/60 s: per-step trace (his position, hover, hips,
// spear tip, clip + clip time, act time, strike windows, hits on the probe player) and side-view frames every 0.2 s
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
  const { G, THREE, sleep, frame, log } = T; const L = lib(T), P = G.player;
  await L.warp(); L.god(true); const B = L.B = G.boss; await sleep(1.0);
  const S = sheets(T, G); S.cols = 5; S.w = 480; S.h = 270;
  const C = L.C, r3 = (v) => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)];
  const only = (new URLSearchParams(location.search).get('keys') || '').split(',').filter(Boolean);
  const keys = only.length ? only : ['intro', 'thrust', 'sweep', 'swoop', 'heaven', 'ire', 'grand', 'aThrust', 'aSweep', 'aCombo', 'aHeaven', 'blink'];
  for (const key of keys.filter((k) => k !== 'wings')) {
    // fresh stage: boss 5 m in front of the player (swoop / heaven / blink / ire from range)
    const far = ['swoop', 'heaven', 'aHeaven', 'blink', 'ire', 'orbs'].includes(key);
    if (key === 'intro') { B.reset(); B.phase = 1; L.place(C.x, C.z + 20, Math.PI); await L.step(10); }
    else { B.phase = ['aThrust', 'aSweep', 'aCombo', 'aHeaven', 'blink', 'aNova'].includes(key) ? 2 : 1; B.pos.set(C.x, C.y, C.z - (far ? 6 : 1.5)); B.yaw = 0; L.place(C.x, C.z + (far ? 6 : +(new URLSearchParams(location.search).get('pd') || 3.3) - 1.5), Math.PI); }
    L.view = { eye: new THREE.Vector3(C.x + 9, C.y + 3.6, C.z + 1), at: new THREE.Vector3(C.x, C.y + 1.8, C.z), fov: 55 };
    S.begin(key, 90); let nsh = 0;
    L.hits.length = 0;
    if (key === 'intro') { L.place(C.x, C.z + 6, Math.PI); } else if (key === 'phase') { B.force('thrust'); B.act = null; B.state = 'neutral'; B.phase = 1; L.place(C.x, C.z + 5, Math.PI); B.startPhase(); } else B.force(key);
    const tr = []; let n = 0, quiet = 0, busy = false, firstAct = null; const hip = new THREE.Vector3(), tip0 = new THREE.Vector3(), tip1 = new THREE.Vector3();
    while (n < 60 * 16) {
      await L.step(1); n++;
      B.model.bonePos('hip_jntBnd', hip); B.spearSeg(tip0, tip1);
      const A = B.act; const clip = B.model.cur ? B.model.cur.name : '-';
      tr.push([n, +(A ? A.t : -1).toFixed(3), clip, +(B.model.cur ? B.model.cur.t : 0).toFixed(3), r3(B.pos), +B.hover.toFixed(2), r3(hip), r3(tip1), B.state, B.ireS ? B.ireS.stage : -1]);
      if (n % 8 === 0 && nsh < 90) { nsh++; window.__fixedDt = 1e-6; const g = S.grab((n / 60).toFixed(2) + ' ' + (B.model.cur ? B.model.cur.name.slice(0, 14) + ' ' + B.model.cur.t.toFixed(2) : '')); await T.frame(); await g; }
      const idle = !B.act && !B.ireS && !B._blink && B.state === 'neutral'; quiet = idle ? quiet + 1 : 0;
      if (!idle) busy = true;
      if (quiet > 40 || (busy && idle && quiet > 20)) break;
      // one move per key: once it has played out, the AI's next pick is not reviewed here
      if (busy && B.act && B.act !== firstAct && firstAct) break;
      if (B.act && !firstAct) firstAct = B.act;
      if (B.act && B.act.key !== key && key !== 'intro' && key !== 'blink' && !B.act.recovering && B.act.key !== 'ire') { /* chained (blink -> strike) */ }
    }
    await S.flush();
    await log('TRACE ' + JSON.stringify({ key, hits: L.hits, tr }));
    B.act = null; B.ireS = null; B._blink = null; B.state = 'neutral'; B.hover = 0;
  }
  // (21:58) wings: phase-two idle (no authored wing motion: the living layer), a strafe float, and the walk
  if (!only.length || only.includes('wings')) {
    B.phase = 2; B.act = null; B.state = 'neutral'; B.pos.set(C.x, C.y, C.z - 2); B.yaw = Math.PI * 0.5; L.place(C.x, C.z + 9, Math.PI);
    B.model.play('ascended_idle_01', { fade: 0.01 }); B.think = () => {};
    L.view = { eye: new THREE.Vector3(C.x - 1.5, C.y + 2.6, C.z + 5.5), at: new THREE.Vector3(C.x, C.y + 2.2, C.z - 2), fov: 45 };
    for (let n = 1; n <= 150; n++) { await L.step(1); if (n % 10 === 0) await L.snap(`wings_idle_${String(n).padStart(4, '0')}`, 640); }
    B.hover = 0.5; for (let n = 1; n <= 90; n++) { B.pos.x += 3.2 / 60; await L.step(1); if (n % 10 === 0) await L.snap(`wings_hover_${String(n).padStart(4, '0')}`, 640); }
  }
  L.view = null;
}
