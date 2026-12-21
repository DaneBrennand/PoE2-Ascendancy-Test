// flicker2_ev: catch the one-frame floor "texture swap" events at a static sanctum view. 300 frames; per frame a
// subsampled floor |dL|; on an event (mean |dL| > 0.4) the previous + current frame crops are saved and the renderer /
// light state around it is logged.
export default async function (T) {
  const { G, sleep, log, frame, run } = T;
  const post = (n, b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${encodeURIComponent(n)}`, { method: 'POST', body: b });
  const gl = G.renderer.getContext();
  const grab = () => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null; const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); res({ w, h, px, t: performance.now() }); }; });
  const savePx = async (name, W, H, px, x0, y0, cw, ch) => { const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const cx = cv.getContext('2d'); const im = cx.createImageData(cw, ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const si = ((H - 1 - (y0 + y)) * W + x0 + x) * 4, o = (y * cw + x) * 4; im.data[o] = px[si]; im.data[o + 1] = px[si + 1]; im.data[o + 2] = px[si + 2]; im.data[o + 3] = 255; }
    cx.putImageData(im, 0, 0); await new Promise((r) => cv.toBlob((b) => post(name, b).then(r, r), 'image/png')); };
  const P = new URLSearchParams(location.search);
  if (G.boss) { G.boss.intro = () => {}; G.boss.reset(); }
  const pl = G.player; pl.group.visible = !P.has('hide') ? true : false; if (P.has('hide')) pl.group.visible = false;
  const C = { x: -24, z: -58.6 };
  const [x, z, yaw, pitch] = (P.get('view') || `${C.x},${C.z + 8},0,0.25`).split(',').map(Number);
  const g0 = G.world.groundAt(x, z, 1.5); const yy = g0 ? g0.y : 0;
  pl.pos.set(x, yy, z); pl.vel.set(0, 0, 0); pl.group.position.copy(pl.pos); G.rig.pivot.set(x, yy + 1.82, z); G.rig.anchor.set(x, yy + 1.82, z); G.rig.yaw = yaw; G.rig.pitch = pitch; G.updateZone(0, true);
  await sleep(2.0); const rigU = G.rig.update; G.rig.update = () => {};
  const focus = G.scene.children.find((o) => o.isSpotLight);
  const pool = G.scene.children.filter((o) => o.isPointLight && o.userData.pool);
  const st = () => { const i = G.renderer.info; return [i.programs.length, i.memory.textures, i.memory.geometries, i.render.calls, focus.shadow.map ? focus.shadow.map.texture.id : -1,
    pool.map((l) => l.intensity.toFixed(2) + '@' + l.position.toArray().map((v) => v.toFixed(1)).join('/')).join(' ')].join(' | '); };
  const N = +(P.get('n') || 300); let prev = null, nEv = 0; const hist = [];
  for (let f = 0; f < N; f++) {
    const g = await grab(); const W = g.w, H = g.h; let sD = 0, n = 0;
    if (prev) for (let y = 0; y < H * 0.4; y += 3) for (let xx = 0; xx < W; xx += 3) { const i = (y * W + xx) * 4; sD += Math.abs((g.px[i + 1] - prev.px[i + 1])); n++; }
    const mad = n ? sD / n : 0; const s = st(); hist.push([f, +(g.t - (prev ? prev.t : g.t)).toFixed(1), +mad.toFixed(3), s]); if (hist.length > 6) hist.shift();
    if (mad > 0.4) { nEv++; await log('EVENT', f, 'mad', mad.toFixed(3), 't', (g.t / 1000).toFixed(3)); for (const h of hist) await log('  ', JSON.stringify(h));
      if (nEv <= 2) { await savePx(`ev${nEv}_a.png`, W, H, prev.px, Math.floor(W * 0.3), Math.floor(H * 0.62), 640, 360); await savePx(`ev${nEv}_b.png`, W, H, g.px, Math.floor(W * 0.3), Math.floor(H * 0.62), 640, 360); } }
    prev = g; }
  await log('events', nEv, 'of', N, 'frames');
  G.rig.update = rigU; pl.group.visible = true;
}
