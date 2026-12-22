// scabbard2: stability (idle 10 s / motion: per-frame angle jumps), clip check vs the skinned body + clothing, close-ups
export default async function (T) {
  const { G, THREE, sleep, cap, log, key, perf, frame } = T;
  const P = G.player, C = G.char, ph = G.photo, W = G.weapons;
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


  const ang = () => Object.values(W.sheath).map((S) => S.th.length() * 57.3);
  const idle = async (tag, secs) => { let prev = ang(), maxJ = [0, 0, 0], big = 0, maxA = [0, 0, 0]; const t0 = performance.now(); let n = 0;
    while (performance.now() - t0 < secs * 1000) { await frame(); n++; const a = ang(); a.forEach((x, i) => { const j = Math.abs(x - prev[i]); maxJ[i] = Math.max(maxJ[i], j); if (j > 0.3) big++; maxA[i] = Math.max(maxA[i], x); }); prev = a; }
    await log(tag, 'idle frames', n, 'max per-frame jump deg (R1/L1/GS0)', maxJ.map((x) => x.toFixed(3)).join('/'), 'jumps>0.3', big, 'max angle', maxA.map((x) => x.toFixed(2)).join('/')); };
  const click = (b) => { G.input.mouseBtn.add(b); G.input.mlatch.add(b); setTimeout(() => G.input.mouseBtn.delete(b), 120); };
  // per-frame angle record + clip depth (every 2nd frame) through run start / stop / sharp turn / sprint / roll / flip jump / attacks
  const seq = async (tag, slots) => {
    const rec = [], worst = {}, over1 = {}; let nf = 0, ph2 = '', t0 = performance.now(), prev = ang(), big = 0;
    const smp = async (name, n) => { ph2 = name; for (let i = 0; i < n; i++) { await frame(); const a = ang(); a.forEach((x, j) => { if (Math.abs(x - prev[j]) > 2) big++; }); prev = a;
      const row = [+((performance.now() - t0) / 1000).toFixed(3), ...a.map((x) => +x.toFixed(2))];
      if (i % 2 === 0) { nf++; const c = clipCheck(); for (const k of slots) { const v = c[k]; row.push(v.depth); if (v.depth > 1) over1[k] = (over1[k] || 0) + 1; if (!worst[k] || v.depth > worst[k].depth) worst[k] = Object.assign({ ph: name }, v); } }
      rec.push(name + ':' + row.join(',')); } };
    await smp('idle', 30);
    key('KeyW'); await smp('runstart', 50); await cap(tag + '_run'); key('KeyW', false); await smp('stop', 60); await cap(tag + '_stop');
    key('KeyW'); await smp('run', 30); key('KeyW', false); key('KeyS'); await smp('turn', 40); await cap(tag + '_turn'); key('KeyS', false); await smp('stop2', 40);
    key('KeyW'); key('ShiftLeft'); await smp('sprint', 60); await cap(tag + '_sprint'); key('ShiftLeft', false); key('KeyW', false); await smp('stop3', 40);
    key('Space'); await frame(); key('Space', false); await smp('roll', 50); await cap(tag + '_roll_end');
    key('KeyX'); await frame(); key('KeyX', false); await smp('flip', 70); await cap(tag + '_flip_end');
    click(0); await smp('atk1', 25); click(0); await smp('atk2', 25); click(0); await smp('atk3', 40); await cap(tag + '_atk');
    await smp('settle', 60);
    await log(tag, 'frames', rec.length, 'jumps>2deg/frame', big, 'clip samples', nf, 'samples >1cm', JSON.stringify(over1), 'worst', JSON.stringify(worst));
    await log(tag + '_REC', rec.join(' '));
  };
  const cfg = W.sheathCfg, reinit = () => { W.initHumanStow(G.lib, C.meta); W.humanStance(P.stance, 0); W.resetSheaths(); };
  key('KeyF'); await sleep(0.1); key('KeyF', false); await sleep(1.8);
  // hip mount: as tight to the body as the rest pose allows (rest sway ~0 = no constant contact push, clothing contact <= 1 cm)
  const base = cfg.hipPos.slice(); let pick = null;
  for (const dx of [0]) {
    cfg.hipPos = [base[0] + dx, base[1], base[2]]; reinit(); for (let i = 0; i < 40; i++) await frame();
    const c = clipCheck(); W.debugCaps = []; for (let i = 0; i < 4; i++) await frame();
    const sw = Object.values(W.sheath).slice(0, 2).map((S) => S.th.length() * 57.3);
    await log('hip x', cfg.hipPos[0].toFixed(3), 'rest sway', sw.map((x) => x.toFixed(1)).join('/'), 'contacts', W.debugCaps.slice(0, 12).join(' '), 'clip', JSON.stringify({ R1: c.R1, L1: c.L1 }));
    W.debugCaps = null;
    if (!pick && Math.max(...sw) < 1.5 && Math.max(c.R1.depth, c.L1.depth) <= 1.5) pick = cfg.hipPos.slice();
  }
  cfg.hipPos = pick || base; reinit(); await log('hip pick', JSON.stringify(cfg.hipPos));
  W.debugCaps = []; await idle('gs', 6); { const h = {}; for (const x of W.debugCaps) { const kk = x.split(':').slice(0, 3).join(':'); h[kk] = (h[kk] || 0) + 1; } await log('gs idle contacts (slot:capsule:sample -> substeps)', JSON.stringify(h), 'sheath th deg', Object.values(W.sheath).map((S) => (S.th.length() * 57.3).toFixed(2)).join('/')); } W.debugCaps = null; await seq('gs', ['R1', 'L1']);
  key('KeyF'); await sleep(0.1); key('KeyF', false); await sleep(1.8);
  await idle('dual', 10); await seq('dual', ['GS0', 'R1', 'L1']);
  key('KeyF'); await sleep(0.1); key('KeyF', false); await sleep(1.8);
  await log('rest clip gs', JSON.stringify(clipCheck()));
  await log('perf sprint', await (async () => { key('KeyW'); key('ShiftLeft'); const r = await perf(2); key('KeyW', false); key('ShiftLeft', false); return r; })());
  await log('programs (play)', progs0, '->', G.renderer.info.programs.length);
  await sleep(1.5);
  { const R = G.rig; for (const [nm, yo] of [['game_back', 0], ['game_side_L', Math.PI / 2], ['game_front', Math.PI], ['game_side_R', -Math.PI / 2]]) { for (let i = 0; i < 40; i++) { R.yaw = P.yaw + Math.PI + yo; R.recenterT = 0; await frame(); } await cap('gs_' + nm); } }
  const bone = (n) => C.bones[C.meta.joints.indexOf(n)].getWorldPosition(new THREE.Vector3());
  let f = P.facingVec(new THREE.Vector3()), fy = Math.atan2(f.x, f.z);
  const view = (tgt, dyaw, pitch, dist) => { ph.target.copy(tgt); ph.yaw = fy + dyaw; ph.pitch = pitch; ph.dist = dist; };
  ph.enter(); await sleep(0.4);
  const kl = new THREE.DirectionalLight(0xfff2e6, 2.6), kt = new THREE.Object3D(), hemi = new THREE.HemisphereLight(0x8090a0, 0x302820, 0.7);
  const lit = () => { const em = bone('chest_jntBnd'); kl.position.copy(em).add(new THREE.Vector3(f.x * 3 + f.z * 1.5, 2.0, f.z * 3 - f.x * 1.5)); kt.position.copy(em); kl.target = kt; };
  // (live lighting: no test lights)
  const shots = async (p) => {
    view(bone('hip_jntBnd'), 0, 0.05, 1.9); await sleep(0.3); await cap(p + '_front');
    view(bone('L_thigh_jntBnd'), Math.PI / 2, 0.05, 1.3); await sleep(0.3); await cap(p + '_left');
    view(bone('R_thigh_jntBnd'), -Math.PI / 2, 0.05, 1.3); await sleep(0.3); await cap(p + '_right');
    view(bone('spine_2_jntBnd'), Math.PI, 0.1, 1.9); await sleep(0.3); await cap(p + '_back');
    view(bone('R_clavicle_jntBnd'), Math.PI * 0.75, 0.25, 0.85); await sleep(0.3); await cap(p + '_back_close');
  };
  lit(); G.scene.add(kl, kt, hemi); await shots('gsLit'); G.scene.remove(kl, kt, hemi);
  ph.exit(); await sleep(0.3); key('KeyF'); await sleep(0.1); key('KeyF', false); await sleep(1.8);
  f = P.facingVec(new THREE.Vector3()); fy = Math.atan2(f.x, f.z); ph.enter(); await sleep(0.4);
  lit(); G.scene.add(kl, kt, hemi); await shots('dualLit'); G.scene.remove(kl, kt, hemi);
  ph.exit();
}
