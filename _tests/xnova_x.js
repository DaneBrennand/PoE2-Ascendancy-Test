// xnova: X skill - human War Cry (force blast + stamina regen boost), bone-form small cyan nova, Berserk small red nova,
// vs the training dummies; gameplay camera + close captures (slow-mo around the cast), hit log, audio log, program counts.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T; const P = G.player, rig = G.rig, X = G.xskill;
  const progs0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  const plays = []; if (G.audio && G.audio.play) { const op = G.audio.play.bind(G.audio); G.audio.play = (n, o) => { plays.push(n); return op(n, o); }; }
  const loops = new Set(); if (G.audio && G.audio.loop) { const ol = G.audio.loop.bind(G.audio); G.audio.loop = (k, n, t, o) => { if (t > 0) loops.add(n); return ol(k, n, t, o); }; }
  const D = G.world.dummies.filter((d) => !d.isBoss), d0 = D[0].pos;
  const tp = (x, y, z, yaw) => { const p = new THREE.Vector3(x, y, z); const dp = new THREE.Vector3().subVectors(p, P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; };
  const near = D.map((d) => d.pos.distanceTo(d0).toFixed(1)).join(',');
  await log('dummies', D.length, 'dist from #0', near);
  const place = () => { const yaw = 0; tp(d0.x, d0.y, d0.z - 2.2, yaw); P.pos.y = G.world.groundAt(P.pos.x, P.pos.z, 50).y; P.visualY = P.pos.y; };
  const cam = (close) => { rig.yaw = P.yaw + Math.PI - (close ? 0.9 : 0.35); rig.pitch = close ? 0.1 : 0.32; rig.dist = close ? 2.8 : 5.5; rig.recenterT = 0; };
  const seq = async (tag, close) => {
    place(); for (let i = 0; i < 30; i++) { cam(close); await frame(); }
    const hp0 = D.map((d) => d.hp ?? 0), n0 = X.log.length; X.cd = 0;
    await log(tag, 'cast', P.buff(), P.action && P.action.key, 'human', P.human, 'berserk', !!P.berserk);
    window.__timeScale = 0.3;
    const t0 = performance.now();
    for (let i = 0; i < 9; i++) { cam(close); await sleep(i < 2 ? 0.55 : 0.18); await cap(`${tag}_${i}`); }
    window.__timeScale = 1; await sleep(1.0);
    await log(tag, 'xlog', JSON.stringify(X.log.slice(n0)), 'cd', X.cd.toFixed(2), 'warcryT', (P.warcryT || 0).toFixed(2), 'xFrac', (P.xFrac || 0).toFixed(2));
    await log(tag, 'dummy wob', D.slice(0, 4).map((d) => d.wob.length().toFixed(3)).join(','));
    await log(tag, 'recast during cooldown ->', (X.cd > 0) ? P.buff() : 'n/a');
  };
  // human
  if (!P.human) { G.char.setHuman(true); P.human = true; }
  await sleep(0.8);
  await seq('h_game', false);
  // stamina regen check (sync, test area resets st each frame): one 0.5 s regen step with / without the War Cry
  { const C = G.combat; const sv = [C.st, C.stDelay, P.warcryT, P.action];
    P.action = null; P.warcryT = 3; C.st = 10; C.stDelay = 0; C.update(0.5, 0.5); const a = C.st - 10;
    P.warcryT = 0; C.st = 10; C.stDelay = 0; C.update(0.5, 0.5); const b = C.st - 10;
    [C.st, C.stDelay, P.warcryT, P.action] = sv; await log('stamina regen per 0.5 s: warcry', a.toFixed(1), 'normal', b.toFixed(1)); }
  await sleep(0.5);
  await seq('h_close', true);
  // bone
  G.char.setHuman(false); P.human = false; await sleep(1.0);
  await seq('b_game', false); await sleep(0.5);
  await seq('b_close', true);
  // Berserk
  G.bz.meter = 1; G.bz.ready = true; key('KeyV'); await sleep(0.12); key('KeyV', false);
  for (let i = 0; i < 40 && !G.bz.active; i++) await sleep(0.25);
  await sleep(3.0); await log('bz active', G.bz.active);
  await seq('z_game', false); await sleep(0.5);
  await seq('z_close', true);
  await log('sounds', JSON.stringify(plays.filter((n) => !/^foot|^amb/.test(n))));
  await log('loops on', JSON.stringify([...loops]));
  const nw = G.renderer.info.programs.filter((p) => !progs0.has(p.cacheKey)).map((p) => p.name);
  await log('programs', G.renderer.info.programs.length, 'new during test', nw.length, JSON.stringify(nw));
}
