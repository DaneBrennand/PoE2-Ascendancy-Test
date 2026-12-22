// feetfix: evasion travel direction. Each evasive move is started two ways - 'harness' (startAction(key) with no dir,
// as the feetfix_lag test did) and 'input' (the game's own entry: tryDodge with no stick / stick forward, startSide for
// the locked-on side dash) - from the same spot facing -Z. Per frame: displacement from the start projected on the start
// facing (fwd) and body-left (lat), yaw change, and the angle between the frame's velocity and the body facing.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T; const P = G.player, W = G.world, rig = G.rig;
  const progs0 = G.renderer.info.programs.length;
  const tp = (x, z, yaw) => { const y = W.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z); const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI; rig.pitch = 0.2; };
  const rows = [];
  const run = async (label, start, capName) => {
    tp(-24, 36, Math.PI); await sleep(0.7);
    const p0 = P.pos.clone(), y0 = P.yaw, f = new THREE.Vector3(Math.sin(y0), 0, Math.cos(y0)), l = new THREE.Vector3(f.z, 0, -f.x);
    start(); if (!P.action) { rows.push(label + ' (not started)'); return; }
    const key = P.action.key; let prev = P.pos.clone(), maxYaw = 0, crab = 0, crabN = 0, n = 0; const tr = []; const t0 = performance.now();
    while (P.action && P.action.key === key && n < 900) {
      await frame(); n++; if (!P.action || P.action.key !== key) break;
      const d = P.pos.clone().sub(p0), fw = d.dot(f), lt = d.dot(l), dy = Math.abs(Math.atan2(Math.sin(P.yaw - y0), Math.cos(P.yaw - y0)));
      maxYaw = Math.max(maxYaw, dy);
      const v = P.pos.clone().sub(prev); prev.copy(P.pos); const vl = Math.hypot(v.x, v.z);
      if (vl > 0.01) { const fc = new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw)); const ang = Math.acos(Math.max(-1, Math.min(1, (v.x * fc.x + v.z * fc.z) / vl))) * 57.3; crab += ang; crabN++; }
      if (n % 6 === 0) tr.push(`${P.action.t.toFixed(2)}:f${fw.toFixed(2)}/l${lt.toFixed(2)}`);
      if (capName && (n === 10 || n === 30 || n === 60)) { window.__timeScale = 0; await cap(capName + '_' + n); window.__timeScale = 1; }
    }
    const d = P.pos.clone().sub(p0);
    rows.push(`${label.padEnd(26)} key ${key.padEnd(16)} fwd ${d.dot(f).toFixed(2).padStart(6)}m lat ${d.dot(l).toFixed(2).padStart(6)}m  maxYawChange ${(maxYaw * 57.3).toFixed(0)}deg  meanVel-vs-facing ${(crabN ? crab / crabN : 0).toFixed(0)}deg`);
    await log('TRACE ' + label + ' ' + tr.join(' '));
    await sleep(0.3);
  };
  const Z = new THREE.Vector3(), fwdV = () => new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw)), leftV = () => new THREE.Vector3(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
  const set = async (tag) => {
    await run(tag + ' harness dodge_b', () => P.startAction('dodge_b'), tag + '_harness_dodge_b');
    await run(tag + ' input   dodge_b', () => P.tryDodge(Z), tag + '_input_dodge_b');
    await run(tag + ' harness dodge_f', () => P.startAction('dodge_f'));
    await run(tag + ' input   dodge_f', () => P.tryDodge(fwdV()));
    await run(tag + ' harness side_l', () => P.startAction('side_l'), tag + '_harness_side_l');
    await run(tag + ' input   side_l', () => P.startSide('side_', leftV()));
    await run(tag + ' harness side_r', () => P.startAction('side_r'));
  };
  await log('human', !!P.human);
  await set('human');
  G.char.setHuman(false); P.human = false; await sleep(2.5);
  await set('bone');
  G.bz.toggle(P); await sleep(5); P.action = null; await log('berserk', !!(G.bz && G.bz.active), 'berserk flag', !!P.berserk);
  for (const S of [P.stance]) {
    await run('bz harness ' + S + '/bz_dash_b', () => P.startAction(S + '/bz_dash_b'), 'bz_harness_dash_b');
    await run('bz input   bz_dash_b', () => P.tryDodge(Z), 'bz_input_dash_b');
    await run('bz input   bz_dash_f', () => P.tryDodge(fwdV()));
    await run('bz harness bz_side_l', () => P.startAction('bz_side_l'), 'bz_harness_side_l');
    await run('bz input   bz_side_l', () => P.startSide('bz_side_', leftV()));
  }
  await log('TABLE\n' + rows.join('\n'));
  await log('programs new', G.renderer.info.programs.length - progs0);
}
