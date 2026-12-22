// beam3_strip: the beam's charge along the blades -> launch from the tip, frame strips (photo mode freezes each frame):
// bone dual Lunging Strike, Berserk dual Lunging Strike, Berserk greatsword running heavy (gs/sprint_heavy). Audio log.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T;
  const P = G.player, rig = G.rig, L = G.lunge, A = G.audio, progs0 = G.renderer.info.programs.length;
  if (A && A.ctx && A.ctx.state !== 'running') await A.ctx.resume().catch(() => {});
  if (A) A.log = [];
  G.char.setHuman(false); P.human = false; await sleep(2.0);
  const place = (x, z, yaw) => {
    const y = G.world.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z);
    const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI + 0.75; rig.pitch = 0.15;
  };
  const d0 = G.world.dummies[0].pos;
  async function strip(tag, move, stance) {
    if (P.stance !== stance) { P.trySwap(); await sleep(1.6); }
    if (G.bz.active) G.bz.timer = G.bz.DURATION;
    place(d0.x - 7, d0.z, Math.PI / 2); await sleep(0.8);
    if (A && A.log) A.log.push([+A.ctx.currentTime.toFixed(3), '#' + tag]);
    P.startAction(move); const a = P.action; const ts = [0.36, 0.44, 0.52, 0.58, 0.62, 0.65, 0.69, 0.76]; let i = 0;
    for (let f = 0; f < 600 && P.action === a && i < ts.length; f++) {
      if (a.t >= ts[i]) {
        G.photo.enter(); const ph = document.getElementById('photo'); if (ph) ph.style.display = 'none'; const Ph = G.photo;
        const fw = P.facingVec(); Ph.target.copy(P.pos).addScaledVector(fw, 1.4).setY(P.pos.y + 1.0); Ph.dist = 3.4; Ph.pitch = 0.1; Ph.yaw = Math.atan2(fw.x, fw.z) + 1.45; Ph.updateCamera();
        await frame(); await frame(); await cap(`${tag}_${String(i).padStart(2, '0')}_t${a.t.toFixed(2)}`); G.photo.exit(); i++;
      }
      await frame();
    }
    await sleep(1.5);
  }
  await strip('bone_dual', 'dual/leap', 'dual');
  G.bz.meter = 1; G.bz.ready = true; key('KeyV'); await sleep(0.12); key('KeyV', false);
  for (let i = 0; i < 60 && !G.bz.active; i++) await sleep(0.1);
  await sleep(2.5);
  await log('berserk', G.bz.active);
  await strip('bz_dual', 'dual/leap', 'dual');
  await strip('bz_gs', 'gs/sprint_heavy', 'gs');
  await log('programs', progs0, '->', G.renderer.info.programs.length);
  if (A && A.log) { let cur = null, t0 = 0; for (const e of A.log) { const n = String(e[1]); if (n.startsWith('#') && !n.startsWith('#lance')) { cur = n; t0 = e[0]; } else if (cur && /lance|wave|sw_|cx_/.test(n)) await log(cur, n, (e[0] - t0).toFixed(3)); } }
}
