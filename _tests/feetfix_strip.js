// feetfix: dense strip of one travelling move (game time stepped 1/fps per frame): &fkey=dual/leap &fcam=side|game &fps=30 &fn=40
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T; const P = G.player, W = G.world, rig = G.rig;
  const Q = new URLSearchParams(location.search), key = Q.get('fkey') || 'dual/leap', camMode = Q.get('fcam') || 'side', N = +(Q.get('fn') || 40), step = 1 / +(Q.get('fps') || 30);
  if (Q.get('fbz') && !P.human) { G.bz.toggle(P); await sleep(5); P.action = null; }
  const S = key.split('/')[0]; if ((S === 'dual' || S === 'gs') && P.stance !== S) { P.trySwap(); await sleep(1.6); }
  const yaw = Math.PI; const y = W.groundAt(-24, 37, 50).y; const p = new THREE.Vector3(-24, y, 37); const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp);
  P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI; rig.pitch = 0.2;
  await sleep(0.8);
  let side = null; const oR = G.composer.render.bind(G.composer);
  if (camMode === 'side' || camMode === 'fixed') { side = { y: y + 0.8 }; const p0 = p.clone(); G.composer.render = (...a) => { const c = G.camera, q = camMode === 'fixed' ? p0 : P.group.position; c.position.set(q.x - (camMode === 'fixed' ? 6 : 4.2), side.y, q.z); c.lookAt(q.x, side.y - 0.1, q.z); c.updateMatrixWorld(); return oR(...a); }; }
  window.__timeScale = 0; await frame(); await frame();
  P.startAction(key); await log(key, 'started', !!P.action);
  for (let i = 0; i < N; i++) {
    await cap(key.replace('/', '_') + '_' + camMode + '_' + String(i).padStart(2, '0'), 0.75);
    let acc = 0, last = performance.now(); window.__timeScale = 1;
    while (acc < step * 1000 - 4) { await frame(); const n = performance.now(); acc += n - last; last = n; }
    window.__timeScale = 0; await frame();
  }
  window.__timeScale = 1; G.composer.render = oR;
}
