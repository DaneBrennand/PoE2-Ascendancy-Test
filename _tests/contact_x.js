// contact: blade-vs-world contact (contact.js) - swings into a ruined wall, a column, the floor and the stairs, in the
// form named by the run id (_h human / _b bone / _z Berserk). Slow-motion frame strips around each contact, then a
// close-up of the scuff it left (photo mode).
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T; const P = G.player, rig = G.rig, C = G.contact;
  const progs0 = G.renderer.info.programs.length;
  const form = /_z/.test(T.run) ? 'z' : /_b/.test(T.run) ? 'b' : 'h';
  G.setHumanFx(form === 'h');
  if (form === 'z') { G.bz.ready = true; key('KeyV'); await frame(); await frame(); key('KeyV', false); await sleep(3.8); await log('berserk', G.bz.active); }
  const tp = (x, z, yaw, camYaw, pitch = 0.12, dist = 3.2) => {
    const y = G.world.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z); const dp = new THREE.Vector3().subVectors(p, P.pos);
    rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false;
    rig.yaw = camYaw; rig.pitch = pitch; rig.dist = dist;
  };
  const stance = async (S) => { if (P.stance !== S) { P.trySwap(); await sleep(1.3); } };
  const scene = async (tag, S, move, x, z, yaw, camYaw, pitch, dist) => {
    await stance(S); tp(x, z, yaw, camYaw, pitch, dist); await sleep(0.7);
    const n0 = C.count, l0 = C.log.length; C.dragMin = 1; window.__timeScale = 0.3;
    if (!P.startAction(move)) { await log(tag, 'could not start', move); window.__timeScale = 1; return; }
    const a = P.action; let k = 0;
    for (let f = 0; f < 1500 && P.action === a; f++) {
      if (C.count > n0 && k < 5) { window.__timeScale = 0.035; await cap(`${form}_${tag}_${k}`); k++; if (k === 5) window.__timeScale = 0.3; continue; }   // strip: ~0.04 s of game time apart
      await frame();
    }
    window.__timeScale = 1;
    const ev = C.log.slice(l0);
    await log(tag, move, 'contacts', C.count - n0, 'minDrag', (C.dragMin ?? 1).toFixed(2), 'sound', C.lastSound, JSON.stringify(ev));
    if (!ev.length) { await cap(`${form}_${tag}_none`); return; }
    // close-up of the mark (photo mode freezes the game; the camera looks at the struck surface from its open side,
    // a test lamp held near it - the night scene leaves some faces unlit)
    await sleep(0.3);
    const e = ev[0]; const ph = G.photo; ph.enter();
    ph.target.set(...e.p); const n = e.n; const fl = n[1] > 0.7;
    ph.yaw = fl ? P.yaw + Math.PI + 0.5 : Math.atan2(n[0], n[2]) + 0.35; ph.pitch = fl ? 1.0 : 0.25; ph.dist = 1.1; ph.updateCamera();
    const L = C.lights[0].L; L.position.set(e.p[0] + n[0] * 0.9 + 0.3, e.p[1] + n[1] * 0.9 + 0.5, e.p[2] + n[2] * 0.9); L.color.setRGB(1, 0.95, 0.88); L.distance = 5; L.intensity = 5;
    await sleep(0.5); await cap(`${form}_${tag}_mark`);
    L.intensity = 0; L.distance = 2.6; L.color.set(0xffa456); C.lights[0].i0 = 0;
    ph.exit(); await sleep(0.2);
  };
  // ruined wall (east ruin, its south face at z 36.45, facing the key light) - twin blades, side view
  await scene('wall', 'dual', 'dual/light_a', 11, 37.2, Math.PI, 0.9, 0.12, 3.2);
  // avenue column (x -9, z 15, r 0.78) - greatsword
  await scene('column', 'gs', 'gs/light_a', -9, 13.5, 0, Math.PI - 0.9, 0.15, 3.6);
  // the open terrace floor - a low greatsword lacerate grinding along it
  await scene('floor', 'gs', 'gs/lacerate', -24, 30, 0, Math.PI - 1.2, 0.3, 3.8);
  // the grand stair, swinging up into the steps - twin blades
  await scene('stairs', 'dual', 'dual/light_b', -24, 9.4, Math.PI, 0.9, 0.2, 3.4);
  if (/a\d/.test(T.run)) {   // the Sanctum: a pillar of the ring (round shaft) - greatsword
    G.startWarp(); for (let i = 0; i < 40 && !(G.arena.active && +document.getElementById('veil').style.opacity < 0.05); i++) await sleep(0.5);
    if (G.boss) G.boss.update = () => {};   // (keep the Arbiter out of the shot)
    await scene('pillar', 'gs', 'gs/light_a', -24 + 25.2 - 1.75, -58.6, Math.PI / 2, Math.PI / 2 + Math.PI - 0.9, 0.15, 3.6);
  }
  await log('programs', progs0, '->', G.renderer.info.programs.length);
  await log('perf', JSON.stringify(await T.perf(2)));
}
