// Vertex-level layering guarantee for the pelvis: legs (Pants/Boots) < skirt cloth (BodyDouble) < plates (BodyOpaque).
// The bone-level sim (skirt.js) keeps the layers apart at its joints; between joints (strip edges, vertices between two
// bones, the hip crease where several skin blends meet) a vertex can still end up on the wrong side. After the sim, every
// frame, each relevant vertex is CPU-skinned and corrected in WORLD space, then the correction is written back into the
// mesh's bind-space positions (through the inverse of its own skin matrix), so the GPU skinning, the shadow / depth /
// SSS passes, the debug views and the photo-mode export all see exactly the same corrected surface. No shader changes.
//   1. cloth vertices out of the leg armour volumes (+ clearance)
//   2. cloth vertices that lie under a plate in the authored mesh stay under it (plate point + outward normal, skinned)
//   3. cloth vertices out of the legs again (the legs win: green never shows through blue)
//   4. plate vertices out of the leg armour volumes (green never shows through red)
// Whatever overlap a vertex has with the (approximate) leg volumes in the authored bind pose is allowed, so the rest
// pose is untouched.
import * as THREE from 'three';

const _w = new THREE.Vector3(), _w0 = new THREE.Vector3(), _q = new THREE.Vector3(), _n = new THREE.Vector3(), _t = new THREE.Vector3();
const _M = new THREE.Matrix4(), _Mq = new THREE.Matrix4(), _N3 = new THREE.Matrix3(), _Mid = new THREE.Matrix4(), _acc = new Float64Array(16);

export class Layering {
  constructor(skirt, char) {
    this.skirt = skirt; this.legs = skirt.legs; this.enabled = true;
    char.root.traverse((o) => { if (!o.isSkinnedMesh) return; if (o.name === 'BodyOpaque') this.opaque = o; if (o.name === 'BodyDouble') this.cloth = o; });
    const R = char.meta.plates;
    this.clothMargin = 0.009; this.plateMargin = 0.006; this.underSlack = 0.002;
    const sk = this.opaque.skeleton; this.nb = sk.bones.length; this.boneM = new Float32Array(this.nb * 16);
    const prep = (mesh, ids) => {
      const g = mesh.geometry, P = g.attributes.position; const P0 = Float32Array.from(P.array);
      return { mesh, P, P0, SI: g.attributes.skinIndex, SW: g.attributes.skinWeight, ids, dirty: new Uint8Array(P.count), allow: null };
    };
    this.C = prep(this.cloth, Int32Array.from({ length: this.cloth.geometry.attributes.position.count }, (_, i) => i));
    this.O = prep(this.opaque, Int32Array.from(R.plateVerts));
    this.under = new Map(R.clothUnder.map(([v, pv, b0, x, y, z]) => [v, { pv, b0, n: new THREE.Vector3(x, y, z) }]));   // n: outward (radial) direction in bind space
    this.N0 = this.opaque.geometry.attributes.normal;
    // bind-pose allowances (per vertex, per leg)
    for (const L of this.legs) L.frame(skirt.boneInverse(L.bone).clone().invert());
    const allow = (S, margin) => { const nl = this.legs.length, a = new Float32Array(S.ids.length * nl);
      S.ids.forEach((v, j) => { _w.fromArray(S.P0, v * 3).applyMatrix4(S.mesh.bindMatrix); for (let l = 0; l < nl; l++) a[j * nl + l] = Math.max(0, this.legs[l].depth(_w, margin)); }); return a; };
    this.C.allow = allow(this.C, this.clothMargin); this.O.allow = allow(this.O, this.plateMargin);
  }
  // fast path (perf): world position of vertex v only - the 4 bone transforms applied to the bind-matrix-transformed
  // rest position and blended (12 mults per bone, raw typed arrays). The full skin matrix (skin(), below) is only built
  // for the few vertices that actually need a correction.
  fastPrep(S) {
    if (S.Q0) return; const n = S.P.count, bm = S.mesh.bindMatrix; S.Q0 = new Float32Array(n * 3); S.BI = new Int32Array(n * 4); S.BW = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) { _w.fromArray(S.P0, v * 3).applyMatrix4(bm).toArray(S.Q0, v * 3);
      for (let k = 0; k < 4; k++) { S.BI[v * 4 + k] = S.SI.getComponent(v, k) * 16; S.BW[v * 4 + k] = S.SW.getComponent(v, k); } }
  }
  skinPos(S, v, out) {
    const B = this.boneM, Q = S.Q0, x = Q[v * 3], y = Q[v * 3 + 1], z = Q[v * 3 + 2]; let X = 0, Y = 0, Z = 0, W = 0;
    for (let k = 0; k < 4; k++) { const w = S.BW[v * 4 + k]; if (!w) continue; const o = S.BI[v * 4 + k]; W += w;
      X += w * (B[o] * x + B[o + 4] * y + B[o + 8] * z + B[o + 12]); Y += w * (B[o + 1] * x + B[o + 5] * y + B[o + 9] * z + B[o + 13]); Z += w * (B[o + 2] * x + B[o + 6] * y + B[o + 10] * z + B[o + 14]); }
    W = W || 1; return out.set(X / W, Y / W, Z / W);   // (same as applyMatrix4's divide by the summed weights)
  }
  // world <- bind skin matrix of vertex v (linear blend of bone * boneInverse, times the mesh bind matrix)
  skin(S, v, out) {   // (perf: raw typed arrays, affine rows only, bind matrix skipped when identity)
    this.fastPrep(S); const e = _acc, B = this.boneM; e.fill(0);   // (a typed accumulator: no boxed doubles)
    for (let k = 0; k < 4; k++) { const w = S.BW[v * 4 + k]; if (!w) continue; const o = S.BI[v * 4 + k];
      e[0] += B[o] * w; e[1] += B[o + 1] * w; e[2] += B[o + 2] * w; e[4] += B[o + 4] * w; e[5] += B[o + 5] * w; e[6] += B[o + 6] * w;
      e[8] += B[o + 8] * w; e[9] += B[o + 9] * w; e[10] += B[o + 10] * w; e[12] += B[o + 12] * w; e[13] += B[o + 13] * w; e[14] += B[o + 14] * w; e[15] += w; }
    out.fromArray(e);
    if (S.bmId === undefined) S.bmId = S.mesh.bindMatrix.equals(_Mid);
    return S.bmId ? out : out.multiply(S.mesh.bindMatrix);
  }
  pushLegs(p, S, j, margin) {
    const nl = this.legs.length; let hit = false;
    for (let l = 0; l < nl; l++) hit = this.legs[l].push(p, margin, null, S.allow[j * nl + l]) || hit;
    return hit;
  }
  update() {
    if (!this.enabled) return this.restore();
    const sk = this.opaque.skeleton, B = this.boneM;
    for (let i = 0; i < this.nb; i++) _M.multiplyMatrices(sk.bones[i].matrixWorld, sk.boneInverses[i]).toArray(B, i * 16);
    for (const L of this.legs) L.frame();
    this.pass(this.O, false);   // plates first: the cloth then tucks under the corrected plates
    if (this.cloth.visible) this.pass(this.C, true); else this.restore(this.C);
  }
  pass(S, cloth) {
    const { P, P0, ids } = S; const a = P.array; let changed = false, lo = 1e9, hi = -1; this.fastPrep(S); this.fastPrep(this.O);
    for (let j = 0; j < ids.length; j++) {
      const v = ids[j];
      this.skinPos(S, v, _w0); _w.copy(_w0); let haveM = false;
      let moved = this.pushLegs(_w, S, j, cloth ? this.clothMargin : this.plateMargin);
      if (cloth) {
        const u = this.under.get(v);
        if (u) {   // stays under its plate
          this.skin(this.O, u.pv, _Mq); _q.fromArray(this.O.P.array, u.pv * 3).applyMatrix4(_Mq);   // (corrected plate position: full matrix)
          _n.copy(u.n).applyMatrix3(_N3.setFromMatrix4(_Mq)).normalize();
          const d = _t.subVectors(_w, _q).dot(_n) - (u.b0 + this.underSlack);
          if (d > 0) { _w.addScaledVector(_n, -d); moved = true; if (this.pushLegs(_w, S, j, this.clothMargin)) moved = true; }
        }
      }
      if (moved) {
        // back to bind space through the inverse of the blended skin matrix. Blending bones that point different ways
        // (deep knee / thigh poses) can make it near-singular, and its inverse then turns a millimetre push into metres:
        // such a correction is skipped (the push is tiny, the vertex keeps its authored position this frame)
        if (!haveM) { this.skin(S, v, _M); haveM = true; }
        _t.subVectors(_w, _w0); const tl = _t.length() / (S.bs ||= Math.cbrt(Math.abs(_N3.setFromMatrix4(S.mesh.bindMatrix).determinant())) || 1);   // expected size in bind units
        _N3.setFromMatrix4(_M).invert(); _t.applyMatrix3(_N3);
        this.nMoved = (this.nMoved || 0) + 1; if (!(_t.length() <= tl * 4 + 1e-4)) { _t.set(0, 0, 0); this.nSkipped = (this.nSkipped || 0) + 1; }
        a[v * 3] = P0[v * 3] + _t.x; a[v * 3 + 1] = P0[v * 3 + 1] + _t.y; a[v * 3 + 2] = P0[v * 3 + 2] + _t.z; S.dirty[v] = 1; changed = true; if (v < lo) lo = v; if (v > hi) hi = v;
      } else if (S.dirty[v]) { a[v * 3] = P0[v * 3]; a[v * 3 + 1] = P0[v * 3 + 1]; a[v * 3 + 2] = P0[v * 3 + 2]; S.dirty[v] = 0; changed = true; if (v < lo) lo = v; if (v > hi) hi = v; }
    }
    // (perf3) upload only the span of vertices that changed this frame, not the whole position buffer
    if (changed) { P.clearUpdateRanges(); P.addUpdateRange(lo * 3, (hi - lo + 1) * 3); P.needsUpdate = true; }
  }
  restore(S) {
    for (const T of S ? [S] : [this.C, this.O]) { let c = false; for (const v of T.ids) if (T.dirty[v]) { T.P.array.set(T.P0.subarray(v * 3, v * 3 + 3), v * 3); T.dirty[v] = 0; c = true; } if (c) T.P.needsUpdate = true; }
  }
}
