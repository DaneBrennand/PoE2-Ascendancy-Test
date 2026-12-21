// vanilla_moves: human-form (player.human) attacks in both weapon sets against a dummy; captures mid-hit and after
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T;
  const P = G.player, rig = G.rig; const progs0 = G.renderer.info.programs.length;
  const human = !/_asc/.test(T.run); G.setHumanFx(human);
  const place = (x, z, yaw, camYaw, pitch = 0.22) => {
    const y = G.world.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z);
    const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.group.position.copy(p); G.skirt.inited = false;
    rig.yaw = camYaw + Math.PI; rig.pitch = pitch;
  };
  const d0 = G.world.dummies[0].pos;
  const go = async (key, tag, dist = 2.2) => {
    place(d0.x - dist, d0.z, Math.PI / 2, Math.PI / 2 + 0.9); await sleep(0.5);
    P.startAction(key, {}); const a = P.action; if (!a || a.key !== key) { await log('could not start', key); return; }
    const hits = a.mv.hits || []; let hi = 0, n = 0; const last = hits.length ? hits[hits.length - 1][1] : 0.8; let after = false;
    for (let f = 0; f < 2000 && P.action === a; f++) {
      if (a.mv.segments) a.queued = true;
      if (hi < hits.length && a.t >= (hits[hi][0] + hits[hi][1]) / 2) { cap(`${tag}_h${hi}`); hi++; n++; }
      if (!after && a.t >= last + 0.25) { after = true; cap(`${tag}_post`); }
      await frame();
    }
    await sleep(0.4);
  };
  const tag = human ? 'H' : 'A';
  for (const S of ['dual', 'gs']) {
    if (P.stance !== S) { P.trySwap(); await sleep(1.4); }
    for (const m of ['light_a', 'light_b', 'dash_skill', 'upward', 'lacerate', 'r_dash', 'r_lacerate', 'unleash', 'execute', 'leap']) {
      if (!human && !['light_a', 'dash_skill', 'leap'].includes(m)) continue;
      await go(S + '/' + m, `${tag}_${S}_${m}`, m === 'leap' || m === 'r_dash' || m === 'execute' ? 6 : 2.2);
    }
  }
  await log('bz meter', G.bz.meter ?? G.bz.charge ?? '?', 'ready', G.bz.readyK);
  await log('programs', progs0, '->', G.renderer.info.programs.length);
}
