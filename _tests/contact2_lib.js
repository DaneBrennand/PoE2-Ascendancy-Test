// shared helpers for the contact2 tests: teleport + camera, single-frame stepping (the game frozen between frames by a
// ~zero fixed dt, so every simulated frame can be captured), form selection
export function lib(T) {
  const { G, THREE, frame, sleep, key } = T; const P = G.player, rig = G.rig;
  let n = 0; const orig = P.update.bind(P);
  P.update = (dt, cam) => { orig(dt, cam); if (dt > 1e-4) { n++; if (window.__hold) window.__fixedDt = 1e-6; } };
  const L = {
    get steps() { return n; },
    tp(x, z, yaw, camYaw, pitch = 0.22, dist = 4.75) {
      const y = G.world.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z); const dp = new THREE.Vector3().subVectors(p, P.pos);
      rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
      P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false;
      rig.yaw = camYaw; rig.pitch = pitch; rig.dist = dist;
    },
    async stance(S) { if (P.stance !== S) { P.trySwap(); await sleep(1.3); } },
    async form(f) {
      G.setHumanFx(f === 'h');
      if (f === 'z' && !G.bz.active) { G.bz.ready = true; key('KeyV'); await frame(); await frame(); key('KeyV', false); await sleep(3.8); }
    },
    hold(on) { window.__hold = on; window.__fixedDt = on ? 1e-6 : undefined; if (!on) delete window.__fixedDt; },
    async step(k = 1) { for (let i = 0; i < k; i++) { const n0 = n; window.__fixedDt = 1 / 60; for (let j = 0; j < 30 && n === n0; j++) await frame(); } window.__fixedDt = 1e-6; },
  };
  return L;
}
