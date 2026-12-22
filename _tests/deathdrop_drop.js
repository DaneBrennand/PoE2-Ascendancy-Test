// deathdrop: die in each weapon form, strip from the gameplay cam, settle / rest / restore / shader checks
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
  let cost = 0; { const u = DD.update.bind(DD); DD.update = (dt) => { const a = performance.now(); u(dt); if (DD.released) cost = Math.max(cost, performance.now() - a); }; }
  const run = async (tag) => {
    await sleep(0.8); const before = JSON.stringify(snap()); const n0 = prog(); A.log.length = 0;
    await cap(tag + '_00');
    C.die(new THREE.Vector3(0.8, 0.6, -1.2));
    // contact sheet built in the page (server captures take ~1 s each): 16 crops around the character, full res
    const TIMES = [0, 0.4, 0.6, 0.75, 0.9, 1.0, 1.1, 1.2, 1.3, 1.45, 1.6, 1.75, 1.9, 2.1, 2.5, 3.0];
    const cv = G.renderer.domElement, CW = 520, CH = 360, SW = 1300, SH = 900, sheet = document.createElement('canvas'); sheet.width = CW * 4; sheet.height = CH * 4; const x = sheet.getContext('2d');
    const q = P.pos.clone().setY(P.pos.y + 0.4).project(G.camera), cx = (q.x * 0.5 + 0.5) * cv.width, cy = (0.5 - q.y * 0.5) * cv.height;
    const grab = (i, label) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null; const X = (i % 4) * CW, Y = Math.floor(i / 4) * CH;
      x.drawImage(cv, cx - SW * 0.42, cy - SH * 0.55, SW, SH, X, Y, CW, CH); x.fillStyle = '#fff'; x.font = '20px serif'; x.fillText(label, X + 8, Y + 22); res(); }; });
    const t0 = performance.now(); const el = () => (performance.now() - t0) / 1000;
    for (let i = 0; i < TIMES.length; i++) { while (el() < TIMES[i]) await frame(); await grab(i, el().toFixed(2) + ' s ' + (DD.released ? 'released' : 'held')); }
    while (DD.bodies.some((b) => !b.asleep) && el() < 3.6) await frame();
    await cap(tag + '_settled');
    { const RD = C.ragdoll, out = {}; for (const sm of DD.samples(40) || []) for (const p of sm.pts) for (const b of RD.bodies) {
        const a = b.c0.clone().applyQuaternion(b.q).add(b.x), e = b.c1.clone().applyQuaternion(b.q).add(b.x), ab = e.sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / (ab.lengthSq() || 1)));
        const d = p.distanceTo(a.addScaledVector(ab, t)); if (d < b.r) out[sm.key + ':' + b.k] = Math.max(out[sm.key + ':' + b.k] || 0, +((b.r - d) * 100).toFixed(1)); }
      await log(tag, 'blade inside corpse capsules (cm)', out); }
    await log(tag, 'bodies', DD.bodies.map((b) => b.key + ' asleep=' + b.asleep + ' t=' + b.t.toFixed(2) + ' clear(cm)=' + (b.clearance() * 100).toFixed(1) + ' axisY=' + new THREE.Vector3(0, 1, 0).applyQuaternion(b.q).y.toFixed(2)));
    const P0 = DD.bodies.map((b) => b.group.position.clone()), Q0 = DD.bodies.map((b) => b.group.quaternion.clone()); let dp = 0, da = 0;
    const samples = [];
    for (let s = 0; s < 6 && C.dead; s++) { await sleep(0.5); samples.push(DD.bodies.map((b) => r(b.group.position))); DD.bodies.forEach((b, i) => { dp = Math.max(dp, b.group.position.distanceTo(P0[i])); da = Math.max(da, b.group.quaternion.angleTo(Q0[i])); }); }
    await log(tag, 'rest 3s: max move m', dp, 'max rot rad', da, 'positions', samples.filter((_, i) => i % 2 === 0));
    await log(tag, 'impacts', DD.log);
    await log(tag, 'audio clangs', A.log.filter((e) => e[1] === 'blade_clang_stone').length);
    await new Promise((res) => sheet.toBlob((bl) => fetch('/cap?run=' + T.run + '&name=' + tag + '_sheet.jpg', { method: 'POST', body: bl }).then(res, res), 'image/jpeg', 0.9));
    while (C.dead) await frame(); await sleep(0.3); await cap(tag + '_respawn_fade'); await sleep(1.4); await cap(tag + '_respawn');
    await log(tag, 'restored', JSON.stringify(snap()) === before, 'bodies left', DD.bodies.length, 'dropped flags', meshes().filter((o) => o.userData.dropped).length, 'new programs', prog() - n0);
  };
  await run('dual');
  P.stance = 'gs'; W.setStance('gs', false); W.humanStance('gs', 0);
  await run('mont');
  G.char.setHuman(false); P.stance = 'dual'; W.setStance('dual', false); await sleep(1);
  await log('programs after bone switch', prog());
  await run('bone');
  // stairs and against a wall (human twin swords): no blade point left inside a solid
  G.char.setHuman(true); W.setStance('dual', false); W.humanStance('dual', 0); P.stance = 'dual';
  const Wd = G.world, place = async (x, z) => { P.pos.set(x, Wd.groundAt(x, z).y, z); P.vel.set(0, 0, 0); P.action = null; P.group.position.copy(P.pos); await sleep(1.2); };
  const inside = () => DD.bodies.map((b) => { let n = 0; for (const q of b.pts) { const p = q.l.clone().applyQuaternion(b.q).add(b.x); p.y += 0.012; if (p.y < Wd.floorY || Wd.solids.some((s) => Wd.contactInside(s, p))) n++; } return b.key + ' ' + n + '/' + b.pts.length + ' y=' + b.x.y.toFixed(2) + ' asleep=' + b.asleep; });
  let st = null; for (let z = 39; z > 0 && !st; z -= 0.1) if (Wd.groundAt(-24, z).y > Wd.floorY + 1.2) st = z;
  let wall = null; for (const s of Wd.solids) if (!s.noContact && !s.cyl && !s.hcyl && !s.rise && s.h > 2 && s.y <= Wd.floorY + 0.1 && s.w > 2 && Math.abs(s.yaw) < 0.01 && !wall) { const z = s.z + s.d / 2 + 0.6; if (Wd.groundAt(s.x, z).y < Wd.floorY + 0.05) wall = [s.x, z]; }
  for (const [tag, spot] of [['stairs', st && [-24, st]], ['wall', wall]]) {
    if (!spot) { await log(tag, 'no spot'); continue; }
    await place(...spot); await log(tag, 'at', r(P.pos)); A.log.length = 0;
    C.die(new THREE.Vector3(0.4, 0.5, tag === 'wall' ? -1.6 : 1.2)); await sleep(3.8);
    await log(tag, 'inside solid', inside(), 'clangs', A.log.filter((e) => e[1] === 'blade_clang_stone').length); await cap(tag + '_settled');
    while (C.dead) await frame(); await sleep(1);
  }
  await log('deathDrop.update worst ms', +cost.toFixed(2));
  await log('programs end', prog());
}
