// perf_shadow: where the shadow pass's GPU time goes - moon map vs key-light map, and how much of the moon map is
// characters (hub idle + boss fight)
import { installProf, helpers } from './perf2_lib.js';
import { lib } from './boss2_lib.js';
export default async function (T) {
  const { G, sleep, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const P = installProf(T), H = helpers(T); G.combat.grace = 99; await sleep(3);
  let sun = null, focus = null; G.scene.traverse((o) => { if (o.isDirectionalLight && o.castShadow) sun = o; if (o.isSpotLight && o.castShadow) focus = o; });
  const tris = (cam) => { let t = 0, n = 0; G.scene.traverseVisible((o) => { if ((o.isMesh) && o.castShadow && o.layers.test(cam.layers)) { n++; const g = o.geometry; t += (g.index ? g.index.count : g.attributes.position.count) / 3; } }); return n + ' casters ' + (t / 1000).toFixed(0) + 'k tris'; };
  const run = async (tag, during) => {
    const a = await P.measure(2, during); sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = false;
    const b = await P.measure(2, during); sun.shadow.autoUpdate = true; focus.shadow.autoUpdate = false; focus.shadow.needsUpdate = false;
    const c = await P.measure(2, during); focus.shadow.autoUpdate = true;
    await log(`SHADOW ${tag} both ${a.gpu.shadow} | spot only ${b.gpu.shadow} | moon only ${c.gpu.shadow} | moon: ${tris(sun.shadow.camera)} | spot: ${tris(focus.shadow.camera)} | map ${sun.shadow.mapSize.x}`);
  };
  await run('hub');
  const L = lib(T); await L.warp(); L.god(true); await sleep(2);
  const B = G.boss; B.pos.set(L.C.x, L.C.y, L.C.z - 4); L.place(L.C.x, L.C.z + 4, Math.PI); await sleep(0.5);
  let k = 0; const atks = ['sweep', 'heaven', 'swoop', 'ire'];
  await run('boss', () => { if (!B.act && !B.ireS) { try { B.force(atks[k++ % atks.length]); } catch (e) {} } });
}
