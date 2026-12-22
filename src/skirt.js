// Skirt cloth + hip/pelvis plate armour for the player (position-based, fixed 90 Hz).
//
// Layering (the authored A-pose mesh): legs (Pants/Boots) < skirt cloth (BodyDouble) < hip/pelvis plates (BodyOpaque).
// The plate rig comes from assets/plates.json (tools/build_plates.py, measured on the mesh):
//  - Plate bodies: each side tasset is two rigid bodies on their own joints (upper scales hinged at the belt, the big
//    lower scale hinged at its top edge, which sits OUTSIDE the scale above it); the centre-front stack is the skirt_11
//    chain, one rigid segment per joint. No plate is skinned to a thigh any more: plates are armour, the thighs PUSH them.
//    Each body is a heavy pendulum (tip particle: inertia, damping, spring back to the authored pose, swing limit, never
//    swings in through the scale/cloth under it) and is collided against the real leg armour through its inner-surface
//    samples AND every piece of cloth riding under it - so whatever pushes the cloth pushes the plate over it.
//  - Cloth: the chain joints under a plate ride on that plate (rigid in its frame: the cloth slides out from under the
//    plate exactly as modelled), the rest is the verlet cloth: inertia, shape memory (firm at the waist, loose at the
//    hem), inextensible chains, ring limits between strips, leg-armour collision (joints + the midpoints between strips
//    and along strips, so a knee spike can't slip between two strips), a barrier that keeps the cloth INSIDE the plates
//    while it is still under them, and world collision (ground / stairs) with friction.
//  - Leg armour volumes are radius profiles r(s, theta) around each thigh / shin / foot, built from the Pants + Boots
//    vertices (knee spikes and guards included) - not hand-sized capsules.
// Rest pose = the authored shape. Bones are written as a minimal swing from their rest orientation (no twist / flips).
import * as THREE from 'three';
import { Layering } from './layering.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
const _la = new THREE.Vector3(), _lb = new THREE.Vector3(), _lc = new THREE.Vector3(), _ld = new THREE.Vector3();
const _m2 = new THREE.Matrix4(), _sc = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _wbD = new THREE.Quaternion(), _wbP = new THREE.Quaternion();

// ------------------------------------------------------------------------------------------- leg armour volume
class LegVolume {
  constructor(def, bone) {
    Object.assign(this, { bone, ns: def.ns, nt: def.nt, smin: def.smin, smax: def.smax });
    this.o = new THREE.Vector3().fromArray(def.o); this.u = new THREE.Vector3().fromArray(def.u);
    this.e1 = new THREE.Vector3().fromArray(def.e1); this.e2 = new THREE.Vector3().fromArray(def.e2);
    this.r = Float32Array.from(def.r); this.rmax = Math.max(...def.r);
    this.M = new THREE.Matrix4(); this.Mi = new THREE.Matrix4(); this.c = new THREE.Vector3(); this.bound = 0;
  }
  frame(W) {   // per update: bone frame (bone-local == bind-local of the segment); W: an explicit (e.g. bind) matrix
    this.M.copy(W || this.bone.matrixWorld); this.Mi.copy(this.M).invert();
    this.c.copy(this.o).addScaledVector(this.u, (this.smin + this.smax) / 2).applyMatrix4(this.M);
    this.bound = Math.hypot((this.smax - this.smin) / 2, this.rmax);
    // (perf) flat copies for the per-point tests below (no Vector3 / Matrix4 calls per point: ~10k tests a frame)
    if (!this.me) { this.me = new Float64Array(16); this.mi = new Float64Array(16); this.k = new Float64Array(12); }
    this.me.set(this.M.elements); this.mi.set(this.Mi.elements);
    const k = this.k; k[0] = this.o.x; k[1] = this.o.y; k[2] = this.o.z; k[3] = this.u.x; k[4] = this.u.y; k[5] = this.u.z;
    k[6] = this.e1.x; k[7] = this.e1.y; k[8] = this.e1.z; k[9] = this.e2.x; k[10] = this.e2.y; k[11] = this.e2.z;
  }
  radius(s, th) {
    const ns = this.ns, nt = this.nt;
    let fs = (s - this.smin) / (this.smax - this.smin) * ns - 0.5; fs = Math.max(0, Math.min(ns - 1, fs));
    const ft = (th + Math.PI) / (2 * Math.PI) * nt - 0.5;
    const s0 = Math.floor(fs), s1 = Math.min(ns - 1, s0 + 1), ws = fs - s0;
    const t0f = Math.floor(ft), wt = ft - t0f, t0 = ((t0f % nt) + nt) % nt, t1 = (t0 + 1) % nt, R = this.r;
    return (R[s0 * nt + t0] * (1 - wt) + R[s0 * nt + t1] * wt) * (1 - ws) + (R[s1 * nt + t0] * (1 - wt) + R[s1 * nt + t1] * wt) * ws;
  }
  // how deep p is inside the armour + margin (<= 0: outside)
  depth(p, margin, allow = 0) {
    const cx = p.x - this.c.x, cy = p.y - this.c.y, cz = p.z - this.c.z, bm = this.bound + margin;
    if (cx * cx + cy * cy + cz * cz > bm * bm) return 0;
    const m = this.mi, k = this.k, px = p.x, py = p.y, pz = p.z;
    const lx = m[0] * px + m[4] * py + m[8] * pz + m[12] - k[0], ly = m[1] * px + m[5] * py + m[9] * pz + m[13] - k[1], lz = m[2] * px + m[6] * py + m[10] * pz + m[14] - k[2];
    const s = lx * k[3] + ly * k[4] + lz * k[5]; const over = s < this.smin ? this.smin - s : s > this.smax ? s - this.smax : 0;
    if (over > margin) return 0;
    const rx = lx - k[3] * s, ry = ly - k[4] * s, rz = lz - k[5] * s;
    return this.radius(s, Math.atan2(rx * k[9] + ry * k[10] + rz * k[11], rx * k[6] + ry * k[7] + rz * k[8])) + margin - over * 1.5 - allow - Math.sqrt(rx * rx + ry * ry + rz * rz);
  }
  // pushes p (world) out of the armour + margin; returns true if it moved. `out` (optional) receives the push.
  push(p, margin, out, allow = 0) {
    const cx = p.x - this.c.x, cy = p.y - this.c.y, cz = p.z - this.c.z, bm = this.bound + margin;
    if (cx * cx + cy * cy + cz * cz > bm * bm) return false;
    const m = this.mi, k = this.k, px = p.x, py = p.y, pz = p.z;
    const lx = m[0] * px + m[4] * py + m[8] * pz + m[12] - k[0], ly = m[1] * px + m[5] * py + m[9] * pz + m[13] - k[1], lz = m[2] * px + m[6] * py + m[10] * pz + m[14] - k[2];
    const s = lx * k[3] + ly * k[4] + lz * k[5]; const over = s < this.smin ? this.smin - s : s > this.smax ? s - this.smax : 0;
    if (over > margin) return false;
    let rx = lx - k[3] * s, ry = ly - k[4] * s, rz = lz - k[5] * s; const r = Math.sqrt(rx * rx + ry * ry + rz * rz);
    const th = Math.atan2(rx * k[9] + ry * k[10] + rz * k[11], rx * k[6] + ry * k[7] + rz * k[8]);
    const lim = this.radius(s, th) + margin - over * 1.5 - allow;   // tapered past the ends
    if (r >= lim || lim <= 0) return false;
    if (r < 1e-5) { rx = k[6]; ry = k[7]; rz = k[8]; } else { rx /= r; ry /= r; rz /= r; }
    const qx = k[0] + k[3] * s + rx * lim, qy = k[1] + k[4] * s + ry * lim, qz = k[2] + k[5] * s + rz * lim, e = this.me;
    const nx = e[0] * qx + e[4] * qy + e[8] * qz + e[12], ny = e[1] * qx + e[5] * qy + e[9] * qz + e[13], nz = e[2] * qx + e[6] * qy + e[10] * qz + e[14];
    if (out) { out.x += nx - px; out.y += ny - py; out.z += nz - pz; }
    p.x = nx; p.y = ny; p.z = nz; return true;
  }
}

// ------------------------------------------------------------------------------------------- body anchors
// A rigid frame that follows the body surface under a point: the skinning blend (bone weights of the Pants vertices
// under it) of position + orientation. Cloth roots and plate hinges ride on it, so over the hip joint everything moves
// with the leg/pelvis blend exactly like the layers skinned there.
class Anchor {
  constructor(list, q, skirt, byName) {
    this.q = q.clone(); this.items = list.map(([n, w]) => ({ bone: byName.get(n), w, inv: null })).filter((e) => e.bone);
    for (const e of this.items) e.inv = skirt.boneInverse(e.bone);
    this.F = new THREE.Matrix4(); this._p = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._t = new THREE.Vector3(); this._r = new THREE.Quaternion();
  }
  // bind -> world rigid transform for the current pose
  frame() {
    const pos = this._p.set(0, 0, 0), Q = this._q.set(0, 0, 0, 0); let first = null;
    for (const e of this.items) {
      _m.multiplyMatrices(e.bone.matrixWorld, e.inv);
      pos.addScaledVector(this._t.copy(this.q).applyMatrix4(_m), e.w);
      this._r.setFromRotationMatrix(_m); if (!first) first = this._r.clone(); else if (first.dot(this._r) < 0) this._r.set(-this._r.x, -this._r.y, -this._r.z, -this._r.w);
      Q.x += this._r.x * e.w; Q.y += this._r.y * e.w; Q.z += this._r.z * e.w; Q.w += this._r.w * e.w;
    }
    Q.normalize();
    this.F.makeRotationFromQuaternion(Q); const o = this._t.copy(this.q).applyQuaternion(Q); this.F.setPosition(pos.sub(o));
    return this.F;
  }
}
// sets a bone's local transform so that its world matrix is W
function setWorld(bone, W) { _m.copy(bone.parent.matrixWorld).invert().multiply(W); _m.decompose(bone.position, bone.quaternion, _sc); bone.updateMatrixWorld(true); }

// ------------------------------------------------------------------------------------------- rigid plate body
class PlateBody {
  constructor(def, bone, parentBody, skirt) {
    this.def = def; this.bone = bone; this.parentBody = parentBody; this.name = def.name; this.kind = def.kind;
    const bi = skirt.boneInverse(bone); this.bindInv = bi; this.bindW = bi.clone().invert();
    const toLocal = (v) => new THREE.Vector3().fromArray(v).applyMatrix4(bi);
    this.tipL = toLocal(def.tip); this.len = this.tipL.length();
    this.samples = def.samples.map(toLocal); this.clothSamples = (def.clothSamples || []).map(toLocal);
    this.anchor = def.anchor ? new Anchor(def.anchor, new THREE.Vector3().fromArray(def.pivot), skirt, skirt._byName) : null;
    this.hinge = new THREE.Vector3(); this.Qdyn = new THREE.Quaternion();
    this.restLocalQ = bone.quaternion.clone(); this.restLocalP = bone.position.clone();
    this.riders = [];   // cloth joints riding under this plate: { ch, k, L (bone-local) }
    this.p = new THREE.Vector3(); this.prev = new THREE.Vector3(); this.rest = new THREE.Vector3(); this.restDir = new THREE.Vector3();
    this.Qw = new THREE.Quaternion(); this.QrestW = new THREE.Quaternion(); this.P = new THREE.Vector3(); this.out = new THREE.Vector3();
    this.limit = def.kind === 'side' ? 0.95 : 1.15; this.roll = 0;
    this.rolls = def.kind === 'side' ? [0] : [0, 0.12, -0.12, 0.24, -0.24, 0.36, -0.36, 0.5, -0.5];
  }
  // rest (authored) world frame for the current parent pose
  restFrame() {
    if (this.anchor) setWorld(this.bone, _m2.multiplyMatrices(this.anchor.frame(), this.bindW));
    else { this.bone.quaternion.copy(this.restLocalQ); this.bone.position.copy(this.restLocalP); this.bone.updateMatrixWorld(true); }
    this.bone.getWorldPosition(this.P); this.bone.getWorldQuaternion(this.QrestW);
    this.rest.copy(this.tipL).applyQuaternion(this.QrestW).add(this.P);
    this.restDir.subVectors(this.rest, this.P).normalize();
    // outward (away from the body axis), horizontal, at the tip: the plate may swing out freely, never in
    this.out.copy(this.restDir).setY(0); const hip = this.hipPos;
    _a.subVectors(this.rest, hip).setY(0); if (_a.lengthSq() > 1e-6) this.out.copy(_a); this.out.normalize();
    // hinge: the axis that swings the plate's free edge straight out (forward for the front stack, sideways for the tassets)
    this.hinge.crossVectors(this.restDir, this.out).normalize();
  }
  // world orientation from the tip particle: minimal swing from the rest direction
  orient() { _a.subVectors(this.p, this.P).normalize(); this.Qw.setFromUnitVectors(this.restDir, _a).multiply(this.QrestW); }
  writeBone() {
    const pq = this.bone.parent.getWorldQuaternion(_q3);
    const lp = _a.copy(this.P); this.bone.parent.worldToLocal(lp);
    this.bone.quaternion.copy(pq.invert().multiply(this.Qw)); this.bone.position.copy(lp); this.bone.updateMatrixWorld(true);
  }
  world(L, out) { return out.copy(L).applyQuaternion(this.Qw).add(this.P); }
  // world <-> the plate's bind (A-pose) space, following its current frame
  toBind(p, out) { return out.copy(p).sub(this.P).applyQuaternion(_q2.copy(this.Qw).invert()).applyMatrix4(this.bindW); }
  fromBind(x, out) { return this.world(out.copy(x).applyMatrix4(this.bindInv), out); }
}

export class Skirt {
  constructor(char, world) {
    this.world = world; this.enabled = true; this.char = char;
    const names = char.meta.joints; const J = (n) => char.bones[names.indexOf(n)];
    this.hip = J('hip_jntBnd');
    // heavy armoured cloth: lags the body (inertia), strongly damped (no jelly), full gravity, gentle shape-memory at the hem
    this.params = { inertia: 0.7, damping: 0.93, airDrag: 2.5, gravity: 9.8, stiffTop: 45, stiffBottom: 2.2, ringSlack: 1.12, ringMin: 0.6, radius: 0.036, friction: 0.85, iterations: 6, maxStep: 0.05, maxBend: 1.1,
      // plates: heavy rigid pendulums, pushed by the legs; cloth riding under a plate keeps this clearance from the leg armour
      plateInertia: 0.8, plateStiff: 16, plateDamp: 0.9, plateMargin: 0.008, clothMargin: 0.014 };
    this.buildPlateRig(char);
    this.chains = char.meta.skirt.map((c, ci) => {
      const bones = c.joints.map((j) => char.bones[j]);
      return { ci, bones, n: bones.length, dangle: !!c.dangle, plate: ci === this.plateChain, restLocalP: bones.map((b) => b.position.clone()), restLocalQ: bones.map((b) => b.quaternion.clone()),
        p: bones.map(() => new THREE.Vector3()), prev: bones.map(() => new THREE.Vector3()), rest: bones.map(() => new THREE.Vector3()),
        restQ: bones.map(() => new THREE.Quaternion()), len: bones.map((b, k) => (k ? b.position.length() : 0)),
        pin: bones.map(() => 0), rider: bones.map(() => null), barrier: null };
    });
    // cloth under the plates: rides on its plate (pin weight from how deep under the plate it is)
    for (const cv of char.meta.plates.cover) {
      const ch = this.chains[cv.chain], body = this.bodyByName[cv.body]; if (!ch || !body) continue;
      const j = char.meta.skirt[cv.chain].joints[cv.k];
      const L = new THREE.Vector3().fromArray(char.meta.bindWorld[j], 12).applyMatrix4(this.boneInverse(body.bone));
      const r = { ch, k: cv.k, L, pin: cv.pin }; ch.rider[cv.k] = { body, L }; ch.pin[cv.k] = cv.pin; body.riders.push(r);
      // barrier: the lowest covered point of each strip - the plate's inner face there and its bottom edge (plate bind space)
      if (!ch.barrier || cv.k > ch.barrier.k) {
        const s = new THREE.Vector3().fromArray(cv.surf), n = new THREE.Vector3().fromArray(cv.n);
        const jb = char.meta.skirt[cv.chain].joints.map((jj) => new THREE.Vector3().fromArray(char.meta.bindWorld[jj], 12));
        ch.barrier = { k: cv.k, body, s, n, yb: cv.bottom, restE: jb.map((x) => _a.subVectors(x, s).dot(n)) };
      }
    }
    this.legs = char.meta.plates.legs.map((d) => new LegVolume(d, J(d.bone)));
    // strip roots (waist): anchored to the body under them
    for (const ch of this.chains) { const a = char.meta.plates.anchors[ch.bones[0].name]; if (!a || ch.plate) continue;
      const j = char.meta.skirt[ch.ci].joints[0]; ch.bindW0 = new THREE.Matrix4().fromArray(char.meta.bindWorld[j]);
      ch.anchor = new Anchor(a, new THREE.Vector3().setFromMatrixPosition(ch.bindW0), this, this._byName); }
    this.hipPrev = new THREE.Vector3(); this.inited = false; this.acc = 0;
    this.ring = [];
    this.allowances(char);
    this.layering = new Layering(this, char);   // vertex-level layering guarantee, after the sim each frame
  }
  // The leg volumes are radius profiles: near the hip they can overlap the authored layers slightly where the mesh is not
  // star-shaped around the bone. Whatever overlap a probe point has in the authored bind pose is the model's own error,
  // not a contact, so it is allowed (per point, per leg): the rest pose is exactly the authored one.
  allowances(char) {
    const legs = this.legs, P = this.params;
    for (const L of legs) L.frame(this._inv.get(L.bone).clone().invert());
    const allow = (pb, margin) => Float32Array.from(legs, (L) => Math.max(0, L.depth(pb, margin)));
    for (const b of this.bodies) {
      const bw = b.bindW;
      b.allowS = b.samples.map((L) => allow(_d.copy(L).applyMatrix4(bw), P.plateMargin));
      b.allowC = b.clothSamples.map((L) => allow(_d.copy(L).applyMatrix4(bw), P.clothMargin));
    }
    const bindP = (ch) => char.meta.skirt[ch.ci].joints.map((j) => new THREE.Vector3().fromArray(char.meta.bindWorld[j], 12));
    // cloth: only up at the hip (where the profiles are approximate); further down the legs are exact and the cloth keeps
    // its full clearance
    const zero = new Float32Array(legs.length);
    const callow = (x) => (x.y > 0.86 ? allow(x, P.radius) : zero);
    for (const ch of this.chains) { ch.bind = bindP(ch); ch.allow = ch.bind.map(callow); ch.allowMid = ch.bind.map((x, k) => (k ? callow(_d.addVectors(x, ch.bind[k - 1]).multiplyScalar(0.5).clone()) : null)); }
    this._ringAllow = (r) => r.allow || (r.allow = callow(_d.addVectors(r.A.bind[r.k], r.B.bind[r.k]).multiplyScalar(0.5).clone()));
  }
  boneInverse(bone) { return this._inv.get(bone); }
  // ----------------------------------------------------------------------------------------- plate rig (once, at load)
  // New joints for the side tassets, re-skin the plates (rigid, no thigh share) and the cloth's waist band, and extend
  // the skeletons of the two meshes that use them. Shader programs are unaffected (bones live in a texture).
  buildPlateRig(char) {
    const R = char.meta.plates, names = char.meta.joints;
    let opaque = null, dbl = null; char.root.traverse((o) => { if (!o.isSkinnedMesh) return; if (o.name === 'BodyOpaque') opaque = o; if (o.name === 'BodyDouble') dbl = o; });
    const base = opaque.skeleton; this._inv = new Map(); base.bones.forEach((b, i) => this._inv.set(b, base.boneInverses[i]));
    const byName = new Map(base.bones.map((b) => [b.name, b])); this._byName = byName;
    const newBones = [], newInv = [];
    for (const d of R.bodies) {
      if (d.bone) continue;
      const parent = byName.get(d.parent); const piv = new THREE.Vector3().fromArray(d.pivot);
      const bindW = new THREE.Matrix4().makeTranslation(piv.x, piv.y, piv.z);   // bind frame: at the hinge, world-aligned
      const parentBindW = this._inv.get(parent).clone().invert();
      const b = new THREE.Bone(); b.name = d.name;
      _m.copy(parentBindW).invert().multiply(bindW); _m.decompose(b.position, b.quaternion, _a);
      parent.add(b); byName.set(d.name, b);
      const inv = bindW.clone().invert(); this._inv.set(b, inv); newBones.push(b); newInv.push(inv);
    }
    this.plateBones = newBones;
    for (const [mesh, edits] of [[opaque, R.skin.BodyOpaque], [dbl, R.skin.BodyDouble]]) {
      const sk = new THREE.Skeleton(base.bones.concat(newBones), base.boneInverses.concat(newInv));
      const idx = new Map(sk.bones.map((b, i) => [b.name, i]));
      const g = mesh.geometry; let SI = g.attributes.skinIndex; const SW = g.attributes.skinWeight;
      if (!(SI.array instanceof Uint16Array || SI.array instanceof Uint32Array)) { SI = new THREE.Uint16BufferAttribute(Uint16Array.from(SI.array), 4); g.setAttribute('skinIndex', SI); }
      for (const [v, list] of edits) {
        const l = list.slice().sort((a, c) => c[1] - a[1]).slice(0, 4);
        for (let k = 0; k < 4; k++) { SI.setComponent(v, k, l[k] ? idx.get(l[k][0]) : 0); SW.setComponent(v, k, l[k] ? l[k][1] : 0); }
      }
      SI.needsUpdate = true; SW.needsUpdate = true;
      mesh.bind(sk, mesh.bindMatrix);
    }
    // bodies (parents first, as listed)
    this.bodies = []; this.bodyByName = {};
    for (const d of R.bodies) {
      const bone = byName.get(d.bone || d.name);
      const parentBody = d.bone ? this.bodyByName[byName.get(d.bone).parent.name] || null : this.bodyByName[d.parent] || null;
      const body = new PlateBody(d, bone, parentBody, this); body.hipPos = new THREE.Vector3();
      this.bodies.push(body); this.bodyByName[body.name] = body;
    }
    // the centre stack's chain is simulated as plates (its joints are the bodies)
    const first = R.bodies.find((d) => d.bone); this.plateChain = first ? char.meta.skirt.findIndex((c) => c.joints.includes(names.indexOf(first.bone))) : -1;
  }
  // ----------------------------------------------------------------------------------------- rest pose
  computeRest() {
    for (const ch of this.chains) {
      if (ch.plate) continue;
      for (let k = 0; k < ch.n; k++) { ch.bones[k].position.copy(ch.restLocalP[k]); ch.bones[k].quaternion.copy(ch.restLocalQ[k]); }
      if (ch.anchor) setWorld(ch.bones[0], _m2.multiplyMatrices(ch.anchor.frame(), ch.bindW0)); else ch.bones[0].updateMatrixWorld(true);
      for (let k = 0; k < ch.n; k++) { ch.rest[k].setFromMatrixPosition(ch.bones[k].matrixWorld); ch.bones[k].getWorldQuaternion(ch.restQ[k]); }
    }
  }
  // cloth under a plate: its rest is the authored spot in the plate's CURRENT frame
  riderRest() {
    for (const ch of this.chains) for (let k = 1; k < ch.n; k++) { const r = ch.rider[k]; if (r) r.body.world(r.L, ch.rest[k]); }
  }
  reset() {
    this.computeRest();
    const hp = this.hip.getWorldPosition(_e);
    for (const b of this.bodies) { b.hipPos.copy(hp); b.restFrame(); b.p.copy(b.rest); b.prev.copy(b.rest); b.Qw.copy(b.QrestW); }
    const pc = this.chains[this.plateChain]; if (pc) this.syncPlateChain(pc);
    this.riderRest();
    for (const ch of this.chains) for (let k = 0; k < ch.n; k++) { ch.p[k].copy(ch.rest[k]); ch.prev[k].copy(ch.rest[k]); }
    if (!this.ring.length) {
      const N = this.chains.length;
      for (let i = 0; i < N; i++) {
        const A = this.chains[i], B = this.chains[(i + 1) % N]; const m = Math.min(A.n, B.n);
        for (let k = 1; k < m; k++) this.ring.push({ A, B, k, d: A.rest[k].distanceTo(B.rest[k]) });
      }
    }
    this.hip.getWorldPosition(this.hipPrev); this.inited = true;
  }
  syncPlateChain(ch) {   // the centre stack chain's points are its bodies' pivots / tips
    for (let k = 0; k < ch.n; k++) {
      const b = this.bodyByName[ch.bones[k].name];
      if (b) { ch.p[k].copy(b.P); ch.rest[k].copy(b.P); if (k + 1 < ch.n) { b.world(b.tipL, ch.p[k + 1]); ch.rest[k + 1].copy(ch.p[k + 1]); } }
      ch.prev[k].copy(ch.p[k]);
    }
  }
  update(dt) { this.simulate(dt); this.layering.update(); }
  simulate(dt) {
    if (!this.inited) this.reset();
    this.computeRest();
    for (const L of this.legs) L.frame();
    if (!this.enabled) {   // physics off: everything on the authored pose
      for (const b of this.bodies) { b.restFrame(); b.Qw.copy(b.QrestW); b.p.copy(b.rest); }
      this.riderRest(); for (const ch of this.chains) if (!ch.plate) for (let k = 0; k < ch.n; k++) ch.p[k].copy(ch.rest[k]);
      return this.writeBones();
    }
    const hipNow = _c.setFromMatrixPosition(this.hip.matrixWorld);
    const hipDelta = _e.subVectors(hipNow, this.hipPrev); this.hipPrev.copy(hipNow);
    if (hipDelta.length() > 1.0) { this.reset(); return this.writeBones(); }
    // carry particles partially with the body (inertia < 1 = less world-space lag)
    const carry = 1 - this.params.inertia, pcarry = 1 - this.params.plateInertia;
    for (const ch of this.chains) for (let k = 1; k < ch.n; k++) { ch.p[k].addScaledVector(hipDelta, carry); ch.prev[k].addScaledVector(hipDelta, carry); }
    for (const b of this.bodies) { b.p.addScaledVector(hipDelta, pcarry); b.prev.addScaledVector(hipDelta, pcarry); b.hipPos.copy(hipNow); }
    const h = 1 / 90; this.acc += dt; let steps = 0;
    while (this.acc >= h && steps < 4) { this.stepPlates(h); this.riderRest(); this.step(h); this.acc -= h; steps++; }
    if (steps >= 4) this.acc = 0;
    if (!steps) this.riderRest();
    this.writeBones();
  }
  // ----------------------------------------------------------------------------------------- plates
  stepPlates(h) {
    const P = this.params; const pc = this.chains[this.plateChain];
    for (const b of this.bodies) {
      b.restFrame();
      // pendulum tip: inertia + damping, spring back to the authored pose
      const v = _b.subVectors(b.p, b.prev).multiplyScalar(P.plateDamp); b.prev.copy(b.p); b.p.add(v);
      b.p.lerp(b.rest, 1 - Math.exp(-P.plateStiff * h));
      this.limitTip(b); b.orient(); b.Qdyn.copy(b.Qw);
      // collide: the plate's inner face and the cloth riding under it must clear the leg armour. The plate is a hinged
      // armour piece: it lifts out about its hinge (smallest angle that clears, found by search + bisection)
      if (this.plateDepth(b, 0) > 0) {
        // the lift already in the dynamic pose (about the hinge, from the authored hang) counts against the hinge range
        _a.subVectors(b.p, b.P).normalize(); const lift0 = Math.atan2(_b.crossVectors(b.restDir, _a).dot(b.hinge), b.restDir.dot(_a));
        const maxA = Math.max(0, b.limit - Math.max(0, lift0));
        // lift about the hinge; if lifting alone cannot clear (contact close to the hinge, e.g. the front stack over a
        // thigh at full knee-up), the plate also rolls aside about its outward axis - the least total motion that clears
        let sol = null; const S = this._sol || (this._sol = { clear: false, ang: 0, d: 0, roll: 0, cost: 0 });   // (perf3) no per-step objects
        for (const roll of b.rolls) {
          const r = this.searchLift(b, maxA, roll);
          if (r.clear) { const cost = r.ang + 1.5 * Math.abs(roll); if (!sol || !sol.clear || cost < sol.cost) { sol = S; S.clear = r.clear; S.ang = r.ang; S.d = r.d; S.roll = roll; S.cost = cost; } if (!roll) break; }
          else if (!sol || (!sol.clear && r.d < sol.d - 1e-4)) { sol = S; S.clear = r.clear; S.ang = r.ang; S.d = r.d; S.roll = roll; S.cost = 1e9; }
        }
        b.roll = sol.roll; const hi = sol.ang;
        this.plateDepth(b, hi, b.roll);   // leaves Qw at the solution
        b.world(b.tipL, b.p);     // the tip carries the lift into the next step (it then settles back by itself)
      }
      b.writeBone();
    }
    if (pc) this.syncPlateChain(pc);
  }
  // max penetration of a plate (rotated by `ang` about its hinge from its dynamic pose) into the legs; sets b.Qw
  searchLift(b, maxA, roll) {
    let lo = 0, hi = -1, best = 0, bestD = this.plateDepth(b, 0, roll);
    const R = this._sl || (this._sl = { clear: true, ang: 0, d: 0 });
    if (bestD <= 0) { R.clear = true; R.ang = 0; R.d = 0; return R; }
    for (let a = 0.08; a <= maxA + 0.0799; a += 0.08) { const aa = Math.min(a, maxA); const d = this.plateDepth(b, aa, roll); if (d <= 0) { hi = aa; break; } if (d < bestD - 1e-4) { bestD = d; best = aa; } lo = aa; if (aa >= maxA) break; }
    if (hi < 0) { R.clear = false; R.ang = best; R.d = bestD; return R; }
    for (let i = 0; i < 4; i++) { const mid = (lo + hi) / 2; if (this.plateDepth(b, mid, roll) > 0) lo = mid; else hi = mid; }
    R.clear = true; R.ang = hi; R.d = 0; return R;
  }
  plateDepth(b, ang, roll = 0) {
    const P = this.params; b.Qw.copy(b.Qdyn); if (roll) b.Qw.premultiply(_q.setFromAxisAngle(b.out, roll)); if (ang) b.Qw.premultiply(_q.setFromAxisAngle(b.hinge, ang));
    let worst = 0;
    const legs = this.legs, nl = legs.length;
    for (let pass = 0; pass < 2; pass++) {
      const list = pass ? b.clothSamples : b.samples, al = pass ? b.allowC : b.allowS, margin = pass ? P.clothMargin : P.plateMargin;
      for (let i = 0; i < list.length; i++) { const x = b.world(list[i], _c), a = al[i]; for (let l = 0; l < nl; l++) { const d = legs[l].depth(x, margin, a[l]); if (d > worst) worst = d; } }
    }
    return worst;
  }
  limitTip(b) {
    const d = _a.subVectors(b.p, b.P); const l = d.length() || 1e-6; d.divideScalar(l);
    // swing cone
    const cosA = d.dot(b.restDir), cl = Math.cos(b.limit);
    if (cosA < cl) { const perp = _b.copy(d).addScaledVector(b.restDir, -cosA); const pl = perp.length(); if (pl > 1e-5) d.copy(b.restDir).multiplyScalar(cl).addScaledVector(perp.divideScalar(pl), Math.sin(b.limit)); else d.copy(b.restDir); }
    // never inward of the authored hang (that is where the cloth / the scale below lies)
    const inw = d.dot(b.out) - b.restDir.dot(b.out);
    if (inw < 0) { d.addScaledVector(b.out, -inw).normalize(); }
    b.p.copy(b.P).addScaledVector(d, b.len);
  }
  // ----------------------------------------------------------------------------------------- cloth
  step(h) {
    const P = this.params; const g = P.gravity * h * h;
    for (const ch of this.chains) {
      if (ch.plate) continue;
      ch.p[0].copy(ch.rest[0]); ch.prev[0].copy(ch.rest[0]);
      const n = ch.n;
      for (let k = 1; k < n; k++) {
        const p = ch.p[k], pr = ch.prev[k];
        _b.subVectors(p, pr).multiplyScalar(P.damping * Math.exp(-P.airDrag * h));
        const sp = _b.length(); if (sp > P.maxStep) _b.multiplyScalar(P.maxStep / sp);
        pr.copy(p); p.add(_b); p.y -= g;
        const t = (k - 1) / Math.max(1, n - 2);
        let rate = Math.exp(Math.log(P.stiffTop) + (Math.log(P.stiffBottom) - Math.log(P.stiffTop)) * Math.pow(t, 0.45));
        if (ch.dangle) rate = Math.max(rate, 9);
        p.lerp(ch.rest[k], 1 - Math.exp(-rate * h));
      }
    }
    const fixedW = (ch, k) => (k === 0 || ch.plate ? 0 : 1 - ch.pin[k]);   // mobility (0 = held by the body / a plate)
    // world solids near the hips (the cloth never reaches 1.6 m from them): ~1800 point tests a frame touch only these
    const near = this.world.solidsNear(this.hipPrev.x, this.hipPrev.z, 1.6 + P.radius, this._near || (this._near = []));
    for (let it = 0; it < P.iterations; it++) {
      this.pin();
      // inextensible chains (parent-anchored)
      for (const ch of this.chains) {
        if (ch.plate) continue;
        for (let k = 1; k < ch.n; k++) {
          if (!fixedW(ch, k)) continue;
          const a = ch.p[k - 1], b = ch.p[k];
          _b.subVectors(b, a); const d = _b.length() || 1e-6;
          // bend limit: a segment may not swing further than maxBend from its authored direction (no flipping up / folding inside out)
          _c.subVectors(ch.rest[k], ch.rest[k - 1]).normalize(); _b.divideScalar(d);
          const cosA = _b.dot(_c);
          if (cosA < Math.cos(P.maxBend)) {
            const perp = _a.copy(_b).addScaledVector(_c, -cosA); const pl = perp.length();
            if (pl > 1e-5) { perp.divideScalar(pl); _b.copy(_c).multiplyScalar(Math.cos(P.maxBend)).addScaledVector(perp, Math.sin(P.maxBend)); }
            else _b.copy(_c);
          }
          b.copy(a).addScaledVector(_b, ch.len[k]);
        }
      }
      // neighbouring strips may not separate beyond slack (keeps the silhouette, allows folding together)
      for (const r of this.ring) {
        const wa = fixedW(r.A, r.k), wb = fixedW(r.B, r.k); if (wa + wb < 1e-6) continue;
        const a = r.A.p[r.k], b = r.B.p[r.k]; _b.subVectors(b, a); const d = _b.length() || 1e-6; const max = r.d * P.ringSlack, min = r.d * P.ringMin;
        let c = 0; if (d > max) c = (d - max) / d; else if (d < min) c = (d - min) / d;
        if (c) { a.addScaledVector(_b, c * wa / (wa + wb)); b.addScaledVector(_b, -c * wb / (wa + wb)); }
      }
      // legs: every joint, the midpoints between neighbouring strips and along each strip
      for (const ch of this.chains) {
        if (ch.plate) continue;
        for (let k = 1; k < ch.n; k++) {
          if (!fixedW(ch, k)) continue;
          const al = ch.allow[k], am = ch.allowMid[k], legs = this.legs;
          for (let l = 0; l < legs.length; l++) legs[l].push(ch.p[k], P.radius, null, al[l]);
          // segment midpoint (parent may be held)
          const wa = fixedW(ch, k - 1), m = _d.addVectors(ch.p[k - 1], ch.p[k]).multiplyScalar(0.5), push = _e.set(0, 0, 0);
          let hit = false; for (let l = 0; l < legs.length; l++) hit = legs[l].push(m, P.radius, push, am[l]) || hit;
          if (hit) { if (wa) { ch.p[k - 1].add(push); ch.p[k].add(push); } else ch.p[k].addScaledVector(push, 2); }
        }
      }
      for (const r of this.ring) {
        const wa = fixedW(r.A, r.k), wb = fixedW(r.B, r.k); if (wa + wb < 1e-6) continue;
        const a = r.A.p[r.k], b = r.B.p[r.k]; const m = _d.addVectors(a, b).multiplyScalar(0.5), push = _e.set(0, 0, 0), ra = this._ringAllow(r);
        let hit = false; for (let l = 0; l < this.legs.length; l++) hit = this.legs[l].push(m, P.radius, push, ra[l]) || hit;
        if (hit) { const s = 2 / (wa + wb); a.addScaledVector(push, wa * s); b.addScaledVector(push, wb * s); }
      }
      // still under a plate: the cloth stays inside it
      for (const ch of this.chains) if (ch.barrier) this.barrier(ch);
      // world
      for (const ch of this.chains) {
        if (ch.plate) continue;
        for (let k = 1; k < ch.n; k++) {
          if (!fixedW(ch, k)) continue;
          const p = ch.p[k];
          if (this.world.collidePoint(p, P.radius, near)) {
            const pr = ch.prev[k]; _b.subVectors(p, pr); _b.y = Math.min(0, _b.y); pr.addScaledVector(_b, P.friction);
          }
        }
      }
    }
    this.pin();
  }
  // free cloth below a plate's covered joints: while (in the plate's frame) it is above the plate's bottom edge, it stays
  // behind the plate's inner face - including the segment that slides out from under the edge
  barrier(ch) {
    const B = ch.barrier, b = B.body, slack = 0.004;
    for (let k = B.k + 1; k < ch.n; k++) {
      const l = b.toBind(ch.p[k], _a);
      if (l.y < B.yb - 0.005) {
        // the segment from the joint above, where it passes the plate's bottom edge
        const lp = b.toBind(ch.p[k - 1], _b); if (lp.y < B.yb) break;
        const t = (lp.y - B.yb) / Math.max(1e-5, lp.y - l.y); if (t < 0.05) break;
        const x = _c.copy(lp).lerp(l, t); const lim = B.restE[k - 1] + (B.restE[k] - B.restE[k - 1]) * t + slack;
        const e = _d.subVectors(x, B.s).dot(B.n) - Math.max(lim, B.restE[k - 1] + slack);
        if (e > 0) { l.addScaledVector(B.n, -e / t); b.fromBind(l, ch.p[k]); }
        break;
      }
      const e = _b.subVectors(l, B.s).dot(B.n) - (B.restE[k] + slack);
      if (e > 0) { l.addScaledVector(B.n, -e); b.fromBind(l, ch.p[k]); }
    }
  }
  pin() {
    for (const ch of this.chains) for (let k = 1; k < ch.n; k++) { const w = ch.pin[k]; if (w <= 0 || ch.plate) continue;
      ch.p[k].lerp(ch.rest[k], w); ch.prev[k].lerp(ch.rest[k], w); }
  }
  writeBones() {
    for (const ch of this.chains) {
      if (ch.plate) continue;   // written by its bodies
      // Q_k = D_k * Rest_k ; D_k = Swing_k * D_(k-1) ; Swing_k rotates (D_(k-1) * restDir_k) onto the simulated dir
      const D = _wbD.identity(); const parentQ = ch.bones[0].parent.getWorldQuaternion(_wbP);   // (perf: scratch, no allocations)
      for (let k = 0; k < ch.n; k++) {
        if (k < ch.n - 1) {
          _a.subVectors(ch.rest[k + 1], ch.rest[k]).normalize().applyQuaternion(D);
          _b.subVectors(ch.p[k + 1], k === 0 ? ch.rest[0] : ch.p[k]).normalize();
          D.premultiply(_q3.setFromUnitVectors(_a, _b));
        }
        const Q = _q.copy(D).multiply(ch.restQ[k]);
        ch.bones[k].quaternion.copy(_q2.copy(parentQ).invert().multiply(Q));
        if (k) ch.bones[k].position.copy(ch.restLocalP[k]); else { _a.copy(ch.rest[0]); ch.bones[0].parent.worldToLocal(_a); ch.bones[0].position.copy(_a); }
        parentQ.copy(Q);
      }
      ch.bones[0].updateMatrixWorld(true);
    }
  }
}
