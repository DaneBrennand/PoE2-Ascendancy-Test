// gold_coal: (15:28) the worn gold (brazier bowls, Sanctum capitals / balustrade caps) and the burning coal beds - close
// views of a staircase brazier and a Sanctum brazier. Muted.
export default async function (T) {
  const { G, THREE, sleep, cap, log } = T; const P = G.player, rig = G.rig, M = G.MAP;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  await sleep(1.5);
  const up = rig.update.bind(rig);
  const set = (fn) => { rig.update = (...a) => { up(...a); fn(G.camera); G.camera.updateMatrixWorld(); }; };
  const bx = M.X0 - 15.6, bz = M.stair.zFoot + 1.6, by = M.F + 1.7;
  set((c) => { c.position.set(bx + 1.6, by + 1.6, bz + 1.8); c.lookAt(bx, by, bz); }); await sleep(1.2); await cap('stairs_brazier');
  const ar = G.arena || (window.GAME && window.GAME.arena);
  const b = ar && ar.braziers ? ar.braziers[0] : null;
  if (b) { if (G.updateZone) { P.pos.set(b.x + 3, b.y - 1.75, b.z + 3); G.updateZone(0, true); }
    set((c) => { c.position.set(b.x + 1.7, b.y + 1.4, b.z + 1.9); c.lookAt(b.x, b.y - 0.1, b.z); }); await sleep(2.0); await cap('arena_brazier');
    set((c) => { c.position.set(b.x + 4.5, b.y + 2.5, b.z + 5); c.lookAt(b.x, b.y - 1.2, b.z); }); await sleep(0.8); await cap('arena_wide'); }
  rig.update = up;
  await log('programs', G.renderer.info.programs.length, 'arena', !!ar);
}
