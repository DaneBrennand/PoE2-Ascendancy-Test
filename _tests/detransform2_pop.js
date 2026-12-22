// detransform2: bone blade "pop" audit - every frame at 60 fps (__fixedDt) around the bone blade reveal (Ascension) and
// withdrawal (Revert, human steel re-forming), dual + greatsword (after a real swap), close cam. Per frame it also counts
// the blade's pixels at 320x180 in: the shaded material, its shadow-depth variant (customDepthMaterial) and the GTAO
// normal-pass variant (cutoutFor), plus whether the velocity pass would draw it (must stay out while masked).
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T;
  const A = G.ascend, P = G.player, R = G.rig, W = G.weapons, rr = G.renderer;
  const base = location.href.replace(/index\.html.*$/, '');
  const CH = await import(new URL('src/character.js', base).href), TM = await import(new URL('src/transform.js', base).href);
  const mods = { cutoutFor: CH.cutoutFor }, TL = TM.TL, RV = TM.RV;
  const mine = new Set();   // programs this test's own measuring renders create (excluded from the play-time compile check)
  await log('human', P.human, 'stance', P.stance, 'cutoutFor', typeof mods.cutoutFor);
  const progs0 = new Set(rr.info.programs.map((p) => p.cacheKey));
  const rt = new THREE.WebGLRenderTarget(320, 180); const buf = new Uint8Array(320 * 180 * 4);
  const nrm = new THREE.MeshNormalMaterial();
  const view = (yo, d, pt) => { R.yaw = P.yaw + yo; R.dist = d; R.pitch = pt; R.recenterT = 0; };
  const boneMeshes = () => { const out = []; for (const k of Object.keys(W.items)) W.items[k].traverse((o) => { if (o.isMesh) out.push(o); }); return out; };
  const humMeshes = () => { const out = []; for (const k of Object.keys(W.hitems)) for (const r of W.hitems[k]) r.traverse((o) => { if (o.isMesh) out.push(o); }); return out; };
  // pixels of `meshes` (only those actually visible in the frame) drawn with mode: 'shade' | 'depth' | 'normal' | 'full' (unmasked basic)
  const full = new THREE.MeshBasicMaterial({ color: 0xffffff });
  function count(meshes, mode) {
    const vis = meshes.filter((o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; });
    if (!vis.length) return 0;
    const sw = []; for (const o of vis) { o.layers.enable(7); if (mode !== 'shade') { sw.push([o, o.material]); o.material = mode === 'depth' ? (o.customDepthMaterial || full) : mode === 'normal' ? mods.cutoutFor(nrm, o.material) : full; } }
    const cam = G.camera, L = cam.layers.mask, sa = rr.shadowMap.autoUpdate, bg = G.scene.background, fog = G.scene.fog;
    cam.layers.set(7); rr.shadowMap.autoUpdate = false; G.scene.background = null; G.scene.fog = null;
    const cc = rr.getClearColor(new THREE.Color()), ca = rr.getClearAlpha();
    const before = new Set(rr.info.programs.map((p) => p.cacheKey)); for (const p of rr.info.programs) if (!progs0.has(p.cacheKey)) { /* created during play before this call */ }
    rr.setRenderTarget(rt); rr.setClearColor(0, 0); rr.clear(); rr.render(G.scene, cam); rr.readRenderTargetPixels(rt, 0, 0, 320, 180, buf);
    rr.setRenderTarget(null); rr.setClearColor(cc, ca);
    cam.layers.mask = L; rr.shadowMap.autoUpdate = sa; G.scene.background = bg; G.scene.fog = fog;
    for (const o of vis) o.layers.disable(7); for (const [o, m] of sw) o.material = m;
    for (const p of rr.info.programs) if (!before.has(p.cacheKey)) mine.add(p.cacheKey);
    let n = 0; for (let i = 0; i < buf.length; i += 4) if (buf[i] | buf[i + 1] | buf[i + 2] | buf[i + 3]) n++;
    return n;
  }
  const velSkip = (o) => { const ud = o.material.userData, F = A.TR.uTrFront.value; return !!(ud && ((ud.rev && (ud.rev.value < 50 || (ud.dissolve && ud.dissolve.value > 0.001))) || (ud.trLayer !== undefined && (F.x > -0.5 || F.y > -0.5 || F.z > -0.5 || F.w < 8.0 || A.TR.uTrRig.value > -0.5)))); };
  const revs = () => Object.keys(W.rev).filter((k) => W.items[k].visible).map((k) => k + ':' + (W.mat(k).userData.rev.value > 50 ? 'ok' : W.mat(k).userData.rev.value.toFixed(3)) + '/d' + W.mat(k).userData.dissolve.value.toFixed(2)).join(' ');
  async function dense(tag, yo, d, pt, cond, done, maxN = 120) {
    const L = []; let n = 0, f = 0;
    while (n < maxN && f < 900) { window.__timeScale = 1; view(yo, d, pt); await frame(); f++;   // one 1/60 s game step
      if (done()) break;
      if (!cond()) continue;
      window.__timeScale = 0;   // hold game time while this exact state is captured + measured (the page keeps rendering)
      const nm = `${tag}_${String(n).padStart(3, '0')}`; await cap(nm, 0.85);
      const bm = boneMeshes(), hm = humMeshes();
      const vb = bm.filter((o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; });
      L.push(`${nm} t=${(A.t).toFixed(3)} bone shade ${count(bm, 'shade')} depth ${count(bm, 'depth')} normal ${count(bm, 'normal')} full ${count(bm, 'full')} | human shade ${count(hm, 'shade')} depth ${count(hm, 'depth')} full ${count(hm, 'full')} | velSkip ${vb.map((o) => velSkip(o) ? 1 : 0).join('')} cast ${vb.map((o) => o.castShadow ? 1 : 0).join('')} | ${revs()} rig ${A.TR.uTrRig.value.toFixed(2)}`);
      n++; }
    window.__timeScale = 1; await log(tag, 'frames', n, '\n  ' + L.join('\n  '));
  }
  window.__fixedDt = 1 / 60;
  for (const [stance, tag] of [['dual', 'D'], ['gs', 'G']]) {
    if (P.stance !== stance) { P.trySwap(); for (let i = 0; i < 120; i++) { view(0.35, 2.2, 0); await frame(); } }
    for (let i = 0; i < 30; i++) { view(0.35, 2.2, 0); await frame(); }
    await log(tag, 'stance', P.stance, 'human', P.human, revs());
    const ok = A.start(); await log(tag, 'ascend start', ok);
    let burstSeen = false;
    await dense(tag + 'A', 0.35, 2.2, 0.0, () => { if (A.burst) burstSeen = true; return A.active && A.t > TL.BURST - 0.1; }, () => A.boneStarted && !W.revealing() && A.t > TL.blade[1] + 0.1, 110);
    for (let i = 0; i < 200 && !A.canRevert(); i++) { view(0.35, 2.2, 0); await frame(); }
    await cap(tag + 'A_after'); await log(tag, 'after ascend', P.human, revs());
    const ok2 = A.revert(); await log(tag, 'revert start', ok2);
    await dense(tag + 'R', 0.35, 2.2, 0.0, () => A.reverting && A.t > RV.blade[0] - 0.15, () => !A.reverting, 110);
    for (let i = 0; i < 20; i++) { view(0.35, 2.2, 0); await frame(); }
    await cap(tag + 'R_after'); await log(tag, 'after revert', P.human, revs());
  }
  window.__fixedDt = undefined;
  const nw = rr.info.programs.filter((p) => !progs0.has(p.cacheKey) && !mine.has(p.cacheKey)).map((p) => p.name + ':' + p.cacheKey.slice(0, 60));
  await log('new programs during play', nw.length, JSON.stringify(nw));
}
