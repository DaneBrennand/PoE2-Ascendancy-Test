// occ_yard (16:14): the training yard's broken stumps and avenue columns in the iso cut-away: player placed beyond each
// (column between camera and player) - frames at 0.05 / 0.2 / 0.5 / 1.2 s show the cut sinking in (no one-frame pop);
// then beside (must stay whole). Logs shape counts, auto shapes, errors.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T; const P = G.player, rig = G.rig, W = G.world;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  const errs = []; const oe = console.error; console.error = (...a) => { errs.push(a.join(' ').slice(0, 200)); oe(...a); };
  await sleep(1.5); if (rig.mode !== 'iso') rig.toggleMode(); await sleep(1.0);
  const tp = (x, z) => { const y = W.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z); const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.action = null; P.group.position.copy(p); G.skirt.inited = false; if (G.updateZone) G.updateZone(0, true); };
  const S = W.occShapes; await log('shapes', S.length, 'auto', S.filter((o) => o.noCap).length, 'cyl', S.filter((o) => o.cyl).length);
  const stumps = S.filter((o) => o.cyl && o.r0 === 0.8 && o.y1 - o.y0 < 6);
  const avenue = S.filter((o) => o.cyl && o.r0 === 0.8 && o.y1 - o.y0 > 9 && o.y1 - o.y0 < 10);
  await log('stumps', stumps.length, 'avenue', avenue.length);
  let i = 0;
  for (const c of [...stumps, avenue[2], avenue[5]].filter(Boolean)) {
    // far from it first (uncut), then jump to 3 m beyond it on the camera's line
    const d = G.camera.position.clone().sub(P.pos).setY(0).normalize(), sd = new THREE.Vector3(-d.z, 0, d.x);
    tp(c.x + sd.x * 6, c.z + sd.z * 6); await sleep(1.2);
    tp(c.x - d.x * 3, c.z - d.z * 3);
    for (const [t, tag] of [[0.05, 'a'], [0.2, 'b'], [0.5, 'c'], [1.2, 'd']]) { const t0 = performance.now(); while (performance.now() - t0 < t * 1000 - (tag === 'a' ? 0 : [0, 50, 200, 500][['a', 'b', 'c', 'd'].indexOf(tag)])) await frame(); await cap('c' + i + '_' + tag); }
    tp(c.x + sd.x * 2.6, c.z + sd.z * 2.6); await sleep(1.0); await cap('c' + i + '_beside');
    i++;
  }
  await log('programs', G.renderer.info.programs.length, 'errors', errs.length, errs.slice(0, 3).join(' | '));
  rig.toggleMode();
}
