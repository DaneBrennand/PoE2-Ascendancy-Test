// feetfix: every move with root travel, from a stand: per frame, per foot, horizontal distance between the shown ankle and
// the animated ankle target (before the plant) - "lag" - and its component behind the body along the travel direction.
export default async function (T) {
  const { G, THREE, sleep, frame, log } = T; const P = G.player, W = G.world, rig = G.rig;
  const Q = new URLSearchParams(location.search);
  const progs0 = G.renderer.info.programs.length;
  if (Q.get('fbz') && !P.human) { G.bz.toggle(P); await sleep(5); P.action = null; }
  await log('human', !!P.human, 'berserk', !!(G.bz && G.bz.active));
  const tp = (x, z, yaw) => { const y = W.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z); const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI; rig.pitch = 0.2; };
  const v = new THREE.Vector3();
  const keysS = ['jump>light_a@1.36', 'r_lacerate', 'splitter', 'roll_attack', 'sprint_attack', 'sprint_heavy', 'execute', 'leap', 'dash_skill', 'r_dash', 'unleash', 'lacerate', 'upward', 'light_a', 'bz_dash_f', 'bz_dash_b'];
  const shared = ['dodge_f', 'dodge_b', 'side_l', 'bz_side_l', 'dodge_f>roll_attack@0.6', 'dodge_f>lacerate@0.6', 'dodge_b>upward@0.6', 'side_l>lacerate@0.5'];
  const rows = [];
  const runMove = async (key) => { const key0 = key;
    tp(-24, 36, Math.PI); await sleep(0.7);
    // chains: 'A>B@t' starts A, then at A.t >= t launches stance/B (evade follow-ups, flip landing into an attack: 'jump>light_a@1.38')
    const [k0, nx] = key.split('>'); let chain = nx ? { k: nx.split('@')[0], at: +(nx.split('@')[1] || 0.5), done: false } : null;
    const p0 = P.pos.clone(); let ok = false;
    try { if (k0.endsWith('jump')) { const S = k0.split('/')[0]; if (P.stance !== S) { P.trySwap(); await sleep(1.6); } ok = P.tryJump(new THREE.Vector3(), 0); } else if (k0 === 'dodge_b') ok = P.tryDodge(new THREE.Vector3()); else if (/(^|\/)bz_dash_b$/.test(k0)) ok = P.startAction(k0, { dir: P.facingVec().negate(), t0: 0.12 }); else if (/side_[lr]$/.test(k0)) ok = P.startSide(k0.replace(/[lr]$/, ''), k0.endsWith('l') ? new THREE.Vector3(Math.cos(P.yaw), 0, -Math.sin(P.yaw)) : new THREE.Vector3(-Math.cos(P.yaw), 0, Math.sin(P.yaw))); else ok = P.startAction(k0); } catch (e) { await log('start fail', key, String(e)); }
    if (!P.action) { rows.push(key + ' (not started)'); return; }
    key = P.action.key; const keyName = (k0.endsWith('jump') ? 'jump' : k0) + (chain ? '>' + chain.k : '');
    let worst = 0, worstP = 0, worstB = 0, n20 = 0, nf = 0, at = 0; const trace = (Q.get('ftrace') || '').split(',').includes(key0), tr = []; const t0 = performance.now();
    while (P.action && (P.action.key === key || (chain && (P.action.key.endsWith('jump_land') || P.action.key.endsWith('jump_land_run')) && !chain.done)) && performance.now() - t0 < 6000) {
      if (chain && !chain.done && P.action.t >= chain.at && (!P.action.mv.jump || false) && !(P.jumpAir)) { chain.done = true; P.launch(P.stance + '/' + chain.k, 'heavy', new THREE.Vector3()); key = P.action.key; }
      await frame(); nf++;
      const d = P.action ? P.action.dir || new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw)) : null;
      for (const s of ['L', 'R']) { const F = P.feet[s]; if (!F.dbgA) continue; P.b[s].ankle.getWorldPosition(v);
        const dx = v.x - F.dbgA.x, dz = v.z - F.dbgA.z, lag = Math.hypot(dx, dz); const beh = d ? -(dx * d.x + dz * d.z) : 0;
        if (lag > worst) { worst = lag; at = P.action ? P.action.t : 0; }
        if (F.lock && !F.step && F.w > 0.5) worstP = Math.max(worstP, lag);   // a PLANTED foot (not mid-step) vs where the animation has it
        if (trace && s === 'L' && nf % 2 === 0) tr.push(`${P.action ? P.action.t.toFixed(2) : '-'}:${(F.lock ? 'L' : '-') + (F.step ? 'S' : '') + (+F.w).toFixed(1)}:pw${(+P.planterW).toFixed(1)}${(P.planterMode||'-')[0]}:sp${(P.rootSpd ?? 0).toFixed(1)}:lag${(lag * 100).toFixed(0)}:R${(Math.hypot(P.b.R.ankle.getWorldPosition(new THREE.Vector3()).x - P.feet.R.dbgA.x, P.b.R.ankle.getWorldPosition(new THREE.Vector3()).z - P.feet.R.dbgA.z) * 100).toFixed(0)}${P.feet.R.lock ? 'L' : '-'}${(+P.feet.R.w).toFixed(1)}`); worstB = Math.max(worstB, beh); if (lag > 0.2) n20++; }
    }
    rows.push(`${keyName} travel ${P.pos.distanceTo(p0).toFixed(2)}m plantedLagMax ${(worstP * 100).toFixed(1)}cm anyLagMax ${(worst * 100).toFixed(1)}cm @t${at.toFixed(2)} behindMax ${(worstB * 100).toFixed(1)}cm frames>20cm ${n20}/${nf * 2}`);
    if (trace) await log('TRACE ' + keyName + ' ' + tr.join(' '));
    await sleep(0.4);
  };
  const only = Q.get('fonly'); if (only) { for (const k of only.split(',')) { const S = k.split('/')[0]; if ((S === 'dual' || S === 'gs') && P.stance !== S) { P.trySwap(); await sleep(1.6); } await runMove(k); } await log('TABLE\n' + rows.join('\n')); return; }
  for (const S of ['dual', 'gs']) {
    if (P.stance !== S) { P.trySwap(); await sleep(1.6); }
    for (const k of keysS) { if (k === 'splitter' && S !== 'gs') continue; await runMove(S + '/' + k); }
  }
  for (const k of shared) await runMove(k);
  await log('TABLE\n' + rows.join('\n'));
  await log('programs new', G.renderer.info.programs.length - progs0);
}
