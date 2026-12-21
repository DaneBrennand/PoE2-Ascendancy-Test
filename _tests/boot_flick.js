// boot_flick: static-camera temporal stability of the world. For each A/B condition: 14 consecutive frames read back
// at full resolution; per pixel the max |frame-to-frame| luminance change is accumulated. Logs mean change and the share
// of pixels changing by > 6 and > 16 levels (outside the player's screen box), and saves a heat map + the frame.
export default async function (T) {
  const { G, sleep, log, frame, run } = T;
  const post = (n, b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${encodeURIComponent(n)}`, { method: 'POST', body: b });
  const gl = G.renderer.getContext();
  const grab = () => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null; const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); res({ w, h, px }); }; });
  const P = new URLSearchParams(location.search);
  const pose = P.get('pose') || 'spawn';
  await sleep(2.5);
  const S = G.sscsPass, mb = G.mblur;
  // the character is hidden (idle breathing / cloth would dominate); the camera is frozen by photo-free means: no input
  G.player.group.visible = false;
  if (pose === 'terrace') { G.rig.yaw += 0.6; G.rig.pitch = 0.35; }
  if (pose === 'low') { G.rig.pitch = -0.05; }
  await sleep(1.5);
  const passes = G.composer.passes; const find = (f) => passes.find(f);
  const vol = passes.find((p) => p.constructor.name === 'VolumetricLightPass');
  const smaa = passes.find((p) => p.constructor.name === 'SMAAPass'); const bloom = passes.find((p) => p.constructor.name === 'UnrealBloomPass'); const gtao = passes.find((p) => p.constructor.name === 'GTAOPass');
  const sun = G.scene.children.find((o) => o.isDirectionalLight && o.castShadow);
  const conds = [
    ['base', () => {}, () => {}],
    ['nosscs', () => { S.enabled = false; G.SSCS.uSSCSOn.value = 0; }, () => { S.enabled = true; G.SSCS.uSSCSOn.value = 1; }],
    ['novol', () => { vol.enabled = false; }, () => { vol.enabled = true; }],
    ['noao', () => { gtao.enabled = false; }, () => { gtao.enabled = true; }],
    ['nomb', () => { mb.enabled = false; }, () => { mb.enabled = true; }],
    ['nosmaa', () => { smaa.enabled = false; }, () => { smaa.enabled = true; }],
    ['nobloom', () => { bloom.enabled = false; }, () => { bloom.enabled = true; }],
    ['nosun', () => { T._si = sun.intensity; sun.intensity = 0; }, () => { sun.intensity = T._si; }],
    ['nogp', () => { G.fx.gp.points.visible = false; G.fx.gp.flames.visible = false; }, () => { G.fx.gp.points.visible = true; G.fx.gp.flames.visible = true; }],
    ['allstatic', () => { S.enabled = false; G.SSCS.uSSCSOn.value = 0; vol.enabled = false; mb.enabled = false; G.fx.gp.points.visible = false; G.fx.gp.flames.visible = false; }, () => { S.enabled = true; G.SSCS.uSSCSOn.value = 1; vol.enabled = true; mb.enabled = true; G.fx.gp.points.visible = true; G.fx.gp.flames.visible = true; }],
  ];
  const only = P.get('conds'); const list = only ? conds.filter((c) => only.split(',').includes(c[0])) : conds;
  await log('pose', pose, 'cam', G.camera.position.toArray().map((v) => +v.toFixed(2)), 'player', G.player.pos.toArray().map((v) => +v.toFixed(2)));
  for (const [name, on, off] of list) {
    on(); for (let i = 0; i < 4; i++) await frame();
    let prev = null, acc = null, sum = 0, n = 0; const N = 14; let W = 0, H = 0, first = null;
    for (let f = 0; f < N; f++) { const { w, h, px } = await grab(); W = w; H = h;
      const L = new Uint8Array(w * h); for (let i = 0, j = 0; j < L.length; i += 4, j++) L[j] = (px[i] * 54 + px[i + 1] * 183 + px[i + 2] * 19) >> 8;
      if (!first) first = px;
      if (prev) { if (!acc) acc = new Uint8Array(w * h); for (let j = 0; j < L.length; j++) { const d = Math.abs(L[j] - prev[j]); if (d > acc[j]) acc[j] = d; sum += d; } n++; }
      prev = L; }
    // stats outside the central player box (x 35-65 %, y 20-90 %)
    let c6 = 0, c16 = 0, cnt = 0, fl6 = 0, flc = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const fx = x / W, fy = 1 - y / H; if (fx > 0.35 && fx < 0.65 && fy > 0.2 && fy < 0.9) continue; const a = acc[y * W + x]; cnt++; if (a > 6) c6++; if (a > 16) c16++; if (fy > 0.6) { flc++; if (a > 6) fl6++; } }
    await log('COND', name, 'meanAbsDiff', +(sum / n / (W * H)).toFixed(3), 'pct>6', +(100 * c6 / cnt).toFixed(2), 'pct>16', +(100 * c16 / cnt).toFixed(2), 'floor(lower40%)pct>6', +(100 * fl6 / Math.max(1, flc)).toFixed(2));
    // heat map (max change x8) and the frame, downsampled 2x
    const cv = document.createElement('canvas'); cv.width = W >> 1; cv.height = H >> 1; const cx = cv.getContext('2d'); const im = cx.createImageData(cv.width, cv.height);
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) { const sy = H - 1 - y * 2, a = Math.max(acc[sy * W + x * 2], acc[sy * W + x * 2 + 1]) * 8, o = (y * cv.width + x) * 4; im.data[o] = Math.min(255, a); im.data[o + 1] = Math.min(255, a * 0.5); im.data[o + 2] = 0; im.data[o + 3] = 255; }
    cx.putImageData(im, 0, 0); await new Promise((r) => cv.toBlob((b) => post(`heat_${name}.png`, b).then(r, r), 'image/png'));
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) { const si = ((H - 1 - y * 2) * W + x * 2) * 4, o = (y * cv.width + x) * 4; im.data[o] = first[si]; im.data[o + 1] = first[si + 1]; im.data[o + 2] = first[si + 2]; im.data[o + 3] = 255; }
    cx.putImageData(im, 0, 0); if (name === 'base' || name === 'allstatic') await new Promise((r) => cv.toBlob((b) => post(`frame_${name}.jpg`, b).then(r, r), 'image/jpeg', 0.92));
    off(); for (let i = 0; i < 3; i++) await frame();
  }
  G.player.group.visible = true;
}
