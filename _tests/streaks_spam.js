// streaks_spam: Berserk in the boss sanctum, isometric camera (wide), dodges / Berserk dashes / side dashes spammed in
// random directions through the real input path. EVERY frame is read back and scanned for long thin saturated-red
// screen-space features (connected components with a strongly elongated 2nd-moment ellipse); flagged frames are saved.
// URL &sus=ai,mb,ds,gp,wv,tr disables suspects (afterimages, motion blur, dash streak, gpu particles, Berserk waves, trails).
export default async function (T) {
  const { G, sleep, frame, log, key, run } = T; const P = G.player;
  const sus = new Set((new URLSearchParams(location.search).get('sus') || '').split(',').filter(Boolean));
  const SECS = +(new URLSearchParams(location.search).get('secs') || 32);
  await log('suspects off', [...sus], 'programs', G.renderer.info.programs.length);
  G.char.setHuman(false); P.human = false; await sleep(1);
  if (sus.has('arena')) { G.startWarp(); await sleep(2.5); } await log('zone', G.zone);
  G.rig.mode = 'iso'; G.rig.isoZoom = false; G.rig.isoDist = 21; G.bz.meter = 1; G.bz.ready = true; key('KeyV'); await sleep(0.12); key('KeyV', false); await sleep(6);
  await log('berserk', G.bz.active, 'programs', G.renderer.info.programs.length);
  await log('perf idle berserk', JSON.stringify(await T.perf(2)));
  const hideL = (o) => o && o.traverse((c) => c.layers.set(31));
  if (sus.has('ai')) G.scene.children.filter((c) => c.isGroup && c.children[0]?.isSkinnedMesh && c.children[0].material.colorWrite === false).forEach(hideL);
  if (sus.has('mb')) G.mblur.enabled = false;
  if (sus.has('ds')) G.fx.dashStreak = () => {};
  if (sus.has('gp')) hideL(G.fx.gp.points);
  if (sus.has('wv')) G.fx.cx.wave = () => null;
  if (sus.has('tr')) { const o = G.fx.trail.bind(G.fx); G.fx.trail = (k) => { const t = o(k); for (const v of Object.values(t)) if (v && v.isObject3D) hideL(v); return t; }; }
  const gl = G.renderer.getContext(); let px = null, W = 0, H = 0, W2 = 0, H2 = 0, mask = null, lab = null, stk = null;
  const redHist = [], pbos = []; let pboI = 0, scanN = 0, scanMs = 0; let nF = 0, nFlag = 0, saved = 0; const flagged = []; const t0 = performance.now();
  const save = (name) => { const id = new ImageData(W, H); const d = id.data; const row = W * 4;
    for (let y = 0; y < H; y++) d.set(px.subarray((H - 1 - y) * row, (H - y) * row), y * row);
    const oc = new OffscreenCanvas(W, H); oc.getContext('2d').putImageData(id, 0, 0);
    oc.convertToBlob({ type: 'image/jpeg', quality: 0.88 }).then((b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${name}.jpg`, { method: 'POST', body: b })); };
  const scan = () => {
    W = gl.drawingBufferWidth; H = gl.drawingBufferHeight;
    if (!px || px.length !== W * H * 4) { px = new Uint8Array(W * H * 4); W2 = W >> 1; H2 = H >> 1; mask = new Uint8Array(W2 * H2); lab = new Int32Array(W2 * H2); stk = new Int32Array(W2 * H2); }
    // async readback (PBO ring, 3 deep): no GPU stall, the game keeps its native frame rate; frames are scanned ~2 late
    if (!pbos.length) for (let i = 0; i < 3; i++) pbos.push({ b: gl.createBuffer(), f: null, n: 0 });
    const cur = pbos[pboI % 3]; pboI++;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, cur.b);
    if (cur.size !== W * H * 4) { gl.bufferData(gl.PIXEL_PACK_BUFFER, W * H * 4, gl.STREAM_READ); cur.size = W * H * 4; }
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0); if (cur.f) gl.deleteSync(cur.f); cur.f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); cur.n = nF;
    const old = pbos[pboI % 3]; if (!old.f || old.n === 0) { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); return null; }
    gl.clientWaitSync(old.f, 0, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, old.b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); scanN = old.n; old.n = 0;
    for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) { const i = ((y * 2) * W + x * 2) * 4, r = px[i], g = px[i + 1], b = px[i + 2];
      mask[y * W2 + x] = (r > 120 && r > 2.0 * g + 15 && r > 2.0 * b + 15) ? 1 : 0; }
    let red = 0; for (let k = 0; k < mask.length; k++) red += mask[k]; redHist.push(red); if (redHist.length > 40) redHist.shift();
    const med = redHist.slice().sort((a, b) => a - b)[redHist.length >> 1]; const spike = redHist.length > 10 && red > med * 2.5 + 3000;
    lab.fill(0); let nl = 0; const hits = []; if (spike) hits.push({ spike: red, med });
    for (let s = 0; s < mask.length; s++) { if (!mask[s] || lab[s]) continue; nl++; let sp = 0; stk[sp++] = s; lab[s] = nl;
      let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
      while (sp) { const q = stk[--sp], x = q % W2, y = (q / W2) | 0; n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W2 || yy >= H2) continue; const j = yy * W2 + xx; if (mask[j] && !lab[j]) { lab[j] = nl; stk[sp++] = j; } } }
      if (n < 25) continue;
      const mx = sx / n, my = sy / n, a = sxx / n - mx * mx, c = syy / n - my * my, b = sxy / n - mx * my;
      const tr = a + c, det = a * c - b * b, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det)), l1 = tr / 2 + disc, l2 = Math.max(0.05, tr / 2 - disc);
      const len = Math.sqrt(12 * l1), wid = Math.sqrt(12 * l2);   // equivalent line length / width (half-res px)
      if (len >= 70 && len / wid >= 9) hits.push({ x: Math.round(mx * 2), y: Math.round((H2 - my) * 2), len: Math.round(len * 2), wid: +(wid * 2).toFixed(1), n }); }
    return hits; };
  // RECORD mode (&rec=1): every frame is blitted to a 1/3-size buffer, read back asynchronously (PBO ring) and saved
  // as a small jpg - the game keeps its native frame rate; the frames are analysed offline
  const QS = new URLSearchParams(location.search), REC = QS.get('rec') === '1', NOSCAN = QS.get('scan') === '0', RSTEP = +(QS.get('rstep') || 1), RDIV = +(QS.get('rdiv') || 3);
  let rfb = null, rw = 0, rh = 0; const rpb = []; let ri = 0; let rbuf = null; const fts = []; let recP = 0, recOk = 0, recErr = 0, recE = ''; let lastT = performance.now();
  const record = () => { try { record0(); } catch (e) { recErr++; recE = String(e && e.stack || e); } };
  const record0 = () => {
    const W0 = gl.drawingBufferWidth, H0 = gl.drawingBufferHeight;
    if (!rfb) { rw = Math.round(W0 / RDIV); rh = Math.round(H0 / RDIV); rfb = gl.createFramebuffer(); const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, rw, rh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, rfb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb); rbuf = new Uint8Array(rw * rh * 4);
      for (let i = 0; i < 4; i++) { const b = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, rw * rh * 4, gl.STREAM_READ); rpb.push({ b, f: null, n: 0 }); } }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rfb);
    gl.blitFramebuffer(0, 0, W0, H0, 0, 0, rw, rh, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rfb); const c = rpb[ri % 4]; ri++;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, c.b); gl.readPixels(0, 0, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, 0); if (c.f) gl.deleteSync(c.f); c.f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); c.n = nF;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const o = rpb[ri % 4]; if (o.f && o.n) { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, o.b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, rbuf); const n = o.n; o.n = 0;
      const id = new ImageData(rw, rh); const d = id.data, row = rw * 4; for (let y = 0; y < rh; y++) d.set(rbuf.subarray((rh - 1 - y) * row, (rh - y) * row), y * row);
      const oc = new OffscreenCanvas(rw, rh); oc.getContext('2d').putImageData(id, 0, 0);
      recP++; oc.convertToBlob({ type: 'image/jpeg', quality: 0.85 }).then((b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=r_${String(n).padStart(5, '0')}.jpg`, { method: 'POST', body: b })).then(() => recOk++, (e) => { recErr++; recE = String(e); }); }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const t = performance.now(); fts.push(+(t - lastT).toFixed(1)); lastT = t; };
  const VID = QS.get('vid') === '1'; let mr = null, wF = 0; const chunks = [];
  if (VID) { const cs = G.renderer.domElement.captureStream(0); const track = cs.getVideoTracks()[0];
    G.__reqFrame = () => track.requestFrame && track.requestFrame();
    const mt = ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    mr = new MediaRecorder(cs, { mimeType: mt, videoBitsPerSecond: +(QS.get('mbps') || 60) * 1e6 }); mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); }; mr.start(1000); window.__afterRender = () => { G.__reqFrame(); wF++; }; await log('recording', mt); }
  // WARM-UP (&warm=N seconds): varied play through the real inputs before the spam - weapon swaps (also mid-action),
  // light / heavy chains, sword arts (E + click), jumps, lock-on, Berserk off / on - to build up whatever state the
  // user had when the glitch showed
  const WARM = +(QS.get('warm') || 0);
  if (WARM) { const I = G.input; const btn = (b, t) => { I.mouseBtn.add(b); I.mlatch.add(b); setTimeout(() => I.mouseBtn.delete(b), t * 1000); };
    const tap = async (k, t = 0.08) => { key(k); await sleep(t); key(k, false); };
    const acts = [async () => tap('KeyF'), async () => btn(0, 0.08), async () => btn(2, 0.1), async () => { btn(2, 0.9); await sleep(0.9); },
      async () => { key('KeyE'); await sleep(0.15); btn(0, 0.08); await sleep(0.3); key('KeyE', false); }, async () => { key('KeyE'); await sleep(0.15); btn(2, 0.08); await sleep(0.3); key('KeyE', false); },
      async () => tap('KeyX'), async () => tap('Tab'), async () => { btn(0, 0.08); await sleep(0.12); await tap('KeyF'); }, async () => { await tap('KeyV'); },
      async () => { key('KeyW'); await sleep(0.4); await tap('Space'); key('KeyW', false); }];
    const wEnd = performance.now() + WARM * 1000; let nA = 0, sw = 0;
    while (performance.now() < wEnd) { G.combat.hp = G.combat.maxHp; G.combat.st = G.combat.maxSt; G.bz.meter = 1; G.bz.ready = true; const i = (Math.random() * acts.length) | 0; if (i === 0 || i === 8) sw++; await acts[i](); nA++; await sleep(0.15 + Math.random() * 0.35); }
    if (!G.bz.active) { G.bz.meter = 1; G.bz.ready = true; await tap('KeyV', 0.12); await sleep(5); }
    if (P.lock) await tap('Tab');
    await log('warm-up actions', nA, 'swaps', sw, 'stance', P.stance, 'berserk', G.bz.active, 'human', P.human); }
  let lastHits = null;
  // afterimage diagnostics: per visible copy, bone matrices with NaN / all-zero / translation far (> 4 m) from the player
  const aiGroups = G.scene.children.filter((c) => c.isGroup && c.children[0]?.isSkinnedMesh && c.children[0].material.colorWrite === false);
  await log('afterimage slots', aiGroups.length, 'meshes/slot', aiGroups[0] && aiGroups[0].children.length, aiGroups[0] && JSON.stringify(aiGroups[0].children.filter((m) => m.material.colorWrite !== false).map((m) => [m.name || m.geometry.name, m.skeleton.bones.length, m.geometry.attributes.position.count])));
  { const out = []; for (const m of aiGroups[0].children) { if (m.material.colorWrite === false) continue; const g = m.geometry, sw = g.attributes.skinWeight, si = g.attributes.skinIndex; let z = 0, big = 0;
      for (let i = 0; i < sw.count; i++) { const t = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i); if (t < 0.01) z++; for (let c = 0; c < 4; c++) if (si.getComponent(i, c) >= m.skeleton.bones.length) big++; }
      out.push([g.attributes.position.count, z, big, !!g.morphAttributes.position]); } await log('copy geo [verts, zeroWeight, idx>=bones, morph]', JSON.stringify(out)); }
  const aiBad = []; const diag = () => { for (const g of aiGroups) { if (!g.visible) continue; for (const m of g.children) { if (!m.visible || m.material.colorWrite === false) continue;
      const bm = m.skeleton.boneMatrices, nb = m.skeleton.bones.length; let nan = 0, zero = 0, far = 0;
      for (let b = 0; b < nb; b++) { const o = b * 16; if (!(isFinite(bm[o]) && isFinite(bm[o + 12]) && isFinite(bm[o + 5]))) nan++; else if (bm[o] === 0 && bm[o + 5] === 0 && bm[o + 10] === 0) zero++;
        else if (Math.hypot(bm[o + 12] - P.pos.x, bm[o + 14] - P.pos.z) > 25) far++; }
      if (nan || zero || far) aiBad.push([nF, m.name || m.geometry.name, nan, zero, far]); } } };
  window.__afterRender = () => { nF++; diag(); if (VID) { G.__reqFrame(); const t = performance.now(); fts.push(+(t - lastT).toFixed(1)); lastT = t; return; } if (REC) { if (nF % RSTEP === 0) record(); else { const t = performance.now(); fts.push(+(t - lastT).toFixed(1)); lastT = t; } return; } if (NOSCAN) { const t = performance.now(); fts.push(+(t - lastT).toFixed(1)); lastT = t; return; } const ts = performance.now(); const h = scan() || []; scanMs += performance.now() - ts;
    if (h.length) { nFlag++; flagged.push([scanN, h]); if (saved < 45) { save(`flag_${String(scanN).padStart(5, '0')}`); saved++; } }
    else if (nF % 240 === 0) save(`base_${String(nF).padStart(5, '0')}`);
    lastHits = h; };
  // spam: random direction (8-way + none), tap dodge; sometimes lock on (side dashes); keep Berserk up and the player alive
  const dirs = [[], ['KeyW'], ['KeyS'], ['KeyA'], ['KeyD'], ['KeyW', 'KeyA'], ['KeyW', 'KeyD'], ['KeyS', 'KeyA'], ['KeyS', 'KeyD']];
  let held = [], nD = 0; const end = performance.now() + SECS * 1000; let locked = false;
  while (performance.now() < end) {
    G.bz.meter = 1; if (G.bz.timer !== undefined) G.bz.timer = Math.max(G.bz.timer, 8); G.combat.hp = G.combat.maxHp; G.combat.st = G.combat.maxSt;
    if (!sus.has('nolock') && Math.random() < 0.08) { key('Tab'); await frame(); key('Tab', false); locked = !locked; }
    held.forEach((k) => key(k, false)); held = dirs[(Math.random() * dirs.length) | 0]; held.forEach((k) => key(k));
    await sleep(0.03 + Math.random() * 0.05); key('Space'); await sleep(0.06 + Math.random() * 0.04); key('Space', false); nD++;
    await sleep(0.12 + Math.random() * 0.4);
  }
  held.forEach((k) => key(k, false)); window.__afterRender = null;
  const fps = nF / ((performance.now() - t0) / 1000);
  await log('frames', nF, 'fps', fps.toFixed(1), 'dodges', nD, 'flagged frames', nFlag, 'scan ms/frame', (scanMs / nF).toFixed(1), 'berserk', G.bz.active, 'zone', G.zone);
  { const L = G.skirt && G.skirt.layering; await log('layering corrections', L && L.nMoved, 'skipped (near-singular)', L && L.nSkipped); }
  await log('afterimage bad bone frames', aiBad.length, JSON.stringify(aiBad.slice(0, 30)));
  if (REC) { for (let i = 0; i < 100 && recOk + recErr < recP; i++) await sleep(0.2); await log('rec posted', recP, 'ok', recOk, 'err', recErr, recE.slice(0, 400)); }
  if (VID) { await new Promise((r) => { mr.onstop = r; mr.stop(); }); const blob = new Blob(chunks, { type: 'video/webm' }); await fetch(`/cap?run=${encodeURIComponent(run)}&name=run.webm`, { method: 'POST', body: blob }); await log('video bytes', blob.size, 'frames requested', nF, '+ warm-up', wF); }
  if (REC || NOSCAN || VID) { const ft = fts.slice().sort((a, b) => a - b); await log('frame ms p50', ft[ft.length >> 1], 'p95', ft[Math.floor(ft.length * 0.95)], 'max', ft[ft.length - 1]); }
  for (const f of flagged.slice(0, 80)) await log('flag', f[0], JSON.stringify(f[1]));
  await sleep(1.5);
  await log('programs end', G.renderer.info.programs.length);
}
