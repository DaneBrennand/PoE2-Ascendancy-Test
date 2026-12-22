// audio dropout soak: a long varied session (human: attacks, swaps, mashing; transform; bone; Berserk; warp; the Arbiter;
// death) - every play() call is counted, every attack swing is checked for its sound. Run with &audiolog.
export default async function (T) {
  const { G, sleep, log, key } = T;
  const A = G.audio, ctx = A.ctx, I = G.input, P = G.player;
  await log('audio', ctx.state, 'loaded', A.loaded, 'takes', A.count, 'failed files', JSON.stringify(A.failed), 'overlay', A.debug);
  if (ctx.state !== 'running') { await ctx.resume().catch(() => {}); await sleep(0.3); }
  // nothing on the speakers: the whole graph still runs, into a zero gain
  { const z = ctx.createGain(); z.gain.value = 0; A.limiter.disconnect(); A.limiter.connect(z); z.connect(ctx.destination); }
  A.log = []; const M = (s) => { A.log.push([+ctx.currentTime.toFixed(3), '#' + s]); };
  const tap = async (k, hold = 0.12) => { key(k); await sleep(hold); key(k, false); };
  const click = async (b, hold = 0.1) => { I.mouseBtn.add(b); I.mlatch.add(b); await sleep(hold); I.mouseBtn.delete(b); };
  // watch every attack: swings due (hit windows reached) against swing sounds played
  let cur = null, mark = 0, prev = 0, live = true; const misses = []; let due = 0, got = 0;
  const close = () => {
    if (!cur) return; const n = A.log.slice(mark).filter((e) => /^sw(k|h)?_/.test(e[1]) && e[1] !== 'sw_fire').length;
    due += cur.hits.size; got += Math.min(n, cur.hits.size); if (n < cur.hits.size) misses.push(cur.key + ' due ' + cur.hits.size + ' got ' + n + ' seg ' + cur.a.seg); cur = null;
  };
  const watch = () => {
    if (!live) return; const a = P.action;
    if (!cur || cur.a !== a) { close(); if (a && a.mv.hits && !/\/r_dash$/.test(a.key)) { cur = { a, key: a.key, hits: new Set() }; mark = prev; } }
    if (cur) a.mv.hits.forEach((h, i) => { if (a.t >= h[0] + (h[1] - h[0]) * 0.4 && !(a.mv.segments && a.mv.segments.findIndex((e) => h[0] < e) > a.seg) && !(a.mv.chop && !(a.charge && a.charge.released))) cur.hits.add(i); });
    prev = A.log.length; requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
  const t0 = performance.now();
  const status = async (tag) => { const s = A.snapshot(); await log(tag, '| t', ((performance.now() - t0) / 1000).toFixed(0), 's state', s.state, 'plays', s.plays, 'drops', JSON.stringify(s.drops), 'stolen', s.stolen, 'duck', s.gains.duck.toFixed(2), 'master', s.gains.master.toFixed(2), 'voices', JSON.stringify(s.voices), 'swings due/played', due + '/' + got, misses.length ? JSON.stringify(misses.slice(-6)) : ''); };
  const move = async () => { key('KeyW'); await sleep(1.2); key('ShiftLeft'); await sleep(1.2); key('ShiftLeft', false); key('KeyW', false); await sleep(0.5); key('KeyW'); await tap('Space'); key('KeyW', false); await sleep(0.8); await tap('Space'); await sleep(0.9); await tap('KeyX'); await sleep(1.5); };
  const combos = async (n) => { for (let r = 0; r < n; r++) { for (let i = 0; i < 4; i++) { await click(0); await sleep(0.5); } await sleep(0.8); await click(2); await sleep(1.8); } };
  const mash = async (n) => { for (let i = 0; i < n; i++) { await click(i % 5 === 4 ? 2 : 0, 0.05); await sleep(0.13); if (i % 9 === 8) await tap('Space', 0.05); } await sleep(1.5); };
  G.char.setHuman(true); G.player.human = true; await sleep(0.8);
  await move(); await combos(2); await mash(30); await status('human twin');
  await tap('KeyF'); await sleep(1.8); await combos(2); await mash(20); await tap('KeyF'); await sleep(1.8); await status('human swap + gs');
  // the context is taken away under the game (device change, interruption): it must come back by itself
  await ctx.suspend(); await sleep(0.6); await log('after suspend() the context is', ctx.state);
  M('transform'); G.ascend.start(); await sleep(9.0); await status('transform');
  G.char.setHuman(false); await move(); await combos(2); await mash(30); await status('bone twin');
  await tap('KeyF'); await sleep(1.5); await combos(1);
  key('KeyE'); I.mouseBtn.add(2); I.mlatch.add(2); await sleep(3.6); I.mouseBtn.delete(2); key('KeyE', false); await sleep(4.0); await status('bone gs + splitter');
  await tap('KeyF'); await sleep(1.5); key('KeyE'); await click(2); await sleep(0.3); key('KeyE', false); await sleep(2.5); await tap('KeyR'); await sleep(2.0); await combos(1);
  G.bz.meter = 1; G.bz.ready = true; await tap('KeyV'); await sleep(3.5); G.bz.timer = 999; await combos(2); await mash(30); await status('berserk ' + !!G.bz.active);
  await tap('KeyB'); await sleep(3.0);
  const B = G.sfx.boss;
  if (B) {
    if (!B.engaged) B.intro(); await sleep(7.0);
    for (const [k, t] of [['thrust', 3], ['heaven', 6], ['grand', 14], ['ire', 8]]) { B.force(k); const end = performance.now() + t * 1000; while (performance.now() < end) { G.combat.hp = G.combat.maxHp; await click(0, 0.05); await sleep(0.4); } await status('boss ' + k); }
  } else await log('no boss');
  G.combat.playerHit(99999, P.pos.clone().setZ(P.pos.z - 1)); await sleep(5.0);
  live = false; close(); await status('end');
  await log('missed swings', misses.length, JSON.stringify(misses.slice(0, 30)));
  const counts = {}; for (const [, n] of A.log) if (n[0] !== '#') counts[n] = (counts[n] || 0) + 1;
  await log('sound counts', JSON.stringify(counts));
  await log('last 20', JSON.stringify(A.snapshot().recent.map((r) => r.name + (r.status === 'ok' ? '' : ':' + r.status))));
}
