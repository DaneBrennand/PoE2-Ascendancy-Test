// gsarms cell6: bone World Splitter at full charge - the ghostflame wall + ghost arms. Atlas cell-6 framing (photo-mode
// shots, frozen) at several times after the impact, a gameplay-camera strip, a close shot of the arms, frame time and
// new programs created during the test. Muted.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, perf } = T; const P = G.player, rig = G.rig;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const progs0 = new Set(G.renderer.info.programs.map((p) => p.cacheKey));
  await log('programs at load', G.renderer.info.programs.length, 'splitFx', !!G.fx.cx.splitFx, 'armTris', G.fx.cx.splitFx && G.fx.cx.splitFx.arms.rig && G.fx.cx.splitFx.arms.rig.tris);
  const d0 = G.world.dummies[0].pos;
  const tp = (x, z, yaw, side = 0.6, dist = 4.5, pitch = 0.22) => { const y = G.world.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z); const dp = new THREE.Vector3().subVectors(p, P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI - side; rig.pitch = pitch; rig.dist = dist; rig.recenterT = 0; };
  const shot = async (tag, tgt, yawOff, dist, pitch = 0.1) => { G.photo.enter(); const ph = document.getElementById('photo'); if (ph) ph.style.display = 'none'; const Ph = G.photo; Ph.target.copy(tgt); Ph.dist = dist; Ph.pitch = pitch; Ph.yaw = P.yaw + yawOff; Ph.updateCamera(); await frame(); await frame(); await frame(); await cap(tag); G.photo.exit(); await frame(); };
  const chest = (dy = 1.1) => P.pos.clone().setY(P.pos.y + dy);
  if (G.char.setHuman) G.char.setHuman(false); P.human = false; await sleep(1.0);
  if (P.stance !== 'gs') { P.trySwap(); await sleep(1.8); }
  const origDown = P.input.down.bind(P.input); let hold = false; P.input.down = (b) => (b === 'heavy' ? hold : origDown(b));
  const fwdV = () => new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw));
  const run = async (pass) => {
    tp(d0.x - 8, d0.z, Math.PI / 2, 0.75, 5, 0.2); await sleep(0.8);
    P.splitCd = 0;   // (cooldown: each pass starts fresh)
    hold = true; P.startAction('gs/splitter', { btn: 'heavy' }); const a = P.action;
    for (let i = 0; i < 300 && !(a.charge && a.charge.tier >= 2); i++) await sleep(0.05);
    await sleep(0.1); hold = false;
    for (let i = 0; i < 900 && !(a.charge && a.charge.released && a.impactDone); i++) await frame();
    const t0 = performance.now(); const el = () => (performance.now() - t0) / 1000;
    await log(pass, 'impact; tier', a.charge.tier);
    if (pass === 'A') { const cd = P.splitCd; const again = P.startAction('gs/splitter', { btn: 'heavy' }); await log('cooldown after impact', cd.toFixed(2), 'max', P.splitCdMax.toFixed(2), 'restart refused', !again); }
    if (pass === 'A') {   // atlas framing at several times (each shot freezes the game for a few frames)
      for (let i = 0; i < 6; i++) await frame();
      await shot('cell6_a_imp', chest(0.6).addScaledVector(fwdV(), 4.0), 1.5, 8.0, 0.3);
      for (const t of [0.9, 2.0, 3.5, 5.5, 7.5, 9.0, 10.0]) { while (el() < t) await frame(); await shot('cell6_t' + t.toFixed(1), chest(0.6).addScaledVector(fwdV(), 5.0), 1.5, 8.0, 0.28); }
    } else if (pass === 'B') {   // gameplay camera strip + perf
      // frozen game time, stepped at a fixed 1/60 s: exact game times regardless of the capture cost
      window.__fixedDt = 0; await frame();
      const step = () => new Promise((r) => { window.__fixedDt = 1 / 60; window.__afterRender = () => { window.__fixedDt = 0; window.__afterRender = null; r(); }; });
      for (let f = 1; f <= 660; f++) { await step(); if (f % 30 === 0) await cap('play_t' + (f / 60).toFixed(2)); }
      window.__fixedDt = undefined;
    } else if (pass === 'C') {   // perf over the whole effect, then close views
      await log('perf wall 0-2.5s', JSON.stringify(await perf(2.5)));
    } else {
      for (const t of [0.9, 1.6, 2.4]) { while (el() < t) await frame(); await shot('close_t' + t.toFixed(1), chest(1.2).addScaledVector(fwdV(), 4.5), 1.25, 4.2, 0.12); }
      // low-angle close look at an arm's base (where it rises out of the crack)
      { const A = G.fx.cx.splitFx.arms; const near = A.pool.filter((q) => q.live && A.time - q.t0 > q.rise + 0.2).sort((x, y) => x.pos.distanceTo(P.pos) - y.pos.distanceTo(P.pos))[0];
        if (near) { G.photo.enter(); const ph = document.getElementById('photo'); if (ph) ph.style.display = 'none'; const Ph = G.photo; Ph.target.copy(near.pos).setY(near.pos.y + 0.35); Ph.dist = 2.0; Ph.pitch = 0.03; Ph.yaw = P.yaw + 1.5; Ph.updateCamera(); await frame(); await frame(); await frame(); await cap('armbase'); G.photo.exit(); await frame(); }
        else await log('no arm for the base shot'); }
    }
    await sleep(4);
  };
  await log('perf idle before', JSON.stringify(await perf(1.5)));
  for (const p of ['A', 'B', 'C', 'D']) await run(p);
  // E: five arms side by side, all playing the shared clip from different start times (frame-exact 0.5 s steps over 4 s)
  { const A = G.fx.cx.splitFx.arms; tp(d0.x - 8, d0.z, Math.PI / 2, 0.0, 4.2, 0.12); await sleep(0.8);
    const f = fwdV(), rt = new THREE.Vector3(f.z, 0, -f.x); const arms = [];
    for (let i = 0; i < 5; i++) { const p = P.pos.clone().addScaledVector(f, 5.5).addScaledVector(rt, (i - 2) * 1.3); p.y = G.world.groundAt(p.x, p.z, p.y + 2).y;
      const a = A.spawn(p, f.clone().negate(), { scale: 1.9 }); a.claw = 30; a.life = 40; a.ph0 = i / 5; a.speed = 1; a.tiltX = a.tiltZ = 0; arms.push(a); }
    window.__fixedDt = 0; await frame();
    const step = () => new Promise((r) => { window.__fixedDt = 1 / 60; window.__afterRender = () => { window.__fixedDt = 0; window.__afterRender = null; r(); }; });
    for (let fr = 1; fr <= 270; fr++) { await step(); if (fr >= 30 && fr % 30 === 0) await cap('arms5_t' + (fr / 60).toFixed(1)); }
    window.__fixedDt = undefined; for (const a of arms) a.claw = 0.1; await sleep(2.5); }
  // F: one arm growing out of the floor, frame-exact every 0.1 s, then the hand opening / closing close up (photo camera)
  { const A = G.fx.cx.splitFx.arms; tp(d0.x - 8, d0.z, Math.PI / 2, 0.0, 3.0, 0.08); await sleep(0.8);
    const f = fwdV(); const p = P.pos.clone().addScaledVector(f, 3.4).addScaledVector(new THREE.Vector3(f.z, 0, -f.x), -1.3); p.y = G.world.groundAt(p.x, p.z, p.y + 2).y;
    window.__fixedDt = 0; await frame();
    const a = A.spawn(p, f.clone().negate(), { scale: 2.0 }); a.claw = 30; a.life = 40; a.tiltX = a.tiltZ = 0;
    const step = () => new Promise((r) => { window.__fixedDt = 1 / 60; window.__afterRender = () => { window.__fixedDt = 0; window.__afterRender = null; r(); }; });
    for (let fr = 1; fr <= 84; fr++) { await step(); if (fr % 6 === 0) { await cap('emerge_t' + (fr / 60).toFixed(1)); } }
    window.__fixedDt = undefined;
    for (const g of [0, 0.35, 0.7, 1.0]) { A.dbg = { grip: g }; await frame(); await frame();
      const h = a.ww[2]; G.photo.enter(); const ph2 = document.getElementById('photo'); if (ph2) ph2.style.display = 'none'; G.photo.target.copy(h).setY(h.y + 0.15); G.photo.dist = 1.1; G.photo.pitch = 0.05; G.photo.yaw = Math.atan2(f.x, f.z) + Math.PI + 1.2; G.photo.updateCamera(); await frame(); await frame(); await cap('hand_grip' + g); G.photo.exit(); await frame(); }
    A.dbg = null; a.claw = 0.1; await sleep(2.5); }
  P.input.down = origDown;
  await log('perf idle', JSON.stringify(await perf(1.5)), 'wallPts', G.fx.cx.splitFx.pts.length, 'armsLive', G.fx.cx.splitFx.arms.active, 'hidden', document.hidden);
  await sleep(3); await log('perf idle2', JSON.stringify(await perf(1.5)));
  const nw = G.renderer.info.programs.filter((p) => !progs0.has(p.cacheKey)).map((p) => p.name + '|' + p.cacheKey.slice(0, 40));
  await log('new programs during test', nw.length, JSON.stringify(nw));
}
