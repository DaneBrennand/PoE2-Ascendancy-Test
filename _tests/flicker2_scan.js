// flicker2_scan: temporal-stability survey of the sanctum + terrace on the real GPU. Camera frozen (rig.update off), character hidden.
// Per view: (a) static: 12 consecutive frames, per-pixel max |dL| (game running); (b) slide: the player (and with it the
// focus spot + its shadow, the beam) moves 2 cm per frame, camera fixed - emulates walking; (c) nudge: camera yaw +0.0003 rad.
// ?spots=a,b ?conds=... A/B toggles applied to every measurement of the view.
export default async function (T) {
  const { G, sleep, log, frame, run } = T;
  const post = (n, b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${encodeURIComponent(n)}`, { method: 'POST', body: b });
  const gl = G.renderer.getContext();
  const grab = () => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null; const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); const L = new Uint8Array(w * h); for (let i = 0, j = 0; j < L.length; i += 4, j++) L[j] = (px[i] * 54 + px[i + 1] * 183 + px[i + 2] * 19) >> 8; res({ w, h, px, L }); }; });
  const saveMap = async (name, W, H, acc, gain, first) => {
    const cv = document.createElement('canvas'); cv.width = W >> 1; cv.height = H >> 1; const cx = cv.getContext('2d'); const im = cx.createImageData(cv.width, cv.height);
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) { const sy = H - 1 - y * 2, o = (y * cv.width + x) * 4;
      if (first) { const si = (sy * W + x * 2) * 4; im.data[o] = first[si]; im.data[o + 1] = first[si + 1]; im.data[o + 2] = first[si + 2]; }
      else { const a = Math.max(acc[sy * W + x * 2], acc[sy * W + x * 2 + 1], acc[(sy - 1) * W + x * 2] || 0) * gain; im.data[o] = Math.min(255, a); im.data[o + 1] = Math.min(255, a * 0.5); im.data[o + 2] = 0; } im.data[o + 3] = 255; }
    cx.putImageData(im, 0, 0); await new Promise((r) => cv.toBlob((b) => post(name, b).then(r, r), first ? 'image/jpeg' : 'image/png', 0.9)); };
  const stats = (acc, W, H) => { let a6 = 0, a16 = 0, f6 = 0, f16 = 0, fn = 0; for (let y = 0; y < H; y++) { const fl = y < H * 0.45; for (let x = 0; x < W; x++) { const a = acc[y * W + x]; if (a > 6) a6++; if (a > 16) a16++; if (fl) { fn++; if (a > 6) f6++; if (a > 16) f16++; } } }
    const n = W * H; return { all6: +(100 * a6 / n).toFixed(3), all16: +(100 * a16 / n).toFixed(3), floor6: +(100 * f6 / fn).toFixed(3), floor16: +(100 * f16 / fn).toFixed(3) }; };
  const P = new URLSearchParams(location.search);
  const C = { x: -24, z: -58.6 };
  const SP = { sc: [C.x, 0, C.z + 8, 0.0, 0.25], se: [C.x + 9, 0, C.z + 13, 2.3, 0.2], sw: [C.x - 6, 0, C.z - 4, 4.2, 0.3], sg: [C.x + 2, 0, C.z + 19, 0.0, 0.12],
    tr: [G.MAP.spawn.x, G.MAP.spawn.y, G.MAP.spawn.z, 0.0, 0.25], tr2: [G.MAP.spawn.x + 10, G.MAP.spawn.y, G.MAP.spawn.z - 8, 1.6, 0.3] };
  const spots = (P.get('spots') || 'sc,se,sw,sg,tr').split(',');
  const passes = G.composer.passes; const pn = (n) => passes.find((p) => p.constructor.name === n);
  const focus = G.scene.children.find((o) => o.isSpotLight);
  const CONDS = {
    base: [() => {}, () => {}],
    nosscs: [() => { G.sscsPass.enabled = false; G.SSCS.uSSCSOn.value = 0; }, () => { G.sscsPass.enabled = true; G.SSCS.uSSCSOn.value = 1; }],
    noao: [() => { pn('GTAOPass').enabled = false; }, () => { pn('GTAOPass').enabled = true; }],
    novol: [() => { pn('VolumetricLightPass').enabled = false; }, () => { pn('VolumetricLightPass').enabled = true; }],
    nomb: [() => { G.mblur.enabled = false; }, () => { G.mblur.enabled = true; }],
    nosmaa: [() => { pn('SMAAPass').enabled = false; }, () => { pn('SMAAPass').enabled = true; }],
    nobloom: [() => { pn('UnrealBloomPass').enabled = false; }, () => { pn('UnrealBloomPass').enabled = true; }],
    nofocus: [() => { T._fi = focus.intensity; focus.intensity = 0; }, () => { focus.intensity = T._fi; }],
    nogp: [() => { G.fx.gp.points.visible = false; G.fx.gp.flames.visible = false; }, () => { G.fx.gp.points.visible = true; G.fx.gp.flames.visible = true; }],
    noarena: [() => { T._au = G.arena.update; G.arena.update = () => {}; G.arena.lights.forEach((l) => (l.intensity = 3.2)); }, () => { G.arena.update = T._au; }],
  };
  const conds = (P.get('conds') || 'base').split(',');
  const modes = (P.get('modes') || 'static,slide,nudge').split(',');
  const pl = G.player; pl.group.visible = false;
  if (G.boss && !P.has('bossOn')) { G.boss.intro = () => {}; G.boss.reset(); }
  const rigU = G.rig.update; 
  const place = (x, y, z, yaw, pitch) => { const g = G.world.groundAt(x, z, y + 1.5); const yy = g ? g.y : y;
    pl.pos.set(x, yy, z); pl.vel.set(0, 0, 0); pl.group.position.copy(pl.pos); G.rig.pivot.set(x, yy + 1.82, z); G.rig.anchor.set(x, yy + 1.82, z); G.rig.yaw = yaw; G.rig.pitch = pitch; G.updateZone(0, true); };
  await log('programs', G.renderer.info.programs.length, 'canvas', G.renderer.domElement.width, G.renderer.domElement.height);
  for (const s of spots) {
    const [x, y, z, yaw, pitch] = SP[s];
    G.rig.update = rigU; place(x, y, z, yaw, pitch); await sleep(1.6); G.rig.update = () => {};
    for (let i = 0; i < 6; i++) await frame();
    await log('SPOT', s, 'zone', G.zone, 'cam', G.camera.position.toArray().map((v) => +v.toFixed(2)), 'player', pl.pos.toArray().map((v) => +v.toFixed(2)));
    for (const c of conds) {
      const [on, off] = CONDS[c]; on(); for (let i = 0; i < 4; i++) await frame();
      for (const m of modes) {
        let prev = null, acc = null, W = 0, H = 0, first = null; const x0 = pl.pos.x;
        const N = m === 'nudge' ? 2 : 12;
        for (let f = 0; f < N; f++) {
          if (m === 'slide') { pl.pos.x += 0.02; pl.group.position.x = pl.pos.x; }
          if (m === 'nudge' && f === 1) { G.rig.yaw += 0.0003; G.rig.update = rigU; await frame(); G.rig.update = () => {}; }
          const g = await grab(); W = g.w; H = g.h; if (!first) first = g.px;
          if (prev) { if (!acc) acc = new Uint8Array(W * H); for (let j = 0; j < g.L.length; j++) { const d = Math.abs(g.L[j] - prev[j]); if (d > acc[j]) acc[j] = d; } } prev = g.L; }
        if (m === 'slide') { pl.pos.x = x0; pl.group.position.x = x0; }
        if (m === 'nudge') { G.rig.yaw -= 0.0003; G.rig.update = rigU; await frame(); G.rig.update = () => {}; }
        await log('M', s, c, m, JSON.stringify(stats(acc, W, H)));
        if (c === conds[0] && m === modes[0]) await saveMap(`${s}_frame.jpg`, W, H, acc, 1, first);
        await saveMap(`${s}_${c}_${m}.png`, W, H, acc, 8);
      }
      off(); for (let i = 0; i < 3; i++) await frame();
    }
  }
  G.rig.update = rigU; pl.group.visible = true;
}
