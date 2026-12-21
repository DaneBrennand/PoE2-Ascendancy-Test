// boot_move: world stability while moving. For each A/B condition the player walks forward (normal follow camera) and
// 30 consecutive frames are read back: per frame the floor/wall sharpness (mean |laplacian| of luminance outside the
// player's screen box), mean luminance and frame time. A stable image gives a smooth sharpness series; blur or
// shading that pops frame to frame shows up as jumps. 4 consecutive full-res crops of the floor are saved per condition.
export default async function (T) {
  const { G, sleep, log, frame, run, key } = T;
  const post = (n, b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${encodeURIComponent(n)}`, { method: 'POST', body: b });
  const gl = G.renderer.getContext();
  const grab = () => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null; const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); res({ w, h, px, t: performance.now() }); }; });
  const P = new URLSearchParams(location.search);
  await sleep(2.0);
  const passes = G.composer.passes; const byName = (n) => passes.find((p) => p.constructor.name === n);
  const vol = byName('VolumetricLightPass'), gtao = byName('GTAOPass'), S = G.sscsPass, mb = G.mblur;
  const mode = P.get('mode') || 'walk';
  const conds = [
    ['base', () => {}, () => {}],
    ['nomb', () => { mb.enabled = false; }, () => { mb.enabled = true; }],
    ['noao', () => { gtao.enabled = false; }, () => { gtao.enabled = true; }],
    ['nosscs', () => { S.enabled = false; G.SSCS.uSSCSOn.value = 0; }, () => { S.enabled = true; G.SSCS.uSSCSOn.value = 1; }],
    ['novol', () => { vol.enabled = false; }, () => { vol.enabled = true; }],
  ];
  const only = P.get('conds'); const list = only ? conds.filter((c) => only.split(',').includes(c[0])) : conds;
  const start = G.player.pos.clone(), yaw0 = G.player.yaw, ryaw = G.rig.yaw;
  for (const [name, on, off] of list) {
    // back to the start pose (same path every condition)
    G.player.pos.copy(start); G.player.group.position.copy(start); G.player.vel.set(0, 0, 0); G.player.yaw = yaw0; G.rig.yaw = ryaw; G.rig.pitch = 0.2;
    G.rig.anchor.set(start.x, start.y + 1.82, start.z); G.rig.pivot.copy(G.rig.anchor); G.rig.lockAim.set(0, 0, 0); G.skirt.inited = false; G.mblur.reset();
    await sleep(0.6); on();
    if (mode === 'walk') key('KeyW'); if (mode === 'strafe') key('KeyD');
    await sleep(1.0);
    const rows = []; let lastT = 0;
    for (let f = 0; f < 30; f++) {
      if (mode === 'pan') G.input.mouseDX += 6 + 4 * Math.sin(f * 1.3);   // uneven mouse deltas, like a real hand
      const { w, h, px, t } = await grab();
      let lap = 0, n = 0, lum = 0;
      for (let y = 2; y < h * 0.45; y += 2) for (let x = 2; x < w - 2; x += 2) { const fx = x / w; if (fx > 0.36 && fx < 0.64) continue;
        const i = (y * w + x) * 4; const L = (k) => px[k] * 0.2126 + px[k + 1] * 0.7152 + px[k + 2] * 0.0722;
        const c = L(i); lap += Math.abs(4 * c - L(i - 4) - L(i + 4) - L(i - w * 4) - L(i + w * 4)); lum += c; n++; }
      rows.push([f, Math.round(t - (lastT || t)), +(lap / n).toFixed(3), +(lum / n).toFixed(2)]); lastT = t;
      if (f >= 10 && f < 14) { // floor crop, lower-left quarter at full res
        const cw = Math.floor(w * 0.36), ch = Math.floor(h * 0.4); const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const cx = cv.getContext('2d'); const im = cx.createImageData(cw, ch);
        for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const si = ((ch - 1 - y) * w + x) * 4, o = (y * cw + x) * 4; im.data[o] = px[si]; im.data[o + 1] = px[si + 1]; im.data[o + 2] = px[si + 2]; im.data[o + 3] = 255; }
        cx.putImageData(im, 0, 0); cv.toBlob((b) => post(`${mode}_${name}_${f}.jpg`, b), 'image/jpeg', 0.92);
      }
    }
    key('KeyW', false); key('KeyD', false); off();
    const sh = rows.map((r) => r[2]); const jumps = sh.slice(1).map((v, i) => Math.abs(v - sh[i]) / Math.max(1e-3, (v + sh[i]) / 2));
    await log('COND', mode, name, 'sharpness mean', +(sh.reduce((a, b) => a + b, 0) / sh.length).toFixed(3), 'rel frame-to-frame jump mean', +(jumps.reduce((a, b) => a + b, 0) / jumps.length).toFixed(4), 'max', +Math.max(...jumps).toFixed(4));
    await log('  rows f,dtms,sharp,lum', rows.map((r) => r.join(':')).join(' '));
    await sleep(0.3);
  }
}
