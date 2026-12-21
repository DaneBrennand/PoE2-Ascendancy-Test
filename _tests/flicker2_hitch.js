// flicker2_hitch: events = the whole floor's stone texture switching to different content for a frame or more. They
// follow frame hitches. Per condition: K trials of (busy-wait hitch of H ms, then 14 frames), counting frames whose
// floor mean |dG| vs the previous frame > 0.4 (static camera, character hidden).
export default async function (T) {
  const { G, sleep, log, frame, run } = T;
  const post = (n, b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${encodeURIComponent(n)}`, { method: 'POST', body: b });
  const gl = G.renderer.getContext();
  const grab = () => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null; const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; const y0 = 0, hh = Math.floor(h * 0.4); const px = new Uint8Array(w * hh * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, y0, w, hh, gl.RGBA, gl.UNSIGNED_BYTE, px); res({ w, hh, px }); }; });
  const P = new URLSearchParams(location.search);
  const saveRows = async (name, W, g) => { const hh = g.hh, cv = document.createElement('canvas'); cv.width = W >> 1; cv.height = hh >> 1; const cx = cv.getContext('2d'); const im = cx.createImageData(cv.width, cv.height);
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) { const si = ((hh - 1 - y * 2) * W + x * 2) * 4, o = (y * cv.width + x) * 4; im.data[o] = g.px[si]; im.data[o + 1] = g.px[si + 1]; im.data[o + 2] = g.px[si + 2]; im.data[o + 3] = 255; }
    cx.putImageData(im, 0, 0); await new Promise((r) => cv.toBlob((b) => post(name, b).then(r, r), 'image/png')); };
  if (G.boss) { G.boss.intro = () => {}; G.boss.reset(); }
  const pl = G.player; pl.group.visible = false;
  const C = { x: -24, z: -58.6 }; const x = C.x, z = C.z + 8;
  pl.pos.set(x, 0, z); pl.vel.set(0, 0, 0); pl.group.position.copy(pl.pos); G.rig.pivot.set(x, 1.82, z); G.rig.anchor.set(x, 1.82, z); G.rig.yaw = 0; G.rig.pitch = 0.25; G.updateZone(0, true);
  await sleep(2.0); const rigU = G.rig.update; G.rig.update = () => {};
  const passes = G.composer.passes; const pn = (n) => passes.find((p) => p.constructor.name === n);
  const focus = G.scene.children.find((o) => o.isSpotLight);
  const CONDS = {
    base: [() => {}, () => {}],
    nosscs: [() => { G.sscsPass.enabled = false; G.SSCS.uSSCSOn.value = 0; }, () => { G.sscsPass.enabled = true; G.SSCS.uSSCSOn.value = 1; }],
    noao: [() => { pn('GTAOPass').enabled = false; }, () => { pn('GTAOPass').enabled = true; }],
    nosss: [() => { G.sssPass.enabled = false; }, () => { G.sssPass.enabled = true; }],
    novol: [() => { pn('VolumetricLightPass').enabled = false; }, () => { pn('VolumetricLightPass').enabled = true; }],
    nomb: [() => { G.mblur.enabled = false; }, () => { G.mblur.enabled = true; }],
    nosmaa: [() => { pn('SMAAPass').enabled = false; }, () => { pn('SMAAPass').enabled = true; }],
    nofocus: [() => { T._fi = focus.intensity; focus.intensity = 0; }, () => { focus.intensity = T._fi; }],
    nofocusshadow: [() => { T._fr = focus.shadow.autoUpdate; focus.shadow.autoUpdate = false; }, () => { focus.shadow.autoUpdate = T._fr; }],
  };
  const dbg = P.get('dbg');
  if (dbg) { const M = G.arena.floorMat, prevC = M.onBeforeCompile, prevK = M.customProgramCacheKey.bind(M);
    const OUT = { alb: 'vec4(limeAlb * 2.0, 1.0)', w: 'vec4(fract(vLimeW.xz * 0.5), fract(vLimeW.y * 10.0), 1.0)', n: 'vec4(normalize(vLimeN) * 0.5 + 0.5, 1.0)', rough: 'vec4(vec3(limeR), 1.0)', tex: 'vec4(texture(tLimeA, vLimeW.xz / 2.6).rgb * 2.0, 1.0)', texg: 'vec4(textureGrad(tLimeA, vLimeW.xz / 2.6, dFdx(vLimeW.xz / 2.6), dFdy(vLimeW.xz / 2.6)).rgb * 2.0, 1.0)', flat: 'vec4(0.4, 0.4, 0.4, 1.0)', uni: 'vec4(uLimeTop.x * 0.3 + uLimeSeam.y * 0.2, uLimeTop.y * 0.3 + uLimeSeam.x * 0.2, uLimeTop.z + uLimeSeam.w * 10.0 + uLimeRough, 1.0) + vec4(uLimeTint * 0.3, 0.0)', nrm: 'vec4(normalize(vLimeN) * 0.5 + 0.5, 1.0)', ch: 'vec4(texture(tHgChar, vLimeW.xz * 0.42).rgb, 1.0)' }[dbg];
    M.onBeforeCompile = (sh, r) => { prevC(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor = ' + OUT + ';'); };
    M.customProgramCacheKey = () => prevK() + '_dbg' + dbg; M.needsUpdate = true; for (let i = 0; i < 10; i++) await frame(); await T.cap('dbg_' + dbg); }
  await log('passes', passes.map((p) => p.constructor.name + (p.enabled ? '' : '(off)')).join(','));
  const conds = (P.get('conds') || 'base,nofocus,base,nosscs,noao,nosss,nomb,novol,nosmaa,base').split(',');
  const K = +(P.get('k') || 4), H = +(P.get('h') || 250);
  for (const c of conds) {
    const [on, off] = CONDS[c]; on(); for (let i = 0; i < 6; i++) await frame();
    let ev = 0; const where = [];
    for (let k = 0; k < K; k++) {
      const t0 = performance.now(); while (performance.now() - t0 < H) {}   // hitch
      let prev = null;
      for (let f = 0; f < 14; f++) { const g = await grab(); if (prev) { let s = 0, n = 0; for (let i = 1; i < g.px.length; i += 4 * 7) { s += Math.abs(g.px[i] - prev.px[i]); n++; } const mad = s / n; if (mad > 0.4) { ev++; where.push(k + ':' + f + ':' + mad.toFixed(1)); if (ev <= 1 && P.has('save')) { await saveRows('ev_' + c + '_a.png', g.w, prev); await saveRows('ev_' + c + '_b.png', g.w, g); } } } prev = g; }
    }
    await log('COND', c, 'events', ev, 'of', K * 13, where.join(' '));
    off(); for (let i = 0; i < 4; i++) await frame();
  }
  G.rig.update = rigU; pl.group.visible = true;
}
