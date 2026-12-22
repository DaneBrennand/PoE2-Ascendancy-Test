// projred: (1) projectile blade trails - bone (Berserk ready) and Berserk, a flying and a ground-running wave, filmed from the
// side at fixed 1/60 steps; (2) the Berserk World Splitter at full charge (the bone wall + arms, now red). Muted.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, perf, key } = T; const P = G.player, rig = G.rig, CX = G.fx.cx;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const progs0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  const d0 = G.world.dummies[0].pos;
  const tp = (x, z, yaw, side = 0.6, dist = 4.5, pitch = 0.22) => { const y = G.world.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z); const dp = new THREE.Vector3().subVectors(p, P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI - side; rig.pitch = pitch; rig.dist = dist; rig.recenterT = 0; };
  const step = () => new Promise((r) => { window.__fixedDt = 1 / 60; window.__afterRender = () => { window.__fixedDt = 0; window.__afterRender = null; r(); }; });
  const film = async (tag, opts, frames = 36, every = 12) => {
    tp(d0.x - 14, d0.z + 6, Math.PI / 2, 1.35, 7.5, 0.12); for (let i = 0; i < 30; i++) await frame();
    window.__fixedDt = 0; await frame();
    const fwd = new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw));
    CX.wave(P, Object.assign({ dir: fwd, origin: P.pos.clone().setY(P.pos.y + 1.2).addScaledVector(fwd, 1.0), speed: 14, range: 30 }, opts));
    for (let f = 1; f <= frames; f++) { await step(); if (f % every === 0) await cap(`${tag}_f${String(f).padStart(2, '0')}`); }
    window.__fixedDt = undefined; await sleep(1.0);
  };
  if (G.char.setHuman) G.char.setHuman(false); P.human = false; await sleep(1.0);
  G.bz.meter = 1; G.bz.ready = true; await sleep(1.0);
  await log('bone, ready', G.bz.ready, 'uReady', G.THEME ? G.THEME.uReady.value : '?');
  if (!new URLSearchParams(location.search).has('skipbone')) { await film('bone_fly', {}); await film('bone_ground', { groundRun: true }); }
  key('KeyV'); await sleep(0.12); key('KeyV', false); for (let i = 0; i < 60 && !G.bz.active; i++) await sleep(0.1);
  await log('berserk', G.bz.active); await sleep(2.5);
  G.bz.timer = G.bz.DURATION;
  await film('bz_fly', {}); await film('bz_ground', { groundRun: true });
  // Berserk World Splitter (full charge)
  G.bz.timer = G.bz.DURATION;
  if (P.stance !== 'gs') { P.trySwap(); await sleep(1.8); }
  const origDown = P.input.down.bind(P.input); let hold = false; P.input.down = (b) => (b === 'heavy' ? hold : origDown(b));
  tp(d0.x - 8, d0.z, Math.PI / 2, 0.75, 5, 0.2); await sleep(0.8); P.splitCd = 0; G.bz.timer = G.bz.DURATION;
  hold = true; P.startAction('gs/splitter', { btn: 'heavy' }); const a = P.action;
  for (let i = 0; i < 300 && !(a && a.charge && a.charge.tier >= 2); i++) await sleep(0.05);
  await sleep(0.1); hold = false;
  for (let i = 0; i < 900 && !(a && a.charge && a.charge.released && a.impactDone); i++) await frame();
  await log('bz splitter impact; berserk', G.bz.active, 'tier', a && a.charge && a.charge.tier);
  window.__fixedDt = 0; await frame();
  for (let f = 1; f <= 420; f++) { await step(); if (f % 35 === 0) await cap('bzsplit_t' + (f / 60).toFixed(2)); }
  window.__fixedDt = undefined;
  { const A = CX.splitFx.arms; await log('arms live', A.pool.filter((q) => q.live).length, 'red', A.pool.filter((q) => q.live && q.red).length); }
  await log('perf', JSON.stringify(await perf(1.5)));
  const nw = G.renderer.info.programs.filter((p) => !progs0.has(p.cacheKey)).map((p) => p.name);
  await log('new programs during play', nw.length, JSON.stringify(nw));
}
