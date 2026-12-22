// deathdrop: stairs / wall settle
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T;
  const W = G.weapons, DD = G.deathDrop, P = G.player, C = G.combat, A = G.audio;
  const r = (v) => [v.x, v.y, v.z].map((a) => +a.toFixed(4));
  const prog = () => G.renderer.info.programs.length;
  try { await A.ctx.resume(); } catch (e) {}
  if (A.log === undefined || A.log === null) A.log = [];
  await sleep(1.5); await log('programs start', prog(), 'audio', A.ok, A.ctx && A.ctx.state, 'clang', A.has('blade_clang_stone'), 'pos', r(P.pos));
  const meshes = () => [...Object.values(W.items), ...Object.values(W.hitems).flat()];
  const snap = () => meshes().map((o) => [o.parent && o.parent.name, o.visible]);
  // stairs and against a wall (human twin swords): no blade point left inside a solid
  G.char.setHuman(true); W.setStance('dual', false); W.humanStance('dual', 0); P.stance = 'dual';
  const Wd = G.world, place = async (x, z) => { P.pos.set(x, Wd.groundAt(x, z).y, z); P.vel.set(0, 0, 0); P.action = null; P.group.position.copy(P.pos); await sleep(1.2); };
  const inside = () => DD.bodies.map((b) => { let n = 0; for (const q of b.pts) { const p = q.l.clone().applyQuaternion(b.q).add(b.x); p.y += 0.012; if (p.y < Wd.floorY || Wd.solids.some((s) => Wd.contactInside(s, p))) n++; } return b.key + ' ' + n + '/' + b.pts.length + ' y=' + b.x.y.toFixed(2) + ' asleep=' + b.asleep; });
  let st = null; for (let z = 39; z > 0 && !st; z -= 0.1) if (Wd.groundAt(-24, z).y > Wd.floorY + 1.2) st = z;
  let wall = null; for (const s of Wd.solids) if (!s.noContact && !s.cyl && !s.hcyl && !s.rise && s.h > 2 && s.y <= Wd.floorY + 0.1 && s.w > 2 && Math.abs(s.yaw) < 0.01 && !wall) { const z = s.z + s.d / 2 + 0.6; if (Wd.groundAt(s.x, z).y < Wd.floorY + 0.05) wall = [s.x, z]; }
  for (const [tag, spot] of [['stairs', st && [-24, st]], ['wall', wall]]) {
    if (!spot) { await log(tag, 'no spot'); continue; }
    await place(...spot); await log(tag, 'at', r(P.pos)); A.log.length = 0;
    C.die(new THREE.Vector3(0.4, 0.5, tag === 'wall' ? -1.6 : 1.2)); const mv = [];
    for (let k = 0; k < 16; k++) { await sleep(0.3); mv.push(DD.bodies.map((b) => b.asleep ? 'z' : b.v.length().toFixed(3) + '/' + b.w.length().toFixed(2) + '/' + b.x.y.toFixed(3)).join(' ')); }
    await log(tag, 'v/w/y each 0.3s', mv);
    await log(tag, 'inside solid', inside(), 'clangs', A.log.filter((e) => e[1] === 'blade_clang_stone').length); await cap(tag + '_settled');
    while (C.dead) await frame(); await sleep(1);
  }
  await log('programs end', prog());
}
