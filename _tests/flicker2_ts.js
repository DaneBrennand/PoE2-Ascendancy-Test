// flicker2_ts: time series at a sanctum view, camera frozen, character hidden. Per frame: dt, floor mean luminance,
// mean |dL| vs previous frame, the share of floor pixels changing > 6, the gain ratio (mean dL / mean L: a uniform brightness
// change gives |mean dL| ~ mean|dL|), plus focus / player / camera state. Saves diff maps of the 3 worst frames.
export default async function (T) {
  const { G, sleep, log, frame, run } = T;
  const post = (n, b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${encodeURIComponent(n)}`, { method: 'POST', body: b });
  const gl = G.renderer.getContext();
  const grab = () => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null; const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); const L = new Uint8Array(w * h); for (let i = 0, j = 0; j < L.length; i += 4, j++) L[j] = (px[i] * 54 + px[i + 1] * 183 + px[i + 2] * 19) >> 8; res({ w, h, L, t: performance.now() }); }; });
  const saveDiff = async (name, W, H, a, b, gain) => { const cv = document.createElement('canvas'); cv.width = W >> 1; cv.height = H >> 1; const cx = cv.getContext('2d'); const im = cx.createImageData(cv.width, cv.height);
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) { const j = (H - 1 - y * 2) * W + x * 2, d = (b[j] - a[j]) * gain, o = (y * cv.width + x) * 4; im.data[o] = Math.max(0, Math.min(255, 128 + d)); im.data[o + 1] = Math.max(0, Math.min(255, 128 + d)); im.data[o + 2] = Math.max(0, Math.min(255, 128 - d)); im.data[o + 3] = 255; }
    cx.putImageData(im, 0, 0); await new Promise((r) => cv.toBlob((bb) => post(name, bb).then(r, r), 'image/png')); };
  const P = new URLSearchParams(location.search);
  if (G.boss) { G.boss.intro = () => {}; G.boss.reset(); }
  const pl = G.player; pl.group.visible = false;
  const C = { x: -24, z: -58.6 };
  const [x, z, yaw, pitch] = (P.get('view') || `${C.x},${C.z + 8},0,0.25`).split(',').map(Number);
  const g0 = G.world.groundAt(x, z, 1.5); const yy = g0 ? g0.y : 0;
  pl.pos.set(x, yy, z); pl.vel.set(0, 0, 0); pl.group.position.copy(pl.pos); G.rig.pivot.set(x, yy + 1.82, z); G.rig.anchor.set(x, yy + 1.82, z); G.rig.yaw = yaw; G.rig.pitch = pitch; G.updateZone(0, true);
  await sleep(2.0); const rigU = G.rig.update; G.rig.update = () => {};
  const focus = G.scene.children.find((o) => o.isSpotLight);
  const toggles = (P.get('phases') || 'base,nofocus,base').split(',');
  for (const ph of toggles) {
    if (ph === 'nofocus') { T._fi = focus.intensity; focus.intensity = 0; }
    for (let i = 0; i < 4; i++) await frame();
    let prev = null; const rows = []; const worst = [];
    for (let f = 0; f < 90; f++) {
      const g = await grab(); const W = g.w, H = g.h, L = g.L; let sL = 0, sD = 0, sS = 0, c6 = 0, n = 0;
      for (let y = 0; y < H * 0.4; y += 2) for (let xx = 0; xx < W; xx += 2) { const j = y * W + xx; sL += L[j]; n++; if (prev) { const d = L[j] - prev.L[j]; sS += d; sD += Math.abs(d); if (Math.abs(d) > 6) c6++; } }
      const r = { f, dt: prev ? +(g.t - prev.t).toFixed(1) : 0, L: +(sL / n).toFixed(2), mad: +(sD / n).toFixed(3), md: +(sS / n).toFixed(3), p6: +(100 * c6 / n).toFixed(2),
        fp: focus.position.toArray().map((v) => +v.toFixed(4)).join(','), pp: pl.group.position.toArray().map((v) => +v.toFixed(4)).join(','), cam: G.camera.position.toArray().map((v) => +v.toFixed(4)).join(',') };
      rows.push(r); if (prev) { worst.push([r.mad, f, prev.L, L]); worst.sort((a, b) => b[0] - a[0]); if (worst.length > 2) worst.length = 2; }
      prev = g; }
    await log('PHASE', ph); for (const r of rows) await log(JSON.stringify(r));
    for (const [m, f, a, b] of worst) await saveDiff(`${ph}_${toggles.indexOf(ph)}_diff_f${f}.png`, G.renderer.getContext().drawingBufferWidth, G.renderer.getContext().drawingBufferHeight, a, b, 16);
    if (ph === 'nofocus') focus.intensity = T._fi;
  }
  G.rig.update = rigU; pl.group.visible = true;
}
