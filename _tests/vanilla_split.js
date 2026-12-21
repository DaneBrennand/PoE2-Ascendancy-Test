// vanilla_split: human-form World Splitter at charge tiers 0/1/2 (side + top views after impact)
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T;
  const P = G.player, W = G.world, rig = G.rig; const progs0 = G.renderer.info.programs.length;
  const human = !/_asc/.test(T.run); G.setHumanFx(human);
  const origDown = P.input.down.bind(P.input); let hold = false;
  P.input.down = (b) => (b === 'heavy' ? hold : origDown(b));
  if (P.stance !== 'gs') { P.trySwap(); await sleep(1.4); }
  const sp = G.MAP.spawn.clone(); let best = null;
  for (let i = 0; i < 16; i++) { const yw = i / 16 * Math.PI * 2; let ok = true, v = 0; const g0 = W.groundAt(sp.x, sp.z, sp.y + 1).y;
    for (let d = -2; d <= 14; d += 0.5) { const x = sp.x + Math.sin(yw) * d, z = sp.z + Math.cos(yw) * d; const g = W.groundAt(x, z, g0 + 1.5).y; v += Math.abs(g - g0); if (W.hitSolid(new THREE.Vector3(x, g0 + 1.0, z))) ok = false; }
    if (ok && (!best || v < best.v)) best = { yw, v }; }
  const yaw0 = best ? best.yw : Math.PI;
  const tiers = human ? [0, 1, 2] : [2];
  for (const wantTier of tiers) {
    P.pos.copy(sp); P.yaw = yaw0; P.action = null; rig.yaw = yaw0 + Math.PI + 1.1; rig.pitch = 0.35; await sleep(0.8);
    hold = true; P.startAction('gs/splitter', { btn: 'heavy' }); const a = P.action;
    for (let i = 0; i < 400 && !(a.charge && a.charge.tier >= wantTier); i++) { if (i === 20) cap(`S${wantTier}_charge`); await sleep(0.05); }
    await sleep(0.15); hold = false;
    while (!(a.charge.released && a.impactDone)) await frame();
    cap(`S${wantTier}_impact`); await sleep(0.25); cap(`S${wantTier}_0.25`); await sleep(0.5); cap(`S${wantTier}_0.75`);
    await sleep(0.8);
    G.photo.enter(); const ph = document.getElementById('photo'); if (ph) ph.style.display = 'none';
    const fw = new THREE.Vector3(Math.sin(yaw0), 0, Math.cos(yaw0)); const o = sp.clone();
    G.photo.target.set(o.x + fw.x * 6, o.y, o.z + fw.z * 6); G.photo.yaw = yaw0 + Math.PI + 0.001; G.photo.pitch = 1.45; G.photo.dist = 13;
    await frame(); await frame(); await cap(`S${wantTier}_top`);
    G.photo.pitch = 0.3; G.photo.yaw = yaw0 + Math.PI * 0.5 + 0.5; G.photo.dist = 7; G.photo.target.set(o.x + fw.x * 2.5, o.y, o.z + fw.z * 2.5);
    await frame(); await frame(); await cap(`S${wantTier}_side`);
    G.photo.exit(); await frame(); await sleep(1.0);
  }
  await log('programs', progs0, '->', G.renderer.info.programs.length);
}
