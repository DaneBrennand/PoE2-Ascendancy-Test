// dash_lock (17:03): Ready Stance (L1) -> R1 dash locked onto a training dummy from 3 / 5 / 7 / 9 m: the dash must end
// in range and the strike must land. Logs the end distance and the hits per case.
export default async function (T) {
  const { G, THREE, sleep, frame, log } = T; const P = G.player, rig = G.rig, W = G.world;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  for (const human of [false, true]) {
    G.char.setHuman(human); P.human = human; await sleep(1.6);
    if (P.stance !== 'dual') { P.trySwap(); await sleep(1.6); }
    const d = W.dummies.find((x) => x.training && !x.dead);
    for (const dist of [3, 5, 7, 9]) {
      const dir = new THREE.Vector3(1, 0, 0.3).normalize(), st = d.pos.clone().addScaledVector(dir, -dist);
      const y = W.groundAt(st.x, st.z, d.pos.y + 2).y, p = new THREE.Vector3(st.x, y, st.z), dp = p.clone().sub(P.pos);
      rig.pivot.add(dp); rig.anchor.add(dp); P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.action = null; P.group.position.copy(p); G.skirt.inited = false;
      P.yaw = Math.atan2(dir.x, dir.z); P.lock = d; await sleep(0.6);
      let hits = 0; const f = (dd, dmg, pos, kind) => { if (dd === d) hits++; }; W.hitListeners.push(f);
      P.startAction('dual/stance', { btn: 'guard' }); await sleep(0.35);
      P.launch('dual/r_dash', 'light', dir.clone());
      for (let i = 0; i < 120; i++) await frame();
      W.hitListeners.splice(W.hitListeners.indexOf(f), 1);
      await log(human ? 'human' : 'bone', 'start', dist, 'end gap', Math.hypot(d.pos.x - P.pos.x, d.pos.z - P.pos.z).toFixed(2), 'hits', hits);
      P.lock = null; await sleep(0.5);
    }
  }
}
