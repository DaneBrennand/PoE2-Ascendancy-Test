// loadtime: boot stage timings, program census (why N programs), resource timing, then play (walk, attack, Berserk,
// warp, boss fight) checking that no program is created after the load.
export default async function (T) {
  const { G, sleep, frame, perf, log, key, cap } = T; const R = G.renderer;
  await cap('00_spawn');
  await log('loadT', JSON.stringify(window.__loadT || {}));
  if (window.__loadInfo) { await log('stages', JSON.stringify(window.__loadInfo.stages)); await log('late programs', JSON.stringify(window.__loadInfo.late)); }
  const res = performance.getEntriesByType('resource'); let last = 0, bytes = 0; const big = [];
  for (const r of res) { last = Math.max(last, r.responseEnd); bytes += r.transferSize || 0; if (r.duration > 300) big.push(r.name.split('/').slice(-2).join('/') + '@' + Math.round(r.startTime) + '+' + Math.round(r.duration)); }
  await log('resources', res.length, 'lastEnd', Math.round(last), 'xfer', bytes, 'slow', JSON.stringify(big.slice(0, 30)));
  const navs = performance.getEntriesByType('navigation')[0]; await log('nav', navs && Math.round(navs.domContentLoadedEventEnd));
  // program census: which materials map to which program
  const progs = R.info.programs; const byProg = new Map(); const seen = new Set();
  const visit = (o) => { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { if (!m || seen.has(m)) continue; seen.add(m);
    const p = R.properties.get(m); for (const [k, v] of Object.entries(p.programs ? Object.fromEntries(p.programs) : {})) { const pr = v; if (!byProg.has(pr)) byProg.set(pr, []); byProg.get(pr).push(m.type + ':' + (m.name || '') ); } } };
  for (const s of [G.scene]) s.traverse((o) => { if (o.material) visit(o); });
  const names = {}; for (const p of progs) names[p.name] = (names[p.name] || 0) + 1;
  await log('programs', progs.length, 'materials', seen.size, 'byName', JSON.stringify(names));
  const share = []; for (const [p, ms] of byProg) if (ms.length > 1) share.push(p.name + '<-' + ms.length);
  await log('materials sharing a program', share.length, JSON.stringify(share.slice(0, 40)));
  const unref = progs.filter((p) => !byProg.has(p)).map((p) => p.name); await log('programs not from scene materials', unref.length, JSON.stringify(unref));
  const ck = {}; for (const p of progs) { const k = p.name; (ck[k] ||= []).push(p.cacheKey.length); } 
  await log('tex', R.info.memory.textures, 'geo', R.info.memory.geometries);
  // play: no new programs
  const n0 = progs.length; const ids0 = new Set(progs.map((p) => p.id));
  const chk = async (tag) => { const nn = R.info.programs.filter((p) => !ids0.has(p.id)); await log('step', tag, 'programs', R.info.programs.length, 'new', nn.length, JSON.stringify(nn.map((p) => p.name))); };
  await log('perf idle', await perf(2));
  { const P = G.player, d = G.world.dummies && G.world.dummies[0]; if (d) { P.pos.set(d.pos.x, P.pos.y, d.pos.z - 2.5); P.group.position.copy(P.pos); } await sleep(1.5); await cap('01_dummy'); }
  key('KeyW'); await sleep(2); key('KeyW', false); await chk('walk');
  for (let i = 0; i < 3; i++) { G.input.mlatch.add(0); await sleep(0.7); } await chk('attack');
  if (G.ascend && G.ascend.canStart()) { G.ascend.start(); const pf = perf(5); await sleep(1.6); await cap('02a_ascend'); await log('perf ascend (first use)', await pf); for (let i = 0; i < 40 && G.ascend.active; i++) await sleep(0.5); await chk('ascend human ' + G.player.human); }
  G.bz.ready = true; key('KeyV'); await frame(); await frame(); key('KeyV', false); await sleep(4); await chk('berserk ' + G.bz.active); await cap('02_berserk');
  for (let i = 0; i < 3; i++) { G.input.mlatch.add(0); await sleep(0.7); } await chk('bz attack');
  await log('perf bz', await perf(2));
  G.startWarp(); for (let i = 0; i < 40; i++) { await sleep(0.5); if (G.arena.active && +document.getElementById('veil').style.opacity < 0.05) break; } await chk('arena');
  const P = G.player; P.pos.set(0, 0, -895); P.group.position.copy(P.pos); G.combat.maxHp = 1e6; G.combat.hp = 1e6;
  await sleep(6); await chk('boss intro');
  if (G.boss && G.boss.force) for (const k of ['lightning', 'ire', 'fire', 'heaven']) { try { G.boss.force(k); } catch (e) {} await sleep(3.5); }
  await chk('boss attacks');
  await cap('03_arena'); await log('perf arena', await perf(2));
}
