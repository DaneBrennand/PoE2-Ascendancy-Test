// boot_fade: records the curtain lifting and the first ~3.5 s of play, frame by frame (every game frame: time, raw frame
// time, loading-screen opacity, camera pose, mean / peak luminance of the canvas; small jpgs of the first 70 frames,
// then every 4th). Also grabs the last warm-up frame (what sits in the canvas when the fade starts).
let REC = null;
export function boot({ log, run }) {
  const small = document.createElement('canvas'); small.width = 480; small.height = 260; const sx = small.getContext('2d', { willReadFrequently: true });
  const tiny = document.createElement('canvas'); tiny.width = 96; tiny.height = 52; const tx = tiny.getContext('2d', { willReadFrequently: true });
  const post = (n, b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${encodeURIComponent(n)}`, { method: 'POST', body: b });
  const meas = (cv) => { tx.drawImage(cv, 0, 0, 96, 52); const d = tx.getImageData(0, 0, 96, 52).data; let s = 0, mx = 0, hi = 0;
    for (let i = 0; i < d.length; i += 4) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; s += l; if (l > mx) mx = l; if (l > 200) hi++; } return [+(s / (d.length / 4)).toFixed(1), Math.round(mx), hi]; };
  const shot = (cv, n) => { sx.drawImage(cv, 0, 0, 480, 260); small.toBlob((b) => post(n + '.jpg', b), 'image/jpeg', 0.9); };
  REC = { rows: [], n: 0, t0: 0, lastRaf: 0 };
  window.__bootHook = (what) => { const G = window.GAME, cv = G.renderer.domElement; const m = meas(cv); shot(cv, 'warm'); const c = G.camera;
    log('WARM frame lum', m, 'cam', c.position.toArray().map((v) => +v.toFixed(2)), 'vol', 'fire.alive', G.fire.alive); };
  // raf timing while the loading screen is still up (smooth curtain?)
  const rafs = []; let lr = performance.now(); const tick = (t) => { rafs.push(+(t - lr).toFixed(1)); lr = t; if (document.getElementById('loading')) requestAnimationFrame(tick); else log('curtain raf ms (last 120)', rafs.slice(-120)); }; requestAnimationFrame(tick);
  window.__afterRender = () => { const G = window.GAME; if (!G) return; const cv = G.renderer.domElement; const now = performance.now();
    if (!REC.t0) REC.t0 = now; const el = document.getElementById('loading'); const op = el ? +getComputedStyle(el).opacity : 0;
    const c = G.camera, e = new (G.camera.rotation.constructor)().setFromQuaternion(c.quaternion, 'YXZ');
    const m = meas(cv); const i = REC.n++;
    REC.rows.push([i, Math.round(now - REC.t0), Math.round(now - REC.last || 0), +op.toFixed(3), ...c.position.toArray().map((v) => +v.toFixed(3)), +(e.y * 57.2958).toFixed(2), +(e.x * 57.2958).toFixed(2), +c.fov.toFixed(2), ...m]);
    REC.last = now;
    if (i < 70 || i % 4 === 0) shot(cv, 'f' + String(i).padStart(4, '0') + '_op' + op.toFixed(2));
    if (now - REC.t0 > 3600) window.__afterRender = null;
  };
}
export default async function (T) {
  const { sleep, log, G } = T;
  const p0 = G.renderer.info.programs.length;
  await sleep(4.5);
  await log('programs at reveal', p0, 'after 4.5 s of play', G.renderer.info.programs.length);
  await log('cols: i, t_ms, dt_ms, loadingOpacity, camX, camY, camZ, yawDeg, pitchDeg, fov, meanLum, maxLum, nBright>200');
  for (let k = 0; k < REC.rows.length; k += 20) await log(REC.rows.slice(k, k + 20).map((r) => r.join(',')).join('\n'));
  await log('load timings', window.__loadT);
}
