// perf2 profiler (copy of perf_lib + newer systems: X nova, World Splitter flame/arms, Ascension streams, afterimages, corruption, audio, emit counts)
// perf profiler: GPU time per composer pass / shadow / sims (EXT_disjoint_timer_query_webgl2, non-nested segments),
// CPU time per system (performance.now), draw calls / triangles / programs / textures / scene renders per frame, GC.
export function installProf(T) {
  const { G } = T; const r = G.renderer, gl = r.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const P = { on: false, F: 0, gpuFrames: new Map(), cpu: [], cpuSys: {}, frames: [], pending: [], pool: [], stack: [], cur: null };
  window.__prof = P;
  // ---- GPU segments (only one TIME_ELAPSED query may be active: a nested label ends its parent's query and restarts it)
  const qBegin = (label) => { if (!ext || !P.on) return; const q = P.pool.pop() || gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); P.cur = { q, label, F: P.F }; };
  const qEnd = () => { if (!P.cur) return; gl.endQuery(ext.TIME_ELAPSED_EXT); P.pending.push(P.cur); P.cur = null; };
  const push = (label) => { qEnd(); P.stack.push(label); qBegin(label); };
  const pop = () => { qEnd(); P.stack.pop(); if (P.stack.length) qBegin(P.stack[P.stack.length - 1]); };
  const poll = () => { if (!ext) return; const dis = gl.getParameter(ext.GPU_DISJOINT_EXT); const keep = [];
    for (const e of P.pending) { if (!gl.getQueryParameter(e.q, gl.QUERY_RESULT_AVAILABLE)) { keep.push(e); continue; }
      const ns = gl.getQueryParameter(e.q, gl.QUERY_RESULT); P.pool.push(e.q); if (dis) continue;
      let f = P.gpuFrames.get(e.F); if (!f) P.gpuFrames.set(e.F, f = {}); f[e.label] = (f[e.label] || 0) + ns / 1e6; }
    P.pending = keep; };
  const wrapGPU = (obj, fn, label) => { if (!obj || !obj[fn]) return; const o = obj[fn]; obj[fn] = function (...a) { push(label); try { return o.apply(this, a); } finally { pop(); } }; };
  // ---- CPU per system
  const heap = () => (performance.memory ? performance.memory.usedJSHeapSize : 0); P.allocSys = {};
  const wrapCPU = (obj, fn, label, gpuToo) => { if (!obj || !obj[fn]) return; const o = obj[fn];
    obj[fn] = function (...a) { const t = performance.now(), h = heap(); if (gpuToo) push(label); try { return o.apply(this, a); } finally { if (gpuToo) pop(); if (P.on) { P.cpuSys[label] = (P.cpuSys[label] || 0) + performance.now() - t; const d = heap() - h; if (d > 0) P.allocSys[label] = (P.allocSys[label] || 0) + d; } } }; };
  // composer passes
  const names = []; G.composer.passes.forEach((p, i) => { let n = p.constructor.name || 'anon';
    if (p === G.sscsPass) n = 'SSCS'; else if (p === G.sssPass) n = 'SSS'; else if (p === G.mblur) n = 'MotionBlur'; else if (p === G.gradePass) n = 'Grade';
    else if (p.fire === G.fire) n = 'VolFire'; else if (p.fire === G.blast) n = 'VolBlast';
    n = String(i).padStart(2, '0') + '_' + n; names.push(n); wrapCPU(p, 'render', n, true); });
  const ga = G.composer.passes.find((p) => p.constructor.name === 'GTAOPass');
  if (ga) { wrapCPU(ga, 'renderOverride', 'gtao.gbuf', true); const rp = ga.renderPass; ga.renderPass = function (r2, m, ...a) { const l = m === ga.gtaoMaterial ? 'gtao.ao' : m === ga.pdMaterial ? 'gtao.pd' : 'gtao.blend'; push(l); try { return rp.call(this, r2, m, ...a); } finally { pop(); } }; }
  if (G.skirt && G.skirt.layering) wrapCPU(G.skirt.layering, 'update', 'skirt.layering');
  P.passNames = names;
  // shadows: count real re-renders
  const SM = r.shadowMap, smr = SM.render; P.shadowRenders = 0;
  SM.render = function (...a) { const real = SM.enabled && (SM.autoUpdate || SM.needsUpdate); if (real && P.on) P.shadowRendersF = (P.shadowRendersF || 0) + 1; push('shadow'); try { return smr.apply(this, a); } finally { pop(); } };
  const rr = r.render; r.render = function (sc, cam) { if (P.on && sc === G.scene) P.sceneRendersF = (P.sceneRendersF || 0) + 1; return rr.call(this, sc, cam); };
  wrapCPU(G.blood, 'renderReflection', 'blood.refl', true);
  wrapCPU(G.blood, 'update', 'blood.update', true);
  wrapCPU(G.fx.gp, 'update', 'gp.update', true);
  wrapCPU(G.fire, 'update', 'fire.update', true);
  wrapCPU(G.blast, 'update', 'blast.update', true);
  for (const [o, f, l] of [[G.player, 'update', 'player'], [G.combat, 'update', 'combat'], [G.arena, 'update', 'arena'], [G.skirt, 'update', 'skirt'], [G.char.hair, 'update', 'hair'],
    [G.weapons, 'update', 'weapons'], [G.deathDrop, 'update', 'deathDrop'], [G.world, 'update', 'world'], [G.fx, 'update', 'fx'], [G.spirit, 'update', 'spirit'], [G.bz, 'update', 'bz'],
    [G.bladeFire, 'update', 'bladeFire'], [G.rig, 'update', 'rig'], [G.sfx, 'update', 'sfx'], [G.bladeBuff, 'update', 'bladeBuff'], [G.mblur, 'prepare', 'mblur.prepare'],
    [G.contact, 'update', 'contact'], [G.ascend, 'update', 'ascend'], [G.hud, 'update', 'hud'], [G.boss, 'update', 'boss']]) wrapCPU(o, f, l);
  if (G.fx.cx && G.fx.cx.scorchField) wrapCPU(G.fx.cx.scorchField, 'update', 'scorch');
  // (perf2) newer systems
  if (G.fx.cx) { wrapCPU(G.fx.cx, 'update', 'corruption'); if (G.fx.cx.splitFx) { wrapCPU(G.fx.cx.splitFx, 'update', 'splitFx'); if (G.fx.cx.splitFx.arms) wrapCPU(G.fx.cx.splitFx.arms, 'update', 'splitFx.arms'); } }
  wrapCPU(G.xskill, 'update', 'xskill'); wrapCPU(G.ascend, 'updateStreams', 'ascend.streams'); wrapCPU(G.ascend, 'updateRevert', 'ascend.revert');
  if (G.ghosts) wrapCPU(G.ghosts, 'update', 'afterimages'); if (G.audio) wrapCPU(G.audio, 'update', 'audio'); if (G.audio && G.audio.music) wrapCPU(G.audio.music, 'update', 'music');
  if (G.scorch) wrapCPU(G.scorch, 'update', 'scorch');
  if (G.fx.gp) { const gp = G.fx.gp, oe = gp.emit; P.emitsF = 0; gp.emit = function (...a) { if (P.on) P.emitsF++; return oe.apply(this, a); }; wrapCPU(gp, '_feed', 'gp.feed'); }
    // composer: CPU submit time + frame close
  r.info.autoReset = false;
  const cr = G.composer.render; let mem0 = performance.memory ? performance.memory.usedJSHeapSize : 0;
  G.composer.render = function (...a) { const t = performance.now(); push('composer_other'); try { return cr.apply(this, a); } finally { pop();
    if (P.on) { P.cpuSys.composerSubmit = (P.cpuSys.composerSubmit || 0) + performance.now() - t;
      const i = r.info; const m = performance.memory ? performance.memory.usedJSHeapSize : 0;
      P.frames.push({ F: P.F, calls: i.render.calls, tris: i.render.triangles, progs: i.programs.length, tex: i.memory.textures, geo: i.memory.geometries, sh: P.shadowRendersF || 0, sr: P.sceneRendersF || 0, em: P.emitsF || 0, dm: m - mem0, cpu: P.cpuSys, al: P.allocSys }); mem0 = m; }
    P.cpuSys = {}; P.allocSys = {}; P.shadowRendersF = 0; P.sceneRendersF = 0; P.emitsF = 0; r.info.reset(); P.F++; poll(); } };
  // whole-frame CPU: time of the game's rAF callback
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((ts) => { if (cb.name !== 'frame') return cb(ts); const t = performance.now(), h = heap(); try { cb(ts); } finally { if (P.on) { P.cpu.push(performance.now() - t); const d = heap() - h; if (d > 0) P.allocFrame = (P.allocFrame || 0) + d; } } });
  P.ext = !!ext;
  // measure a window: returns stats
  P.measure = async (secs, during) => {
    P.on = true; const F0 = P.F; P.frames = []; P.cpu = []; const ts = []; let last = performance.now(); const end = last + secs * 1000; const sysSum = {};
    while (performance.now() < end) { if (during) during(); await T.frame(); const n = performance.now(); ts.push(n - last); last = n; }
    P.on = false; qEnd(); P.stack.length = 0; const allocFrame = (P.allocFrame || 0) / secs / 1048576; P.allocFrame = 0;
    for (let k = 0; k < 30 && P.pending.length; k++) { await T.frame(); poll(); }
    const s = [...ts].sort((a, b) => a - b), q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
    const gpu = {}; const gtot = []; for (const [F, f] of P.gpuFrames) { if (F < F0) continue; let t = 0; for (const k in f) { gpu[k] = (gpu[k] || 0) + f[k]; t += f[k]; } gtot.push(t); } P.gpuFrames.clear();
    const nG = gtot.length || 1; for (const k in gpu) gpu[k] = +(gpu[k] / nG).toFixed(3);
    const nf = P.frames.length || 1; for (const f of P.frames) for (const k in f.cpu) sysSum[k] = (sysSum[k] || 0) + f.cpu[k]; for (const k in sysSum) sysSum[k] = +(sysSum[k] / nf).toFixed(3);
    const alSum = {}; for (const f of P.frames) for (const k in f.al) alSum[k] = (alSum[k] || 0) + f.al[k]; for (const k in alSum) alSum[k] = +(alSum[k] / secs / 1048576).toFixed(2);
    const av = (k) => +(P.frames.reduce((a, f) => a + f[k], 0) / nf).toFixed(1); const gs = gtot.sort((a, b) => a - b); const cs = [...P.cpu].sort((a, b) => a - b);
    const alloc = P.frames.reduce((a, f) => a + Math.max(0, f.dm), 0) / (secs) / 1048576, gcs = P.frames.filter((f) => f.dm < -2e5).length;
    let wi = 0; for (let i = 1; i < ts.length; i++) if (ts[i] > ts[wi]) wi = i; const wf = P.frames[Math.min(P.frames.length - 1, Math.max(0, wi - 1))];
    const worst = wf ? Object.entries(wf.cpu).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => k + '=' + v.toFixed(1)).join(' ') + ` (frame #${wi}/${ts.length}, ${ts[wi].toFixed(1)} ms, calls ${wf.calls}, heapDelta ${(wf.dm / 1048576).toFixed(1)} MB, progs ${wf.progs}, tex ${wf.tex}, geo ${wf.geo})` : '';
    return { worst, frames: ts.length, avg: +(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(2), p95: +q(s, 0.95).toFixed(2), max: +s[s.length - 1].toFixed(2),
      gpuAvg: +(gtot.reduce((a, b) => a + b, 0) / nG).toFixed(2), gpuP95: +q(gs, 0.95).toFixed(2), cpuAvg: +(cs.reduce((a, b) => a + b, 0) / (cs.length || 1)).toFixed(2), cpuP95: +(q(cs, 0.95) || 0).toFixed(2),
      calls: av('calls'), tris: av('tris'), progs: P.frames.length ? P.frames[P.frames.length - 1].progs : 0, tex: P.frames.length ? P.frames[P.frames.length - 1].tex : 0, shadowRenders: av('sh'), sceneRenders: av('sr'), emits: av('em'),
      allocMBs: +alloc.toFixed(2), gcs, gpu, cpuSys: sysSum, alSys: Object.assign(alSum, { WHOLE_FRAME: +allocFrame.toFixed(2) }) };
  };
  return P;
}
// input helpers
export function helpers(T) {
  const { G, THREE, sleep, frame } = T; const I = G.input, Pl = G.player;
  const click = (b) => { I.mouseBtn.add(b); I.mlatch.add(b); setTimeout(() => I.mouseBtn.delete(b), 60); };
  let ti = 0; const attackSpam = (heavyEvery = 4, skill = false) => () => { if ((ti++ % 9) !== 0) return; const n = (ti / 9) | 0; if (skill && n % 6 === 5) { T.key('KeyE'); click(0); setTimeout(() => T.key('KeyE', false), 120); } else click(n % heavyEvery === heavyEvery - 1 ? 2 : 0); };
  const run = (on) => { T.key('KeyW', on); T.key('ShiftLeft', on); };
  let orb = 0; const orbit = () => { I.mouseDX += (orb++ % 240 < 120 ? 3 : -3); };
  const faceTo = (p) => { Pl.yaw = Math.atan2(p.x - Pl.pos.x, p.z - Pl.pos.z); };
  return { click, attackSpam, run, orbit, faceTo };
}
export async function report(T, P, tag, stats) {
  const { log } = T; const g = Object.entries(stats.gpu).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + '=' + v.toFixed(2)).join(' ');
  const c = Object.entries(stats.cpuSys).sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, v]) => k + '=' + v.toFixed(2)).join(' ');
  await log(`SCN ${tag} | frame avg ${stats.avg} p95 ${stats.p95} max ${stats.max} (n${stats.frames}) | GPU avg ${stats.gpuAvg} p95 ${stats.gpuP95} | CPU avg ${stats.cpuAvg} p95 ${stats.cpuP95} | calls ${stats.calls} tris ${stats.tris} progs ${stats.progs} tex ${stats.tex} shadowR ${stats.shadowRenders} sceneR ${stats.sceneRenders} emits/f ${stats.emits} alloc ${stats.allocMBs}MB/s gc ${stats.gcs}`);
  const al = Object.entries(stats.alSys || {}).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => k + '=' + v).join(' ');
  await log('JSON ' + JSON.stringify({ tag, avg: stats.avg, p95: stats.p95, max: stats.max, gpuAvg: stats.gpuAvg, gpuP95: stats.gpuP95, cpuAvg: stats.cpuAvg, cpuP95: stats.cpuP95, calls: stats.calls, tris: stats.tris, progs: stats.progs, emits: stats.emits, alloc: stats.allocMBs, gcs: stats.gcs, gpu: stats.gpu, cpu: stats.cpuSys }));
  await log(`  WORST ${tag}: ${stats.worst}`); await log(`  GPU ${tag}: ${g}`); await log(`  CPU ${tag}: ${c}`); await log(`  ALLOC MB/s ${tag}: ${al}`);
}
