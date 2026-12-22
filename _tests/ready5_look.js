// ready5: bone (Berserk ready) wave arcs (dual/execute launches one) - no pink core, red streams behind; Berserk swings,
// waves and beam with the red fine-point streams at half density. Gameplay + photo close-ups.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key, perf } = T;
  const P = G.player, rig = G.rig, progs0 = G.renderer.info.programs.length;
  G.char.setHuman(false); P.human = false; await sleep(2.0);
  if (P.stance !== 'dual') { P.trySwap(); await sleep(1.6); }
  const place = (x, z, yaw) => { const y = G.world.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z); const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp); P.pos.copy(p); P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI + 0.8; rig.pitch = 0.18; };
  const photo = async (tag, tgt, yaw, dist) => { G.photo.enter(); const ph = document.getElementById('photo'); if (ph) ph.style.display = 'none'; const Ph = G.photo; Ph.target.copy(tgt); Ph.dist = dist; Ph.pitch = 0.1; Ph.yaw = yaw; Ph.updateCamera(); await frame(); await frame(); await cap(tag); G.photo.exit(); };
  const d0 = G.world.dummies[0].pos;
  const waveOn = () => (G.fx.cx.waves || []).find((w) => w.t > 0.12);
  async function run(tag, move, after) {
    if (G.bz.active) G.bz.timer = G.bz.DURATION;
    place(d0.x - 10, d0.z + 3, Math.PI / 2); await sleep(0.7);
    P.startAction(move); const a = P.action; let shot = 0;
    for (let f = 0; f < 700 && (P.action === a || shot < 2); f++) {
      const w = waveOn();
      if (shot === 0 && (w || (after && a.t >= after))) { shot = 1; cap(tag + '_game'); }
      else if (shot === 1) { shot = 2; const tg = w ? w.slot.m.position.clone() : P.pos.clone().setY(P.pos.y + 1.1); await photo(tag + '_close', tg, P.yaw + 1.35, w ? 3.2 : 2.8); }
      await frame();
    }
    await sleep(1.0);
  }
  G.bz.meter = 1; G.bz.ready = true; await sleep(2.5); await log('ready eyeK', G.bz.eyeK);
  await run('a_bone_wave', 'dual/execute', 0);
  await run('b_bone_swing', 'dual/light_a', 0.32);
  key('KeyV'); await sleep(0.12); key('KeyV', false); for (let i = 0; i < 60 && !G.bz.active; i++) await sleep(0.1); await sleep(2.5);
  await log('berserk', G.bz.active);
  await run('c_bz_swing', 'dual/light_a', 0.32);
  await run('d_bz_beam', 'dual/leap', 0.74);
  const pr = perf(2.0); for (let i = 0; i < 3; i++) { G.bz.timer = G.bz.DURATION; P.startAction('dual/light_a'); await sleep(0.65); } await log('perf bz swings', JSON.stringify(await pr));
  await log('programs', progs0, '->', G.renderer.info.programs.length);
}
