// hum_wrist2: candidate smoothings of the blade's path for the light attacks, computed from the clip (character space):
// played (per-joint Catmull-Rom, FK) vs the attachment's char-space rotation re-interpolated as ONE rotation
// (A: Catmull on quaternion components; B: Catmull on rotation vectors about the interval's start key), FK hilt kept
export default async function (T) {
  const { G, THREE, sleep, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const P = G.player; await sleep(2);
  const iR = P.bones.indexOf(G.weapons.handR), iL = P.bones.indexOf(G.weapons.handL), tipLen = 0.83;
  const pose = P.P.tmp2; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), hp = new THREE.Vector3(), sc = new THREE.Vector3();
  const r3 = (v) => [+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)];
  const logq = (q) => { const s = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z), a = 2 * Math.atan2(s, q.w); const k = s > 1e-9 ? a / s : 2; return new THREE.Vector3(q.x * k, q.y * k, q.z * k); };
  const expv = (v) => { const a = v.length(); if (a < 1e-9) return new THREE.Quaternion(); const s = Math.sin(a / 2) / a; return new THREE.Quaternion(v.x * s, v.y * s, v.z * s, Math.cos(a / 2)); };
  const crs = (p0, p1, p2, p3, w) => { const w2 = w * w, w3 = w2 * w; return [-0.5 * w3 + w2 - 0.5 * w, 1.5 * w3 - 2.5 * w2 + 1, -1.5 * w3 + 2 * w2 + 0.5 * w, 0.5 * w3 - 0.5 * w2]; };
  for (const [form, key] of [['human', 'light_a'], ['human', 'light_b'], ['human', 'light_c'], ['bone', 'light_a'], ['bone', 'light_b'], ['bone', 'light_c']]) {
    if (form === 'bone' && P.human) { G.char.setHuman(false); P.human = false; await sleep(1.5); }
    const clip = P.clip(key, 'dual'); if (!clip) { await log('no clip', form, key); continue; }
    for (const [side, ix] of [['r', iR], ['l', iL]]) {
      const KQ = [], KH = [];
      for (let f = 0; f < clip.frames; f++) { clip.sample(f / 30, pose); P.fkMatrix(pose, ix).decompose(hp, q, sc); KQ.push(q.clone()); KH.push(hp.clone()); }
      for (let f = 1; f < KQ.length; f++) if (KQ[f].dot(KQ[f - 1]) < 0) KQ[f].set(-KQ[f].x, -KQ[f].y, -KQ[f].z, -KQ[f].w);
      const out = { played: [], A: [], B: [], C: [] };
      // C: the keys' rotations low-passed (gaussian, sigma 1 key, in rotation-vector space about each key), then as B
      const KS = KQ.map((q0, f) => { const inv = q0.clone().invert(); const v = new THREE.Vector3(); let ws = 0; for (let d = -3; d <= 3; d++) { const k = Math.min(Math.max(f + d, 0), KQ.length - 1), wt = Math.exp(-d * d / 2); v.addScaledVector(logq(inv.clone().multiply(KQ[k])), wt); ws += wt; } return q0.clone().multiply(expv(v.multiplyScalar(1 / ws))); }); const F = clip.frames;
      const g = (i) => Math.min(Math.max(i, 0), F - 1);
      for (let t = 0; t <= clip.dur; t += 1 / 300) {
        clip.sample(t, pose); P.fkMatrix(pose, ix).decompose(hp, q, sc); const H = hp.clone();
        out.played.push(r3(new THREE.Vector3(0, tipLen, 0).applyQuaternion(q).add(H)));
        const f = Math.min(t * 30, F - 1.0001), i1 = Math.floor(f), w = f - i1, c = crs(0, 0, 0, 0, w);
        const Q = [KQ[g(i1 - 1)], KQ[g(i1)], KQ[g(i1 + 1)], KQ[g(i1 + 2)]];
        const qa = new THREE.Quaternion(Q[0].x * c[0] + Q[1].x * c[1] + Q[2].x * c[2] + Q[3].x * c[3], Q[0].y * c[0] + Q[1].y * c[1] + Q[2].y * c[2] + Q[3].y * c[3], Q[0].z * c[0] + Q[1].z * c[1] + Q[2].z * c[2] + Q[3].z * c[3], Q[0].w * c[0] + Q[1].w * c[1] + Q[2].w * c[2] + Q[3].w * c[3]).normalize();
        out.A.push(r3(new THREE.Vector3(0, tipLen, 0).applyQuaternion(qa).add(H)));
        const inv = Q[1].clone().invert(); const v = [0, 1, 2, 3].map((k) => logq(inv.clone().multiply(Q[k])));
        const vb = new THREE.Vector3(); for (let k = 0; k < 4; k++) vb.addScaledVector(v[k], c[k]);
        const qb = Q[1].clone().multiply(expv(vb));
        out.B.push(r3(new THREE.Vector3(0, tipLen, 0).applyQuaternion(qb).add(H)));
        { const Qs = [KS[g(i1 - 1)], KS[g(i1)], KS[g(i1 + 1)], KS[g(i1 + 2)]]; const inv2 = Qs[1].clone().invert(); const vc = new THREE.Vector3(); for (let k = 0; k < 4; k++) vc.addScaledVector(logq(inv2.clone().multiply(Qs[k])), c[k]);
          out.C.push(r3(new THREE.Vector3(0, tipLen, 0).applyQuaternion(Qs[1].clone().multiply(expv(vc))).add(H))); }
      }
      await log('W ' + JSON.stringify({ form, key, side,  keys: KQ.map((qq, f) => r3(new THREE.Vector3(0, tipLen, 0).applyQuaternion(qq).add(KH[f]))), ...out }));
    }
  }
}
