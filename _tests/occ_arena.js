// occ_arena: (15:24) the Sanctum's pillars in the isometric cut (registered cap shapes, gold capitals cut too) and the
// bloom on a righteous-fire brazier (round, no square). Muted. Errors logged.
export default async function (T) {
  const { G, THREE, sleep, cap, log } = T; const P = G.player, rig = G.rig, W = G.world;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  const errs = []; const oe = console.error; console.error = (...a) => { errs.push(a.join(' ').slice(0, 200)); oe(...a); };
  await sleep(1.5); if (rig.mode !== 'iso') rig.toggleMode();
  const tp = (x, z) => { const y = W.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z); const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.action = null; P.group.position.copy(p); G.skirt.inited = false; if (G.updateZone) G.updateZone(0, true); };
  const pil = W.occShapes.filter((s) => s.fl === 12 && s.y1 - s.y0 > 8);
  await log('arena pillars registered', pil.length);
  for (let i = 0; i < 2 && i < pil.length; i++) {
    const c = pil[i * 3]; const d = G.camera.position.clone().sub(P.pos).setY(0).normalize();
    tp(c.x - d.x * 4.5, c.z - d.z * 4.5); await sleep(2.5); await cap('pillar_' + i);
  }
  await log('programs', G.renderer.info.programs.length, 'errors', errs.length, errs.slice(0, 3).join(' | '));
  rig.toggleMode();
}
