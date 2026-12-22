// ready_look: bone form, Berserk NOT ready vs READY - a dual swing (tracer) and the Lunging Strike lance, gameplay + close
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, perf } = T;
  const P = G.player, rig = G.rig, L = G.lunge, progs0 = G.renderer.info.programs.length;
  G.char.setHuman(false); P.human = false; await sleep(2.0);
  const place = (x, z, yaw, camYaw = null, pitch = 0.2) => {
    const y = G.world.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z);
    const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.group.position.copy(p); G.skirt.inited = false;
    rig.yaw = (camYaw ?? yaw) + Math.PI; rig.pitch = pitch;
  };
  const photo = async (tag, tgt, yaw, dist) => { G.photo.enter(); const ph = document.getElementById('photo'); if (ph) ph.style.display = 'none'; const Ph = G.photo; Ph.target.copy(tgt); Ph.dist = dist; Ph.pitch = 0.12; Ph.yaw = yaw; Ph.updateCamera(); await frame(); await cap(tag); G.photo.exit(); };
  const d0 = G.world.dummies[0].pos;
  if (P.stance !== 'dual') { P.trySwap(); await sleep(1.6); }
  async function run(tag) {
    // swing (first light attack), side-on gameplay view, then a close photo mid-swing
    place(d0.x - 2.2, d0.z, Math.PI / 2, Math.PI / 2 + 0.9, 0.18); await sleep(0.8);
    P.startAction('dual/light_a'); let a = P.action, shot = 0;
    for (let f = 0; f < 300 && P.action === a; f++) { if (!shot && a.t >= (a.mv.hits ? a.mv.hits[0][0] + 0.06 : 0.3)) { shot = 1; cap(tag + '_swing'); } else if (shot === 1 && a.t >= (a.mv.hits ? a.mv.hits[0][1] : 0.45)) { shot = 2; await photo(tag + '_swing_close', P.pos.clone().setY(P.pos.y + 1.1), P.yaw + 1.2, 2.6); } await frame(); }
    await photo(tag + '_swing_after', P.pos.clone().setY(P.pos.y + 1.1), P.yaw + 1.2, 2.6);
    await sleep(1.0);
    // lance at the dummy
    place(d0.x - 9, d0.z, Math.PI / 2, Math.PI / 2 + 0.75, 0.15); await sleep(0.8);
    P.startAction('dual/leap'); a = P.action; shot = 0;
    for (let f = 0; f < 400 && P.action === a; f++) { if (!shot && a.t >= 0.72) { shot = 1; cap(tag + '_beam'); } else if (shot === 1 && a.t >= 0.76) { shot = 2; await photo(tag + '_beam_close', L.from.clone().lerp(L.to, 0.45), Math.atan2(L.dir.x, L.dir.z) + 1.35, 3.2); } if (shot === 2 && a.t >= 0.95) { shot = 3; await photo(tag + '_beam_after', L.from.clone().lerp(L.to, 0.45), Math.atan2(L.dir.x, L.dir.z) + 1.35, 3.2); } await frame(); }
    await sleep(1.2);
  }
  G.bz.meter = 0; G.bz.ready = false; await sleep(1.5); await log('notready eyeK', G.bz.eyeK);
  await run('a_notready');
  G.bz.meter = 1; G.bz.ready = true; await sleep(2.5); await log('ready eyeK', G.bz.eyeK, 'formK', G.bz.formK);
  await run('b_ready');
  // frame cost while swinging + casting with the streams live (ready) vs not
  const busy = async (tag) => { place(d0.x - 2.2, d0.z, Math.PI / 2, Math.PI / 2 + 0.9, 0.18); await sleep(0.5); const pr = perf(2.4); for (let i = 0; i < 3; i++) { P.startAction(i === 2 ? 'dual/leap' : 'dual/light_a'); await sleep(0.75); } await log('perf ' + tag, JSON.stringify(await pr)); };
  await busy('ready'); G.bz.meter = 0; G.bz.ready = false; await sleep(1.5); await busy('notready');
  await log('programs', progs0, '->', G.renderer.info.programs.length);
}
