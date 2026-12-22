// motion blur before / after: frame-exact stills (fixed 1/60 step) of the fast actions from the gameplay camera
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, perf, key } = T;
  const { player: P, mblur: M, renderer: R, rig, ascend: A, bz, camera } = G;
  await sleep(3);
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
  await settle(); await step(3); await shot('h_idle');
  await act('h_light', 'dual/light_a', [0.27, 0.34, 0.41]);
  await act('h_vel', 'dual/light_a', [0.34]); await step(1); await velShot('h_velattack');
  await act('h_dodge', 'dodge_f', [0.1, 0.2], { dir: P.facingVec(), faceDir: true });
  await settle(); key('KeyW'); await step(60); await shot('h_run'); await step(3); await velShot('h_velrun'); key('KeyW', false);
  const nw = R.info.programs.filter((p) => !keys0.has(p.cacheKey)).map((p) => p.name);
  await log('new programs during play', nw.length, JSON.stringify(nw));
}
