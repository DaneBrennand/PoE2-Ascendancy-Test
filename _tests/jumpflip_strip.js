// jumpfix: dense side-on frame strip of a jump pressed mid-stride: take-off -> flight -> landing settle. Game time is
// stepped (window.__timeScale) 1/24 s per captured frame, the camera is placed side-on (left of the player, low).
// Case from the URL: &jcase=walkL | sprintR | standN | offblockR ...
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T; const P = G.player, W = G.world, rig = G.rig;
  const Q = new URLSearchParams(location.search), cs = Q.get('jcase') || 'walkL', camMode = Q.get('jcam') || 'side', N = +(Q.get('jn') || 52), step = 1 / +(Q.get('jfps') || 24);
  const tp = (x, y, z, yaw) => { const p = new THREE.Vector3(x, y, z); const dp = new THREE.Vector3().subVectors(p, P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI; rig.pitch = 0.12; };
  const v = new THREE.Vector3();
  let side = null;   // side-on camera: fixed height, tracks the player horizontally
  const oR = G.composer.render.bind(G.composer);
  G.composer.render = (...a) => { if (side) { const c = G.camera, p = P.group.position; c.position.set(p.x + side.x * 3.6, side.y, p.z + side.z * 3.6); c.lookAt(p.x, side.y, p.z); c.updateMatrixWorld(); } return oR(...a); };
  const waitPhase = async (sd, secs = 1.5) => { const o = sd === 'L' ? 'R' : 'L'; const t0 = performance.now();
    while (performance.now() - t0 < secs * 1000) { await frame(); const F = P.feet[sd], Fo = P.feet[o];
      if (F.lock && !Fo.lock && (P.b[o].toe.getWorldPosition(v).y - W.groundAt(v.x, v.z, v.y + 0.3).y) > 0.05) return true; }
    return false; };
  if (P.stance !== 'dual') { P.trySwap(); await sleep(1.0); }
  if (Q.get('jbz') && G.bz && !P.human) { G.bz.toggle(P); await sleep(5); P.action = null; await log('berserk', !!G.bz.active); }
  if (Q.get('jgs') && P.stance !== 'gs') { P.trySwap(); await sleep(1.5); await log('stance', P.stance); }
  const S = { x: -24, y: -6.4, z: 39 };
  const kind = cs.replace(/[LRN]$/, ''), sd = cs.slice(-1);
  const keys = kind === 'walk' ? ['KeyW', 'ControlLeft'] : kind === 'run' ? ['KeyW'] : kind === 'sprint' ? ['KeyW', 'ShiftLeft'] : kind === 'offblock' ? ['KeyW', 'ControlLeft'] : [];
  let yaw = Math.PI;
  if (kind === 'offblock') { let ez = 34; for (let z = 34; z > 30; z -= 0.02) { if (W.groundAt(14, z, 0).y > -6.0) { ez = z; break; } } yaw = 0; tp(14, W.groundAt(14, 31, 0).y, ez - 1.25, 0); }
  else tp(S.x, S.y, S.z - (kind === 'sprint' ? 2 : 1), Math.PI);
  await sleep(0.8); for (const k of keys) key(k); await sleep(kind === 'sprint' ? 1.4 : kind === 'offblock' ? 0.25 : kind ? 0.9 : 0);
  const ok = sd === 'N' ? true : await waitPhase(sd, 3); await log(cs, 'phase', ok);
  // side-on: camera on the player's left, at hip height
  const f = new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw)); if (camMode === 'side') { side = new THREE.Vector3(f.z, P.pos.y + 0.75, -f.x); side.y = P.pos.y + 0.75; }
  window.__timeScale = 0; await frame(); await frame();
  P.jump();
  for (let i = 0; i < N; i++) {
    await cap(cs + '_' + camMode + '_' + String(i).padStart(2, '0'), 0.75);
    // advance game time by ~step: real-time frames at timescale 1 until the accumulated frame time reaches step
    let acc = 0, last = performance.now(); window.__timeScale = 1;
    while (acc < step * 1000 - 4) { await frame(); const n = performance.now(); acc += n - last; last = n; } if (side && P.grounded && Math.abs(side.y - (P.pos.y + 0.75)) > 0.3) side.y = P.pos.y + 0.75;
    window.__timeScale = 0; await frame();
    if (i === 12) for (const k of keys) key(k, false);   // (the walking / sprint keys stay held through the take-off and flight)
  }
  window.__timeScale = 1; side = null; G.composer.render = oR;
}
