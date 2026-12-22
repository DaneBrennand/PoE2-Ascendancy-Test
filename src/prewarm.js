// Parallel precompile of EVERY program a frame uses. renderer.compile() only sees scene materials; the shadow-depth
// variants (per caster: skinning / alpha-test map / side), the post passes' full-screen materials, override materials
// (normal / occluder passes) and side-split transparent draws are first created INSIDE the first render, where each
// one is compiled and linked serially (three uses it right after creating it, which waits for the driver) - 77 of
// ~150 programs, 6-24 s on the D3D11 backend. Here one "discovery" frame runs with draws disabled: every draw the
// frame would make is recorded (material, object, render target, the outer render call's scene + camera, the side the
// material had at that moment) instead of drawn. Each record is then handed to renderer.compile() under the same
// state, so three builds the identical program (same cache key - it is the one the real frame will look up) without
// using it, and KHR_parallel_shader_compile links all of them at once on the driver's worker threads.
//   discoverFrame(renderer, frameFn, scenes, frames = 3) -> records   (frameFn renders one full frame)
//   compileRecords(renderer, records) -> number of records compiled
//   programsReady(renderer, timeoutMs) -> resolves when every program reports COMPLETION_STATUS (or the timeout)
const ST = ['side', 'map', 'alphaMap', 'alphaTest', 'displacementMap', 'wireframe'];
export function discoverFrame(R, frameFn, scenes = [], frames = 3) {
  // what three's first draw of a skinned mesh would create (onBeforeRender hooks still run and may read it)
  for (const sc of scenes) sc.traverse((o) => { if (o.isSkinnedMesh && o.skeleton && !o.skeleton.boneTexture) o.skeleton.computeBoneTexture(); });
  const recs = new Map(); const outer = [];
  const rbd = R.renderBufferDirect, render = R.render;
  R.render = function (scene, camera) { outer.push([scene, camera]); try { return render.call(this, scene, camera); } finally { outer.pop(); } };
  R.renderBufferDirect = function (camera, scene, geometry, material, object) {
    // the innermost render call: its scene's lights / fog / environment build the program
    const [s, c] = outer[outer.length - 1] || [scene, camera]; const rt = R.getRenderTarget();
    // the state three reads to build the program, as it is at THIS draw: the shadow pass re-uses one depth material
    // and sets its side / map / alpha test per caster, passes may drop the scene's fog for a draw, and shadow draws
    // pass no scene at all (no fog / environment)
    const st = {}; for (const p of ST) if (p in material) st[p] = material[p];
    const fog = scene ? scene.fog : null, env = scene ? scene.environment : null;
    const k = [material.uuid, object.uuid, rt ? 'r' : 's', s.uuid, st.side, !!st.map, !!st.alphaMap, st.alphaTest > 0, !!st.displacementMap, st.wireframe, fog ? fog.uuid || 1 : 0, env ? env.uuid : 0].join();
    if (!recs.has(k)) recs.set(k, { material, object, rt, scene: s, camera: c, st, fog, env });
  };
  // several frames, like the warm-up (motion blur, for one, treats its first frame differently)
  try { for (let i = 0; i < frames; i++) frameFn(); } catch (e) { console.error('prewarm discovery', e); } finally { R.renderBufferDirect = rbd; R.render = render; }   // a failure only costs the parallel compile (the warm-up frames still compile serially)
  return [...recs.values()];
}
export function compileRecords(R, recs, dbg = null) {
  const rt0 = R.getRenderTarget(); let n = 0;
  for (const r of recs) {
    const o = r.object, m0 = o.material, kids = o.children, m = r.material, sc = r.scene;
    const st0 = {}; for (const k in r.st) st0[k] = m[k]; const fog0 = sc.fog, env0 = sc.environment;
    o.children = []; o.material = m; Object.assign(m, r.st); sc.fog = r.fog; sc.environment = r.env;   // just this draw, as it was made (lights still come from the scene)
    const n0 = R.info.programs.length;
    try { R.setRenderTarget(r.rt); R.compile(o, r.camera, sc); n++; }
    catch (e) { console.warn('precompile', e); }
    finally { o.children = kids; o.material = m0; Object.assign(m, st0); sc.fog = fog0; sc.environment = env0; }
    if (dbg) for (const q of R.info.programs.slice(n0)) dbg.push([m.type, o.name, r.st.side, !r.fog, q.cacheKey].join('|'));
  }
  R.setRenderTarget(rt0); return n;
}
export function programsReady(R, timeoutMs = 15000) {
  const t0 = performance.now(); if (!R.extensions.has('KHR_parallel_shader_compile')) return Promise.resolve(0);   // (no status query: first use waits)
  const T = window.__progTimes = window.__progTimes || new Map();   // (perf3 profiling) when each program finished linking
  // (perf3) also resolve once no program has finished for STALL ms: measured on D3D11, the few programs still pending by
  // then (the big environment shaders) do not progress while we wait - their D3D compile happens at their first draw, so
  // the old fixed 20 s timeout was ~7-17 s of pure waiting on a first launch. The warm-up frames that follow still draw
  // everything (so nothing compiles during play); this only stops idling before them. ?progstall=ms (0 = off)
  const STALL = (() => { const v = new URLSearchParams(location.search).get('progstall'); return v === null ? 1000 : +v; })();
  let nDone = -1, tChange = 0;
  return new Promise((res) => { const poll = () => { const now = performance.now() - t0; for (const p of R.info.programs) if (!T.has(p) && p.isReady()) T.set(p, now);
    const pending = R.info.programs.filter((p) => !p.isReady()).length;
    if (pending !== nDone) { nDone = pending; tChange = now; }
    if (pending === 0 || performance.now() - t0 > timeoutMs || (STALL > 0 && now - tChange > STALL)) { window.__progStuck = R.info.programs.filter((p) => !p.isReady()).map((p) => [p.name, p.cacheKey.slice(0, 200)]); res(pending); } else setTimeout(poll, 8); }; poll(); });
}
