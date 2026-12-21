// flicker2_who: what is drawn at the sanctum floor? Lists every mesh whose world bbox spans the floor level near the
// view, captures the view with the floor disc hidden, logs the floor material's program per frame around events.
export default async function (T) {
  const { G, THREE, sleep, log, frame, cap, run } = T;
  const gl = G.renderer.getContext();
  if (G.boss) { G.boss.intro = () => {}; G.boss.reset(); }
  const pl = G.player; pl.group.visible = false;
  const C = { x: -24, z: -58.6 };
  const x = C.x, z = C.z + 8; pl.pos.set(x, 0, z); pl.vel.set(0, 0, 0); pl.group.position.copy(pl.pos); G.rig.pivot.set(x, 1.82, z); G.rig.anchor.set(x, 1.82, z); G.rig.yaw = 0; G.rig.pitch = 0.25; G.updateZone(0, true);
  await sleep(2.0); const rigU = G.rig.update; G.rig.update = () => {};
  const bb = new THREE.Box3(); const hits = [];
  G.scene.traverse((o) => { if (!(o.isMesh || o.isPoints)) return; if (!o.geometry) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    if (bb.min.y < 0.1 && bb.max.y > -0.1 && bb.min.x < C.x + 2 && bb.max.x > C.x - 2 && bb.min.z < C.z + 4 && bb.max.z > C.z - 4) {
      const m = Array.isArray(o.material) ? o.material[0] : o.material; let vis = true; for (let p = o; p; p = p.parent) if (!p.visible) vis = false;
      hits.push([o.id, o.name, o.type, m && m.type, m && m.name, vis, o.frustumCulled, o.renderOrder, bb.min.toArray().map((v) => +v.toFixed(3)).join(','), bb.max.toArray().map((v) => +v.toFixed(3)).join(','), o.geometry.attributes.position.count, o === G.arena.floor ? 'ARENAFLOOR' : '', m && m.transparent, m && m.depthWrite, m && m.polygonOffset]); } });
  for (const h of hits) await log('MESH', JSON.stringify(h));
  const props = G.renderer.properties.get(G.arena.floorMat);
  const progs = () => { const p = G.renderer.properties.get(G.arena.floorMat); return (p.currentProgram ? p.currentProgram.id : -1) + ' n=' + (p.programs ? p.programs.size : 0) + ' keys=' + (p.programs ? [...p.programs.keys()].map((k) => k.length + ':' + k.slice(-60)).join(' ;; ') : ''); };
  for (let f = 0; f < 30; f++) { await frame(); if (f % 3 === 0) await log('F', f, progs()); }
  await cap('floor_on');
  G.arena.floor.visible = false; await frame(); await frame(); await cap('floor_off'); await frame(); await cap('floor_off2');
  G.arena.floor.visible = true; await frame();
  // ALL candidate meshes except the arena floor hidden
  const hidden = []; G.scene.traverse((o) => { if ((o.isMesh) && o !== G.arena.floor && hits.find((h) => h[0] === o.id) && o.visible) { hidden.push(o); o.visible = false; } });
  await frame(); await frame(); await cap('only_floor'); for (const o of hidden) o.visible = true;
  G.rig.update = rigU; pl.group.visible = true;
}
