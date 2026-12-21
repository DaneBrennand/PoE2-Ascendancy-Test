// Skirt cloth for BodyDouble's bone chains (verlet / position-based, fixed 90 Hz).
// - The modelled shape (bind pose relative to the hips) is the rest target: at rest the skirt is exactly as authored.
// - Inertia: particles lag in world space (scaled), giving weight; shape-memory is strong at the waist, loose at the hem.
// - Inextensible chains, ring stretch limits between neighbouring strips, leg capsules (kicks push the cloth),
//   world collision (ground, stairs, ramps) with friction so the hem drapes over steps.
// - Bones are written as a minimal swing from their rest orientation (no accumulated twist / flipping).
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qp = new THREE.Quaternion(); const _skp = new THREE.Vector3();

export class Skirt {
  constructor(char, world) {
    this.world = world; this.enabled = true;
    const names = char.meta.joints; const J = (n) => char.bones[names.indexOf(n)];
    this.hip = J('hip_jntBnd');
    // shape-memory is a per-second pull toward the authored pose: firm at the waist band, loose and swingy at the hem
    // heavy armoured cloth: lags the body (inertia), strongly damped (no jelly), full gravity, gentle shape-memory at the hem
    this.params = { inertia: 0.7, damping: 0.93, airDrag: 2.5, gravity: 9.8, stiffTop: 45, stiffBottom: 2.2, ringSlack: 1.12, ringMin: 0.6, radius: 0.045, friction: 0.85, iterations: 6, maxStep: 0.05, maxBend: 1.1 };
    this.chains = char.meta.skirt.map((c) => {
      const bones = c.joints.map((j) => char.bones[j]);
      return { bones, n: bones.length, dangle: !!c.dangle, restLocalP: bones.map((b) => b.position.clone()), restLocalQ: bones.map((b) => b.quaternion.clone()),
        p: bones.map(() => new THREE.Vector3()), prev: bones.map(() => new THREE.Vector3()), rest: bones.map(() => new THREE.Vector3()),
        restQ: bones.map(() => new THREE.Quaternion()), len: bones.map((b, k) => (k ? b.position.length() : 0)),
        // pelvis section: everything under the hip plates stays exactly on the authored (skinned) shape so the cloth
        // slides out from UNDER the plates; the sim fades in below them (bind height 0.88 m -> 0.70 m, waist band 1.03 m)
        pin: c.joints.map((j) => { const y = char.meta.bindWorld[j][13]; return y >= 0.88 ? 1 : y <= 0.70 ? 0 : (y - 0.70) / 0.18 * (y - 0.70) / 0.18 * (3 - 2 * (y - 0.70) / 0.18); }) };
    });
    this.caps = [
      // knee radii cover the spiked knee guards (the cloth must ride over them, not be pierced by them)
      [J('L_thigh_jntBnd'), J('L_knee_jntBnd'), 0.145, 0.15], [J('L_knee_jntBnd'), J('L_ankle_jntBnd'), 0.15, 0.095],
      [J('R_thigh_jntBnd'), J('R_knee_jntBnd'), 0.145, 0.15], [J('R_knee_jntBnd'), J('R_ankle_jntBnd'), 0.15, 0.095],
      [J('L_ankle_jntBnd'), J('L_toe_jntBnd'), 0.11, 0.085], [J('R_ankle_jntBnd'), J('R_toe_jntBnd'), 0.11, 0.085],
    ].map((c) => ({ a: c[0], b: c[1], ra: c[2], rb: c[3], pa: new THREE.Vector3(), pb: new THREE.Vector3() }));
    this.plateSkin(char);
    this.hipPrev = new THREE.Vector3(); this.inited = false; this.acc = 0;
    this.ring = [];
  }
  // Layering: legs < skirt < hip plates. The plates (BodyOpaque) are skinned ~half to the hip and ~quarter to each
  // thigh, the skirt under them only to its chain joints - so as soon as a thigh moved, plate and skirt drifted apart
  // (the cloth was pushed out through the plates, or - held to the hips - the thigh came through the cloth). Each skirt
  // joint under the plates now borrows the skin weights of the plate vertices right above it and follows exactly the
  // same blend of hip/thigh motion: the two layers move as one sandwich, the cloth sim fades in below the plates.
  plateSkin(char) {
    let mesh = null; char.root.traverse((o) => { if (o.isSkinnedMesh && o.name === 'BodyOpaque') mesh = o; });
    this.plateMesh = mesh; if (!mesh) return;
    const g = mesh.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, bones = mesh.skeleton.bones;
    const skirtBone = bones.map((b) => /^skirt_/.test(b.name));
    // candidate plate vertices: hip band, outside the body core, not themselves on the skirt chains
    const cand = []; const v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { const y = P.getY(i); if (y < 0.6 || y > 1.1) continue;
      let sk = 0; for (let c = 0; c < 4; c++) if (skirtBone[SI.getComponent(i, c)]) sk += SW.getComponent(i, c); if (sk > 0.3) continue; cand.push(i); }
    for (const ch of this.chains) {
      ch.skin = ch.bones.map((b, k) => {
        if (!(ch.pin[k] > 0)) return null;
        const j = this.jointIndex(char, b); const bw = char.meta.bindWorld[j]; const p = new THREE.Vector3(bw[12], bw[13], bw[14]);
        const near = []; for (const i of cand) { v.fromBufferAttribute(P, i); const d = v.distanceToSquared(p); if (d < 0.0225) near.push([d, i]); }   // within 15 cm
        near.sort((a, c) => a[0] - c[0]); const W = new Map(); let tot = 0;
        for (const [d, i] of near.slice(0, 16)) { const f = 1 / (Math.sqrt(d) + 0.01);
          for (let c = 0; c < 4; c++) { const bi = SI.getComponent(i, c), w = SW.getComponent(i, c); if (w <= 0 || skirtBone[bi]) continue; W.set(bi, (W.get(bi) || 0) + w * f); tot += w * f; } }
        if (!tot) return null;
        const list = [...W].map(([bi, w]) => [bi, w / tot]).filter((e) => e[1] > 0.02); const t2 = list.reduce((a, e) => a + e[1], 0); list.forEach((e) => { e[1] /= t2; });
        return { p, list };
      });
    }
  }
  jointIndex(char, bone) { return char.bones.indexOf(bone); }
  // world position of a bind-space point skinned with the given (plate) weights, for the current pose
  skinPoint(sk, out) {
    const m = this.plateMesh; const acc = out.set(0, 0, 0); const t = _c;
    for (const [bi, w] of sk.list) { const b = m.skeleton.bones[bi];
      t.copy(sk.p).applyMatrix4(m.bindMatrix).applyMatrix4(m.skeleton.boneInverses[bi]).applyMatrix4(b.matrixWorld); acc.addScaledVector(t, w); }
    return acc.applyMatrix4(m.bindMatrixInverse).applyMatrix4(m.matrixWorld);
  }
  // rest (authored) world transforms of every skirt bone for the current hip pose
  computeRest() {
    for (const ch of this.chains) {
      for (let k = 0; k < ch.n; k++) { ch.bones[k].position.copy(ch.restLocalP[k]); ch.bones[k].quaternion.copy(ch.restLocalQ[k]); }
      ch.bones[0].updateMatrixWorld(true);
      for (let k = 0; k < ch.n; k++) { ch.rest[k].setFromMatrixPosition(ch.bones[k].matrixWorld); ch.bones[k].getWorldQuaternion(ch.restQ[k]); }
      if (ch.skin) for (let k = 1; k < ch.n; k++) { const sk = ch.skin[k]; if (!sk) continue; ch.rest[k].lerp(this.skinPoint(sk, _skp), ch.pin[k]); }
    }
  }
  reset() {
    this.computeRest();
    for (const ch of this.chains) for (let k = 0; k < ch.n; k++) { ch.p[k].copy(ch.rest[k]); ch.prev[k].copy(ch.rest[k]); }
    // per-particle collider scale: the authored idle shape must never be pushed by the leg colliders
    for (const c of this.caps) { c.pa.setFromMatrixPosition(c.a.matrixWorld); c.pb.setFromMatrixPosition(c.b.matrixWorld); }
    for (const ch of this.chains) ch.capS = ch.rest.map((r) => this.caps.map((c) => {
      _b.subVectors(c.pb, c.pa); const t = Math.max(0, Math.min(1, _a.subVectors(r, c.pa).dot(_b) / (_b.lengthSq() || 1e-6)));
      const d = _a.copy(c.pa).addScaledVector(_b, t).distanceTo(r); const rr = c.ra + (c.rb - c.ra) * t + this.params.radius;
      return Math.max(0.78, Math.min(1, 0.95 * d / rr));
    }));
    if (!this.ring.length) {
      const N = this.chains.length;
      for (let i = 0; i < N; i++) {
        const A = this.chains[i], B = this.chains[(i + 1) % N]; const m = Math.min(A.n, B.n);
        for (let k = 1; k < m; k++) this.ring.push({ A, B, k, d: A.rest[k].distanceTo(B.rest[k]) });
      }
    }
    this.hip.getWorldPosition(this.hipPrev); this.inited = true;
  }
  update(dt) {
    if (!this.enabled) { this.computeRest(); return; }
    if (!this.inited) this.reset();
    this.computeRest();
    for (const c of this.caps) { c.pa.setFromMatrixPosition(c.a.matrixWorld); c.pb.setFromMatrixPosition(c.b.matrixWorld); }
    const hipNow = _c.setFromMatrixPosition(this.hip.matrixWorld);
    const hipDelta = _a.subVectors(hipNow, this.hipPrev).clone(); this.hipPrev.copy(hipNow);
    if (hipDelta.length() > 1.0) { this.reset(); return this.writeBones(); }
    // carry particles partially with the body (inertia < 1 = less world-space lag)
    const carry = 1 - this.params.inertia;
    for (const ch of this.chains) for (let k = 1; k < ch.n; k++) { ch.p[k].addScaledVector(hipDelta, carry); ch.prev[k].addScaledVector(hipDelta, carry); }
    const h = 1 / 90; this.acc += dt; let steps = 0;
    while (this.acc >= h && steps < 4) { this.step(h); this.pinTop(); this.acc -= h; steps++; }
    if (steps >= 4) this.acc = 0;
    this.writeBones();
  }
  step(h) {
    const P = this.params; const g = P.gravity * h * h;
    for (const ch of this.chains) {
      ch.p[0].copy(ch.rest[0]); ch.prev[0].copy(ch.rest[0]);
      const n = ch.n;
      for (let k = 1; k < n; k++) {
        const p = ch.p[k], pr = ch.prev[k];
        _b.subVectors(p, pr).multiplyScalar(P.damping * Math.exp(-P.airDrag * h));
        const sp = _b.length(); if (sp > P.maxStep) _b.multiplyScalar(P.maxStep / sp);
        pr.copy(p); p.add(_b); p.y -= g;
        const t = (k - 1) / Math.max(1, n - 2);
        let rate = Math.exp(Math.log(P.stiffTop) + (Math.log(P.stiffBottom) - Math.log(P.stiffTop)) * Math.pow(t, 0.45));
        if (ch.dangle) rate = Math.max(rate, 9);   // centre plates: heavy rigid-ish pendulum
        p.lerp(ch.rest[k], 1 - Math.exp(-rate * h));
      }
    }
    for (let it = 0; it < P.iterations; it++) {
      // inextensible chains (parent-anchored)
      for (const ch of this.chains) {
        for (let k = 1; k < ch.n; k++) {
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
        const a = r.A.p[r.k], b = r.B.p[r.k]; _b.subVectors(b, a); const d = _b.length() || 1e-6; const max = r.d * P.ringSlack;
        const min = r.d * P.ringMin;
        if (d > max) { const c = (d - max) / d * 0.5; a.addScaledVector(_b, c); b.addScaledVector(_b, -c); }
        else if (d < min) { const c = (d - min) / d * 0.5; a.addScaledVector(_b, c); b.addScaledVector(_b, -c); }
      }
      // collisions: legs + world
      for (const ch of this.chains) {
        for (let k = 1; k < ch.n; k++) {
          const p = ch.p[k];
          const cs = ch.capS[k];
          for (let ci = 0; ci < this.caps.length; ci++) { const c = this.caps[ci]; this.capsule(p, c.pa, c.pb, (c.ra + P.radius) * cs[ci], (c.rb + P.radius) * cs[ci]); }
          if (this.world.collidePoint(p, P.radius)) {
            const pr = ch.prev[k]; _b.subVectors(p, pr); _b.y = Math.min(0, _b.y); pr.addScaledVector(_b, P.friction);
          }
        }
      }
    }
  }
  pinTop() {
    for (const ch of this.chains) for (let k = 1; k < ch.n; k++) { const w = ch.pin[k]; if (w <= 0) continue;
      ch.p[k].lerp(ch.rest[k], w); ch.prev[k].lerp(ch.rest[k], w); }
  }
  capsule(p, a, b, ra, rb) {
    _b.subVectors(b, a); const L2 = _b.lengthSq() || 1e-6;
    let t = _q.set(0, 0, 0, 1) && ((p.x - a.x) * _b.x + (p.y - a.y) * _b.y + (p.z - a.z) * _b.z) / L2; t = Math.max(0, Math.min(1, t));
    const r = ra + (rb - ra) * t;
    const cx = a.x + _b.x * t, cy = a.y + _b.y * t, cz = a.z + _b.z * t;
    const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz; const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < r * r) { const d = Math.sqrt(d2) || 1e-6; const k = (r - d) / d; p.x += dx * k; p.y += dy * k; p.z += dz * k; }
  }
  writeBones() {
    const hipQ = this.hip.getWorldQuaternion(new THREE.Quaternion());
    for (const ch of this.chains) {
      // Q_k = D_k * Rest_k ; D_k = Swing_k * D_(k-1) ; Swing_k rotates (D_(k-1) * restDir_k) onto the simulated dir
      let D = new THREE.Quaternion(); let parentQ = hipQ;
      for (let k = 0; k < ch.n; k++) {
        if (k < ch.n - 1) {
          _a.subVectors(ch.rest[k + 1], ch.rest[k]).normalize().applyQuaternion(D);
          _b.subVectors(ch.p[k + 1], k === 0 ? ch.rest[0] : ch.p[k]).normalize();
          D = new THREE.Quaternion().setFromUnitVectors(_a, _b).multiply(D);
        }
        const Q = _q.copy(D).multiply(ch.restQ[k]);
        ch.bones[k].quaternion.copy(_q2.copy(parentQ).invert().multiply(Q));
        ch.bones[k].position.copy(ch.restLocalP[k]);
        parentQ = Q.clone();
      }
      ch.bones[0].updateMatrixWorld(true);
    }
  }
}
