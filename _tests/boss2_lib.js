// boss2 test helpers: warp into the Sanctum, a stationary probe player (no damage taken, hits only logged), frame
// stepping at a fixed 1/60 dt, small jpeg captures (downscaled) from a scripted camera
export function lib(T) {
  const { G, THREE, frame, sleep, log, run } = T; const P = G.player, C = G.combat, rig = G.rig;
  const L = {};
  L.C = new THREE.Vector3(-24, 0, -58.6);
  L.hits = [];
  L.view = null;   // { eye: Vector3, at: Vector3, fov }
  const ru = rig.update.bind(rig);
  rig.update = (...a) => { ru(...a); if (L.view) { const cam = G.camera; cam.position.copy(L.view.eye); cam.lookAt(L.view.at); if (L.view.fov && cam.fov !== L.view.fov) { cam.fov = L.view.fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); } };
  L.warp = async () => {
    if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
    G.startWarp(); for (let i = 0; i < 40 && !(G.arena.active && +document.getElementById('veil').style.opacity < 0.05); i++) await sleep(0.5);
    await sleep(0.8);
    if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  };
  L.god = (probe = true) => {
    const ph = C.playerHit.bind(C);
    C.playerHit = (dmg, from, o = {}) => { L.hits.push({ t: L.B ? +L.B.t.toFixed(3) : 0, at: L.B && L.B.act ? +(L.B.act.t || 0).toFixed(3) : -1, key: L.B && L.B.act ? L.B.act.key : '-', dmg: Math.round(dmg), tick: !!o.tick, from: [+from.x.toFixed(2), +from.z.toFixed(2)] });
      if (probe) return false; const r = ph(dmg, from, o); C.hp = C.maxHp; return r; };
  };
  L.place = (x, z, yaw) => { const y = G.world.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z); const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp); P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; };
  L.hold = (on) => { if (on) window.__fixedDt = 1e-6; else delete window.__fixedDt; };
  L.step = async (k = 1) => { for (let i = 0; i < k; i++) { window.__fixedDt = 1 / 60; await frame(); } window.__fixedDt = 1e-6; };
  // a small capture of the next rendered frame
  const cv = document.createElement('canvas'); const cx = cv.getContext('2d');
  L.cap = (name, w = 800) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null; const src = G.renderer.domElement; const h = Math.round(w * src.height / src.width); cv.width = w; cv.height = h; cx.drawImage(src, 0, 0, w, h);
    cv.toBlob((b) => { fetch(`/cap?run=${encodeURIComponent(run)}&name=${encodeURIComponent(name)}.jpg`, { method: 'POST', body: b }).then(res, res); }, 'image/jpeg', 0.85); }; });
  L.snap = async (name, w) => { window.__fixedDt = 1e-6; const p = L.cap(name, w); await frame(); await p; };
  return L;
}
