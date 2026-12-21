// boot_zf: around the spawn, at several camera headings: (a) static hold, 10 frames, max frame-to-frame change
// (temporal flicker); (b) a sub-pixel camera nudge (0.0004 rad yaw) - ordinary surfaces change smoothly (< a few levels,
// only at edges), z-fighting or unstable shading changes in blotches. Heat maps + frames are saved for each heading.
export default async function (T) {
  const { G, sleep, log, frame, run } = T;
  const post = (n, b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${encodeURIComponent(n)}`, { method: 'POST', body: b });
  const gl = G.renderer.getContext();
  const grab = () => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null; const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); const L = new Uint8Array(w * h); for (let i = 0, j = 0; j < L.length; i += 4, j++) L[j] = (px[i] * 54 + px[i + 1] * 183 + px[i + 2] * 19) >> 8; res({ w, h, px, L }); }; });
  const saveMap = async (name, W, H, acc, gain, first) => {
    const cv = document.createElement('canvas'); cv.width = W >> 1; cv.height = H >> 1; const cx = cv.getContext('2d'); const im = cx.createImageData(cv.width, cv.height);
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) { const sy = H - 1 - y * 2, a = Math.max(acc[sy * W + x * 2], acc[sy * W + x * 2 + 1]) * gain, o = (y * cv.width + x) * 4;
      if (first) { const si = (sy * W + x * 2) * 4; im.data[o] = first[si]; im.data[o + 1] = first[si + 1]; im.data[o + 2] = first[si + 2]; } else { im.data[o] = Math.min(255, a); im.data[o + 1] = Math.min(255, a * 0.5); im.data[o + 2] = 0; } im.data[o + 3] = 255; }
    cx.putImageData(im, 0, 0); await new Promise((r) => cv.toBlob((b) => post(name, b).then(r, r), first ? 'image/jpeg' : 'image/png', 0.9)); };
  await sleep(2.0);
  G.player.group.visible = false;
  const P = new URLSearchParams(location.search);
  const heads = (P.get('heads') || '0,1.2,2.4,3.14,4.0,5.0').split(',').map(Number);
  const pitch = +(P.get('pitch') || 0.3);
  const yaw0 = G.rig.yaw;
  for (const hd of heads) {
    G.rig.yaw = yaw0 + hd; G.rig.pitch = pitch; await sleep(1.2);
    let prev = null, acc = null, W = 0, H = 0, first = null;
    for (let f = 0; f < 10; f++) { const g = await grab(); W = g.w; H = g.h; if (!first) first = g.px; if (prev) { if (!acc) acc = new Uint8Array(W * H); for (let j = 0; j < g.L.length; j++) { const d = Math.abs(g.L[j] - prev[j]); if (d > acc[j]) acc[j] = d; } } prev = g.L; }
    let s6 = 0; for (let j = 0; j < acc.length; j++) if (acc[j] > 6) s6++;
    // nudge
    G.rig.yaw += 0.0004; await frame(); await frame(); const g2 = await grab();
    const nd = new Uint8Array(W * H); let n12 = 0; for (let j = 0; j < nd.length; j++) { nd[j] = Math.abs(g2.L[j] - prev[j]); if (nd[j] > 12) n12++; }
    G.rig.yaw -= 0.0004;
    await log('HEAD', hd, 'cam', G.camera.position.toArray().map((v) => +v.toFixed(1)), 'static pct>6', +(100 * s6 / acc.length).toFixed(3), 'nudge pct>12', +(100 * n12 / nd.length).toFixed(3));
    const tag = String(hd).replace('.', 'p');
    await saveMap(`h${tag}_frame.jpg`, W, H, acc, 1, first); await saveMap(`h${tag}_static.png`, W, H, acc, 8); await saveMap(`h${tag}_nudge.png`, W, H, nd, 4);
  }
  G.player.group.visible = true;
}
