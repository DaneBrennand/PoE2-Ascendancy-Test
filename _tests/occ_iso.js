// occ_iso: (14:31-14:41) isometric camera near columns / walls / the portico roof: tall stone on the camera's side crumbles
// down to the clearance line (~3.4 m above the feet), nothing below it, nothing beyond the player. Muted. Captures + programs.
export default async function (T) {
  const { G, THREE, sleep, cap, log } = T; const P = G.player, rig = G.rig, W = G.world;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true); G.combat.grace = 99;
  const progs0 = G.renderer.info.programs.length;
  await sleep(1.5); if (rig.mode !== 'iso') rig.toggleMode(); await sleep(1.5);
  const tp = (x, z) => { const y = W.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z); const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.action = null; P.group.position.copy(p); G.skirt.inited = false; };
  const toCam = () => { const v = G.camera.position.clone().sub(P.pos); v.y = 0; return v.normalize(); };
  const cols = W.solids.filter((s) => s.cyl && s.h > 8);
  const pick = (near) => cols.slice().sort((a, b) => Math.hypot(a.x - near.x, a.z - near.z) - Math.hypot(b.x - near.x, b.z - near.z))[0];
  const spots = [ [G.MAP.X0 + 10.6, -11.2], [G.MAP.X0 - 30, 20], [G.MAP.X0 + 40, 10] ];
  let i = 0;
  for (const [x, z] of spots) {
    const c = pick({ x, z }); const d = toCam();
    tp(c.x - d.x * 3.0, c.z - d.z * 3.0); await sleep(2.2); await cap('col_' + i);
    i++;
  }
  { tp(G.MAP.X0 + 3, -12.5); await sleep(2.2); await cap('portico'); }
  { tp(G.MAP.X0 + 9, -7.0); await sleep(2.2); await cap('stairs_top'); tp(G.MAP.X0 + 10, G.MAP.stair.zFoot - 6); await sleep(2.2); await cap('stairs_mid'); }
  // a wall: the temple facade from inside (doorway side), player 2.5 m in from the wall, away from the camera
  { const d = toCam(); tp(G.MAP.X0 + 14 - d.x * 1.5, G.MAP.doorZ - 3.0 - d.z * 1.5); await sleep(2.2); await cap('wall'); }
  await log('programs new', G.renderer.info.programs.length - progs0, 'total', G.renderer.info.programs.length, 'iso', rig.mode, rig.modeBlend.toFixed(2));
  rig.toggleMode();
}
