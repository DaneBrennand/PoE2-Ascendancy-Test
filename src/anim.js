// Animation library: loads the packed clip data and provides sampling + pose blending utilities.
import * as THREE from 'three';

export class Pose {
  constructor(n) { this.n = n; this.t = new Float32Array(n * 3); this.q = new Float32Array(n * 4); }
  copy(p) { this.t.set(p.t); this.q.set(p.q); return this; }
  identityFrom(bindT, bindQ) { this.t.set(bindT); this.q.set(bindQ); return this; }
}

function nlerpInto(out, o, a, ia, b, ib, w) {
  let ax = a[ia], ay = a[ia + 1], az = a[ia + 2], aw = a[ia + 3];
  let bx = b[ib], by = b[ib + 1], bz = b[ib + 2], bw = b[ib + 3];
  if (ax * bx + ay * by + az * bz + aw * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; }
  const x = ax + (bx - ax) * w, y = ay + (by - ay) * w, z = az + (bz - az) * w, ww = aw + (bw - aw) * w;
  const l = 1 / Math.hypot(x, y, z, ww);
  out[o] = x * l; out[o + 1] = y * l; out[o + 2] = z * l; out[o + 3] = ww * l;
}

export class Clip {
  constructor(name, meta, buf, nj) {
    this.name = name; Object.assign(this, meta); this.nj = nj;
    this.T = new Float32Array(buf, meta.offT, meta.frames * nj * 3);
    const qi = new Int16Array(buf, meta.offQ, meta.frames * nj * 4);
    this.Q = new Float32Array(qi.length);
    for (let i = 0; i < qi.length; i++) this.Q[i] = qi[i] / 32767;
    // first left-foot plant -> phase offset (for synced locomotion blending)
    this.phaseOffset = 0;
    if (meta.contact && meta.loop) {
      const c = meta.contact.L; const n = c.length;
      for (let i = 0; i < n; i++) { if (c[i] > 0.5 && c[(i - 1 + n) % n] < 0.5) { this.phaseOffset = i / n; break; } }
    }
  }
  // time in seconds -> pose. Cubic (Catmull-Rom) interpolation between keys for smooth arcs at any playback rate.
  sample(time, out) {
    const F = this.frames, nj = this.nj;
    let f = time * 30;
    if (this.loop) { f = ((f % F) + F) % F; } else { f = Math.min(Math.max(f, 0), F - 1); }
    const i1 = Math.floor(f); const w = f - i1;
    const wrap = (i) => this.loop ? ((i % F) + F) % F : Math.min(Math.max(i, 0), F - 1);
    const i0 = wrap(i1 - 1), i2 = wrap(i1 + 1), i3 = wrap(i1 + 2);
    const T = this.T, Q = this.Q, ot = out.t, oq = out.q;
    const w2 = w * w, w3 = w2 * w;
    const c0 = -0.5 * w3 + w2 - 0.5 * w, c1 = 1.5 * w3 - 2.5 * w2 + 1, c2 = -1.5 * w3 + 2 * w2 + 0.5 * w, c3 = 0.5 * w3 - 0.5 * w2;
    const b0 = i0 * nj, b1 = i1 * nj, b2 = i2 * nj, b3 = i3 * nj;
    for (let j = 0; j < nj; j++) {
      for (let k = 0; k < 3; k++) {
        ot[j * 3 + k] = T[(b0 + j) * 3 + k] * c0 + T[(b1 + j) * 3 + k] * c1 + T[(b2 + j) * 3 + k] * c2 + T[(b3 + j) * 3 + k] * c3;
      }
      // quaternions: align hemispheres to the i1 key, cubic blend, renormalise
      const q1 = (b1 + j) * 4;
      let x = 0, y = 0, z = 0, ww = 0;
      const acc = (base, c) => { const o = (base + j) * 4; const s = (Q[o] * Q[q1] + Q[o + 1] * Q[q1 + 1] + Q[o + 2] * Q[q1 + 2] + Q[o + 3] * Q[q1 + 3]) < 0 ? -c : c;
        x += Q[o] * s; y += Q[o + 1] * s; z += Q[o + 2] * s; ww += Q[o + 3] * s; };
      acc(b0, c0); acc(b1, c1); acc(b2, c2); acc(b3, c3);
      const l = 1 / (Math.hypot(x, y, z, ww) || 1);
      oq[j * 4] = x * l; oq[j * 4 + 1] = y * l; oq[j * 4 + 2] = z * l; oq[j * 4 + 3] = ww * l;
    }
    return out;
  }
  // sample at normalized phase (0..1) aligned to left-foot plant
  samplePhase(phase, out) {
    const p = phase + this.phaseOffset;
    return this.sample((p - Math.floor(p)) * this.frames / 30, out);
  }
  contactAt(side, time) {
    const c = this.contact[side]; const n = c.length; let f = Math.round(time * 30);
    f = this.loop ? ((f % n) + n) % n : Math.min(Math.max(f, 0), n - 1);
    return c[f];
  }
  curveAt(arr, time) {
    const n = arr.length; let f = time * 30; f = this.loop ? ((f % n) + n) % n : Math.min(Math.max(f, 0), n - 1);
    const i = Math.floor(f), j = this.loop ? (i + 1) % n : Math.min(i + 1, n - 1); const w = f - i;
    return arr[i] + (arr[j] - arr[i]) * w;
  }
}

// out = lerp(a, b, w) optionally with per-joint mask (weights multiplied)
export function blendPose(out, a, b, w, mask) {
  const n = out.n;
  for (let j = 0; j < n; j++) {
    const ww = mask ? w * mask[j] : w;
    if (ww <= 0) { if (out !== a) { out.t.set(a.t.subarray(j * 3, j * 3 + 3), j * 3); out.q.set(a.q.subarray(j * 4, j * 4 + 4), j * 4); } continue; }
    if (ww >= 1) { out.t.set(b.t.subarray(j * 3, j * 3 + 3), j * 3); out.q.set(b.q.subarray(j * 4, j * 4 + 4), j * 4); continue; }
    const o3 = j * 3;
    out.t[o3] = a.t[o3] + (b.t[o3] - a.t[o3]) * ww; out.t[o3 + 1] = a.t[o3 + 1] + (b.t[o3 + 1] - a.t[o3 + 1]) * ww; out.t[o3 + 2] = a.t[o3 + 2] + (b.t[o3 + 2] - a.t[o3 + 2]) * ww;
    nlerpInto(out.q, j * 4, a.q, j * 4, b.q, j * 4, ww);
  }
  return out;
}

// weighted accumulate (for N-way blends); call begin() then add() then finish()
export class PoseAccum {
  constructor(n) { this.n = n; this.t = new Float32Array(n * 3); this.q = new Float32Array(n * 4); this.ref = new Float32Array(n * 4); this.wsum = 0; }
  begin() { this.t.fill(0); this.q.fill(0); this.wsum = 0; }
  add(p, w) {
    if (w <= 1e-4) return;
    const n = this.n;
    if (this.wsum === 0) this.ref.set(p.q);
    for (let j = 0; j < n; j++) {
      const o3 = j * 3, o4 = j * 4;
      this.t[o3] += p.t[o3] * w; this.t[o3 + 1] += p.t[o3 + 1] * w; this.t[o3 + 2] += p.t[o3 + 2] * w;
      const s = (p.q[o4] * this.ref[o4] + p.q[o4 + 1] * this.ref[o4 + 1] + p.q[o4 + 2] * this.ref[o4 + 2] + p.q[o4 + 3] * this.ref[o4 + 3]) < 0 ? -w : w;
      this.q[o4] += p.q[o4] * s; this.q[o4 + 1] += p.q[o4 + 1] * s; this.q[o4 + 2] += p.q[o4 + 2] * s; this.q[o4 + 3] += p.q[o4 + 3] * s;
    }
    this.wsum += w;
  }
  finish(out) {
    const n = this.n, inv = 1 / Math.max(this.wsum, 1e-6);
    for (let j = 0; j < n; j++) {
      const o3 = j * 3, o4 = j * 4;
      out.t[o3] = this.t[o3] * inv; out.t[o3 + 1] = this.t[o3 + 1] * inv; out.t[o3 + 2] = this.t[o3 + 2] * inv;
      const x = this.q[o4], y = this.q[o4 + 1], z = this.q[o4 + 2], w = this.q[o4 + 3]; const l = 1 / (Math.hypot(x, y, z, w) || 1);
      out.q[o4] = x * l; out.q[o4 + 1] = y * l; out.q[o4 + 2] = z * l; out.q[o4 + 3] = w * l;
    }
    return out;
  }
}

export async function loadAnimLib() {
  const [meta, buf] = await Promise.all([
    fetch('assets/anims.json').then((r) => r.json()),
    fetch('assets/anims.bin').then((r) => r.arrayBuffer()),
  ]);
  const nj = meta.joints.length;
  const clips = {};
  for (const [k, m] of Object.entries(meta.clips)) clips[k] = new Clip(k, m, buf, nj);
  return { meta, clips, nj, joints: meta.joints };
}

// write pose to three.js bones (first nj bones of the character)
export function applyPose(pose, bones) {
  const t = pose.t, q = pose.q;
  for (let j = 0; j < pose.n; j++) {
    const b = bones[j];
    b.position.set(t[j * 3], t[j * 3 + 1], t[j * 3 + 2]);
    b.quaternion.set(q[j * 4], q[j * 4 + 1], q[j * 4 + 2], q[j * 4 + 3]);
  }
}
