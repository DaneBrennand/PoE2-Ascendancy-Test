// motion blur before / after: frame-exact stills (fixed 1/60 step) of the fast actions from the gameplay camera
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, perf, key } = T;
  const { player: P, mblur: M, renderer: R, rig, ascend: A, bz, camera } = G;
  await sleep(1); A.start(); while (A.active) await frame(); await sleep(3);
  const keys0 = new Set(R.info.programs.map((p) => p.cacheKey));
  const next = () => new Promise((r) => { window.__afterRender = () => { window.__afterRender = null; window.__fixedDt = 0; r(); }; });
  const step = async (n = 1) => { for (let i = 0; i < n; i++) { window.__fixedDt = 1 / 60; await next(); } };
  const stats = () => { const rt = M.velC, w = rt.width, h = rt.height, a = new Uint16Array(w * h * 4); R.readRenderTargetPixels(rt, 0, 0, w, h, a);
    let max = 0, n = 0; for (let i = 0; i < a.length; i += 4) { const l = Math.hypot(THREE.DataUtils.fromHalfFloat(a[i]), THREE.DataUtils.fromHalfFloat(a[i + 1])); if (l > max) max = l; if (l > 6) n++; }
    return 'maxPx ' + max.toFixed(0) + ' >6px ' + (100 * n / (w * h)).toFixed(2) + '% of ' + w + 'x' + h; };
  const shot = async (name) => { window.__fixedDt = 1 / 60; const p = cap(name); const f = window.__afterRender; let s; window.__afterRender = () => { window.__fixedDt = 0; s = stats(); f(); }; await p; await log(name, s, 'act', P.action && P.action.key, P.action && P.action.t.toFixed(2)); };
  // velocity buffer view (false colour: R/G = direction, brightness = length) drawn over the frame that was just rendered
  const vm = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: 'uniform sampler2D t; varying vec2 v; void main(){ vec2 p = texture2D(t, v).xy; float l = length(p); gl_FragColor = vec4(vec3(0.5 + 0.5*p/max(l,1e-4), 0.3) * clamp(l/40.0, 0.0, 1.0), 1.0); }' });
  const { FullScreenQuad } = await import('three/addons/postprocessing/Pass.js'); const vq = new FullScreenQuad(vm);
  const velShot = async (name) => { window.__fixedDt = 1 / 60; const p = cap(name); const f = window.__afterRender; window.__afterRender = () => { window.__fixedDt = 0; vm.uniforms.t.value = M.velC.texture; R.setRenderTarget(null); vq.render(R); f(); }; await p; };
  const home = P.pos.clone(), yaw0 = P.yaw;
  const settle = async () => { window.__fixedDt = undefined; key('KeyW', false); P.pos.copy(home); P.vel.set(0, 0, 0); P.yaw = yaw0; P.action = null; rig.yaw = yaw0 + 0.9; rig.pitch = 0.22; rig.recenterT = 0; await sleep(1.2); window.__fixedDt = 0; await frame(); };
  const act = async (tag, name, at, opts = {}) => { await settle(); window.__fixedDt = 0;
    if (name === 'jump') P.jump(); else P.startAction(name, { blendIn: 0.08, ...opts });
    let f = 0; for (const t of at) { const k = Math.round(t * 60); await step(k - f - 1); await shot(tag + '_' + String(k).padStart(3, '0')); f = k; } };
  await settle(); await step(3); await shot('idle');
  await act('light', 'dual/light_a', [0.2, 0.27, 0.34, 0.41, 0.5]);
  await act('dodge', 'dodge_f', [0.1, 0.2, 0.3], { dir: P.facingVec(), faceDir: true });
  await act('jump', 'jump', [0.15, 0.3, 0.45, 0.6]);
  await settle(); key('KeyW'); await step(60); await shot('run'); key('KeyW', false);
  // slow motion must stay crisp
  await settle(); P.startAction('dual/light_a', { blendIn: 0.08 }); await step(19); window.__timeScale = 0.15; await step(2); await shot('slowmo'); window.__timeScale = 1;
  await act('light_v', 'dual/light_a', [0.27]); await step(1); await velShot('vel_light');
  await settle(); key('KeyW'); await step(60); await velShot('vel_run'); key('KeyW', false);
  // camera turn: 1 and 4 degrees per 60 Hz frame
  for (const deg of [1, 4]) { await settle(); const d = deg / 0.0022 * Math.PI / 180; for (let i = 0; i < 6; i++) { G.input.mouseDX += d; await step(1); } G.input.mouseDX += d; await shot('turn' + deg + 'deg'); }
  // Berserk
  await settle(); window.__fixedDt = undefined; bz.toggle(P); await sleep(6);
  await act('bzlight', 'dual/light_a', [0.2, 0.27, 0.34, 0.41]);
  await act('bzdash', 'dual/bz_dash_f', [0.1, 0.18, 0.28, 0.4], { dir: P.facingVec(), faceDir: true });
  await act('bzflip', 'jump', [0.15, 0.3, 0.45, 0.6, 0.75]);
  await settle(); key('KeyW'); await step(60); await shot('bzrun'); key('KeyW', false);
  // cost: the reconstruction filter with a long streak on EVERY pixel (worst case), 200 repeats ended by a readback
  window.__fixedDt = undefined; await settle(); window.__fixedDt = undefined;
  const d = new Uint16Array([THREE.DataUtils.toHalfFloat(60), THREE.DataUtils.toHalfFloat(20), 0, THREE.DataUtils.toHalfFloat(1)]);
  const nb = new THREE.DataTexture(d, 1, 1, THREE.RGBAFormat, THREE.HalfFloatType); nb.needsUpdate = true;
  await frame(); const C = G.composer, u = M.blurQuad.material.uniforms; u.tColor.value = C.readBuffer.texture; u.tVel.value = M.velC.texture; u.tNb.value = nb;
  const px = new Uint16Array(4); const sync = () => R.readRenderTargetPixels(C.writeBuffer, 0, 0, 1, 1, px);
  sync(); let t0 = performance.now(); for (let i = 0; i < 200; i++) { R.setRenderTarget(C.writeBuffer); M.blurQuad.render(R); } sync();
  await log('worst-case blur filter ms', ((performance.now() - t0) / 200).toFixed(3)); R.setRenderTarget(null);
  await log('perf running', await (async () => { key('KeyW'); const r = await perf(2.5); key('KeyW', false); return r; })());
  M.enabled = false; await log('perf running, blur off', await (async () => { key('KeyW'); const r = await perf(2.5); key('KeyW', false); return r; })()); M.enabled = true;
  const nw = R.info.programs.filter((p) => !keys0.has(p.cacheKey)).map((p) => p.name);
  await log('new programs during play', nw.length, JSON.stringify(nw));
}
