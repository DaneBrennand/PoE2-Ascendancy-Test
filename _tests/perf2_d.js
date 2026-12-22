// perf2_d: hitch hunt - logs GPU resource creation during play (texImage/texStorage/bufferData > 64 KB, compiles) with the
// caller stack, and every frame > 25 ms, through Ascension, X nova, World Splitter, revert, Berserk in/out
export default async function (T) {
  const { G, sleep, frame, log } = T; const Pl = G.player, bz = G.bz; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const gl = G.renderer.getContext(); let on = false, phase = 'load'; const ev = [];
  const stk = () => (new Error().stack || '').split('\n').slice(2, 9).map((s) => s.trim().replace(/^at /, '').replace(/https?:\/\/[^/]+\/(wt\/[^/]+\/)?/, '').replace(/\?v=\d+/, '')).filter((s) => !/three\.module|perf2_d/.test(s)).slice(0, 3).join(' < ');
  for (const fn of ['texImage2D', 'texStorage2D', 'texImage3D', 'texStorage3D', 'bufferData', 'compileShader', 'linkProgram', 'renderbufferStorageMultisample']) {
    const o = gl[fn].bind(gl); gl[fn] = (...a) => { if (on) { let sz = 0; if (fn === 'bufferData') sz = typeof a[1] === 'number' ? a[1] : (a[1] && a[1].byteLength) || 0; else if (fn.startsWith('tex')) sz = (a[3] | 0) * (a[4] | 0);
      if (fn !== 'bufferData' || sz > 65536) ev.push(`${phase} ${fn} ${sz} @ ${stk()}`); } return o(...a); }; }
  // slow-call finder: every prototype method of the game systems, logged when one call takes > 12 ms
  const seen = new Set(); const wrapAll = (o, nm) => { if (!o || typeof o !== 'object' || seen.has(o)) return; seen.add(o);
    let pr = Object.getPrototypeOf(o); const ks = new Set(); while (pr && pr !== Object.prototype) { for (const k of Object.getOwnPropertyNames(pr)) ks.add(k); pr = Object.getPrototypeOf(pr); }
    for (const k of ks) { if (k === 'constructor') continue; let f; try { f = o[k]; } catch (e) { continue; } if (typeof f !== 'function') continue;
      o[k] = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { const d = performance.now() - t; if (on && d > 12) ev.push(`${phase} SLOW ${nm}.${k} ${d.toFixed(1)} ms`); } }; } };
  for (const [nm, o] of Object.entries({ player: G.player, char: G.char, ascend: G.ascend, skirt: G.skirt, layering: G.skirt && G.skirt.layering, fx: G.fx, cx: G.fx.cx, gp: G.fx.gp, weapons: G.weapons, ws: G.char.weaponSys, spirit: G.spirit, rig: G.rig, contact: G.contact, bz: G.bz, hud: G.hud, blood: G.blood, world: G.world, audio: G.audio, sfx: G.sfx, combat: G.combat, mblur: G.mblur, xskill: G.xskill, splitFx: G.fx.cx && G.fx.cx.splitFx, hair: G.char.hair, bladeFire: G.bladeFire, bladeBuff: G.bladeBuff, deathDrop: G.deathDrop, ribbons: G.ascend && G.ascend.ribbons, gfBody: G.fx.gfBody })) wrapAll(o, nm);
  const raf = window.requestAnimationFrame.bind(window); let last = performance.now();
  window.requestAnimationFrame = (cb) => raf((ts) => { const t0 = performance.now(); cb(ts); if (on && cb.name === 'frame') { const n = performance.now(); if (n - last > 45) ev.push(`${phase} FRAME ${(n - last).toFixed(1)} ms (cb ${(n - t0).toFixed(1)})`); last = n; } });
  const run = async (p, s) => { phase = p; await sleep(s); };
  try { const M = await import('../src/fx.js'); const D = M.DISTORT_SCENE; const dl = () => D ? D.children.map((m, i) => i + ':' + (m.name || m.material.type) + ':v' + (+m.visible) + ':c' + m.geometry.drawRange.count).filter((x) => !/c0$/.test(x) && /v1/.test(x)).join(' ') + ' | ' + D.children.filter((m) => m.visible && m.geometry.drawRange.count > 0).map((m) => (m.parent && m.parent.type) + '/' + m.geometry.attributes.position.count + '/' + Object.keys(m.material.uniforms || {}).slice(0, 6).join(',')).join(' ; ') : 'n/a';
    await log('distort idle', G.composer.passes[7].enabled, dl()); window.__dl = dl; } catch (e) { await log('distort err', String(e)); }
  await sleep(2); on = true; last = performance.now();
  await run('human_idle', 2);
  G.ascend.start(); await run('ascension', 6);
  for (let i = 0; i < 40 && (G.ascend.active || Pl.action); i++) await sleep(0.1);
  await run('bone_idle', 1.5);
  phase = 'nova'; for (let i = 0; i < 60; i++) { if (Pl.buff()) break; await sleep(0.05); } await run('nova', 3);
  if (Pl.stance !== 'gs') { Pl.trySwap(); await run('swap', 1.8); }
  const od = Pl.input.down.bind(Pl.input); let hold = true; Pl.input.down = (b) => (b === 'heavy' ? hold : od(b));
  Pl.startAction('gs/splitter', { btn: 'heavy' }); await run('splitter_charge', 2.5); hold = false; await run('splitter', 4); Pl.input.down = od;
  for (let i = 0; i < 40 && Pl.action; i++) await sleep(0.1);
  G.ascend.revert(); await run('revert', 5);
  for (let i = 0; i < 40 && Pl.action; i++) await sleep(0.1);
  G.char.setHuman(false); Pl.human = false; await run('bone2', 1.5);
  bz.ready = true; bz.meter = 1; Pl.startAction(Pl.stance + '/berserk', { blendIn: 0.15 }); await run('berserk_in', 5);
  bz.timer = 0.01; await run('berserk_out', 4);
  await log('distort end', G.composer.passes[7].enabled, window.__dl && window.__dl());
  on = false;
  for (let i = 0; i < ev.length; i += 20) await log(ev.slice(i, i + 20).join('\n'));
  await log('events', ev.length, 'programs', G.renderer.info.programs.length);
}
