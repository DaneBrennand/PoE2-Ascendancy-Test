// moves: Blade Buff - cast (both stances) in bone form (frost) and Berserk (flame), buffed swings at a dummy, close-ups.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T; const P = G.player, rig = G.rig, BB = G.bladeBuff;
  const progs0 = G.renderer.info.programs.length;
  const plays = {}; if (G.audio && G.audio.play) { const op = G.audio.play.bind(G.audio); G.audio.play = (n, o) => { plays[n] = (plays[n] || 0) + 1; return op(n, o); }; const ol = G.audio.loop.bind(G.audio); G.audio.loop = (k, n, t, o) => { if (t > 0) plays['loop:' + n] = (plays['loop:' + n] || 0) + 1; return ol(k, n, t, o); }; }
  const d0 = G.world.dummies[0].pos;
  const tp = (x, y, z, yaw, camSide = 0.7) => { const p = new THREE.Vector3(x, y, z); const dp = new THREE.Vector3().subVectors(p, P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI - camSide; rig.pitch = 0.08; rig.dist = 2.4; };
  const place = () => { const yaw = 0; tp(d0.x, d0.y - 0, d0.z - 2.0, yaw); P.pos.y = G.world.groundAt(P.pos.x, P.pos.z, 50).y; P.visualY = P.pos.y; };
  const slow = async () => { key('KeyP'); await frame(); await frame(); key('KeyP', false); await frame(); };
  const light = async () => { G.input.mlatch.add(0); await frame(); };
  const seq = async (tag) => {
    place(); await sleep(0.6);
    await log(tag, 'cast', P.buff(), P.action && P.action.key);
    await slow();
    for (const [i, t] of [0.3, 0.6, 0.7, 0.8].entries()) { await sleep(t); await cap(tag + '_cast_' + i); }
    await slow(); await sleep(1.0);
    await log(tag, 'active', BB.active, 'uBuff', BB.k.toFixed(2), 'frost', BB.frost.toFixed(2), 'buffT', P.buffT.toFixed(1));
    await cap(tag + '_idle_coat');
    // swings (slow motion captures mid-swing)
    await slow(); const m0 = BB.marks || 0;
    for (let i = 0; i < 3; i++) { await light(); await sleep(0.9 + i * 0.1); await cap(tag + '_swing_' + i); await sleep(1.2); }
    await slow(); await sleep(0.5);
    await log(tag, 'marks', (BB.marks || 0) - m0, 'dummy hp', JSON.stringify(G.world.dummies[0].hp ?? null));
  };
  await seq('bone_dual');
  P.trySwap(); await sleep(1.2);
  await seq('bone_gs');
  // Berserk
  G.bz.ready = true; key('KeyV'); await frame(); await frame(); key('KeyV', false); await sleep(3.5);
  await log('berserk', G.bz.active, 'frost now', BB.frost.toFixed(2), 'still coated', BB.active);
  await seq('bz_gs');
  P.trySwap(); await sleep(1.2);
  await seq('bz_dual');
  await log('sounds played', JSON.stringify(plays), 'audio', !!G.audio);
  await log('programs', G.renderer.info.programs.length, 'new', G.renderer.info.programs.length - progs0);
}
