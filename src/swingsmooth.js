// (user 20:56 / 21:00) the light attacks' source animation flicks the wrists between keys: in slow motion the blade's
// path (and so the trail) has bumps and kinks. Per clip and hand, the blade tip's key positions are taken into polar
// form about the swing's own circle (plane + centre fitted to the fast part of the swing); the radius and the
// out-of-plane offset are low-passed through the fast part while the sweep angle (the timing) is kept as authored.
// Each frame the wrist is turned so the blade points at that smoothed path from where the hilt actually is.
import * as THREE from 'three';

const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _h = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4();
const cr = (p0, p1, p2, p3, w) => { const w2 = w * w, w3 = w2 * w; return 0.5 * (2 * p1 + (-p0 + p2) * w + (2 * p0 - 5 * p1 + 4 * p2 - p3) * w2 + (-p0 + 3 * p1 - 3 * p2 + p3) * w3); };

// symmetric 3x3 eigen (Jacobi): returns eigenvectors as columns sorted by eigenvalue ascending
function eig3(A) {
  const a = A.map((r) => r.slice()), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 30; it++) {
    let p = 0, q = 1; if (Math.abs(a[0][2]) > Math.abs(a[p][q])) { p = 0; q = 2; } if (Math.abs(a[1][2]) > Math.abs(a[p][q])) { p = 1; q = 2; }
    if (Math.abs(a[p][q]) < 1e-12) break;
    const th = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]), c = Math.cos(th), s = Math.sin(th);
    for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
  }
  const idx = [0, 1, 2].sort((i, j) => a[i][i] - a[j][j]);
  return idx.map((i) => new THREE.Vector3(v[0][i], v[1][i], v[2][i]));
}

// tips: Vector3[] (character space, one per 30 Hz key). Returns null when there is no fast sweep to smooth.
export function buildSwingPath(tips, opts = {}) {
  const n = tips.length; if (n < 6) return null;
  const sp = tips.map((p, i) => (i ? p.distanceTo(tips[i - 1]) * 30 : 0));
  const fast = sp.map((s) => s > (opts.minSpeed ?? 3.0));
  const lo = fast.indexOf(true), hi = fast.lastIndexOf(true); if (lo < 0 || hi - lo < 2) return null;
  const k0 = Math.max(0, lo - 2), k1 = Math.min(n - 1, hi + 1);
  // plane: least-squares through the window's tips
  const c = new THREE.Vector3(); for (let k = k0; k <= k1; k++) c.add(tips[k]); c.multiplyScalar(1 / (k1 - k0 + 1));
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let k = k0; k <= k1; k++) { const d = _a.subVectors(tips[k], c).toArray(); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += d[i] * d[j]; }
  const [nrm, e2, e1] = eig3(C);
  // circle in the plane (algebraic least squares: x^2 + y^2 + D x + E y + F = 0)
  let Sxx = 0, Sxy = 0, Syy = 0, Sx = 0, Sy = 0, Sxz = 0, Syz = 0, Sz = 0, N = 0;
  for (let k = k0; k <= k1; k++) { const d = _a.subVectors(tips[k], c), x = d.dot(e1), y = d.dot(e2), z = x * x + y * y;
    Sxx += x * x; Sxy += x * y; Syy += y * y; Sx += x; Sy += y; Sxz += x * z; Syz += y * z; Sz += z; N++; }
  const M = [[Sxx, Sxy, Sx], [Sxy, Syy, Sy], [Sx, Sy, N]], R = [-Sxz, -Syz, -Sz];
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D0 = det(M); if (Math.abs(D0) < 1e-12) return null;
  const sol = [0, 1, 2].map((i) => det(M.map((r, ri) => r.map((v, ci) => (ci === i ? R[ri] : v)))) / D0);
  const cx = -sol[0] / 2, cy = -sol[1] / 2;
  const ctr = c.clone().addScaledVector(e1, cx).addScaledVector(e2, cy);
  // polar keys (unwrapped angle)
  const th = [], r = [], z = []; let prev = null;
  for (let k = 0; k < n; k++) { const d = _a.subVectors(tips[k], ctr), x = d.dot(e1), y = d.dot(e2); let t = Math.atan2(y, x);
    if (prev !== null) { while (t - prev > Math.PI) t -= 2 * Math.PI; while (t - prev < -Math.PI) t += 2 * Math.PI; } prev = t; th.push(t); r.push(Math.hypot(x, y)); z.push(d.dot(nrm)); }
  // low-pass radius + normal offset, weighted to the fast part (slow wind-up / recovery untouched)
  const sig = opts.sigma ?? 1.3, W = sp.map((s) => Math.min(1, Math.max(0, (s - 2.0) / 4.0)));
  for (let k = 1; k < n; k++) W[k] = Math.max(W[k], W[k - 1] * 0.6); for (let k = n - 2; k >= 0; k--) W[k] = Math.max(W[k], W[k + 1] * 0.6);
  const rs = r.slice(), zs = z.slice();
  for (let k = 0; k < n; k++) { if (W[k] <= 0) continue; let a = 0, b = 0, ws = 0;
    for (let d = -4; d <= 4; d++) { const j = Math.min(n - 1, Math.max(0, k + d)), w = Math.exp(-d * d / (2 * sig * sig)); a += r[j] * w; b += z[j] * w; ws += w; }
    rs[k] = r[k] + (a / ws - r[k]) * W[k]; zs[k] = z[k] + (b / ws - z[k]) * W[k]; }
  const W2 = W.map((w) => Math.min(1, w * 2));
  return { ctr, e1, e2, nrm, th, r: rs, z: zs, w: W2, n };
}
// the smoothed tip at clip time t (seconds) into out; returns its blend weight (0 = leave the authored blade alone)
export function swingTip(S, t, out) {
  const f = Math.min(Math.max(t * 30, 0), S.n - 1.0001), i1 = Math.floor(f), w = f - i1, g = (i) => Math.min(S.n - 1, Math.max(0, i));
  const i0 = g(i1 - 1), i2 = g(i1 + 1), i3 = g(i1 + 2);
  const th = cr(S.th[i0], S.th[i1], S.th[i2], S.th[i3], w), r = cr(S.r[i0], S.r[i1], S.r[i2], S.r[i3], w), z = cr(S.z[i0], S.z[i1], S.z[i2], S.z[i3], w);
  out.copy(S.ctr).addScaledVector(S.e1, r * Math.cos(th)).addScaledVector(S.e2, r * Math.sin(th)).addScaledVector(S.nrm, z);
  return S.w[i1] + (S.w[i2] - S.w[i1]) * w;
}
