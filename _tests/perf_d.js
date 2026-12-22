// perf_d: fine CPU breakdown (skirt internals, camera ray, world collide), scene stats, layering fast-skin check
import { installProf, helpers, report } from './perf_lib.js';
export default async function (T) {
  const { G, THREE, sleep, frame, log } = T; const P = installProf(T), H = helpers(T), Pl = G.player, S = G.skirt, bz = G.bz;
  if (Pl.human) { G.char.setHuman(false); await sleep(1); }
  const acc = {}, cnt = {}; const wrap = (o, f, l) => { if (!o || !o[f]) return; const g = o[f]; o[f] = function (...a) { const t = performance.now(); try { return g.apply(this, a); } finally { if (P.on) { acc[l] = (acc[l] || 0) + performance.now() - t; cnt[l] = (cnt[l] || 0) + 1; } } }; };
  for (const f of ['computeRest', 'stepPlates', 'riderRest', 'step', 'writeBones', 'pin', 'barrier', 'plateDepth', 'reset']) wrap(S, f, 'skirt.' + f);
  for (const L of S.legs) wrap(L, 'frame', 'legs.frame');
  wrap(G.world, 'collidePoint', 'world.collidePoint'); wrap(G.rig.ray, 'intersectObjects', 'rig.ray');
  wrap(G.skirt.layering, 'pass', 'layering.pass');
  let nObj = 0, nMesh = 0, nBone = 0; G.scene.traverse((o) => { nObj++; if (o.isMesh) nMesh++; if (o.isBone) nBone++; });
  let wt = 0; for (const m of G.world.meshes) wt += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  await log('scene objects', nObj, 'meshes', nMesh, 'bones', nBone, 'world.meshes', G.world.meshes.length, 'tris', wt, 'solids', G.world.solids.length, 'cloth verts', S.layering.C.ids.length, 'plate verts', S.layering.O.ids.length, 'chains', S.chains.length, 'bodies', S.bodies.length);
  // fast-skin check (new code only)
  const Ly = S.layering; if (Ly.skinPos) { let md = 0; const a = new THREE.Vector3(), b = new THREE.Vector3(), M = new THREE.Matrix4(); Ly.fastPrep(Ly.C);
    const sk = Ly.opaque.skeleton; for (let i = 0; i < Ly.nb; i++) M.multiplyMatrices(sk.bones[i].matrixWorld, sk.boneInverses[i]).toArray(Ly.boneM, i * 16);
    for (const v of Ly.C.ids) { Ly.skinPos(Ly.C, v, a); Ly.skin(Ly.C, v, M); b.fromArray(Ly.C.P0, v * 3).applyMatrix4(M); md = Math.max(md, a.distanceTo(b)); } await log('fast skin max diff (m)', md); }
  { const R = G.rig; let bad = 0, n = 0; const ray = new THREE.Raycaster(); const o = new THREE.Vector3(), d = new THREE.Vector3();
    for (let i = 0; i < 400; i++) { o.set(Pl.pos.x + (Math.random() - 0.5) * 30, Pl.pos.y + Math.random() * 6, Pl.pos.z + (Math.random() - 0.5) * 30); d.set(Math.random() - 0.5, Math.random() - 0.6, Math.random() - 0.5).normalize();
      ray.set(o, d); ray.far = 8; const h = ray.intersectObjects(G.world.meshes, false); const a = h.length ? h[0].distance : Infinity; const b = R.castWorld ? R.castWorld(ray.ray, 8) : a; n++; if (Math.abs(a - b) > 1e-3 && !(a === Infinity && b === Infinity)) bad++; }
    await log('camera ray grid check: mismatches', bad, 'of', n); }
  bz.ready = true; bz.meter = 1; Pl.startAction(Pl.stance + '/berserk', { blendIn: 0.15 }); await sleep(3);
  const keep = () => { if (bz.active) bz.timer = 10; };
  for (const k in acc) delete acc[k];
  const st = await P.measure(4, () => { keep(); H.attackSpam(3, true)(); });
  await report(T, P, 'berserk_attacks_fine', st);
  const nf = st.frames; await log('FINE ms/frame', Object.entries(acc).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${(v / nf).toFixed(3)} (x${(cnt[k] / nf).toFixed(1)})`).join(' '));
}
