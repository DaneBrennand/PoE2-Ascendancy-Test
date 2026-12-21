// scabbard2: clip fixes. Scans the Montante back mount (roll about the blade, offset) at rest and the hip hang (frog
// slide, hip offset) through sprint / sharp turns, measured against the skinned body + clothing (skin, tunic, trousers)
export default async function (T) {
  const { G, THREE, sleep, cap, log, key, perf, frame } = T;
  const P = G.player, C = G.char, ph = G.photo, W = G.weapons, cfg = W.sheathCfg;
  await sleep(1.0);
  const progs0 = G.renderer.info.programs.length;
  // ---- body clip check: scabbard (+ stowed sword) vertices vs the skinned body surface (skin, tunic, boots)
  const body = ['HumanSkin', 'HumanTunic', 'HumanBoots'].map((n) => C.humanMeshes[n]).filter(Boolean);
  const bv = []; for (const m of body) { const g = m.geometry, n = g.attributes.position.count; for (let i = 0; i < n; i += 2) bv.push([m, i]); }
  const BP = new Float32Array(bv.length * 3), BN = new Float32Array(bv.length * 3);
  const skinBody = () => {
    const v = new THREE.Vector3(), nn = new THREE.Vector3(), M = new THREE.Matrix4(), acc = new THREE.Matrix4();
    for (const m of body) m.skeleton.update();
    bv.forEach(([m, i], k) => {
      m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); BP[k * 3] = v.x; BP[k * 3 + 1] = v.y; BP[k * 3 + 2] = v.z;
      const g = m.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight; acc.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j); if (w <= 0) continue; const b = si.getComponent(i, j);
        M.multiplyMatrices(m.skeleton.bones[b].matrixWorld, m.skeleton.boneInverses[b]); for (let e = 0; e < 16; e++) acc.elements[e] += M.elements[e] * w; }
      nn.fromBufferAttribute(g.attributes.normal, i).transformDirection(acc); BN[k * 3] = nn.x; BN[k * 3 + 1] = nn.y; BN[k * 3 + 2] = nn.z;
    });
  };
  const sv = {}; for (const [k, S] of Object.entries(W.sheath)) { const g = S.mesh.geometry, n = g.attributes.position.count, st = Math.max(1, Math.floor(n / 160)); sv[k] = []; for (let i = 0; i < n; i += st) sv[k].push(new THREE.Vector3().fromBufferAttribute(g.attributes.position, i)); }
  const swv = {}; for (const k of ['R1', 'L1', 'GS0']) { const o = W.hitems[k][0], g = o.geometry, n = g.attributes.position.count, st = Math.max(1, Math.floor(n / 160)); swv[k] = []; for (let i = 0; i < n; i += st) swv[k].push(new THREE.Vector3().fromBufferAttribute(g.attributes.position, i)); }
  const clipCheck = () => {
    skinBody(); const out = {}; const p = new THREE.Vector3();
    for (const k of Object.keys(W.sheath)) {
      const pts = sv[k].map((q) => q.clone().applyMatrix4(W.sheath[k].mesh.matrixWorld)), src = sv[k].map((q) => 'sh' + q.x.toFixed(2) + ',' + q.y.toFixed(2));
      if (W.hstow[k].mode === 'stowed') { const o = W.hitems[k][0]; o.updateMatrixWorld(true); for (const q of swv[k]) { pts.push(q.clone().applyMatrix4(o.matrixWorld)); src.push('sw' + q.x.toFixed(2) + ',' + q.y.toFixed(2)); } }
      let worst = 1, nIn = 0, minD = 9, wsrc = '', wbody = '';
      for (const [qi, q] of pts.entries()) {
        let bd = 1e9, bk = -1; for (let j = 0; j < BP.length; j += 3) { const dx = q.x - BP[j], dy = q.y - BP[j + 1], dz = q.z - BP[j + 2], d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; bk = j; } }
        const s = (q.x - BP[bk]) * BN[bk] + (q.y - BP[bk + 1]) * BN[bk + 1] + (q.z - BP[bk + 2]) * BN[bk + 2];
        minD = Math.min(minD, Math.sqrt(bd)); if (Math.sqrt(bd) < 0.05 && s < -0.004) { nIn++; if (s < worst) { worst = s; wsrc = src[qi]; wbody = bv[bk / 3][0].name; } }
      }
      out[k] = { nIn, depth: nIn ? +(-worst * 100).toFixed(1) : 0, minClear: +(minD * 100).toFixed(1), at: wsrc, body: wbody };
    }
    return out;
  };

  const reinit = () => { W.initHumanStow(G.lib, C.meta); W.humanStance(P.stance, 0); W.resetSheaths(); };
  const settle = async (n = 20) => { for (let i = 0; i < n; i++) await frame(); };
  // dynamic check: run / sprint / sharp turns (generic sequence) -> worst depth + frames in contact per slot
  const seq = async (tag, slots) => {
    const worst = {}, hitF = {}; let nf = 0;
    const smp = async (n) => { for (let i = 0; i < n; i++) { await frame(); if (i % 3) continue; nf++; const c = clipCheck();
      for (const k of slots) { const v = c[k]; if (v.nIn) hitF[k] = (hitF[k] || 0) + 1; if (!worst[k] || v.depth > worst[k].depth) worst[k] = v; } } };
    key('KeyW'); await smp(30); key('ShiftLeft'); await smp(40); await cap(tag + '_sprint');
    key('KeyW', false); key('KeyA'); await smp(18); await cap(tag + '_turnA'); key('KeyA', false); key('KeyD'); await smp(18); await cap(tag + '_turnD'); key('KeyD', false);
    key('KeyS'); await smp(20); key('KeyS', false); key('KeyW'); await smp(25); key('KeyW', false); key('ShiftLeft', false); await smp(30); await cap(tag + '_stop');
    await log(tag, 'samples', nf, 'frames in contact', JSON.stringify(hitF), 'worst', JSON.stringify(worst), 'frog max', JSON.stringify(Object.fromEntries(Object.entries(W.sheath).map(([k, S]) => [k, +(S.off.length() * 100).toFixed(1)]))));
    return { worst, hitF };
  };
  // ---- Montante: tight to the back (smallest offset whose rest pose is clear of the tunic within a few mm)
  let pick = null;
  for (const oz of [0, -0.01, -0.02]) for (const roll of [0.8, 1.0]) {
    cfg.backRoll = roll; cfg.backOff = [0, 0, oz]; reinit(); await settle(10);
    let d = 0, n = 0, mc = 9; for (let i = 0; i < 3; i++) { const c = clipCheck().GS0; d = Math.max(d, c.depth); n += c.nIn; mc = Math.min(mc, c.minClear); await settle(4); }
    await log('GS0 rest roll', roll, 'oz', oz, 'depth', d, 'nIn', n, 'minClear', mc);
    if (!pick && d <= 0.6) pick = [roll, oz];
  }
  pick = pick || [0.8, -0.02]; await log('GS0 pick', JSON.stringify(pick));
  cfg.backRoll = pick[0]; cfg.backOff = [0, 0, pick[1]]; reinit(); await settle(10);
  await seq('dual', ['GS0', 'R1', 'L1']);
  // ---- hips: in tight against the hip / thigh (smallest x whose rest pose is within a few mm of the clothing)
  key('KeyF'); await sleep(0.1); key('KeyF', false); await sleep(1.8); await log('stance', P.stance);
  let hp = null;
  for (const hx of [0.22, 0.235, 0.25, 0.265, 0.28]) for (const dx of [0.03, 0.08]) {
    cfg.hipPos = [hx, 0.06, 0.125]; cfg.hipDir = [dx, -0.84, -0.53]; reinit(); await settle(10);
    let d = 0, n = 0, mc = 9; for (let i = 0; i < 3; i++) { const c = clipCheck(); for (const k of ['R1', 'L1']) { d = Math.max(d, c[k].depth); n += c[k].nIn; mc = Math.min(mc, c[k].minClear); } await settle(4); }
    const sw = Math.max(...Object.values(W.sheath).slice(0, 2).map((S) => S.th.length() * 57.3));
    await log('hip rest x', hx, 'dirx', dx, 'depth', d, 'nIn', n, 'minClear', mc, 'rest sway deg', sw.toFixed(1));
    if (!hp && d <= 0.8 && sw < 1.5) hp = [hx, dx];
  }
  hp = hp || [0.265, 0.05]; await log('hip pick', JSON.stringify(hp));
  cfg.hipPos = [hp[0], 0.06, 0.125]; cfg.hipDir = [hp[1], -0.84, -0.53]; reinit(); await settle(10);
  await seq('gs', ['R1', 'L1']);
  // close-ups (test lights after the compile check)
  await log('programs before test lights', progs0, '->', G.renderer.info.programs.length);
  const bone = (n) => C.bones[C.meta.joints.indexOf(n)].getWorldPosition(new THREE.Vector3());
  const f = P.facingVec(new THREE.Vector3()), fy = Math.atan2(f.x, f.z);
  const view = (tgt, dyaw, pitch, dist) => { ph.target.copy(tgt); ph.yaw = fy + dyaw; ph.pitch = pitch; ph.dist = dist; };
  ph.enter(); await sleep(0.4);
  const kl = new THREE.DirectionalLight(0xfff2e6, 2.6), kt = new THREE.Object3D(), hemi = new THREE.HemisphereLight(0x8090a0, 0x302820, 0.7);
  { const em = bone('chest_jntBnd'); kl.position.copy(em).add(new THREE.Vector3(f.x * 3 + f.z * 1.5, 2.0, f.z * 3 - f.x * 1.5)); kt.position.copy(em); kl.target = kt; G.scene.add(kl, kt, hemi); }
  view(bone('hip_jntBnd'), 0, 0.05, 2.0); await sleep(0.3); await cap('c_gs_front');
  view(bone('hip_jntBnd'), Math.PI / 2, 0.05, 2.0); await sleep(0.3); await cap('c_gs_left');
  view(bone('hip_jntBnd'), -Math.PI / 2, 0.05, 2.0); await sleep(0.3); await cap('c_gs_right');
  view(bone('hip_jntBnd'), Math.PI, 0.1, 2.0); await sleep(0.3); await cap('c_gs_back');
  ph.exit(); await sleep(0.5); key('KeyF'); await sleep(0.1); key('KeyF', false); await sleep(1.8); ph.enter(); await sleep(0.4);
  view(bone('R_clavicle_jntBnd'), Math.PI * 0.75, 0.25, 0.8); await sleep(0.3); await cap('c_dual_back_close');
  view(bone('spine_2_jntBnd'), Math.PI * 0.8, 0.15, 1.7); await sleep(0.3); await cap('c_dual_back');
  view(bone('spine_2_jntBnd'), Math.PI / 2, 0.15, 1.5); await sleep(0.3); await cap('c_dual_side');
  ph.exit();
}
