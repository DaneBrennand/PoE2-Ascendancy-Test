// bladefire: blade fire only while the Blade Buff is on. Per form (bone = cyan ghostfire, Berserk = red): buff off
// (no fire), buff on: idle close-up + gameplay distance, walk, slow-motion swing sequence, fast swing sequence, settle.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T; const P = G.player, rig = G.rig, BF = G.bladeFire;
  const progs0 = G.renderer.info.programs.length;
  const d0 = G.world.dummies[0].pos;
  const tp = (x, z, yaw, side = 0.9, dist = 2.1, pitch = 0.08) => { const y = G.world.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z); const dp = new THREE.Vector3().subVectors(p, P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI - side; rig.pitch = pitch; rig.dist = dist; };
  const home = (side, dist, pitch) => tp(d0.x - 3, d0.z - 2.5, 0.6, side, dist, pitch);
  const slow = async () => { key('KeyP'); await frame(); await frame(); key('KeyP', false); await frame(); };
  const light = () => { G.input.mlatch.add(0); };
  const seqCap = async (tag, n, every = 2) => { for (let i = 0; i < n; i++) { cap(tag + '_' + String(i).padStart(2, '0')); for (let k = 0; k < every; k++) await frame(); } };
  const run = async (tag) => {
    if (G.bladeBuff) G.bladeBuff.t = 0; home(); await sleep(1.2);
    await cap(tag + '_0_nobuff'); await log(tag, 'no buff: src', JSON.stringify(BF.src.map((m) => [...m.keys()])));
    P.buff(); await sleep(2.0);
    await log(tag, 'buff: src', JSON.stringify(BF.src.map((m) => [...m.entries()])), 'heads', BF.body.head, BF.licks.head);
    await cap(tag + '_a_close'); BF.enabled = false; await frame(); await cap(tag + '_a_close_fireoff'); BF.enabled = true; await sleep(0.3); home(0.2, 1.6, 0.0); await sleep(0.3); await cap(tag + '_a_close2');
    home(0.6, 4.75, 0.22); await sleep(0.4); await cap(tag + '_b_far');
    home(); key('KeyW'); await sleep(1.2); await cap(tag + '_c_walk'); key('KeyW', false); await sleep(0.6);
    home(); await sleep(0.5);
    await slow(); light(); await sleep(0.25); await seqCap(tag + '_d_slow', 10, 3); await sleep(1.5); await slow(); await sleep(0.5);
    home(); await sleep(0.5);
    light(); await sleep(0.05); await seqCap(tag + '_e_fast', 12, 1); light(); await seqCap(tag + '_e_fast2', 10, 1);
    await sleep(0.7); await cap(tag + '_g_settled');
    home(0.6, 4.75, 0.22); await sleep(0.3); light(); await sleep(0.2); await cap(tag + '_f_swing_far'); await sleep(1.0);
  };
  await sleep(0.5);
  await run('bone');
  if (G.bladeBuff) G.bladeBuff.t = 0; await sleep(0.8);
  G.bz.ready = true; G.bz.meter = 1; key('KeyV'); await frame(); await frame(); key('KeyV', false); await sleep(3.8);
  const keep = setInterval(() => { if (G.bz.active) G.bz.timer = Math.max(G.bz.timer, 10); }, 200);
  await log('berserk', G.bz.active, G.bz.k);
  await run('bz');
  clearInterval(keep);
  await log('programs', progs0, '->', G.renderer.info.programs.length);
  await log('perf', JSON.stringify(await T.perf(1.5)));
}
