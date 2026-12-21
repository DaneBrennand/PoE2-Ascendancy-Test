// IK helpers operating on three.js bones in world space.
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _pole = new THREE.Vector3(), _knee = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qw = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qo = new THREE.Quaternion();

export function worldPos(bone, out) { return out.setFromMatrixPosition(bone.matrixWorld); }

// rotate `bone` (in world space) by quaternion `dq`, keep it consistent for children
export function rotateBoneWorld(bone, dq) {
  bone.getWorldQuaternion(_qw);
  bone.parent.getWorldQuaternion(_qp);
  _qo.copy(dq).multiply(_qw);
  bone.quaternion.copy(_qp.invert().multiply(_qo));
  bone.updateMatrixWorld(true);
}

// set world rotation of a bone
export function setBoneWorldQuat(bone, wq) {
  bone.parent.getWorldQuaternion(_qp);
  bone.quaternion.copy(_qp.invert().multiply(wq));
  bone.updateMatrixWorld(true);
}

// Two-bone IK: upper (a), lower (b), end (c). target world pos. poleHint: world direction the knee should point.
export function solveTwoBone(a, b, c, target, poleDir, weight = 1) {
  if (weight <= 0.001) return;
  worldPos(a, _a); worldPos(b, _b); worldPos(c, _c);
  const lab = _a.distanceTo(_b), lbc = _b.distanceTo(_c);
  _t.copy(target);
  let dist = _a.distanceTo(_t);
  const L = lab + lbc, minL = Math.abs(lab - lbc) + 1e-3;
  const dir = _v1.subVectors(_t, _a);
  if (dist < 1e-5) return;
  dir.divideScalar(dist);
  // soft IK: past 95% of reach the effective distance eases exponentially toward (never reaching) 99.2% of full
  // extension, so the knee never snaps straight or pops when a target drifts slightly out of reach
  const soft = L * 0.95, hard = L * 0.992;
  if (dist > soft) dist = soft + (hard - soft) * (1 - Math.exp(-(dist - soft) / (hard - soft)));
  dist = Math.max(dist, minL);
  // pole: remove component along dir
  _pole.copy(poleDir).addScaledVector(dir, -poleDir.dot(dir));
  if (_pole.lengthSq() < 1e-8) { _pole.subVectors(_b, _a).addScaledVector(dir, -_v2.subVectors(_b, _a).dot(dir)); }
  _pole.normalize();
  const cosA = (lab * lab + dist * dist - lbc * lbc) / (2 * lab * dist);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  _knee.copy(_a).addScaledVector(dir, cosA * lab).addScaledVector(_pole, sinA * lab);
  // rotate upper
  _v2.subVectors(_b, _a).normalize();
  const want = new THREE.Vector3().subVectors(_knee, _a).normalize();
  _q.setFromUnitVectors(_v2, want);
  if (weight < 1) _q.slerp(new THREE.Quaternion(), 1 - weight);
  rotateBoneWorld(a, _q);
  // rotate lower
  worldPos(b, _b); worldPos(c, _c);
  const endT = new THREE.Vector3().copy(_a).addScaledVector(dir, dist);
  _v2.subVectors(_c, _b).normalize();
  want.subVectors(endT, _b).normalize();
  _q.setFromUnitVectors(_v2, want);
  if (weight < 1) _q.slerp(new THREE.Quaternion(), 1 - weight);
  rotateBoneWorld(b, _q);
}

// critically damped spring helpers
export function damp(cur, target, lambda, dt) { return target + (cur - target) * Math.exp(-lambda * dt); }
export function dampAngle(cur, target, lambda, dt) {
  let d = ((target - cur + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return cur + d * (1 - Math.exp(-lambda * dt));
}
export function angleDiff(a, b) { return ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; }
export class Spring {
  constructor(k = 120, c = 18) { this.x = 0; this.v = 0; this.k = k; this.c = c; }
  update(target, dt) { const a = (target - this.x) * this.k - this.v * this.c; this.v += a * dt; this.x += this.v * dt; return this.x; }
}
