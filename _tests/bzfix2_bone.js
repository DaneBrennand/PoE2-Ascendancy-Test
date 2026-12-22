// bzfix2_bone: bone-form running light (wave) / running heavy (beam), both stances; human control.
// (from bzfix_beam:) Berserk red beam on the FIRST R2 swing (dual/gs dash_skill seg 1) and the twin blades' running heavy
// (dual/sprint_heavy). Per-frame trace (blade tip reach along the facing, beam intensity) + photo-mode strips + audio log.
// Bone (non-Berserk) dash_skill must NOT fire (control).
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T;
  const P = G.player, rig = G.rig, L = G.lunge, A = G.audio, progs0 = G.renderer.info.programs.length;
  if (A && A.ctx && A.ctx.state !== 'running') await A.ctx.resume().catch(() => {});
  if (A) { A.log = []; if (A.setMuted) A.setMuted(true); }   // MUTED on the PC
  G.char.setHuman(false); P.human = false; await sleep(2.0);
  const place = (x, z, yaw) => {
    const y = G.world.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z);
    const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI + 0.75; rig.pitch = 0.15;
  };
  const d0 = G.world.dummies[0].pos;
  async function run(tag, move, stance, ts, strip = true) {
    if (P.stance !== stance) { P.trySwap(); await sleep(1.6); }
    if (G.bz.active) G.bz.timer = G.bz.DURATION;
    place(d0.x - 7, d0.z, Math.PI / 2); await sleep(0.8);
    if (A && A.log) A.log.push([+A.ctx.currentTime.toFixed(3), '#' + tag]);
    P.startAction(move); const a = P.action; let i = 0; const tr = []; let maxI = 0;
    for (let f = 0; f < 900 && P.action === a; f++) {
      const fw = P.facingVec(); let reach = 0, hy = 0; const tips = P.weapons.bladeSamples(2);
      for (const b of tips) { reach += b.pts[1].clone().sub(P.pos).dot(fw); hy += b.pts[1].y - P.pos.y; } reach /= Math.max(1, tips.length); hy /= Math.max(1, tips.length);
      tr.push(`${a.t.toFixed(3)}:${reach.toFixed(2)}/${hy.toFixed(2)}/${L.I.toFixed(2)}`); maxI = Math.max(maxI, L.I);
      if (strip && i < ts.length && a.t >= ts[i]) {
        G.photo.enter(); const ph = document.getElementById('photo'); if (ph) ph.style.display = 'none'; const Ph = G.photo;
        Ph.target.copy(P.pos).addScaledVector(fw, 1.4).setY(P.pos.y + 1.0); Ph.dist = 3.6; Ph.pitch = 0.1; Ph.yaw = Math.atan2(fw.x, fw.z) + 1.45; Ph.updateCamera();
        await frame(); await frame(); await cap(`${tag}_${String(i).padStart(2, '0')}_t${a.t.toFixed(2)}`); G.photo.exit(); i++;
      }
      await frame();
      if (a.t > 0.95) break;
    }
    await log(tag, 'maxBeamI', maxI.toFixed(2), 'trace t:reach/tipY/I', tr.join(' '));
    await sleep(1.2);
  }
  const TA = [0.45, 0.55, 0.62, 0.68, 0.74, 0.8], TE = [0.5, 0.6, 0.64, 0.7, 0.76, 0.84];
  let waves = 0; const ow = G.fx.waveSlash.bind(G.fx); G.fx.waveSlash = (...x) => { waves++; if (A && A.log) A.log.push([+A.ctx.currentTime.toFixed(3), '#wave']); return ow(...x); };
  for (const [tag, mv, st, ts] of [['bone_dual_sprinta', 'dual/sprint_attack', 'dual', TA], ['bone_dual_sprinth', 'dual/sprint_heavy', 'dual', TE], ['bone_gs_sprinta', 'gs/sprint_attack', 'gs', TA], ['bone_gs_sprinth', 'gs/sprint_heavy', 'gs', TE]]) {
    const w0 = waves; await run(tag, mv, st, ts); await log(tag, 'waveSlash calls', waves - w0, 'berserk', G.bz.active, 'human', P.human);
  }
  G.char.setHuman(true); P.human = true; await sleep(1.5);   // control: human form unchanged (no beam, no wave)
  { const w0 = waves; await run('human_dual_sprinth', 'dual/sprint_heavy', 'dual', [], false); await log('human_dual_sprinth waveSlash', waves - w0); }
  { const w0 = waves; await run('human_gs_sprinta', 'gs/sprint_attack', 'gs', [], false); await log('human_gs_sprinta waveSlash', waves - w0); }
  await log('programs', progs0, '->', G.renderer.info.programs.length);
  if (A && A.log) { let cur = null, t0 = 0; for (const e of A.log) { const n = String(e[1]); if (n.startsWith('#') && !n.startsWith('#lance')) { if (n !== '#wave') { cur = n; t0 = e[0]; } else if (cur) await log(cur, 'WAVE', (e[0] - t0).toFixed(3)); } else if (cur && /lance|wave|sw_|cx_/.test(n)) await log(cur, n, (e[0] - t0).toFixed(3)); } }
}
