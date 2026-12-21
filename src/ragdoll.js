// Death ragdoll: articulated rigid bodies solved with XPBD (Müller et al. 2020, "Detailed Rigid Body Simulation with
// Extended Position Based Dynamics"), small fixed substeps, one solver pass per substep.
//  - 18 segments over the real skeleton (pelvis, 2 spine, chest, neck, head, upper/lower arms, hands, thighs, shins,
//    feet), each a capsule FITTED to the armoured skin in bind pose (skirt excluded), with anthropometric mass and the
//    capsule's inertia tensor.
//  - joints: ball attachment + swing/twist limits in anatomical joint frames built from the bind skeleton. Knees and
//    elbows are one-way hinges (absolute flexion 0..140 deg), hips/shoulders elliptical cones + twist, spine / neck /
//    wrists / ankles small cones. Seed poses outside a limit are let in gently (the limit relaxes in over ~0.3 s).
//  - self collision capsule vs capsule between all segment pairs that do not touch in the bind pose; world collision
//    sphere-swept capsules vs the ground plane and every collider box / ramp (stairs, steps, pillars, the Sanctum),
//    with static + dynamic Coulomb friction, no restitution pop; joint friction, linear + angular damping; sleeping.
//  - seeded from the current animated pose AND its velocities (tracked every frame while alive) plus the killing
//    blow; a short decaying muscle tone toward the death pose bridges animation -> physics (no pop).
// The real bones are driven from the bodies (hips: translation + rotation, every other segment: world rotation through
// the hierarchy - bone lengths never change), so armour, weapons and the skirt cloth follow as before.
import * as THREE from 'three';
import { setBoneWorldQuat } from './ik.js';

const H = 1 / 360, MAX_SUB = 20, G = -9.81, MASS = 95;
const MU_S = 0.85, MU_D = 0.65, REST = 0.08, ROLL = 7, MAX_DEPEN = 1.5;
const TONE_K = 38, TONE_TAU = 0.2, SLACK_TAU = 0.3;

// k, bone, parent, mass fraction, tip (twist axis / fit axis), capsule axis mode, joint spec
// joint spec: fl = forward/flex direction ('F' | 'U' | '-U'), flex [min,max] rad, side [out,in] (or [s,s]), twist [min,max]
// hinge: flex limits are ABSOLUTE anatomical flexion (0 = straight), side/twist tiny
const SEG = [
  { k: 'pelvis', bone: 'hip_jntBnd', m: 0.125, axis: 'lat' },
  { k: 'spine1', bone: 'spine_1_jntBnd', p: 'pelvis', m: 0.07, tip: 'spine_2_jntBnd', axis: 'lat', j: { fl: 'F', flex: [-0.22, 0.38], side: [0.2, 0.2], twist: [-0.2, 0.2] } },
  { k: 'spine2', bone: 'spine_2_jntBnd', p: 'spine1', m: 0.08, tip: 'chest_jntBnd', axis: 'lat', j: { fl: 'F', flex: [-0.22, 0.38], side: [0.2, 0.2], twist: [-0.22, 0.22] } },
  { k: 'chest', bone: 'chest_jntBnd', p: 'spine2', m: 0.15, tip: 'neck_jntBnd', axis: 'lat', j: { fl: 'F', flex: [-0.18, 0.3], side: [0.18, 0.18], twist: [-0.22, 0.22] } },
  { k: 'neck', bone: 'neck_jntBnd', p: 'chest', m: 0.025, tip: 'head_jntBnd', axis: 'bone', j: { fl: 'F', flex: [-0.35, 0.5], side: [0.3, 0.3], twist: [-0.45, 0.45] } },
  { k: 'head', bone: 'head_jntBnd', p: 'neck', m: 0.07, tip: 'UP', axis: 'pca', j: { fl: 'F', flex: [-0.45, 0.4], side: [0.3, 0.3], twist: [-0.5, 0.5] } },
];
for (const S of ['L', 'R']) SEG.push(
  { k: S + 'arm', bone: S + '_shoulder_jntBnd', p: 'chest', m: 0.028, tip: S + '_elbow_jntBnd', axis: 'bone', side: S, j: { fl: 'F', flex: [-0.75, 1.85], side: [1.75, 1.1], twist: [-1.1, 1.1] } },
  { k: S + 'fore', bone: S + '_elbow_jntBnd', p: S + 'arm', m: 0.017, tip: S + '_wrist_jntBnd', axis: 'bone', side: S, j: { hinge: true, fl: 'F', flex: [0, 2.45], side: [0.06, 0.06], twist: [-0.75, 0.75] } },
  { k: S + 'hand', bone: S + '_wrist_jntBnd', p: S + 'fore', m: 0.008, tip: S + '_finger_2_jntBnd_1', axis: 'bone', side: S, j: { fl: '-U', flex: [-0.9, 0.9], side: [0.35, 0.35], twist: [-0.25, 0.25] } },
  { k: S + 'thigh', bone: S + '_thigh_jntBnd', p: 'pelvis', m: 0.115, tip: S + '_knee_jntBnd', axis: 'bone', side: S, j: { fl: 'F', flex: [-0.45, 1.95], side: [0.75, 0.3], twist: [-0.55, 0.55] } },
  { k: S + 'shin', bone: S + '_knee_jntBnd', p: S + 'thigh', m: 0.048, tip: S + '_ankle_jntBnd', axis: 'bone', side: S, j: { hinge: true, fl: '-F', flex: [0, 2.4], side: [0.05, 0.05], twist: [-0.12, 0.12] } },
  { k: S + 'foot', bone: S + '_ankle_jntBnd', p: S + 'shin', m: 0.016, tip: S + '_toe_jntBnd', axis: 'fwd', side: S, j: { fl: 'U', flex: [-0.8, 0.4], side: [0.25, 0.25], twist: [-0.45, 0.45] } },
);
const TORSO = new Set(['pelvis', 'spine1', 'spine2', 'chest', 'neck', 'head']);
const MSUM = SEG.reduce((s, d) => s + d.m, 0);
// killing-blow share per segment (upper body is shoved hardest, so it buckles and topples instead of sliding)
const BLOW = { pelvis: 0.55, spine1: 0.7, spine2: 0.8, chest: 1, neck: 1, head: 1.05, arm: 0.85, fore: 0.85, hand: 0.85, thigh: 0.35, shin: 0.2, foot: 0.1 };

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _q4 = new THREE.Quaternion();
const _v7 = new THREE.Vector3(), _q5 = new THREE.Quaternion();
const _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _ga = { y: 0, nx: 0, ny: 1, nz: 0, solid: null };
const fin = (v) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);

// rotation vector of a quaternion (shortest arc)
function rotVec(q, out) {
  let x = q.x, y = q.y, z = q.z, w = q.w; if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  const s = Math.hypot(x, y, z); if (s < 1e-9) return out.set(2 * x, 2 * y, 2 * z);
  const a = 2 * Math.atan2(s, w) / s; return out.set(x * a, y * a, z * a);
}
function quatFromRotVec(v, out) {
  const a = v.length(); if (a < 1e-9) return out.set(v.x / 2, v.y / 2, v.z / 2, 1).normalize();
  const s = Math.sin(a / 2) / a; return out.set(v.x * s, v.y * s, v.z * s, Math.cos(a / 2));
}
// closest points between segments p1q1 and p2q2 -> params (s, t)
function segSeg(p1, q1, p2, q2) {
  const d1 = _v1.subVectors(q1, p1), d2 = _v2.subVectors(q2, p2), r = _v3.subVectors(p1, p2);
  const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r);
  let s, t;
  if (a < 1e-9 && e < 1e-9) return [0, 0];
  if (a < 1e-9) { s = 0; t = Math.min(1, Math.max(0, f / e)); }
  else {
    const c = d1.dot(r);
    if (e < 1e-9) { t = 0; s = Math.min(1, Math.max(0, -c / a)); }
    else {
      const b = d1.dot(d2), den = a * e - b * b;
      s = den > 1e-9 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
    }
  }
  return [s, t];
}

class Body {
  constructor(def, i) {
    Object.assign(this, def); this.i = i;
    this.x = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.xp = new THREE.Vector3(); this.qp = new THREE.Quaternion();
    this.v = new THREE.Vector3(); this.w = new THREE.Vector3(); this.v0 = new THREE.Vector3(); this.w0 = new THREE.Vector3();
    this.tx = new THREE.Vector3(); this.tq = new THREE.Quaternion(); this.px = new THREE.Vector3(); this.pq = new THREE.Quaternion();   // tracked (alive) pose: now + previous frame
    this.c0 = new THREE.Vector3(); this.c1 = new THREE.Vector3(); this.r = 0.05;   // capsule in body-local metres
    this.com = new THREE.Vector3();   // COM in bone-local metres
    this.ax = new THREE.Vector3(1, 0, 0);   // capsule (inertia) axis, local
  }
  // I^-1 applied to a world vector
  iinv(v, out) {
    const l = _v6.copy(v).applyQuaternion(_q4.copy(this.q).invert());
    const d = l.dot(this.ax);
    out.copy(l).multiplyScalar(this.iP).addScaledVector(this.ax, d * (this.iA - this.iP));
    return out.applyQuaternion(this.q);
  }
  rotate(dw, k = 1) {   // q += 0.5 * (dw, 0) * q
    const q = this.q, x = dw.x * k * 0.5, y = dw.y * k * 0.5, z = dw.z * k * 0.5;
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    q.set(qx + (x * qw + y * qz - z * qy), qy + (y * qw + z * qx - x * qz), qz + (z * qw + x * qy - y * qx), qw + (-x * qx - y * qy - z * qz)).normalize();
  }
  wAt(r, n) { const c = _v5.crossVectors(r, n); return this.im + c.dot(this.iinv(c, _v4)); }   // generalized inverse mass
  impulse(P, r, s = 1) {   // positional impulse P at arm r
    this.x.addScaledVector(P, this.im * s);
    this.rotate(this.iinv(_v5.crossVectors(r, P), _v4), s);
  }
  velImpulse(P, r, s = 1) {
    this.v.addScaledVector(P, this.im * s);
    this.w.addScaledVector(this.iinv(_v5.crossVectors(r, P), _v4), s);
  }
}

export class Ragdoll {
  constructor(player, world) {
    this.player = player; this.world = world; this.on = false; this.asleep = false;
    const char = player.char, names = char.meta.joints;
    this.J = (n) => char.bones[names.indexOf(n)];
    this.bodies = SEG.map((d, i) => new Body(d, i));
    this.by = {}; for (const b of this.bodies) { this.by[b.k] = b; b.bone = this.J(b.bone); }
    for (const b of this.bodies) b.par = b.p ? this.by[b.p] : null;
    this.tracked = 0; this.tdt = 1 / 60;
    try { this.fit(); } catch (e) { console.warn('ragdoll fit failed', e); this.fallbackFit(); }
  }

  // ---------------------------------------------------------------- setup: capsules + joint frames from the bind pose
  fit() {
    let mesh = null; const meshes = [];
    this.player.char.root.traverse((o) => { if (o.isSkinnedMesh) { meshes.push(o); if (!mesh) mesh = o; } });
    const sk = mesh.skeleton;
    const bindOf = (bone) => {   // bind-space world matrix of a bone (from the first skinned mesh)
      const i = sk.bones.indexOf(bone); return new THREE.Matrix4().copy(sk.boneInverses[i]).invert();
    };
    const bpos = (bone) => new THREE.Vector3().setFromMatrixPosition(bindOf(bone));
    const bquat = (bone) => { const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); bindOf(bone).decompose(p, q, s); return q; };
    const bscl = (bone) => { const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); bindOf(bone).decompose(p, q, s); return s.x; };
    // character frame in bind space
    const hip = bpos(this.J('hip_jntBnd')), neck = bpos(this.J('neck_jntBnd'));
    const lat = bpos(this.J('L_thigh_jntBnd')).sub(bpos(this.J('R_thigh_jntBnd'))).normalize();
    let up = neck.clone().sub(hip).normalize();
    const fwd = new THREE.Vector3().crossVectors(lat, up).normalize(); up = new THREE.Vector3().crossVectors(fwd, lat).normalize();
    const DIR = { F: fwd, '-F': fwd.clone().negate(), U: up, '-U': up.clone().negate(), UP: up };
    // ---- capsule fit: every skinned vertex (not skirt) in the bone-local space of the segment it belongs to
    const boneBody = new Map();
    const bodyOfBone = (bone) => {
      if (boneBody.has(bone)) return boneBody.get(bone);
      let o = bone, res = null;
      while (o && o.isBone) {
        if (/skirt/.test(o.name)) break;
        const b = this.bodies.find((x) => x.bone === o); if (b) { res = b; break; }
        o = o.parent;
      }
      boneBody.set(bone, res); return res;
    };
    const pts = this.bodies.map(() => []);
    const v = new THREE.Vector3();
    for (const m of meshes) {
      const g = m.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight; if (!P || !SI) continue;
      const step = Math.max(1, Math.floor(P.count / 20000));
      const invs = new Map();
      for (let i = 0; i < P.count; i += step) {
        let bi = SI.getX(i), bw = SW.getX(i);
        for (let c = 1; c < 4; c++) { const w = SW.getComponent(i, c); if (w > bw) { bw = w; bi = SI.getComponent(i, c); } }
        const bone = m.skeleton.bones[bi]; if (!bone) continue;
        const body = bodyOfBone(bone); if (!body) continue;
        const bj = m.skeleton.bones.indexOf(body.bone); if (bj < 0) continue;
        v.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix).applyMatrix4(m.skeleton.boneInverses[bj]);
        pts[body.i].push(v.x, v.y, v.z);
      }
    }
    for (const b of this.bodies) {
      const q = bquat(b.bone), o = bpos(b.bone), s = bscl(b.bone) || 1;
      b.bindQ = q; b.bindP = o; b.unit = s;   // bone-local unit -> bind metres
      const toLocalDir = (d) => d.clone().applyQuaternion(q.clone().invert()).normalize();
      // fit axis (bone local)
      let axis;
      if (b.axis === 'lat') axis = toLocalDir(lat);
      else if (b.axis === 'fwd') axis = toLocalDir(fwd);
      else if (b.tip && b.tip !== 'UP') axis = toLocalDir(bpos(this.J(b.tip)).sub(o));
      else axis = null;
      const A = pts[b.i], n = A.length / 3;
      const P = []; for (let i = 0; i < n; i++) P.push(new THREE.Vector3(A[3 * i], A[3 * i + 1], A[3 * i + 2]).multiplyScalar(s));
      const mean = new THREE.Vector3(); for (const p of P) mean.add(p); if (n) mean.divideScalar(n);
      if (!axis) {   // principal axis
        const C = [0, 0, 0, 0, 0, 0]; for (const p of P) { const x = p.x - mean.x, y = p.y - mean.y, z = p.z - mean.z; C[0] += x * x; C[1] += y * y; C[2] += z * z; C[3] += x * y; C[4] += x * z; C[5] += y * z; }
        axis = toLocalDir(up); for (let it = 0; it < 30; it++) { const a = axis; axis = new THREE.Vector3(C[0] * a.x + C[3] * a.y + C[4] * a.z, C[3] * a.x + C[1] * a.y + C[5] * a.z, C[4] * a.x + C[5] * a.y + C[2] * a.z).normalize(); }
      }
      const proj = [], perp = [];
      const tmp = new THREE.Vector3();
      for (const p of P) { const t = tmp.subVectors(p, mean).dot(axis); proj.push(t); perp.push(tmp.subVectors(p, mean).addScaledVector(axis, -t).length()); }
      proj.sort((a, b) => a - b); perp.sort((a, b) => a - b);
      const pc = (arr, f) => arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * f))] : 0;
      // centre the cross-section: mean of the perpendicular offsets is the mean itself, so the axis passes through it
      let r = pc(perp, 0.75);
      const lo = pc(proj, 0.03), hi = pc(proj, 0.97);
      r = Math.min(r, Math.max(0.03, (hi - lo) / 2));
      const half = Math.max(0, (hi - lo) / 2 - r * 0.85), mid = (hi + lo) / 2;
      const c = mean.clone().addScaledVector(axis, mid);
      b.fitR = Math.max(0.035, r); b.fitC0 = c.clone().addScaledVector(axis, -half); b.fitC1 = c.clone().addScaledVector(axis, half); b.fitAx = axis.clone();
      b.nfit = n;
    }
    // ---- joint frames (bind space): x = twist axis along the child segment, y = flex axis, z = x * y
    for (const b of this.bodies) {
      if (!b.par) continue;
      const pa = b.par, J = b.j, o = b.bindP;
      const x = b.tip === 'UP' ? up.clone() : bpos(this.J(b.tip)).sub(o).normalize();
      let y;
      b.flex0 = 0;
      if (J.hinge) {   // flex axis from the bend in the bind pose (parent dir x child dir), sign checked against fl
        const pd = o.clone().sub(pa.bindP).normalize();
        y = new THREE.Vector3().crossVectors(pd, x);
        const want = new THREE.Vector3().crossVectors(x, DIR[J.fl]);
        if (y.length() < 0.05) y.copy(want);
        if (y.dot(want) < 0) y.negate();
        y.normalize();
        b.flex0 = Math.acos(Math.min(1, Math.max(-1, pd.dot(x))));
      } else {
        const f = DIR[J.fl].clone().addScaledVector(x, -DIR[J.fl].dot(x));
        if (f.lengthSq() < 1e-4) f.copy(fwd).addScaledVector(x, -fwd.dot(x));
        y = new THREE.Vector3().crossVectors(x, f.normalize()).normalize();
      }
      const z = new THREE.Vector3().crossVectors(x, y).normalize(); y.crossVectors(z, x).normalize();
      const Jq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      b.A = pa.bindQ.clone().invert().multiply(Jq); b.B = b.bindQ.clone().invert().multiply(Jq);
      // limits in this frame: a = swing about y (flexion +), b = swing about z (tilts the tip toward +y ... sideways)
      // positive rotation about z moves the tip toward z x x = y?  no: toward (z x x) = y for the y axis; the
      // sideways swing component therefore tilts toward -? -> decide the outward sign numerically
      const out = b.side === 'L' ? lat.clone() : b.side === 'R' ? lat.clone().negate() : lat.clone();
      const tipZ = new THREE.Vector3().crossVectors(z, x);   // direction the tip moves for +b
      const sOut = tipZ.dot(out) >= 0 ? 1 : -1;
      const [so, si] = J.side;
      const L = { aMin: J.flex[0] - b.flex0, aMax: J.flex[1] - b.flex0, bMin: sOut > 0 ? -si : -so, bMax: sOut > 0 ? so : si, tMin: J.twist[0], tMax: J.twist[1], hinge: !!J.hinge };
      b.lim = L;
    }
    // ---- bind-space capsules (bone units -> metres) for self-collision filtering
    const bindCaps = this.bodies.map((b) => [b.fitC0.clone().applyQuaternion(b.bindQ).add(b.bindP), b.fitC1.clone().applyQuaternion(b.bindQ).add(b.bindP), b.fitR]);
    this.pairs = [];
    for (let i = 0; i < this.bodies.length; i++) for (let j = i + 1; j < this.bodies.length; j++) {
      const a = this.bodies[i], b = this.bodies[j];
      if (a.par === b || b.par === a) continue;
      if (TORSO.has(a.k) && TORSO.has(b.k)) continue;   // the trunk is one column: its own limits keep it apart
      const [s, t] = segSeg(bindCaps[i][0], bindCaps[i][1], bindCaps[j][0], bindCaps[j][1]);
      const pa = bindCaps[i][0].clone().lerp(bindCaps[i][1], s), pb = bindCaps[j][0].clone().lerp(bindCaps[j][1], t);
      const d0 = pa.distanceTo(pb), rr = bindCaps[i][2] + bindCaps[j][2];
      if (d0 < rr + 0.03) {
        // touching in the bind pose. Limb against limb (thigh vs thigh, ...): still collide, with the radii shrunk to
        // the bind clearance, so the limbs can come as close as they are modelled but never pass through each other
        if (TORSO.has(a.k) || TORSO.has(b.k) || d0 < 0.35 * rr) continue;
        this.pairs.push([a, b, Math.max(0.35, (d0 - 0.01) / rr)]);
        continue;
      }
      this.pairs.push([a, b, 1]);
    }
    this.fitted = true;
  }
  fallbackFit() {
    for (const b of this.bodies) { b.fitR = 0.07; b.fitC0 = new THREE.Vector3(); b.fitC1 = new THREE.Vector3(); b.fitAx = new THREE.Vector3(1, 0, 0); b.A = new THREE.Quaternion(); b.B = new THREE.Quaternion();
      b.lim = { aMin: -0.5, aMax: 0.5, bMin: -0.5, bMax: 0.5, tMin: -0.5, tMax: 0.5 }; b.flex0 = 0; }
    this.pairs = [];
  }

  // ---------------------------------------------------------------- alive: remember pose + motion every frame
  bonePose(b, x, q) {
    b.bone.matrixWorld.decompose(_v1, q, _s);
    b.scale = _s.x;
    x.copy(b.com0 || _v2.set(0, 0, 0)).multiplyScalar(_s.x).applyQuaternion(q).add(_v1);   // COM (fit centre) in world
  }
  track(dt = 1 / 60) {
    for (const b of this.bodies) {
      if (!b.com0) b.com0 = b.fitC0.clone().add(b.fitC1).multiplyScalar(0.5).divideScalar(b.unit || 1);   // bone units
      b.px.copy(b.tx); b.pq.copy(b.tq); this.bonePose(b, b.tx, b.tq);
    }
    this.tdt = dt; this.tracked++;
  }

  // ---------------------------------------------------------------- death: seed bodies from pose, motion and the blow
  start(impulse = new THREE.Vector3()) {
    this.on = true; this.asleep = false; this.t = 0; this.acc = 0; this.stillN = 0; this.win = null; this.settleT = null; this.maxPen = 0; this.nanFix = 0;
    if (!this.tracked) this.track();
    for (const b of this.bodies) {
      if (!b.com0) b.com0 = b.fitC0.clone().add(b.fitC1).multiplyScalar(0.5).divideScalar(b.unit || 1);
      this.bonePose(b, b.x, b.q);
      const s = b.scale;
      // body-local (metres, bone orientation, origin at COM)
      const k = s / (b.unit || 1);
      b.com.copy(b.com0).multiplyScalar(s);   // COM in bone-local metres
      b.c0.copy(b.fitC0).multiplyScalar(k).sub(b.com); b.c1.copy(b.fitC1).multiplyScalar(k).sub(b.com); b.r = b.fitR * k;
      b.ax.copy(b.fitAx).normalize();
      // mass + capsule inertia
      const m = MASS * b.m / MSUM, r = b.r, L = b.c0.distanceTo(b.c1) + r;
      b.mass = m; b.im = 1 / m;
      // inertia scaling (standard ragdoll stabilisation): the light end segments (neck, head, hands, feet) get extra
      // rotational inertia and a floor, so contacts and limits acting on them through short lever arms can't set them
      // buzzing; the helmet / gauntlets / sabatons are heavy shells anyway (mass sits far from the axis)
      const ext = /neck|head|hand|foot/.test(b.k) ? 1.8 : 1.15;
      const Ip = Math.max(ext * Math.max(m * (3 * r * r + L * L) / 12, 0.4 * m * r * r), 0.006), Ia = Math.max(ext * 0.5 * m * r * r, 0.5 * Ip, 0.004);
      b.jf = ext > 1.5 ? 1.8 : 1;   // joint friction multiplier
      b.iA = 1 / Math.max(Ia, 1e-4); b.iP = 1 / Math.max(Ip, 1e-4);
      // velocities from the tracked motion (capped: teleports/respawns never fling the body)
      const dt = Math.max(1e-3, this.tdt);
      if (this.tracked > 1) {
        b.v.subVectors(b.tx, b.px).divideScalar(dt);
        rotVec(_q1.copy(b.tq).multiply(_q2.copy(b.pq).invert()), b.w).divideScalar(dt);
      } else { b.v.set(0, 0, 0); b.w.set(0, 0, 0); }
      if (!fin(b.v) || b.v.length() > 9) b.v.setLength(fin(b.v) ? 9 : 0);
      if (!fin(b.w)) b.w.set(0, 0, 0); if (b.w.length() > 14) b.w.setLength(14);
      const kind = b.k.replace(/^[LR](?=[a-z])/, '');
      b.v.addScaledVector(impulse, BLOW[kind] ?? 0.5);
    }
    // joint anchors (child bone origin) + seed relative rotations (muscle-tone target, limit slack)
    for (const b of this.bodies) {
      b.aC = b.com.clone().negate();
      if (!b.par) continue;
      const pa = b.par;
      _v1.setFromMatrixPosition(b.bone.matrixWorld);
      b.aP = _v1.clone().sub(pa.x).applyQuaternion(_q1.copy(pa.q).invert());
      const R = this.rel(b, new THREE.Quaternion());
      b.R0 = R.clone();
      const d = this.decomp(R); b.seed = d;
      const L = b.lim;
      b.slack = { aMin: Math.min(0, d.a - L.aMin), aMax: Math.max(0, d.a - L.aMax), bMin: Math.min(0, d.b - L.bMin), bMax: Math.max(0, d.b - L.bMax), tMin: Math.min(0, d.t - L.tMin), tMax: Math.max(0, d.t - L.tMax), e: L.hinge ? 1 : Math.max(1, this.ellNorm(d.a, d.b, L)) };
    }
    this.weaponColliders();
    this.live = this.pairs.map(([a, b, k]) => this.capDist(a, b, k) > 0);   // pairs already interpenetrating in the death pose wait until they separate
    this.pose();
  }
  stop() { this.on = false; this.asleep = false; }
  // held weapons collide with the world too (a blade never spears into the floor): one thin capsule per visible
  // weapon mesh under the hand attachments, carried by that hand's body, whose mass / inertia include the weapon
  weaponColliders() {
    for (const S of ['L', 'R']) {
      const b = this.by[S + 'hand']; b.extra = [];
      const att = this.J('aux_' + S + '_Weapon_attachment_jntBnd'); if (!att) continue;
      const vis = (o) => { for (let n = o; n && n !== att; n = n.parent) if (!n.visible) return false; return true; };
      att.updateMatrixWorld(true);
      att.traverse((o) => {
        if (!o.isMesh || !vis(o) || !o.geometry) return;
        const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
        const bb = g.boundingBox, size = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
        const ax = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
        const e0 = c.clone(), e1 = c.clone(); e0[ax] = bb.min[ax]; e1[ax] = bb.max[ax];
        e0.applyMatrix4(o.matrixWorld); e1.applyMatrix4(o.matrixWorld);
        const L = e0.distanceTo(e1); if (L < 0.25) return;
        const r = 0.035, d = e1.clone().sub(e0).normalize();
        e0.addScaledVector(d, r); e1.addScaledVector(d, -r);
        const qi = b.q.clone().invert();
        b.extra.push({ c0: e0.sub(b.x).applyQuaternion(qi), c1: e1.sub(b.x).applyQuaternion(qi), r });
        // the weapon's mass (~2 kg per metre of blade) as a rod hanging off the hand
        const mw = 2 * L, mid = b.extra[b.extra.length - 1].c0.clone().add(b.extra[b.extra.length - 1].c1).multiplyScalar(0.5).length();
        const I = mw * (L * L / 12 + mid * mid);
        b.mass += mw; b.im = 1 / b.mass; b.iP = 1 / (1 / b.iP + I); b.iA = 1 / (1 / b.iA + I * 0.5);
      });
    }
  }

  // relative rotation of b's joint frame in its parent's joint frame
  rel(b, out) { return out.copy(b.par.q).multiply(b.A).invert().multiply(_q3.copy(b.q).multiply(b.B)); }
  decomp(R) {   // swing-twist (twist about x), swing as rotation vector (a about y, b about z)
    let { x, y, z, w } = R; if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
    const tl = Math.hypot(x, w); let tw = 0, tq = _q4.set(0, 0, 0, 1);
    if (tl > 1e-9) { tq.set(x / tl, 0, 0, w / tl); tw = 2 * Math.atan2(tq.x, tq.w); }
    // swing = R * twist^-1
    const sw = _q3.set(x, y, z, w).multiply(tq.invert());
    const v = rotVec(sw, _v3);
    return { a: v.y, b: v.z, t: tw };
  }
  ellNorm(a, b, L) { const ra = a >= 0 ? L.aMax : -L.aMin, rb = b >= 0 ? L.bMax : -L.bMin; return Math.hypot(a / Math.max(ra, 1e-3), b / Math.max(rb, 1e-3)); }
  limitsAt(b) {   // limits with the seed slack relaxing away
    const L = b.lim, S = b.slack, f = Math.exp(-this.t / SLACK_TAU);
    return { aMin: L.aMin + S.aMin * f, aMax: L.aMax + S.aMax * f, bMin: L.bMin + S.bMin * f, bMax: L.bMax + S.bMax * f, tMin: L.tMin + S.tMin * f, tMax: L.tMax + S.tMax * f, hinge: L.hinge, e: 1 + (S.e - 1) * f };
  }

  // ---------------------------------------------------------------- simulation
  update(dt) {
    if (!this.on) return;
    if (this.asleep) { this.pose(); return; }
    this.acc += Math.min(dt, MAX_SUB * H);
    let n = 0;
    this.gatherSolids();
    while (this.acc >= H && n < MAX_SUB) { this.substep(H); this.acc -= H; n++; this.t += H; }
    this.checkSleep(dt);
    this.pose();
  }
  gatherSolids() {
    const mn = _v1.set(1e9, 1e9, 1e9), mx = _v2.set(-1e9, -1e9, -1e9);
    for (const b of this.bodies) { mn.min(b.x); mx.max(b.x); }
    const m = 1.2; this.solids = this.world.solids.filter((s) => !(s.bounds[1] < mn.x - m || s.bounds[0] > mx.x + m || s.bounds[3] < mn.z - m || s.bounds[2] > mx.z + m || s.y > mx.y + m));
  }
  substep(h) {
    const B = this.bodies;
    const damp = this.t > 1.8 ? Math.exp(-Math.min(6, (this.t - 1.8) * 4) * h) : 1;   // late settle assist
    for (const b of B) {
      b.v0.copy(b.v); b.w0.copy(b.w);
      b.xp.copy(b.x); b.qp.copy(b.q);
      b.v.y += G * h;
      b.v.multiplyScalar(Math.exp(-0.08 * h) * damp); b.w.multiplyScalar(Math.exp(-1.6 * h) * damp);   // air drag + angular damping
      // coming to rest: a segment that has (nearly) stopped is held by extra damping, so contact / limit micro-corrections
      // can't build up into late twitches; a real push (another segment falling on it) still moves it
      if (this.t > 0.9) { const sv = b.v.length(), sw = b.w.length(); if (sv < 0.06 && sw < 0.5) { const k = Math.exp(-12 * h); b.v.multiplyScalar(k); b.w.multiplyScalar(k); } }
      b.x.addScaledVector(b.v, h); b.rotate(b.w, h);
    }
    // --- positions
    this.contacts = [];
    for (const b of B) if (b.par) this.solveJoint(b, h);
    for (let i = 0; i < this.pairs.length; i++) { const [a, b, k] = this.pairs[i]; if (this.live[i]) this.selfCollide(a, b, k); else if (this.capDist(a, b, k) > 0.01) this.live[i] = true; }
    for (const b of B) { b.cacc = b.cacc || new Float32Array(32); b.cacc.fill(0); b.gnd2 = false; this.worldCollide(b); }
    // second relaxation pass: impacts (contacts / self-contacts) push segments apart; re-close the joints and limits
    // right away and re-project onto the world last, so a hard landing never shows a gap or a joint past its limit
    for (const b of B) if (b.par) this.solveJoint(b, h, true);
    for (const b of B) this.worldCollide(b);
    // --- velocities
    for (const b of B) {
      b.v.subVectors(b.x, b.xp).divideScalar(h);
      const dq = _q1.copy(b.q).multiply(_q2.copy(b.qp).invert());
      b.w.set(dq.x, dq.y, dq.z).multiplyScalar((dq.w >= 0 ? 2 : -2) / h);
    }
    for (const c of this.contacts) this.contactVel(c, h);
    // joint friction: damp relative spin across every joint (stiff armour, soft tissue)
    const kj = 1 - Math.exp(-(this.t < 1.5 ? 5 : 9) * h);
    for (const b of B) {
      if (!b.par) continue; const p = b.par;
      const dw = _v1.subVectors(b.w, p.w), l = dw.length(); if (l < 1e-6) continue;
      const n = dw.divideScalar(l), wsum = n.dot(b.iinv(n, _v2)) + n.dot(p.iinv(n, _v2));
      const L = l * Math.min(1, kj * b.jf) / wsum, Ln = _v3.copy(n).multiplyScalar(L);
      b.w.sub(b.iinv(Ln, _v2)); p.w.add(p.iinv(Ln, _v2));
    }
    for (const b of B) b.gnd = b.gnd2;
    // safety: never let a non-finite value through
    for (const b of B) if (!fin(b.x) || !fin(b.v) || !fin(b.w) || !Number.isFinite(b.q.w)) { b.x.copy(b.xp); b.q.copy(b.qp); b.v.set(0, 0, 0); b.w.set(0, 0, 0); this.nanFix++; }
  }
  solveJoint(b, h, second = false) {
    const p = b.par;
    // 1) ball attachment (hard)
    const r1 = _v1.copy(b.aP).applyQuaternion(p.q), r2 = _v2.copy(b.aC).applyQuaternion(b.q);
    const d = _v3.copy(b.x).add(r2).sub(p.x).sub(r1), C = d.length();
    if (C > 1e-7) {
      const n = d.divideScalar(C), r1c = r1.clone(), r2c = r2.clone();
      const w = p.wAt(r1c, n) + b.wAt(r2c, n), lam = C / w, P = n.multiplyScalar(lam);
      p.impulse(P, r1c, 1); b.impulse(P, r2c, -1);
    }
    // 2) muscle tone: decaying drive toward the death pose (animation -> physics hand-off)
    const tone = TONE_K * Math.exp(-this.t / TONE_TAU);
    if (tone > 0.05 && !second) this.angTo(b, b.R0, 1 - Math.exp(-tone * h));
    // 3) swing / twist limits
    const R = this.rel(b, _q1), D = this.decomp(R), L = this.limitsAt(b);
    let a = D.a, bb = D.b, t = Math.min(L.tMax, Math.max(L.tMin, D.t)), hit = t !== D.t;
    if (L.hinge) {
      const a2 = Math.min(L.aMax, Math.max(L.aMin, a)), b2 = Math.min(L.bMax, Math.max(L.bMin, bb));
      hit = hit || a2 !== a || b2 !== bb; a = a2; bb = b2;
    } else {
      const lim = { aMin: L.aMin * L.e, aMax: L.aMax * L.e, bMin: L.bMin * L.e, bMax: L.bMax * L.e };
      const e = this.ellNorm(a, bb, lim); if (e > 1) { a /= e; bb /= e; hit = true; }
    }
    if (hit) {
      const sw = quatFromRotVec(_v4.set(0, a, bb), _q2), tw = _q3.set(Math.sin(t / 2), 0, 0, Math.cos(t / 2));
      // a segment held by the ground (a foot planted, a hand pinned) is 'heavier' for its limit: the limit turns the
      // free parent instead, so ground contact and joint limit don't fight (no ankle forced past its range)
      this.angTo(b, sw.multiply(tw), 1, b.gnd && !b.par.gnd ? 0.25 : 1);
    }
  }
  // rotate the child (and counter-rotate the parent) so their relative rotation moves toward Rt by fraction k
  angTo(b, Rt, k, sc = 1) {
    const p = b.par;
    const tgt = _q4.copy(p.q).multiply(b.A).multiply(Rt).multiply(_q3.copy(b.B).invert());   // child world rotation wanted
    const dq = tgt.multiply(_q3.copy(b.q).invert());
    const v = rotVec(dq, new THREE.Vector3()), th = v.length(); if (th < 1e-7) return;
    const n = v.divideScalar(th), w = n.dot(b.iinv(n, _v5.clone())) + n.dot(p.iinv(n, _v5.clone()));
    const lam = th * k / w, Ln = n.multiplyScalar(lam);
    b.rotate(b.iinv(Ln, new THREE.Vector3())); p.rotate(p.iinv(Ln, new THREE.Vector3()), -1);
  }
  capDist(a, b, k = 1) {   // surface distance between two capsules (radii scaled by k)
    const a0 = a.c0.clone().applyQuaternion(a.q).add(a.x), a1 = a.c1.clone().applyQuaternion(a.q).add(a.x), b0 = b.c0.clone().applyQuaternion(b.q).add(b.x), b1 = b.c1.clone().applyQuaternion(b.q).add(b.x);
    const [s, t] = segSeg(a0, a1, b0, b1); return a0.lerp(a1, s).distanceTo(b0.lerp(b1, t)) - (a.r + b.r) * k;
  }
  selfCollide(a, b, k = 1) {
    const a0 = _v1.copy(a.c0).applyQuaternion(a.q).add(a.x).clone(), a1 = _v1.copy(a.c1).applyQuaternion(a.q).add(a.x).clone();
    const b0 = _v1.copy(b.c0).applyQuaternion(b.q).add(b.x).clone(), b1 = _v1.copy(b.c1).applyQuaternion(b.q).add(b.x).clone();
    const [s, t] = segSeg(a0, a1, b0, b1);
    const pa = a0.lerp(a1, s), pb = b0.lerp(b1, t), d = pb.clone().sub(pa), dist = d.length(), rr = (a.r + b.r) * k;
    if (dist >= rr || dist < 1e-7) return;
    const n = d.divideScalar(dist), C = rr - dist;
    const ra = pa.addScaledVector(n, a.r * k).sub(a.x), rb = pb.addScaledVector(n, -b.r * k).sub(b.x);
    const w = a.wAt(ra, n) + b.wAt(rb, n), P = n.clone().multiplyScalar(C / w);
    a.impulse(P, ra, -1); b.impulse(P, rb, 1);
    // static friction between the segments (an arm lying across the chest stays there instead of slowly sliding off):
    // undo the relative tangential slip of the two contact points this substep, if within the normal push
    const la = ra.clone().applyQuaternion(_q1.copy(a.q).invert()), lb = rb.clone().applyQuaternion(_q1.copy(b.q).invert());
    const sa = la.clone().applyQuaternion(a.q).add(a.x).sub(_v1.copy(la).applyQuaternion(a.qp).add(a.xp));
    const sb = lb.clone().applyQuaternion(b.q).add(b.x).sub(_v1.copy(lb).applyQuaternion(b.qp).add(b.xp));
    const sl = sa.sub(sb); sl.addScaledVector(n, -sl.dot(n)); const dl = sl.length();
    if (dl > 1e-9 && dl < 0.7 * C) {
      const tdir = sl.divideScalar(dl), r1 = la.applyQuaternion(a.q), r2 = lb.applyQuaternion(b.q);
      const wt = a.wAt(r1, tdir) + b.wAt(r2, tdir), Pt = tdir.multiplyScalar(dl / wt);
      a.impulse(Pt, r1, -1); b.impulse(Pt, r2, 1);
    }
  }
  // deepest contact of a sphere with the world (ground plane + collider boxes / ramps): {n, d} or null
  sphereWorld(c, r, out) {
    let best = null, bd = 0;
    { const fy = this.world.floorY || 0; if (c.y < fy + r) { bd = fy + r - c.y; best = out.n.set(0, 1, 0); } }
    for (const s of this.solids) {
      if (c.x < s.bounds[0] - r || c.x > s.bounds[1] + r || c.z < s.bounds[2] - r || c.z > s.bounds[3] + r) continue;
      if (c.y > s.top + r || c.y < s.y - r) continue;
      const [lx, lz] = s.local(c.x, c.z), hw = s.w / 2, hd = s.d / 2;
      const inside = Math.abs(lx) <= hw && Math.abs(lz) <= hd;
      const slope = s.rise ? s.rise / s.d : 0, ny = 1 / Math.hypot(1, slope);
      if (inside) {
        const top = s.topAt(lz), ht = (c.y - top) * ny;   // distance above the (sloped) top
        if (c.y >= top) {
          if (ht < r && r - ht > bd) { bd = r - ht; const [wx, wz] = s.toWorldDir(0, -slope); best = out.n.set(wx, 1, wz).normalize(); }
        } else {   // centre inside: leave by the shallowest face
          const dTop = r - ht, dx = hw - Math.abs(lx) + r, dz = hd - Math.abs(lz) + r;
          let d = dTop, nx = 0, nz = 0, ny2 = 1;
          if (dx < d) { d = dx; ny2 = 0; nx = Math.sign(lx) || 1; nz = 0; }
          if (dz < d) { d = dz; ny2 = 0; nx = 0; nz = Math.sign(lz) || 1; }
          if (d > bd) { bd = d; if (ny2) { const [wx, wz] = s.toWorldDir(0, -slope); best = out.n.set(wx, 1, wz).normalize(); } else { const [wx, wz] = s.toWorldDir(nx, nz); best = out.n.set(wx, 0, wz); } }
        }
      } else {   // beside the box: nearest point on it (edges / step nosings)
        const cx = Math.max(-hw, Math.min(hw, lx)), cz = Math.max(-hd, Math.min(hd, lz));
        const cy = Math.max(s.y, Math.min(s.topAt(cz), c.y));
        const [wx, wz] = s.toWorldDir(lx - cx, lz - cz);
        const dx = wx, dy = c.y - cy, dz = wz, dist = Math.hypot(dx, dy, dz);
        if (dist < r && dist > 1e-6 && r - dist > bd) { bd = r - dist; best = out.n.set(dx / dist, dy / dist, dz / dist); }
      }
    }
    if (!best) return null;
    out.d = bd; return out;
  }
  worldCollide(b) {
    let k = this.worldCapsule(b, b.c0, b.c1, b.r, 4, 0, 1);
    // a steel blade on stone: slides (low friction), so a dragged sword can't catch its tip and pole-vault the arm
    if (b.extra) for (const e of b.extra) k = this.worldCapsule(b, e.c0, e.c1, e.r, 7, k, 0.3);
  }
  // returns the next contact-sample slot (b.cacc: normal correction accumulated over the substep's passes per sample)
  worldCapsule(b, c0, c1, rad, maxN, k0, mu) {
    const len = c0.distanceTo(c1), ns = len < 1e-3 ? 1 : Math.min(maxN, 2 + Math.floor(len / (rad * 1.5)));
    for (let i = 0; i < ns; i++) {
      const f = ns === 1 ? 0.5 : i / (ns - 1);
      const lc = _v1.copy(c0).lerp(c1, f);
      const c = lc.clone().applyQuaternion(b.q).add(b.x);
      const hit = this.sphereWorld(c, rad, this.qc || (this.qc = { n: new THREE.Vector3(), d: 0 }));
      if (!hit) continue;
      b.gnd2 = true;
      // the contact is always fully resolved, but only up to MAX_DEPEN * h of it may turn into velocity: the rest (seed
      // overlaps such as a foot through the floor in the death pose, deep pushes from joints) moves the body without
      // launching it - the previous pose moves along, XPBD derives no speed from it
      const n = hit.n.clone(), C = Math.min(hit.d, MAX_DEPEN * H), Cx = hit.d - C;
      if (hit.d > this.maxPen && this.t > 0.2) this.maxPen = hit.d;
      // contact point on the body surface
      const r = c.addScaledVector(n, -rad).sub(b.x), lp = r.clone().applyQuaternion(_q1.copy(b.q).invert());
      const w = b.wAt(r, n), lam = C / w;
      b.impulse(_v2.copy(n).multiplyScalar(lam), r, 1);
      if (Cx > 1e-6) {
        const x0 = _v7.copy(b.x), q0 = _q5.copy(b.q).invert();
        b.impulse(_v2.copy(n).multiplyScalar(Cx / w), r, 1);
        b.xp.add(x0.subVectors(b.x, x0)); b.qp.premultiply(q0.premultiply(b.q)).normalize();
      }
      // static friction: undo tangential slip of the contact point this substep
      const pNow = _v3.copy(lp).applyQuaternion(b.q).add(b.x), pPrev = _v4.copy(lp).applyQuaternion(b.qp).add(b.xp);
      const dp = pNow.sub(pPrev); dp.addScaledVector(n, -dp.dot(n));
      const dl = dp.length();
      const cTot = (b.cacc[Math.min(31, k0 + i)] += C);   // static friction holds the substep's whole slip against its whole normal push
      if (dl > 1e-9 && dl < MU_S * mu * cTot) {
        const t = dp.divideScalar(dl).clone(), r2 = _v3.copy(lp).applyQuaternion(b.q);
        const wt = b.wAt(r2, t); b.impulse(t.multiplyScalar(-dl / wt), r2.clone(), 1);
      }
      // pre-solve normal velocity for restitution
      const r0 = lp.clone().applyQuaternion(b.qp), vn0 = n.dot(_v5.crossVectors(b.w0, r0).add(b.v0));
      this.contacts.push({ b, lp, n, C, vn0, mu });
    }
    return k0 + ns;
  }
  contactVel(c, h) {
    const b = c.b, n = c.n, r = c.lp.clone().applyQuaternion(b.q);
    // rolling resistance: armour plates don't roll - a body lying on something loses spin quickly
    b.w.multiplyScalar(Math.exp(-ROLL * h));
    const vc = _v1.crossVectors(b.w, r).add(b.v), vn = n.dot(vc), vt = vc.clone().addScaledVector(n, -vn), vtl = vt.length();
    // dynamic Coulomb friction (bounded by the normal correction this substep)
    if (vtl > 1e-6) {
      const dv = Math.min(MU_D * c.mu * c.C / h, vtl), t = vt.divideScalar(vtl), wt = b.wAt(r, t);
      b.velImpulse(t.multiplyScalar(-dv / wt), r);
    }
    // restitution: tiny bounce for hard impacts, never a depenetration pop
    const tgt = c.vn0 < -1.5 ? Math.min(-REST * c.vn0, 0.4) : 0;
    const vn2 = n.dot(_v1.crossVectors(b.w, r).add(b.v));
    if (vn2 > tgt || vn2 < tgt) { const wn = b.wAt(r, n); b.velImpulse(_v2.copy(n).multiplyScalar((tgt - vn2) / wn), r); }
  }
  checkSleep(dt) {
    // settled = over the last ~0.3 s no segment's centre moved > 1.2 cm and none turned > 2.5 deg (sub-mm contact
    // buzz averages out; a body still sliding or rolling never qualifies)
    let mv = 0, mw = 0, ms = 0; this.fast = null;
    for (const b of this.bodies) {
      const s = b.v.length() + b.w.length() * (0.5 * (b.c0.length() + b.c1.length()) + b.r);
      mv = Math.max(mv, b.v.length()); mw = Math.max(mw, b.w.length()); if (s > ms) { ms = s; this.fast = b.k; }
    }
    this.maxV = mv; this.maxW = mw; this.maxS = ms;
    this.winT = (this.winT || 0) + dt;
    if (!this.win) { this.win = this.bodies.map((b) => [b.x.clone(), b.q.clone()]); this.winT = 0; }
    if (this.winT >= 0.3) {
      let still = this.t > 0.8;
      this.bodies.forEach((b, i) => { const [x, q] = this.win[i]; if (b.x.distanceTo(x) > 0.02 || 2 * Math.acos(Math.min(1, Math.abs(b.q.dot(q)))) > 0.06) still = false; x.copy(b.x); q.copy(b.q); });
      this.winT = 0;
      // late on, slow residual creep (< ~10 cm/s at any segment surface) counts as settled too
      if (still || (this.t > 2.4 && this.maxS < 0.1)) this.stillN = (this.stillN || 0) + 1; else this.stillN = 0;
    }
    if (this.stillN >= 1 || this.t > 6) { this.asleep = true; this.settleT = this.t; for (const b of this.bodies) { b.v.set(0, 0, 0); b.w.set(0, 0, 0); } }
  }

  // ---------------------------------------------------------------- drive the skeleton
  pose() {
    const root = this.bodies[0], hip = root.bone;
    _v1.copy(root.com).negate().applyQuaternion(root.q).add(root.x);   // hip bone origin
    hip.parent.updateMatrixWorld(true);
    hip.position.copy(hip.parent.worldToLocal(_v1));
    for (const b of this.bodies) setBoneWorldQuat(b.bone, b.q);   // parents first (SEG order); updates children
  }

  // ---------------------------------------------------------------- diagnostics (tests)
  stats() {
    const J = {};
    for (const b of this.bodies) {
      if (!b.par) continue;
      const d = this.decomp(this.rel(b, new THREE.Quaternion())), L = b.lim;
      J[b.k] = { flex: +(d.a + b.flex0).toFixed(3), side: +d.b.toFixed(3), twist: +d.t.toFixed(3), lim: [+(L.aMin + b.flex0).toFixed(2), +(L.aMax + b.flex0).toFixed(2)], hinge: !!L.hinge,
        cone: L.hinge ? null : +this.ellNorm(d.a, d.b, L).toFixed(3), tw: [L.tMin, L.tMax] };
    }
    // lowest capsule surface vs world, and penetration
    let minClear = 1e9, pen = 0; const out = { n: new THREE.Vector3(), d: 0 };
    this.solids = this.solids || this.world.solids;
    const caps = []; for (const b of this.bodies) { caps.push([b, b.c0, b.c1, b.r, b.k]); if (b.extra) for (const e of b.extra) caps.push([b, e.c0, e.c1, e.r, b.k + '-weapon']); }
    for (const [b, c0, c1, rr, nm] of caps) for (const f of [0, 0.25, 0.5, 0.75, 1]) {
      const c = c0.clone().lerp(c1, f).applyQuaternion(b.q).add(b.x);
      const g = this.world.groundAt(c.x, c.z, c.y + 0.05, _ga).y;
      if (c.y - rr - g < minClear) { minClear = c.y - rr - g; this.lowest = nm; }
      const hit = this.sphereWorld(c, rr, out); if (hit) pen = Math.max(pen, hit.d);
    }
    // joint gap (attachment error) and NaN
    let gap = 0, nan = 0;
    for (const b of this.bodies) {
      if (!fin(b.x)) nan++;
      if (!b.par) continue;
      const p1 = b.aP.clone().applyQuaternion(b.par.q).add(b.par.x), p2 = b.aC.clone().applyQuaternion(b.q).add(b.x); gap = Math.max(gap, p1.distanceTo(p2));
    }
    return { t: +this.t.toFixed(2), asleep: this.asleep, settleT: this.settleT, maxV: +(this.maxV || 0).toFixed(3), maxW: +(this.maxW || 0).toFixed(3), maxS: +(this.maxS || 0).toFixed(3), fast: this.fast, minClear: +minClear.toFixed(3), lowest: this.lowest, pen: +pen.toFixed(4), maxPen: +this.maxPen.toFixed(4), gap: +gap.toFixed(4), nan, nanFix: this.nanFix, J };
  }
  weapons() { return ['Lhand', 'Rhand'].map((k) => (this.by[k].extra || []).map((e) => +e.c0.distanceTo(e.c1).toFixed(2))); }
  pairList() { return this.pairs.map(([a, b, k]) => a.k + '-' + b.k + (k < 1 ? '@' + k.toFixed(2) : '')); }
  capsules() { return this.bodies.map((b) => ({ k: b.k, r: +b.fitR.toFixed(3), len: +b.fitC0.distanceTo(b.fitC1).toFixed(3), c: b.fitC0.clone().add(b.fitC1).multiplyScalar(0.5).toArray().map((x) => +x.toFixed(3)), unit: b.unit, m: +(MASS * b.m / MSUM).toFixed(1), n: b.nfit })); }
}
