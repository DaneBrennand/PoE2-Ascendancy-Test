// occ_sweep (15:57): iso cut-away around columns - the player stands at several offsets from a column (behind it, beside
// it, past it) so the column sits in front / beside / behind in view. Muted. Logs picked shapes and errors.
export default async function (T) {
  const { G, THREE, sleep, cap, log } = T; const P = G.player, rig = G.rig, W = G.world;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  const errs = []; const oe = console.error; console.error = (...a) => { errs.push(a.join(' ').slice(0, 200)); oe(...a); };
  await sleep(1.5); if (rig.mode !== 'iso') rig.toggleMode();
  const tp = (x, z) => { const y = W.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z); const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.action = null; P.group.position.copy(p); G.skirt.inited = false; if (G.updateZone) G.updateZone(0, true); };
  const cyl = W.occShapes.filter((s) => s.cyl && s.y1 - s.y0 > 4);
  await log('cyl shapes', cyl.length, 'all', W.occShapes.length);
  const picks = [cyl.find((s) => s.fl === 12), cyl.find((s) => !s.fl && s.r0 > 0.9), cyl.find((s) => !s.fl && s.r0 < 0.9)].filter(Boolean);
  let i = 0;
  for (const c of picks) {
    const d = G.camera.position.clone().sub(P.pos).setY(0).normalize(), sd = new THREE.Vector3(-d.z, 0, d.x);
    // f: how far the player stands beyond the column (away from the camera); s: sideways
    for (const [f, s] of [[3, 0], [5, 1.5], [2, 2.5], [0, 3], [-1, 2]]) {
      tp(c.x - d.x * f + sd.x * s, c.z - d.z * f + sd.z * s); await sleep(1.6);
      await log('shot', i, 'col', c.x.toFixed(1), c.z.toFixed(1), 'r0', c.r0, 'fl', c.fl || 0, 'f', f, 's', s, 'picked', G.occLens ? G.occLens.SU.uOccN.value : '?');
      await cap('s' + (i++) + '_f' + f + '_s' + s);
    }
  }
  await log('programs', G.renderer.info.programs.length, 'errors', errs.length, errs.slice(0, 3).join(' | '));
  rig.toggleMode();
}
