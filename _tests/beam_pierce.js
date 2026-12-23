// beam_pierce (17:02): bone form, the twin-blade heavy (lance): two training dummies in a line - the lance must strike
// BOTH (pierce) and run on past them. Logs beam hits per dummy and a capture mid-beam.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T; const P = G.player, rig = G.rig, W = G.world;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  G.char.setHuman(false); P.human = false; await sleep(2.0);
  if (P.stance !== 'dual') { P.trySwap(); await sleep(1.6); }
  const ds = W.dummies.filter((d) => d.training && !d.dead);
  let best = null;   // the closest pair of training dummies
  for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) { const dd = ds[i].pos.distanceTo(ds[j].pos); if (dd > 1.5 && (!best || dd < best.dd)) best = { a: ds[i], b: ds[j], dd }; }
  if (!best) { await log('no dummy pair', ds.length); return; }
  const dir = best.b.pos.clone().sub(best.a.pos).setY(0).normalize(), st = best.a.pos.clone().addScaledVector(dir, -8);
  const y = W.groundAt(st.x, st.z, st.y + 2).y, p = new THREE.Vector3(st.x, y, st.z), dp = p.clone().sub(P.pos);
  rig.pivot.add(dp); rig.anchor.add(dp); P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.action = null; P.group.position.copy(p); G.skirt.inited = false;
  P.yaw = Math.atan2(dir.x, dir.z); rig.yaw = P.yaw + Math.PI; rig.pitch = 0.2; await sleep(0.8);
  const hits = new Map(); const f = (d, dmg, pos, kind) => { if (kind === 'beam') hits.set(d, (hits.get(d) || 0) + 1); }; W.hitListeners.push(f);
  P.startAction('dual/leap'); let shot = false;
  for (let i = 0; i < 300; i++) { await frame(); if (!shot && window.GAME.lunge && window.GAME.lunge.I > 0.8) { shot = true; await cap('beam'); } }
  await sleep(1.0);
  await log('player end', P.pos.distanceTo(best.a.pos).toFixed(2), 'pair dist', best.dd.toFixed(2), 'hits A', hits.get(best.a) || 0, 'hits B', hits.get(best.b) || 0, 'all', [...hits.values()].join(','));
}
