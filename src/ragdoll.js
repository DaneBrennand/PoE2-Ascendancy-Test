// Death ragdoll: a Verlet particle skeleton (hips, spine, head, arms, legs) with distance + bracing constraints and
// ground collision, seeded from the pose and momentum at the moment of death. The real bones are then driven from the
// particles through aim frames (each bone keeps its own twist from the death pose), so the armour, weapons and skirt
// cloth all follow the body as it collapses.
import * as THREE from 'three';
import { setBoneWorldQuat } from './ik.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

// particle names -> bone used to seed it
const P = ['hip', 'chest', 'neck', 'head', 'Lsh', 'Lel', 'Lwr', 'Rsh', 'Rel', 'Rwr', 'Lth', 'Lkn', 'Lan', 'Lto', 'Rth', 'Rkn', 'Ran', 'Rto'];
const SEED = { hip: 'hip_jntBnd', chest: 'chest_jntBnd', neck: 'neck_jntBnd', head: 'head_jntBnd', Lsh: 'L_shoulder_jntBnd', Lel: 'L_elbow_jntBnd', Lwr: 'L_wrist_jntBnd',
  Rsh: 'R_shoulder_jntBnd', Rel: 'R_elbow_jntBnd', Rwr: 'R_wrist_jntBnd', Lth: 'L_thigh_jntBnd', Lkn: 'L_knee_jntBnd', Lan: 'L_ankle_jntBnd', Lto: 'L_toe_jntBnd',
  Rth: 'R_thigh_jntBnd', Rkn: 'R_knee_jntBnd', Ran: 'R_ankle_jntBnd', Rto: 'R_toe_jntBnd' };
const RAD = { hip: 0.14, chest: 0.16, neck: 0.08, head: 0.13, Lsh: 0.09, Rsh: 0.09, Lel: 0.07, Rel: 0.07, Lwr: 0.06, Rwr: 0.06, Lth: 0.1, Rth: 0.1, Lkn: 0.08, Rkn: 0.08, Lan: 0.07, Ran: 0.07, Lto: 0.04, Rto: 0.04 };
// structural links (rigid) and braces (keep the torso a body, not a chain)
const LINKS = [['hip', 'chest'], ['chest', 'neck'], ['neck', 'head'], ['chest', 'Lsh'], ['chest', 'Rsh'], ['Lsh', 'Rsh'], ['Lsh', 'Lel'], ['Lel', 'Lwr'], ['Rsh', 'Rel'], ['Rel', 'Rwr'],
  ['hip', 'Lth'], ['hip', 'Rth'], ['Lth', 'Rth'], ['Lth', 'Lkn'], ['Lkn', 'Lan'], ['Lan', 'Lto'], ['Rth', 'Rkn'], ['Rkn', 'Ran'], ['Ran', 'Rto'],
  ['Lth', 'chest'], ['Rth', 'chest'], ['Lsh', 'hip'], ['Rsh', 'hip'], ['Lth', 'Rsh'], ['Rth', 'Lsh'], ['head', 'chest'], ['Lsh', 'neck'], ['Rsh', 'neck'], ['Lkn', 'Rth'], ['Rkn', 'Lth']];
// soft limits: joints may fold but not collapse through themselves (min distance as a fraction of the rest length)
const MINS = [['Lth', 'Lan', 0.55], ['Rth', 'Ran', 0.55], ['Lsh', 'Lwr', 0.4], ['Rsh', 'Rwr', 0.4], ['hip', 'head', 0.75], ['Lkn', 'Lto', 0.6], ['Rkn', 'Rto', 0.6]];

export class Ragdoll {
  constructor(player, world) {
    this.player = player; this.world = world; this.on = false;
    const names = player.char.meta.joints; this.B = {};
    for (const k of P) this.B[k] = player.char.bones[names.indexOf(SEED[k])];
    this.extra = { spine1: player.b.spine1, spine2: player.b.spine2 };
    this.p = {}; this.o = {};
    for (const k of P) { this.p[k] = new THREE.Vector3(); this.o[k] = new THREE.Vector3(); }
    this.prevSeed = {}; for (const k of P) this.prevSeed[k] = new THREE.Vector3();
    this.hasPrev = false;
  }
  // called every frame while alive: remember the pose so the ragdoll inherits the real motion at death
  track() { for (const k of P) this.B[k].getWorldPosition(this.prevSeed[k]); this.hasPrev = true; }
  start(impulse = new THREE.Vector3(), dt = 1 / 60) {
    this.on = true; this.t = 0;
    for (const k of P) { this.B[k].getWorldPosition(this.p[k]); this.o[k].copy(this.hasPrev ? this.prevSeed[k] : this.p[k]); }
    // the killing blow: shove the upper body most, the legs least (so it buckles and topples)
    const up = { hip: 0.6, chest: 1.0, neck: 1.0, head: 1.1, Lsh: 0.9, Rsh: 0.9, Lel: 0.9, Rel: 0.9, Lwr: 0.9, Rwr: 0.9, Lth: 0.4, Rth: 0.4, Lkn: 0.25, Rkn: 0.25, Lan: 0.1, Ran: 0.1, Lto: 0.1, Rto: 0.1 };
    for (const k of P) this.o[k].addScaledVector(impulse, -dt * up[k]);
    this.rest = LINKS.map(([a, b]) => this.p[a].distanceTo(this.p[b]));
    this.mins = MINS.map(([a, b, f]) => this.p[a].distanceTo(this.p[b]) * f);
    // aim frames at the moment of death (each bone keeps its own twist relative to these)
    const F = (bone, a, s) => ({ bone, q0: bone.getWorldQuaternion(new THREE.Quaternion()), basis0: this.basis(a, s) });
    const B = this.B;
    this.frames = [
      ['hip', F(B.hip, () => this.d('hip', 'chest'), () => this.d('Lth', 'Rth'))],
      ['chest', F(B.chest, () => this.d('chest', 'neck'), () => this.d('Lsh', 'Rsh'))],
      ['neck', F(B.neck, () => this.d('neck', 'head'), () => this.d('Lsh', 'Rsh'))],
      ['Lsh', F(B.Lsh, () => this.d('Lsh', 'Lel'), () => this.d('Lel', 'Lwr'))], ['Lel', F(B.Lel, () => this.d('Lel', 'Lwr'), () => this.d('Lsh', 'Lel'))],
      ['Rsh', F(B.Rsh, () => this.d('Rsh', 'Rel'), () => this.d('Rel', 'Rwr'))], ['Rel', F(B.Rel, () => this.d('Rel', 'Rwr'), () => this.d('Rsh', 'Rel'))],
      ['Lth', F(B.Lth, () => this.d('Lth', 'Lkn'), () => this.d('Lkn', 'Lan'))], ['Lkn', F(B.Lkn, () => this.d('Lkn', 'Lan'), () => this.d('Lth', 'Lkn'))],
      ['Lan', F(B.Lan, () => this.d('Lan', 'Lto'), () => this.d('Lkn', 'Lan'))],
      ['Rth', F(B.Rth, () => this.d('Rth', 'Rkn'), () => this.d('Rkn', 'Ran'))], ['Rkn', F(B.Rkn, () => this.d('Rkn', 'Ran'), () => this.d('Rth', 'Rkn'))],
      ['Ran', F(B.Ran, () => this.d('Ran', 'Rto'), () => this.d('Rkn', 'Ran'))],
    ];
    this.sp0 = [this.extra.spine1.getWorldQuaternion(new THREE.Quaternion()), this.extra.spine2.getWorldQuaternion(new THREE.Quaternion())];
    this.head0 = B.head.getWorldQuaternion(new THREE.Quaternion());
  }
  stop() { this.on = false; }
  d(a, b) { return _c.subVectors(this.p[b], this.p[a]).clone(); }
  basis(fa, fs) {
    const a = fa().normalize(); let s = fs(); s.addScaledVector(a, -s.dot(a));
    if (s.lengthSq() < 1e-8) s.set(a.y, -a.x, 0.3).addScaledVector(a, -a.dot(_a.set(a.y, -a.x, 0.3)));
    s.normalize(); const c = new THREE.Vector3().crossVectors(a, s);
    return new THREE.Matrix4().makeBasis(a, s, c);
  }
  update(dt) {
    if (!this.on) return;
    this.t += dt;
    const steps = 3, h = Math.min(dt, 1 / 30) / steps, g = -9.8;
    for (let s = 0; s < steps; s++) {
      // integrate (air drag grows as the body settles, so it comes to rest instead of jittering)
      const drag = this.t < 1.2 ? 0.995 : 0.96;
      for (const k of P) {
        const p = this.p[k], o = this.o[k];
        _a.subVectors(p, o).multiplyScalar(drag); o.copy(p); p.add(_a); p.y += g * h * h;
      }
      for (let it = 0; it < 8; it++) {
        LINKS.forEach(([a, b], i) => this.solve(a, b, this.rest[i], 1));
        MINS.forEach(([a, b], i) => { const d = this.p[a].distanceTo(this.p[b]); if (d < this.mins[i]) this.solve(a, b, this.mins[i], 1); });
        // ground (and steps / ramps): push out, with friction against sliding
        for (const k of P) {
          const p = this.p[k], r = RAD[k];
          const gy = this.world.groundAt(p.x, p.z, p.y + 0.6).y + r;
          if (p.y < gy) {
            p.y = gy; const o = this.o[k];
            o.x = p.x + (o.x - p.x) * 0.35; o.z = p.z + (o.z - p.z) * 0.35;   // friction
            if (o.y < p.y) o.y = p.y + (o.y - p.y) * 0.2;
          }
        }
      }
    }
    this.pose();
  }
  solve(a, b, rest, k) {
    const pa = this.p[a], pb = this.p[b]; _a.subVectors(pb, pa); const d = _a.length() || 1e-6;
    const diff = (d - rest) / d * 0.5 * k; pa.addScaledVector(_a, diff); pb.addScaledVector(_a, -diff);
  }
  pose() {
    const B = this.B;
    // hips: translate + orient
    const hip = B.hip; hip.parent.updateMatrixWorld(true);
    hip.position.copy(hip.parent.worldToLocal(_b.copy(this.p.hip)));
    const rot = {};
    const cur = (name) => {
      switch (name) {
        case 'hip': return this.basis(() => this.d('hip', 'chest'), () => this.d('Lth', 'Rth'));
        case 'chest': return this.basis(() => this.d('chest', 'neck'), () => this.d('Lsh', 'Rsh'));
        case 'neck': return this.basis(() => this.d('neck', 'head'), () => this.d('Lsh', 'Rsh'));
        case 'Lsh': return this.basis(() => this.d('Lsh', 'Lel'), () => this.d('Lel', 'Lwr'));
        case 'Lel': return this.basis(() => this.d('Lel', 'Lwr'), () => this.d('Lsh', 'Lel'));
        case 'Rsh': return this.basis(() => this.d('Rsh', 'Rel'), () => this.d('Rel', 'Rwr'));
        case 'Rel': return this.basis(() => this.d('Rel', 'Rwr'), () => this.d('Rsh', 'Rel'));
        case 'Lth': return this.basis(() => this.d('Lth', 'Lkn'), () => this.d('Lkn', 'Lan'));
        case 'Lkn': return this.basis(() => this.d('Lkn', 'Lan'), () => this.d('Lth', 'Lkn'));
        case 'Lan': return this.basis(() => this.d('Lan', 'Lto'), () => this.d('Lkn', 'Lan'));
        case 'Rth': return this.basis(() => this.d('Rth', 'Rkn'), () => this.d('Rkn', 'Ran'));
        case 'Rkn': return this.basis(() => this.d('Rkn', 'Ran'), () => this.d('Rth', 'Rkn'));
        case 'Ran': return this.basis(() => this.d('Ran', 'Rto'), () => this.d('Rkn', 'Ran'));
      }
      return null;
    };
    for (const [k, f] of this.frames) {
      const M = cur(k); _m.copy(M).multiply(f.basis0.clone().transpose());   // rotation that carries the death frame to the current one
      _q.setFromRotationMatrix(_m); rot[k] = _q.clone();
      const qw = _q.clone().multiply(f.q0);
      if (k === 'chest') {   // spine blends between hips and chest
        const qh = rot.hip.clone(), qc = _q.clone();
        setBoneWorldQuat(this.extra.spine1, qh.clone().slerp(qc, 0.33).multiply(this.sp0[0])); this.extra.spine1.updateMatrixWorld(true);
        setBoneWorldQuat(this.extra.spine2, qh.clone().slerp(qc, 0.66).multiply(this.sp0[1])); this.extra.spine2.updateMatrixWorld(true);
      }
      setBoneWorldQuat(f.bone, qw); f.bone.updateMatrixWorld(true);
      if (k === 'neck') { setBoneWorldQuat(B.head, _q.clone().multiply(this.head0)); B.head.updateMatrixWorld(true); }
    }
  }
}
