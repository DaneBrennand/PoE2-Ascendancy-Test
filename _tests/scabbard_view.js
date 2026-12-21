// scabbards: seated close-ups (hips / back), swap strips (insertion / withdrawal along the scabbard axis), real-time
// run / sharp turn / stop / jump with per-frame sway angles + a body-clip check against the skinned body surface
export default async function (T) {
  const { G, THREE, sleep, cap, log, key, perf } = T;
  const P = G.player, C = G.char, ph = G.photo, W = G.weapons;
  await sleep(1.0);
  const progs0 = G.renderer.info.programs.length;
  await log('programs at start', progs0, 'sheaths', Object.keys(W.sheath || {}).join(','), 'burn list', W.humanBurnList().map((o) => o.name).join(','));
  const bone = (n) => C.bones[C.meta.joints.indexOf(n)].getWorldPosition(new THREE.Vector3());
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
  const step = (n, dt = 1 / 30) => { for (let i = 0; i < n; i++) { P.update(dt, G.camera); G.skirt.update(dt); W.update(dt); } P.group.updateMatrixWorld(true); };
  let f = P.facingVec(new THREE.Vector3()), fy = Math.atan2(f.x, f.z);
  const view = (tgt, dyaw, pitch, dist) => { ph.target.copy(tgt); ph.yaw = fy + dyaw; ph.pitch = pitch; ph.dist = dist; };

  // ---- real time: gameplay camera, run / sharp turn / stop / jump in the dual stance (hip swords drawn, Montante on
  // the back) and then in the gs stance (both hip swords sheathed); sway angles + clip check sampled while it plays
  const run = async (tag) => {
    for (const S of Object.values(W.sheath)) S.maxTh = 0;
    const rec = []; let worst = {}; const t0 = performance.now();
    const sample = async (ph2, n, every) => { for (let i = 0; i < n; i++) { await T.frame();
      const th = Object.fromEntries(Object.entries(W.sheath).map(([k, S]) => [k, +(S.th.length() * 57.3).toFixed(1)]));
      rec.push(ph2 + ':' + Object.values(th).join('/'));
      if (i % every === 0) { const c = clipCheck(); for (const [k, v] of Object.entries(c)) if (!worst[k] || v.depth > worst[k].depth || (v.depth === worst[k].depth && v.minClear < worst[k].minClear)) worst[k] = Object.assign({ at: ph2 }, v); } } };
    key('KeyW'); key('ShiftLeft'); await sample('run', 50, 5); await cap(tag + '_run');
    key('KeyW', false); key('KeyS'); await sample('turn', 25, 4); await cap(tag + '_turn');
    key('KeyS', false); key('ShiftLeft', false); await sample('stop', 35, 5); await cap(tag + '_stop');
    key('KeyX'); await sleep(0.05); key('KeyX', false); await sample('jump', 40, 4); await cap(tag + '_jump');
    await sample('rest', 40, 10);
    await log(tag, 'sway deg (R1/L1/GS0) per frame', rec.join(' '));
    await log(tag, 'max sway deg', JSON.stringify(Object.fromEntries(Object.entries(W.sheath).map(([k, S]) => [k, +(S.maxTh * 57.3).toFixed(1)]))), 'worst clip', JSON.stringify(worst), 'secs', ((performance.now() - t0) / 1000).toFixed(1));
  };
  await cap('40_game_dual'); await run('41_dual');
  key('KeyF'); await sleep(0.1); key('KeyF', false); await sleep(1.8); await cap('50_game_gs'); await run('51_gs');
  await log('perf run', await (async () => { key('KeyW'); const r = await perf(2); key('KeyW', false); return r; })());
  await log('programs (play: run/turn/stop/jump/swap, no test lights)', progs0, '->', G.renderer.info.programs.length);
  key('KeyF'); await sleep(0.1); key('KeyF', false); await sleep(1.8);
  f = P.facingVec(new THREE.Vector3()); fy = Math.atan2(f.x, f.z);
  ph.enter(); await sleep(0.4);
  const kl = new THREE.DirectionalLight(0xfff2e6, 2.6), kt = new THREE.Object3D(), hemi = new THREE.HemisphereLight(0x8090a0, 0x302820, 0.7);
  { const em = bone('chest_jntBnd'); kl.position.copy(em).add(new THREE.Vector3(f.x * 3 + f.z * 1.5, 2.0, f.z * 3 - f.x * 1.5)); kt.position.copy(em); kl.target = kt; G.scene.add(kl, kt, hemi); }   // (test-only lights: their programs are made after the play-time compile check)
  const chest = () => bone('spine_2_jntBnd'), hipL = () => bone('L_thigh_jntBnd').add(new THREE.Vector3(0, -0.05, 0)), hipR = () => bone('R_thigh_jntBnd').add(new THREE.Vector3(0, -0.05, 0));
  const shR = () => bone('R_clavicle_jntBnd');
  const restDbg = async (tag) => { W.debugCaps = []; step(1); await log(tag, 'rest sway deg', JSON.stringify(Object.fromEntries(Object.entries(W.sheath).map(([k, S]) => [k, +(S.th.length() * 57.3).toFixed(1)]))), 'capsule hits (slot:capsule:sample:cm)', W.debugCaps.slice(0, 40).join(' ')); W.debugCaps = null; };
  for (let i = 0; i < 20; i++) step(1);
  await restDbg('dual');
  await log('rest clip (dual)', JSON.stringify(clipCheck()));
  view(chest(), Math.PI * 0.8, 0.15, 1.7); await sleep(0.3); await cap('00_dual_back');
  view(shR(), Math.PI * 0.75, 0.25, 0.75); await sleep(0.3); await cap('01_dual_back_close');
  view(hipL(), 0.9, 0.1, 1.2); await sleep(0.3); await cap('02_dual_hipL_empty');
  view(hipR(), -0.9, 0.1, 1.2); await sleep(0.3); await cap('03_dual_hipR_empty');
  const strip = async (tag, views) => {
    P.trySwap();
    for (let fr = 1; fr <= 36; fr++) {
      step(1);
      if (fr >= 3 && fr <= 29 && fr % 2 === 1) for (const [vn, vf] of views) { vf(); await sleep(0.1); await cap(tag + '_' + vn + '_' + String(fr).padStart(2, '0')); }
      if (fr % 3 === 0) await log(tag, fr, JSON.stringify(Object.fromEntries(Object.entries(W.hstow).map(([k, v]) => [k, v.mode + ' d' + (v.d || 0).toFixed(2) + ' s' + v.s.toFixed(2)]))));
    }
    step(10);
  };
  await strip('A', [['hipL', () => view(hipL(), 0.9, 0.15, 1.6)], ['back', () => view(chest(), Math.PI * 0.85, 0.2, 2.3)]]);
  await restDbg('gs');
  await log('rest clip (gs)', JSON.stringify(clipCheck()));
  view(bone('hip_jntBnd'), 0, 0.05, 2.0); await sleep(0.3); await cap('16_gs_front');
  view(bone('hip_jntBnd'), Math.PI / 2, 0.05, 2.0); await sleep(0.3); await cap('17_gs_left');
  view(hipL(), 0.9, 0.1, 1.2); await sleep(0.3); await cap('10_gs_hipL');
  view(hipL(), 1.6, 0.05, 1.0); await sleep(0.3); await cap('11_gs_hipL_side');
  view(hipR(), -0.9, 0.1, 1.2); await sleep(0.3); await cap('12_gs_hipR');
  view(hipR(), -1.6, 0.05, 1.0); await sleep(0.3); await cap('13_gs_hipR_side');
  view(bone('hip_jntBnd'), Math.PI, 0.1, 1.4); await sleep(0.3); await cap('14_gs_hips_back');
  view(chest(), Math.PI * 0.8, 0.15, 1.7); await sleep(0.3); await cap('15_gs_back_empty');
  await strip('B', [['hipR', () => view(hipR(), -0.9, 0.15, 1.6)], ['back', () => view(chest(), Math.PI * 0.85, 0.2, 2.3)]]);
  await log('stance at end', P.stance);
}
