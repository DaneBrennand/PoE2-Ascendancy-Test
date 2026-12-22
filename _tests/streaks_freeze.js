// streaks_freeze: Berserk dodge spam in the iso camera (hub). Every frame a 1/3-size copy is read back and scanned for
// TRANSIENT thin straight red lines (long, thin, absent in the previous frame). On a hit the game is frozen (dt 0) and
// the same frame re-rendered with one suspect hidden at a time; the line's survival per suspect names the culprit.
export default async function (T) {
  const { G, THREE, sleep, frame, log, key, run } = T; const P = G.player;
  const qs = new URLSearchParams(location.search), SECS = +(qs.get('secs') || 40), MAXEV = +(qs.get('maxev') || 6);
  const SC = (await import('../src/scorchfield.js')).SCORCH;
  G.char.setHuman(false); P.human = false; await sleep(1);
  if (qs.get('arena') === '1') { G.startWarp(); await sleep(2.5); }
  G.rig.mode = 'iso'; G.rig.isoZoom = false; G.rig.isoDist = 21;
  G.bz.meter = 1; G.bz.ready = true; key('KeyV'); await sleep(0.12); key('KeyV', false); await sleep(6);
  await log('berserk', G.bz.active, 'zone', G.zone, 'programs', G.renderer.info.programs.length);
  const gl = G.renderer.getContext(); let fb = null, rw = 0, rh = 0, buf = null;
  const grab = () => { const W0 = gl.drawingBufferWidth, H0 = gl.drawingBufferHeight;
    if (!fb) { rw = Math.round(W0 / 3); rh = Math.round(H0 / 3); fb = gl.createFramebuffer(); const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, rw, rh); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb); buf = new Uint8Array(rw * rh * 4); }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb); gl.blitFramebuffer(0, 0, W0, H0, 0, 0, rw, rh, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); gl.readPixels(0, 0, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, buf); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const m = new Uint8Array(rw * rh); for (let i = 0, j = 0; i < m.length; i++, j += 4) { const r = buf[j], g = buf[j + 1], b = buf[j + 2]; m[i] = (r > 90 && r > 1.7 * g + 8 && r > 1.7 * b + 8) ? 1 : 0; }
    return { m, px: buf.slice() }; };
  const save = (px, name) => { const id = new ImageData(rw, rh), d = id.data, row = rw * 4; for (let y = 0; y < rh; y++) d.set(px.subarray((rh - 1 - y) * row, (rh - y) * row), y * row);
    const oc = new OffscreenCanvas(rw, rh); oc.getContext('2d').putImageData(id, 0, 0); return oc.convertToBlob({ type: 'image/jpeg', quality: 0.9 }).then((b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${name}.jpg`, { method: 'POST', body: b })); };
  const dil = (m, it) => { let a = m; for (let k = 0; k < it; k++) { const o = new Uint8Array(a.length); for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) { const i = y * rw + x; if (a[i] || (x > 0 && a[i - 1]) || (x < rw - 1 && a[i + 1]) || (y > 0 && a[i - rw]) || (y < rh - 1 && a[i + rw])) o[i] = 1; } a = o; } return a; };
  // transient thin straight components of m that are not in prev
  const lines = (m, prev) => { const lab = new Int32Array(m.length), st = new Int32Array(m.length); let nl = 0; const out = []; const pd = prev ? dil(prev, 4) : null;
    for (let s = 0; s < m.length; s++) { if (!m[s] || lab[s]) continue; nl++; let sp = 0; st[sp++] = s; lab[s] = nl; const pts = [];
      while (sp) { const q = st[--sp], x = q % rw, y = (q / rw) | 0; pts.push(q); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= rw || yy >= rh) continue; const j = yy * rw + xx; if (m[j] && !lab[j]) { lab[j] = nl; st[sp++] = j; } } }
      if (pts.length < 10) continue; let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, inPrev = 0;
      for (const q of pts) { const x = q % rw, y = (q / rw) | 0; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; if (pd && pd[q]) inPrev++; }
      const n = pts.length, mx = sx / n, my = sy / n, a = sxx / n - mx * mx, c = syy / n - my * my, b = sxy / n - mx * my, tr = a + c, dd = Math.sqrt(Math.max(0, tr * tr / 4 - (a * c - b * b)));
      const L = Math.sqrt(12 * (tr / 2 + dd)), Wd = Math.sqrt(12 * Math.max(0.05, tr / 2 - dd));
      if (L >= 35 && Wd <= 4.0 && (!pd || inPrev / n < 0.4)) out.push({ pts, x: Math.round(mx), y: Math.round(rh - my), L: Math.round(L), W: +Wd.toFixed(1), n }); }
    return out; };
  const aiG = G.scene.children.filter((c) => c.isGroup && c.children[0]?.isSkinnedMesh && c.children[0].material.colorWrite === false);
  const cx = G.fx.cx, trails = () => Object.values(G.fx.trails).flatMap((t) => [t.mesh, t.distMesh]);
  let scSave = 0;
  const SUS = {
    none: [() => {}, () => {}],
    ai: [() => aiG.forEach((g) => (g.userData._v = g.visible, g.visible = false)), () => aiG.forEach((g) => (g.visible = g.userData._v))],
    gp: [() => { G.fx.gp.points.visible = false; }, () => { G.fx.gp.points.visible = true; }],
    wv: [() => cx.wavePool.forEach((s) => { s._v = [s.m.visible, s.glow.visible]; s.m.visible = s.glow.visible = false; }), () => cx.wavePool.forEach((s) => { [s.m.visible, s.glow.visible] = s._v; })],
    tr: [() => trails().forEach((o) => (o.userData._v = o.visible, o.visible = false)), () => trails().forEach((o) => (o.visible = o.userData._v))],
    mb: [() => { G.mblur.enabled = false; }, () => { G.mblur.enabled = true; }],
    sc: [() => { scSave = SC.uScN.value; SC.uScN.value = 0; }, () => { SC.uScN.value = scSave; }],
    dr: [() => { G.bz.drops.mesh.visible = false; }, () => { G.bz.drops.mesh.visible = true; }],
  };
  let prev = null, nF = 0, nEv = 0, busy = false, want = null; const evs = [];
  window.__afterRender = () => { if (busy) return; nF++; const g = grab(); const ls = prev ? lines(g.m, prev) : []; prev = g.m; if (ls.length && nEv < MAXEV && !want) want = { g, ls, f: nF }; };
  const reRender = () => new Promise((res) => { const h = window.__afterRender; window.__afterRender = () => { window.__afterRender = h; res(grab()); }; });
  const survive = (ev, g) => { let tot = 0, keep = 0; const md = dil(g.m, 1); for (const l of ev.ls) for (const q of l.pts) { tot++; if (md[q]) keep++; } return +(keep / Math.max(1, tot)).toFixed(2); };
  const dirs = [[], ['KeyW'], ['KeyS'], ['KeyA'], ['KeyD'], ['KeyW', 'KeyA'], ['KeyW', 'KeyD'], ['KeyS', 'KeyA'], ['KeyS', 'KeyD']];
  let held = [], nD = 0; const end = performance.now() + SECS * 1000;
  while (performance.now() < end && nEv < MAXEV) {
    G.bz.meter = 1; G.bz.timer = Math.max(G.bz.timer, 8); G.combat.hp = G.combat.maxHp; G.combat.st = G.combat.maxSt;
    held.forEach((k) => key(k, false)); held = dirs[(Math.random() * dirs.length) | 0]; held.forEach((k) => key(k));
    const t1 = performance.now() + (0.03 + Math.random() * 0.05) * 1000, press = () => { key('Space'); }, rel = () => key('Space', false);
    let st = 0; const tEnd = t1 + (0.06 + Math.random() * 0.04 + 0.12 + Math.random() * 0.4) * 1000;
    while (performance.now() < tEnd) {
      if (st === 0 && performance.now() > t1) { press(); st = 1; } else if (st === 1 && performance.now() > t1 + 80) { rel(); st = 2; nD++; }
      if (want) {   // freeze this exact state and bisect
        const ev = want; nEv++; busy = true; window.__fixedDt = 0; const res = {};
        await save(ev.g.px, `ev${nEv}_live`);
        for (const [k, [off, on]] of Object.entries(SUS)) { off(); busy = false; const g = await reRender(); busy = true; on(); res[k] = survive(ev, g); if (nEv <= 10 && (k === "none" || res[k] < 0.5)) await save(g.px, `ev${nEv}_${k}`); }
        await log('EVENT', nEv, 'frame', ev.f, 'lines', JSON.stringify(ev.ls.map((l) => ({ x: l.x, y: l.y, L: l.L, W: l.W, n: l.n }))), 'survival', JSON.stringify(res));
        evs.push(res); window.__fixedDt = undefined; delete window.__fixedDt; prev = null; want = null; busy = false;
      }
      await frame();
    }
    if (st === 1) { rel(); nD++; }
  }
  held.forEach((k) => key(k, false)); window.__afterRender = null;
  await log('frames', nF, 'dodges', nD, 'events', nEv);
  await sleep(1); await log('programs end', G.renderer.info.programs.length);
}
