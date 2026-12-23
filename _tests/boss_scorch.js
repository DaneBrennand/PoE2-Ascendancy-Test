// boss_scorch (00:15): do the Arbiter's ground attacks leave holy (gold) scorch marks? Per move: the live holy slots
// in the shared ScorchField, and a top-down frame of the floor once the move is over
import { lib } from './boss2_lib.js';
export default async function (T) {
  const { G, THREE, sleep, frame, log } = T; const L = lib(T); const P = G.player;
  await L.warp(); L.god(true); const B = G.boss; await sleep(1.0);
  const C = L.C, S = G.fx.cx && G.fx.cx.scorchField;
  await log('scorchField ' + !!S);
  const cv = document.createElement('canvas'); cv.width = 4 * 480; cv.height = 2 * 360; const cx = cv.getContext('2d'); let n = 0;
  const grab = (lab) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null; const x = (n % 4) * 480, y = Math.floor(n / 4) * 360; cx.drawImage(G.renderer.domElement, x, y, 480, 360); cx.fillStyle = '#ff0'; cx.font = '15px monospace'; cx.fillText(lab, x + 4, y + 16); n++; res(); }; });
  for (const key of ['thrust', 'sweep', 'heaven', 'ire', 'aThrust', 'aSweep', 'aHeaven', 'grand']) {
    B.phase = key[0] === 'a' ? 2 : 1; B.pos.set(C.x, C.y, C.z - 6); B.yaw = 0; L.place(C.x + 1.5, C.z + 3, Math.PI);
    L.view = { eye: new THREE.Vector3(C.x, C.y + 26, C.z + 2), at: new THREE.Vector3(C.x, C.y, C.z), fov: 60 };
    const g0 = S ? S.gen : 0; B.force(key); let k = 0, quiet = 0;
    while (k < 60 * 14) { await L.step(1); k++; const idle = !B.act && !B.ireS && !B._blink && B.state === 'neutral'; quiet = idle ? quiet + 1 : 0; if (quiet > 30) break; }
    const live = S ? S.slots.filter((s) => s && s.id > g0) : [];
    await log(key + ': new marks ' + live.length + ' holy ' + live.filter((s) => s.holy).length + ' lines ' + live.filter((s) => !s.radial).length + ' bursts ' + live.filter((s) => s.radial).length);
    window.__fixedDt = 1e-6; const g = grab(key); await frame(); await g; delete window.__fixedDt;
  }
  await new Promise((res) => cv.toBlob((b) => fetch(`/cap?run=${encodeURIComponent(T.run)}&name=floor.jpg`, { method: 'POST', body: b }).then(res, res), 'image/jpeg', 0.85));
}
