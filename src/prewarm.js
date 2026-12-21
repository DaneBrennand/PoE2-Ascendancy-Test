// Parallel precompile of EVERY program a frame uses. renderer.compile() only sees scene materials; the shadow-depth
// variants (per caster: skinning / alpha-test map / side), the post passes' full-screen materials, override materials
// (normal / occluder passes) and side-split transparent draws are first created INSIDE the first render, where each
// one is compiled and linked serially (three uses it right after creating it, which waits for the driver) - 77 of
// ~150 programs, 6-24 s on the D3D11 backend. Here one "discovery" frame runs with draws disabled: every draw the
// frame would make is recorded (material, object, render target, the outer render call's scene + camera, the side the
// material had at that moment) instead of drawn. Each record is then handed to renderer.compile() under the same
// state, so three builds the identical program (same cache key - it is the one the real frame will look up) without
// using it, and KHR_parallel_shader_compile links all of them at once on the driver's worker threads.
//   discoverFrame(renderer, frameFn) -> records       (frameFn renders one full frame)
//   compileRecords(renderer, records) -> number of records compiled
//   programsReady(renderer, timeoutMs) -> resolves when every program reports COMPLETION_STATUS (or the timeout)
export function discoverFrame(R, frameFn) {
  const recs = new Map(); const outer = [];
  const rbd = R.renderBufferDirect, render = R.render;
  R.render = function (scene, camera) { outer.push([scene, camera]); try { return render.call(this, scene, camera); } finally { outer.pop(); } };
  R.renderBufferDirect = function (camera, scene, geometry, material, object) {
    const [s, c] = outer[0] || [scene, camera]; const rt = R.getRenderTarget();
    const k = material.uuid + object.uuid + (rt ? 'r' : 's') + s.uuid + material.side;
    if (!recs.has(k)) recs.set(k, { material, object, rt, scene: s, camera: c, side: material.side });
  };
  try { frameFn(); } finally { R.renderBufferDirect = rbd; R.render = render; }
  return [...recs.values()];
}
export function compileRecords(R, recs) {
  const rt0 = R.getRenderTarget(); let n = 0;
  for (const r of recs) {
    const o = r.object, m0 = o.material, kids = o.children, side0 = r.material.side;
    o.children = []; o.material = r.material; r.material.side = r.side;   // just this draw (no child meshes / lights)
    try { R.setRenderTarget(r.rt); R.compile(o, r.camera, r.scene); n++; }
    catch (e) { console.warn('precompile', e); }
    finally { o.children = kids; o.material = m0; r.material.side = side0; }
  }
  R.setRenderTarget(rt0); return n;
}
export function programsReady(R, timeoutMs = 15000) {
  const t0 = performance.now(); if (!R.extensions.has('KHR_parallel_shader_compile')) return Promise.resolve(0);   // (no status query: first use waits)
  return new Promise((res) => { const poll = () => { const pending = R.info.programs.filter((p) => !p.isReady()).length;
    if (pending === 0 || performance.now() - t0 > timeoutMs) res(pending); else setTimeout(poll, 8); }; poll(); });
}
