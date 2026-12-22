// feetfix: front / back views of the feet (idle + a run frame frozen) in human and bone forms, fixed low camera,
// and per mesh the lateral centroid of the sole verts (lowest 6 cm of each side) vs the ankle joints.
export default async function (T) {
  const { G, THREE, sleep, frame, log, key, cap } = T; const P = G.player, W = G.world, rig = G.rig, ch = G.char;
  const tp = (x, z, yaw) => { const y = W.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z); const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI; rig.pitch = 0.2; };
  const oR = G.composer.render.bind(G.composer); let camSide = 1;
  G.composer.render = (...a) => { const c = G.camera, q = P.group.position, f = new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw)); c.position.set(q.x + f.x * 2.6 * camSide, q.y + 0.55, q.z + f.z * 2.6 * camSide); c.lookAt(q.x, q.y + 0.35, q.z); c.updateMatrixWorld(); return oR(...a); };
  const v = new THREE.Vector3();
  const soles = async (tag) => {
    const l = new THREE.Vector3(Math.cos(P.yaw), 0, -Math.sin(P.yaw)), q = P.group.position; const out = [];
    const aL = P.b.L.ankle.getWorldPosition(new THREE.Vector3()), aR = P.b.R.ankle.getWorldPosition(new THREE.Vector3());
    out.push(`ankles L ${((aL.x - q.x) * l.x + (aL.z - q.z) * l.z).toFixed(3)} R ${((aR.x - q.x) * l.x + (aR.z - q.z) * l.z).toFixed(3)}`);
    G.scene.traverse((o) => { if (!o.isSkinnedMesh) return; let p = o, vis = true; while (p) { if (!p.visible) { vis = false; break; } p = p.parent; } if (!vis) return;
      const n = o.geometry.attributes.position.count, st = Math.max(1, Math.floor(n / 6000)); const S = { L: [0, 0, 0], R: [0, 0, 0] }; let ymin = 1e9; const pts = [];
      for (let i = 0; i < n; i += st) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); pts.push([v.y, (v.x - q.x) * l.x + (v.z - q.z) * l.z]); ymin = Math.min(ymin, v.y); }
      for (const [y, lat] of pts) if (y < ymin + 0.06) { const s = lat > 0 ? S.L : S.R; s[0] += lat; s[1]++; s[2] = lat > 0 ? Math.max(s[2], lat) : Math.min(s[2], lat); }
      if (ymin < q.y + 0.15) out.push(`${o.name} soleY ${(ymin - q.y).toFixed(3)} L mean ${(S.L[0] / Math.max(1, S.L[1])).toFixed(3)} outer ${S.L[2].toFixed(3)} R mean ${(S.R[0] / Math.max(1, S.R[1])).toFixed(3)} outer ${S.R[2].toFixed(3)}`); });
    await log(tag + ' | ' + out.join(' | '));
  };
  const form = async (f) => {
    tp(-24, 36, Math.PI); await sleep(1.5);
    camSide = 1; await cap(f + '_idle_front'); camSide = -1; await cap(f + '_idle_back'); await soles(f + ' idle');
    key('KeyW', true); await sleep(2.0); window.__timeScale = 0; await frame(); await frame();
    camSide = -1; await cap(f + '_run_back'); await soles(f + ' run'); window.__timeScale = 1;
    for (let i = 0; i < 4; i++) { await sleep(0.09); window.__timeScale = 0; await frame(); await soles(f + ' run+' + i); window.__timeScale = 1; }
    key('KeyW', false); await sleep(1.0);
  };
  // same frozen pose, both forms: idle and a run frame (setHuman swaps the visible set only)
  const same = async (tag) => { window.__timeScale = 0; await frame(); await frame();
    for (const cs of [1, -1]) { camSide = cs; ch.setHuman(true); await frame(); await cap('same_' + tag + (cs > 0 ? '_front' : '_back') + '_human'); if (cs > 0) await soles('SAME ' + tag + ' human');
      ch.setHuman(false); await frame(); await cap('same_' + tag + (cs > 0 ? '_front' : '_back') + '_bone'); if (cs > 0) await soles('SAME ' + tag + ' bone'); }
    ch.setHuman(!!P.human); window.__timeScale = 1; };
  tp(-24, 36, Math.PI); await sleep(1.5); await same('idle');
  key('KeyW', true); await sleep(2.0); await same('run'); key('KeyW', false); await sleep(1.0);
  if (P.human) await form('human');
  ch.setHuman(false); P.human = false; await sleep(2.5);
  await form('bone');
  G.composer.render = oR;
}
