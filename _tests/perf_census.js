// perf_census: what the scene's draw calls are made of (per top-level group: meshes, materials, geometry sizes)
export default async function (T) {
  const { G, sleep, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  await sleep(3);
  for (const c of G.scene.children) { let n = 0, me = 0; const mats = new Map(), names = new Map(); let vis = 0;
    c.traverse((o) => { n++; if (!(o.isMesh || o.isPoints || o.isLine)) return; me++; let v = true; for (let x = o; x; x = x.parent) if (!x.visible) { v = false; break; } if (v) vis++;
      const mn = Array.isArray(o.material) ? 'multi' : (o.material.name || o.material.type) + (o.material.transparent ? '(T)' : ''); mats.set(mn, (mats.get(mn) || 0) + 1);
      const nm = (o.name || o.type) + ' v' + (o.geometry.attributes.position ? o.geometry.attributes.position.count : 0) + (o.isInstancedMesh ? ' inst' + o.count : '') + (o.castShadow ? ' cs' : ''); names.set(nm, (names.get(nm) || 0) + 1); });
    if (me < 3) continue;
    await log(`GRP ${(c.name || c.type)}#${c.id} pos ${c.position.x.toFixed(1)},${c.position.z.toFixed(1)} obj ${n} drawables ${me} visible ${vis}`);
    await log('   mats: ' + [...mats].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => k + 'x' + v).join(', '));
    await log('   meshes: ' + [...names].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => k + ' x' + v).join(', '));
  }
  const i = G.renderer.info; await log(`calls ${i.render.calls} tris ${i.render.triangles}`);
}
