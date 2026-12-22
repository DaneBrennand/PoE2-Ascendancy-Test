// Head-locked effect anchors (user 00:34: the glowing eyes drifted against the eye sockets).
// A point given in the BIND pose (e.g. an eye socket centre) is tied to the actual skinned surface around it: the K
// nearest vertices of the mesh that carries it (skull / visor) are skinned on the CPU every frame with the frame's final
// bone matrices, and the point = their centroid + the (small) bind offset from that centroid, carried by the head bone's
// rotation. So the effect follows the socket itself - whatever the head, neck and skin weights do - not a bone that
// the surface only partly follows.
import * as THREE from 'three';

const _v = new THREE.Vector3(), _m3 = new THREE.Matrix3();
export class HeadAnchor {
  // mesh: the SkinnedMesh; pBind: the point in bind (model) space; head: the head bone (carries the offset); k: vertices
  constructor(mesh, pBind, head, k = 12, radius = 0.03) {
    this.mesh = mesh; this.head = head; this.ok = false;
    if (!mesh || !mesh.isSkinnedMesh || !mesh.geometry.attributes.position) return;
    const P = mesh.geometry.attributes.position, n = P.count, cand = [];
    for (let i = 0; i < n; i++) { _v.fromBufferAttribute(P, i).applyMatrix4(mesh.bindMatrix); const d = _v.distanceTo(pBind); if (d < radius * 3) cand.push([d, i]); }
    cand.sort((a, b) => a[0] - b[0]);
    // nearest k, but spread around the point (the socket rim), not all on one side: keep a vertex only if it is not
    // within 4 mm of one already kept
    const pick = [], pts = [];
    for (const [d, i] of cand) { if (pick.length >= k) break; _v.fromBufferAttribute(P, i).applyMatrix4(mesh.bindMatrix); if (pts.some((q) => q.distanceTo(_v) < 0.004)) continue; pick.push(i); pts.push(_v.clone()); }
    if (pick.length < 3) return;
    const c = pts.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(1 / pts.length);
    this.idx = pick;
    // offset centroid -> point, in head-bone space (direction only: rotates with the head)
    const hi = mesh.skeleton.bones.indexOf(head);
    const toHead = hi >= 0 ? new THREE.Matrix4().multiplyMatrices(mesh.skeleton.boneInverses[hi], mesh.bindMatrix) : new THREE.Matrix4();
    this.off = pBind.clone().sub(c).applyMatrix3(_m3.setFromMatrix4(toHead));
    this.ok = true;
  }
  // world position into out (call after the frame's pose is final and the character's world matrices are updated)
  get(out) {
    if (!this.ok) return null;
    out.set(0, 0, 0);
    for (const i of this.idx) { this.mesh.getVertexPosition(i, _v); out.add(_v); }
    out.multiplyScalar(1 / this.idx.length);
    this.mesh.localToWorld(out);
    return out.add(_v.copy(this.off).applyMatrix3(_m3.setFromMatrix4(this.head.matrixWorld)));
  }
}
