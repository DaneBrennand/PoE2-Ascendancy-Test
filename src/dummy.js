// Medieval training dummies (pells) and their physical hit reactions.
// Build: a squared, chamfered oak post set in a half-lapped cross foot with four diagonal braces; a burlap sack torso
// stuffed with straw (lumpy, gathered and tied at the bottom and the neck, constricted by rope bands with knotted
// dangling ends); a sack head; a horizontal crossbar through the shoulders with burlap-padded ends, and on some of them a
// battered round plank shield hung on one arm. Straw pokes out at every tie and seam. PBR sets are offline tiles
// (tools/gen_dummy_tex.py -> assets/tex/dwood_*, burlap_*, rope_*: albedo, normal, AO/roughness/height).
// Reaction: the whole post sways about its foot on a damped spring (driven by the hit direction - world.js keeps the
// spring state on d.wob / d.wobV), the floppy sack head lags behind it on a second spring. Impacts throw real straw
// stalks / burlap fibres (or oak splinters when the post or crossbar is struck) that flutter down, settle on the floor
// and wither away, plus a soft burst of chaff dust (GPU particle kind 4.4). No flash, no tint, no blood: it is straw.
import * as THREE from 'three';
import { bitmapTexture } from './texload.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---- textures / materials (shared by every dummy; MeshStandardMaterial only: one program family, built at load)
let MATS = null;
function mats() {
  if (MATS) return MATS;
  const ld = (f, srgb) => { const t = bitmapTexture('assets/tex/' + f, { srgb, flipY: true }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; };
  const set = (n, extra = {}) => { const orm = ld(n + '_orm.webp', false); return new THREE.MeshStandardMaterial({ map: ld(n + '_albedo.webp', true), normalMap: ld(n + '_normal.webp', false), roughnessMap: orm, aoMap: orm, aoMapIntensity: 0.85, roughness: 1, metalness: 0, ...extra }); };
  MATS = {
    wood: set('dwood', { normalScale: new THREE.Vector2(1.1, 1.1) }),
    burlap: set('burlap', { normalScale: new THREE.Vector2(1.0, 1.0) }),
    rope: set('rope', { normalScale: new THREE.Vector2(1.2, 1.2) }),
    straw: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.62, metalness: 0.85 }),
    shield: set('dwood', { color: 0x9a8f86 }),
    patch: set('burlap', { color: 0x7e6a52 }),   // a darker, older piece of sacking sewn on as a patch (same program)   // shield planks: the same oak, older and greyer
  };
  return MATS;
}

// ---- small deterministic noise (value noise 3D + hash) for the stuffing lumps / straw placement
function rngOf(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const h3 = (x, y, z, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.19) * 43758.5453; return v - Math.floor(v); };
function vnoise(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); let xf = x - xi, yf = y - yi, zf = z - zi;
  xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf); zf = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t; const c = (i, j, k) => h3(xi + i, yi + j, zi + k, s);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), xf), L(c(0, 1, 0), c(1, 1, 0), xf), yf), L(L(c(0, 0, 1), c(1, 0, 1), xf), L(c(0, 1, 1), c(1, 1, 1), xf), yf), zf) * 2 - 1;
}
const fbm3 = (x, y, z, s) => vnoise(x, y, z, s) * 0.55 + vnoise(x * 2.03 + 5.1, y * 2.03, z * 2.03, s + 1) * 0.3 + vnoise(x * 4.1, y * 4.1 + 2.7, z * 4.1, s + 2) * 0.15;

// chamfered (rounded-edge) box: a segmented box whose vertices are pulled onto a rounded hull of radius rad
function roundedBox(w, h, d, rad, seg = 2) {
  const g = new THREE.BoxGeometry(w, h, d, seg * 2 + 1, Math.max(seg * 2 + 1, Math.round(h / 0.25)), seg * 2 + 1), P = g.attributes.position, N = g.attributes.normal;
  const hx = w / 2 - rad, hy = h / 2 - rad, hz = d / 2 - rad, c = new THREE.Vector3(), o = new THREE.Vector3();
  // move every vertex so the outer band of each face becomes the rounding (segments squeezed toward the edges)
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const sq = (v, H, full) => { const t = v / full; const a = Math.abs(t); const k = a > 0.999 ? 1 : a; return Math.sign(t) * (k < 0.5 ? k * 2 * H / full : (H + (k - 0.5) * 2 * (full - H)) / full) * full; };
    const px = sq(x, hx, w / 2), py = sq(y, hy, h / 2), pz = sq(z, hz, d / 2);
    c.set(Math.max(-hx, Math.min(hx, px)), Math.max(-hy, Math.min(hy, py)), Math.max(-hz, Math.min(hz, pz)));
    o.set(px, py, pz).sub(c); if (o.lengthSq() < 1e-12) o.set(N.getX(i), N.getY(i), N.getZ(i)); o.normalize();
    P.setXYZ(i, c.x + o.x * rad, c.y + o.y * rad, c.z + o.z * rad); N.setXYZ(i, o.x, o.y, o.z);
  }
  return g;
}
// box UVs in metres (planar per face by its dominant normal; V along the timber's long axis = local Y), 1 tile = T m
function timberUV(g, T = 0.6, off = 0) {
  const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
  for (let i = 0; i < P.count; i++) {
    const nx = Math.abs(N.getX(i)), nz = Math.abs(N.getZ(i)), x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    if (nx > 0.6) U.setXY(i, (z + off) / T, (y + off * 3) / T); else if (nz > 0.6) U.setXY(i, (x + off * 2) / T, (y + off) / T); else U.setXY(i, (x + off) / T, (z + off) / T);
  }
  return g;
}
// a timber of length L along local Y (w x d section), chamfered, oriented by a quaternion, centred at c
function timber(L, w, d, c, q = null, off = 0) {
  const g = timberUV(roundedBox(w, L, d, Math.min(w, d) * 0.16), 0.55, off);
  if (q) g.applyQuaternion(q); g.translate(c.x, c.y, c.z); return g;
}
// rope along a closed or open curve; rope tile: U around the rope, V along it (one tile = 3 strand pitches ~ 0.12 m)
function ropeAlong(curve, r, segs = 64, closed = false) {
  const g = new THREE.TubeGeometry(curve, segs, r, 7, closed); const len = curve.getLength(), U = g.attributes.uv;
  for (let i = 0; i < U.count; i++) { const a = U.getX(i), b = U.getY(i); U.setXY(i, b, a * len / 0.12); }
  return g;
}
// lathe-like sack surface: profile [[y, r]...] around Y, lumpy stuffing, gathered folds near ties, elliptical section
// options: square (0..1) squares the cross-section (a stuffed bag's corners), lump2 = broad stuffing bulges, sag = drooping
// vertical creases [[y0, y1, depth]] (burlap hanging slack below a tie), slump = [k, y0] leans the bag over (x += k (y-y0)^2)
function sack(profile, { seed = 1, sx = 1, sz = 0.86, sxf = null, lump = 0.02, lump2 = 0, square = 0, sag = [], slump = null, folds = [], segs = 56, rowsPer = 6, uRep = 6, T = 0.25 } = {}) {
  const rows = []; for (let i = 0; i < profile.length - 1; i++) for (let k = 0; k < rowsPer; k++) { const t = k / rowsPer; rows.push([profile[i][0] + (profile[i + 1][0] - profile[i][0]) * t, profile[i][1] + (profile[i + 1][1] - profile[i][1]) * t]); }
  rows.push(profile[profile.length - 1]);
  // smooth the piecewise profile (Catmull-like relaxation) so the sack reads soft, not faceted
  for (let it = 0; it < 3; it++) for (let i = 1; i < rows.length - 1; i++) rows[i][1] = rows[i][1] * 0.5 + (rows[i - 1][1] + rows[i + 1][1]) * 0.25;
  const surfPt = (a, y, r) => {
    const ca = Math.cos(a), sa = Math.sin(a);
    let rr = r * (1 + lump / Math.max(r, 0.05) * fbm3(ca * 2.2, y * 4.5, sa * 2.2, seed));
    if (lump2) rr *= 1 + lump2 * fbm3(ca * 1.1 + 3.0, y * 2.2, sa * 1.1, seed + 3);                        // broad stuffing bulges
    if (square) rr *= 1 + square * (Math.pow(Math.pow(Math.abs(ca), 4) + Math.pow(Math.abs(sa), 4), -0.25) - 1);   // squared bag
    for (const [y0, y1, d] of sag) {   // slack burlap: wandering vertical creases, deepest just under the upper tie
      if (y < y0 || y > y1) continue; const t = (y - y0) / (y1 - y0), w = Math.sin(Math.PI * t) * (0.4 + 0.6 * t);
      const c = Math.sin(a * 7 + fbm3(ca * 1.3, y * 2.5, sa * 1.3, seed + 11) * 5.0); rr *= 1 - d * w * Math.pow(Math.max(0, c), 3);
    }
    for (const [fy, fw, amp, n] of folds) { const k = Math.exp(-(((y - fy) / fw) ** 2)); rr *= 1 - k * amp * (0.5 + 0.5 * Math.sin(a * n + fbm3(ca, y * 9, sa, seed + 7) * 2.5)); }   // gathered folds at a tie
    const sh = slump ? slump[0] * Math.max(0, y - slump[1]) ** 2 : 0;
    return [ca * rr * sx * (sxf ? sxf(y) : 1) + sh, y, sa * rr * sz];
  };
  const pos = [], uv = [], idx = []; let arc = 0;
  for (let j = 0; j < rows.length; j++) {
    const [y, r] = rows[j]; if (j) arc += Math.hypot(y - rows[j - 1][0], r - rows[j - 1][1]);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const P = surfPt(a, y, r); pos.push(P[0], P[1], P[2]); uv.push(i / segs * uRep, arc / T);
    }
  }
  const W = segs + 1; for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < segs; i++) { const a = j * W + i, b = a + W; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  // the seam column (i = 0 / segs) shares positions: average its normals so no crease shows
  const Nn = g.attributes.normal; for (let j = 0; j < rows.length; j++) { const a = j * W, b = a + segs; const nx = Nn.getX(a) + Nn.getX(b), ny = Nn.getY(a) + Nn.getY(b), nz = Nn.getZ(a) + Nn.getZ(b), l = Math.hypot(nx, ny, nz) || 1; Nn.setXYZ(a, nx / l, ny / l, nz / l); Nn.setXYZ(b, nx / l, ny / l, nz / l); }
  g.userData.rows = rows; g.userData.sx = sx; g.userData.sz = sz; g.userData.surf = (a, y) => surfPt(a, y, sackR(g, y));
  return g;
}
// radius of a sack profile at height y (for placing ropes / straw on its surface)
function sackR(g, y) { const R = g.userData.rows; for (let i = 0; i < R.length - 1; i++) if (y >= R[i][0] && y <= R[i + 1][0]) { const t = (y - R[i][0]) / (R[i + 1][0] - R[i][0] || 1); return R[i][1] + (R[i + 1][1] - R[i][1]) * t; } return R[R.length - 1][1]; }

// straw stalks: thin tapered, slightly bent tubes with per-stalk colour (pale gold .. grey-brown), merged per tuft
const STRAW_COLS = [[0.76, 0.62, 0.33], [0.68, 0.55, 0.28], [0.6, 0.5, 0.27], [0.5, 0.42, 0.26], [0.8, 0.69, 0.4]];
function stalk(p0, dir, len, r, bend, col, out) {
  const n = 4, sides = 4; const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const t1 = new THREE.Vector3().crossVectors(dir, up).normalize(), t2 = new THREE.Vector3().crossVectors(dir, t1).normalize();
  const base = out.pos.length / 3;
  for (let k = 0; k <= n; k++) {
    const s = k / n, c = p0.clone().addScaledVector(dir, len * s).addScaledVector(bend, len * s * s), rr = r * (1 - 0.6 * s);
    for (let j = 0; j < sides; j++) { const a = (j / sides) * Math.PI * 2; const nn = t1.clone().multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a)); out.pos.push(c.x + nn.x * rr, c.y + nn.y * rr, c.z + nn.z * rr); out.nrm.push(nn.x, nn.y, nn.z); const sh = 0.82 + 0.18 * s; out.col.push(col[0] * sh, col[1] * sh, col[2] * sh); }
  }
  for (let k = 0; k < n; k++) for (let j = 0; j < sides; j++) { const a = base + k * sides + j, b = base + k * sides + (j + 1) % sides; out.idx.push(a, b, a + sides, a + sides, b, b + sides); }
}
function strawGeo(out) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(out.nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3)); g.setIndex(out.idx); return g; }

// ---- build one pell. Returns the parts world.js needs: group (at the floor), sway (pivot at the post foot), head
export function buildDummy(variant = 0, seed = 1) {
  const M = mats(), R = rngOf(seed * 7 + 3), V = (x, y, z) => new THREE.Vector3(x, y, z);
  const grp = new THREE.Group(); grp.name = 'TrainingDummy';
  const qZ = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2), qX = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2);
  // cross foot (half-lapped beams flush on the floor) + four diagonal braces into the post: static
  const foot = [];
  foot.push(timber(1.15, 0.14, 0.14, V(0, 0.07, 0), qZ, 0.1));
  foot.push(timber(1.15, 0.14, 0.14, V(0, 0.07, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), 0.37));
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, dx = Math.cos(a), dz = Math.sin(a);
    const p0 = V(dx * 0.42, 0.14, dz * 0.42), p1 = V(dx * 0.085, 0.5, dz * 0.085), mid = p0.clone().add(p1).multiplyScalar(0.5), L = p0.distanceTo(p1) + 0.04;
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), p1.clone().sub(p0).normalize());
    foot.push(timber(L, 0.075, 0.075, mid, q, 0.2 + k * 0.13));
  }
  const footMesh = new THREE.Mesh(mergeGeometries(foot), M.wood); grp.add(footMesh);
  // iron pegs pinning the braces (small, dark)
  const pegs = []; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; const g = new THREE.CylinderGeometry(0.012, 0.012, 0.03, 6); g.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), a).multiply(qZ)); g.translate(Math.cos(a) * 0.4, 0.14, Math.sin(a) * 0.4); pegs.push(g); }

  // everything above the foot sways about the post's foot
  const sway = new THREE.Group(); sway.position.y = 0.14; grp.add(sway);
  const S = (g) => { g.translate(0, -0.14, 0); return g; };   // build in grp space, shift into sway space
  const lean = (R() - 0.5) * 0.04;   // each post stands a touch off plumb
  sway.rotation.z = lean; sway.userData.lean = lean;
  const woodParts = [S(timber(1.5, 0.155, 0.155, V(0, 0.85, 0), null, 0.5 + R()))];   // the post (ends inside the torso's shoulders: never through the narrow neck tie)
  // crossbar through the shoulders
  const armY = 1.47 + (R() - 0.5) * 0.03; const armL = 1.22;
  woodParts.push(S(timber(armL, 0.085, 0.08, V(0, armY, 0.0), qZ, 0.7 + R())));
  const ironParts = pegs.map(S);

  // torso sack
  // a stuffed sack shaped like a man's trunk: gathered hips, a softer waist, a broad chest and shoulders (wider than deep)
  // sloping into the tied neck
  const tProf = [[0.86, 0.05], [0.9, 0.14], [0.96, 0.235], [1.04, 0.255], [1.14, 0.245], [1.26, 0.26], [1.37, 0.3], [1.45, 0.315], [1.52, 0.3], [1.575, 0.25], [1.615, 0.16], [1.65, 0.09], [1.69, 0.07]];
  const TSZ = 0.7, sxf = (y) => 1 + 0.16 * Math.exp(-(((y - 1.49) / 0.09) ** 2)) - 0.05 * Math.exp(-(((y - 1.15) / 0.12) ** 2));   // shoulders, waist
  const bands = [1.19, 1.4];
  const torsoG = sack(tProf, { seed: seed * 3 + 1, sz: TSZ, sxf, lump: 0.034, lump2: 0.12, sag: [[0.93, 1.18, 0.09], [1.2, 1.39, 0.08], [1.41, 1.6, 0.05]], folds: [[0.9, 0.06, 0.3, 11], [1.655, 0.04, 0.22, 9], ...bands.map((b) => [b, 0.025, 0.07, 14])], uRep: 7 });
  const burlapParts = [S(torsoG)];
  // sack head (its own pivot at the neck so it lags the post)
  const head = new THREE.Group(); head.position.set(0, 1.68 - 0.14, 0); sway.add(head);
  // a stuffed burlap bag pulled over the post top: squared, slumped a little to one side, cinched at the neck by the rope
  // with a short gathered frill of sacking below the tie (no top-knot: the closed end of the sack is the top)
  const slumpK = (R() < 0.5 ? -1 : 1) * (0.25 + R() * 0.25);
  const hProf = [[1.625, 0.152], [1.645, 0.11], [1.66, 0.08], [1.668, 0.066], [1.682, 0.085], [1.715, 0.135], [1.77, 0.158], [1.85, 0.165], [1.92, 0.155], [1.965, 0.125], [1.99, 0.075], [2.002, 0.02]];
  const headG = sack(hProf, { seed: seed * 5 + 2, lump: 0.02, lump2: 0.06, square: 0.55, sz: 0.84, slump: [slumpK, 1.7], sag: [[1.69, 1.8, 0.05]],
    folds: [[1.64, 0.03, 0.32, 10], [1.668, 0.012, 0.15, 12], [1.985, 0.03, 0.12, 2]], uRep: 4, rowsPer: 6 });
  headG.translate(0, -1.68, 0);
  // padded arm ends (burlap wraps)
  const pads = [];
  for (const s of [-1, 1]) {
    const shield = (variant === 1 && s > 0) || (variant === 3 && s < 0);
    if (shield) continue;
    const pg = sack([[0, 0.045], [0.02, 0.07], [0.08, 0.078], [0.16, 0.074], [0.22, 0.06], [0.24, 0.045]], { seed: seed * 11 + (s > 0 ? 3 : 5), lump: 0.008, sz: 1, sx: 1, folds: [[0.01, 0.02, 0.15, 7], [0.23, 0.02, 0.15, 7]], uRep: 2, rowsPer: 4, segs: 24 });
    pg.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), s > 0 ? -Math.PI / 2 : Math.PI / 2)); pg.translate(s * (armL / 2 - 0.25), armY, 0);
    pads.push([pg, s]); burlapParts.push(S(pg));
  }
  // ropes: torso bands (each with a knot and two dangling tails at the front), bottom gather tie, neck tie, pad ties
  const ropes = [];
  const ring = (y, r, sx, sz, tilt, knotA) => {
    const pts = []; for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; pts.push(V(Math.cos(a) * r * sx, y + Math.sin(a + tilt * 3) * tilt, Math.sin(a) * r * sz)); }
    ropes.push(ropeAlong(new THREE.CatmullRomCurve3(pts, true), 0.0125, 96, true));
    // knot + tails at angle knotA
    const kp = V(Math.cos(knotA) * r * sx * 1.04, y, Math.sin(knotA) * r * sz * 1.04), out = V(Math.cos(knotA), 0, Math.sin(knotA));
    const kn = new THREE.SphereGeometry(0.022, 10, 8); kn.scale(1.2, 0.85, 1); { const U = kn.attributes.uv; for (let i = 0; i < U.count; i++) U.setXY(i, U.getX(i) * 2, U.getY(i)); } kn.translate(kp.x, kp.y, kp.z); ropes.push(kn);
    for (const sgn of [-1, 1]) {
      const side = V(-out.z, 0, out.x).multiplyScalar(sgn * 0.02), L = 0.08 + R() * 0.07;
      const c = new THREE.CatmullRomCurve3([kp.clone().add(side), kp.clone().add(side).addScaledVector(out, 0.03).add(V(0, -L * 0.45, 0)), kp.clone().add(side.multiplyScalar(1.6)).addScaledVector(out, 0.02).add(V(0, -L, 0))]);
      ropes.push(ropeAlong(c, 0.011, 12));
    }
  };
  for (const b of bands) ring(b, sackR(torsoG, b) * 0.985, sxf(b), TSZ, 0.006, Math.PI / 2 + (R() - 0.5) * 1.2);
  ring(0.905, sackR(torsoG, 0.905) * 0.9, 1, TSZ, 0.004, Math.PI / 2 + (R() - 0.5) * 2);
  ring(1.668, 0.072, 1, 0.9, 0.003, Math.PI / 2 + (R() - 0.5) * 2);
  for (const [, s] of pads) for (const x of [0.02, 0.22]) {
    const cx = s * (armL / 2 - 0.25 + x), pts = []; for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; pts.push(V(cx, armY + Math.cos(a) * 0.066, Math.sin(a) * 0.066)); }
    ropes.push(ropeAlong(new THREE.CatmullRomCurve3(pts, true), 0.0095, 40, true));
  }
  const headRopes = []; const fray0 = [];
  // a stitched side seam (a folded burlap welt sewn with twine) and a sewn-on patch on the chest: real geometry lifted
  // off the sack surface, with twine stitches across their edges
  const surf = (a, y, lift) => { const q = torsoG.userData.surf(a, y); const l = Math.hypot(q[0], q[2]) || 1; return V(q[0] + q[0] / l * lift, q[1], q[2] + q[2] / l * lift); };
  const patchParts = [];
  {
    const aS = Math.PI + (R() - 0.5) * 0.3, pts = [];
    for (let y = 0.95; y <= 1.6; y += 0.025) pts.push(surf(aS + Math.sin(y * 9 + seed) * 0.03, y, 0.002));
    const welt = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.008, 5, false); { const U = welt.attributes.uv; for (let i = 0; i < U.count; i++) U.setXY(i, U.getY(i) * 0.15, U.getX(i) * 2.6); }
    burlapParts.push(S(welt));
    for (let y = 0.98; y < 1.58; y += 0.032 + R() * 0.008) {
      const a0 = aS + Math.sin(y * 9 + seed) * 0.03, c = new THREE.LineCurve3(surf(a0 - 0.05, y, 0.004), surf(a0 + 0.05, y + 0.014, 0.004));
      ropes.push(ropeAlong(c, 0.0018, 2));
    }
    // the patch: a frayed-edged rectangle of older sacking on the chest, its weave turned against the sack's
    const aP = Math.PI / 2 + (R() < 0.5 ? -1 : 1) * (0.45 + R() * 0.25), yP = 1.25 + R() * 0.04, hw = 0.42, hh = 0.075, NU = 14, NV = 8, ppos = [], puv = [], pidx = [];
    const rot = 0.3 + R() * 0.4, cr = Math.cos(rot), sr = Math.sin(rot), edge = [];
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
      let u = (i / NU) * 2 - 1, v = (j / NV) * 2 - 1;
      const border = i === 0 || i === NU || j === 0 || j === NV;
      if (border) { u *= 1 + (fbm3(i * 0.7, j * 0.7, seed, 5) * 0.12); v *= 1 + (fbm3(j * 0.9, i * 0.6, seed, 6) * 0.16); }   // ragged, frayed outline
      const a = aP + u * hw, y = yP + v * hh, P = surf(a, y, 0.0045 - (border ? 0.002 : 0));
      ppos.push(P.x, P.y, P.z); const su = u * hw * 0.27 / 0.25, sv = v * hh / 0.25; puv.push(su * cr - sv * sr + 0.37, su * sr + sv * cr);
      if (border) edge.push([a, y, u, v]);
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1; pidx.push(a, b, a + 1, b, b + 1, a + 1); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(ppos, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(puv, 2)); pg.setIndex(pidx); pg.computeVertexNormals();
    patchParts.push(S(pg));
    for (const [a, y, u, v] of edge) {   // twine stitches across the patch edge (every border vertex)
      const inA = a - Math.sign(u) * (Math.abs(u) > 0.99 ? 0.035 : 0) , inY = y - Math.sign(v) * (Math.abs(v) > 0.99 ? 0.012 : 0);
      const outA = a + Math.sign(u) * (Math.abs(u) > 0.99 ? 0.02 : 0), outY = y + Math.sign(v) * (Math.abs(v) > 0.99 ? 0.008 : 0);
      ropes.push(ropeAlong(new THREE.LineCurve3(surf(inA, inY, 0.006), surf(outA, outY, 0.004)), 0.0016, 2));
    }
    for (let k = 0; k < 16; k++) { const e = edge[(R() * edge.length) | 0]; fray0.push([surf(e[0], e[1], 0.005), V(Math.cos(e[0]) * e[2] * 0.3, e[3] * 0.5 - 0.6, Math.sin(e[0]) * e[2] * 0.3)]); }   // loose threads off the patch
  }
  // straw: tufts out of the bottom gather, the neck, the head's top knot, the pad ends, and a few through seams
  const st = { pos: [], nrm: [], col: [], idx: [] }, hst = { pos: [], nrm: [], col: [], idx: [] };
  const tuft = (out, c, dirMean, spread, n, len, rad = 0.0016) => {
    for (let i = 0; i < n; i++) {
      const d = dirMean.clone().add(V((R() - 0.5) * spread, (R() - 0.5) * spread, (R() - 0.5) * spread)).normalize();
      const p = c.clone().add(V((R() - 0.5) * 0.03, (R() - 0.5) * 0.02, (R() - 0.5) * 0.03));
      stalk(p, d, len * (0.45 + R() * 0.8), rad * (0.8 + R() * 0.6), V((R() - 0.5) * 0.25, -0.12 - R() * 0.2, (R() - 0.5) * 0.25), STRAW_COLS[(R() * STRAW_COLS.length) | 0], out);
    }
  };
  tuft(st, V(0, 0.885, 0), V(0, -1, 0), 1.6, 60, 0.13);                                         // out of the bottom gather
  for (let k = 0; k < 10; k++) { const a = R() * Math.PI * 2; tuft(st, V(Math.cos(a) * 0.075, 1.675, Math.sin(a) * 0.065), V(Math.cos(a), 0.6, Math.sin(a)), 0.7, 4, 0.07); }   // neck
  for (let k = 0; k < 3; k++) { const a = Math.PI / 2 + (R() - 0.5) * 2.2; tuft(hst, V(Math.cos(a) * 0.08, 1.66 - 1.68, Math.sin(a) * 0.07), V(Math.cos(a), -0.3, Math.sin(a)), 0.8, 6, 0.08); }   // escaping from the neck tie
  const FIB = [[0.4, 0.31, 0.18], [0.35, 0.27, 0.15], [0.45, 0.36, 0.22]];
  const fray = (out, c, dir, n, len) => { for (let i = 0; i < n; i++) { const d = dir.clone().add(V((R() - 0.5) * 0.5, (R() - 0.5) * 0.3, (R() - 0.5) * 0.5)).normalize(); stalk(c.clone().add(V((R() - 0.5) * 0.01, 0, (R() - 0.5) * 0.01)), d, len * (0.4 + R()), 0.0008, V((R() - 0.5) * 0.2, -0.3, (R() - 0.5) * 0.2), FIB[(R() * 3) | 0], out); } };
  for (let k = 0; k < 26; k++) { const a = (k / 26) * Math.PI * 2 + R() * 0.2; fray(hst, V(Math.cos(a) * 0.132, 1.628 - 1.68, Math.sin(a) * 0.132 * 0.84), V(Math.cos(a) * 0.6, -1, Math.sin(a) * 0.5), 2, 0.035); }   // frayed frill hem
  for (const [c, d] of fray0) fray(st, c, d.normalize(), 1, 0.03);
  for (let k = 0; k < 18; k++) { const a = R() * Math.PI * 2; fray(st, V(Math.cos(a) * 0.12, 0.9, Math.sin(a) * 0.12 * TSZ), V(Math.cos(a) * 0.4, -1, Math.sin(a) * 0.4), 2, 0.04); }   // frayed bottom gather
  for (const [, s] of pads) tuft(st, V(s * (armL / 2 + 0.0), armY, 0), V(s, 0, 0), 1.1, 22, 0.09); // pad ends
  for (let k = 0; k < 7; k++) {                                                                   // poking through seams / holes
    const y = 1.0 + R() * 0.55, a = R() * Math.PI * 2, r = sackR(torsoG, y);
    tuft(st, V(Math.cos(a) * r * sxf(y) * 0.97, y, Math.sin(a) * r * TSZ * 0.97), V(Math.cos(a), (R() - 0.5) * 0.8, Math.sin(a) * TSZ), 0.5, 3 + ((R() * 4) | 0), 0.07);
  }
  // shield (variants 1 / 3): round oak plank shield, iron rim and boss, hung on the arm end facing forward, battered
  if (variant === 1 || variant === 3) {
    const s = variant === 1 ? 1 : -1, sh = new THREE.Group();
    const rS = 0.29, disc = new THREE.CylinderGeometry(rS, rS, 0.028, 40, 1); disc.rotateX(Math.PI / 2);
    { const P = disc.attributes.position, U = disc.attributes.uv; for (let i = 0; i < P.count; i++) U.setXY(i, P.getX(i) / 0.5 + 0.3, P.getY(i) / 0.5); }   // planks run vertically
    const rim = new THREE.TorusGeometry(rS, 0.012, 6, 40); const boss = new THREE.SphereGeometry(0.06, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2); boss.rotateX(Math.PI / 2); boss.translate(0, 0, 0.014);
    const bandG = new THREE.BoxGeometry(0.035, rS * 2 * 0.96, 0.006); bandG.translate(0, 0, -0.017);
    sh.add(new THREE.Mesh(disc, M.shield), new THREE.Mesh(mergeGeometries([rim, boss, bandG].map((g) => g.index ? g.toNonIndexed() : g).map((g) => { g.deleteAttribute('uv'); return g; })), M.iron));
    sh.position.set(s * (armL / 2 - 0.12), armY - 0.17 - 0.14, 0.075); sh.rotation.set(0.12, s * 0.18, s * (0.2 + R() * 0.25));
    for (const m of sh.children) { m.castShadow = m.receiveShadow = true; }
    sway.add(sh); grp.userData.shield = sh;
  }
  const add = (parent, geos, mat) => { if (!geos.length) return null; const m = new THREE.Mesh(geos.length > 1 ? mergeGeometries(geos.map((g) => g.index ? g : g)) : geos[0], mat); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  add(sway, woodParts, M.wood); add(sway, ironParts.map((g) => { g.deleteAttribute('uv'); return g; }), M.iron);
  add(sway, burlapParts.map(cleanUV), M.burlap);
  add(sway, ropes.map((g) => S(cleanUV(g.index ? g.toNonIndexed() : g))), M.rope);
  add(head, [cleanUV(headG)], M.burlap); add(sway, patchParts, M.patch);
  const strawM = new THREE.Mesh(S(strawGeo(st)), M.straw); strawM.castShadow = true; strawM.receiveShadow = true; sway.add(strawM);
  const hs = new THREE.Mesh(strawGeo(hst), M.straw); hs.castShadow = true; head.add(hs);
  footMesh.castShadow = footMesh.receiveShadow = true;
  return { grp, sway, head, armY, armL, torso: torsoG };
}
// keep only position / normal / uv so differently-built pieces merge
function cleanUV(g) { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; }

// ---- flying straw / fibres / splinters (instanced, physically tumbling; settle on the floor, wither away)
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _c = new THREE.Color(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const _tq = new THREE.Quaternion(), _ty = new THREE.Vector3(0, 1, 0), _ta = new THREE.Vector3(), _tb = new THREE.Vector3();
class Bits {
  constructor(scene, geo, N, mat) {
    this.mesh = new THREE.InstancedMesh(geo, mat, N); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3).fill(0.5), 3);
    this.N = N; this.i = 0; this.P = []; this.live = 0;
    for (let k = 0; k < N; k++) { this.P.push({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(0, 0, 0, 'YXZ'), w: new THREE.Vector3(), s: 1, t: 0, life: 1, gy: 0, rest: false, drag: 3, sx: 1 }); this.mesh.setMatrixAt(k, _m.makeScale(0, 0, 0)); }
    this.mesh.visible = false; scene.add(this.mesh);
  }
  spawn(p, v, { size = 0.08, life = 7, gy = 0, drag = 3, col = [0.6, 0.5, 0.3], flat = 1 } = {}) {
    const q = this.P[this.i]; const id = this.i; this.i = (this.i + 1) % this.N;
    q.on = true; q.rest = false; q.up = false; q.t = 0; q.life = life * (0.75 + Math.random() * 0.5); q.gy = gy; q.drag = drag; q.p.copy(p); q.v.copy(v);
    // pulled out of the stuffing lengthwise: the stalk starts aligned (loosely) with its flight, then tumbles slowly
    _tq.setFromUnitVectors(_ty, _ta.copy(v).add(_tb.set(rnd(0.6), rnd(0.6), rnd(0.6)).multiplyScalar(v.length() + 0.5)).normalize()); q.r.setFromQuaternion(_tq, 'YXZ');
    q.w.set(rnd(7), rnd(7), rnd(7)); q.s = size; q.sx = flat;   // a slow, lazy tumble (light stalks catch the air)
    this.mesh.setColorAt(id, _c.setRGB(col[0], col[1], col[2])); this.mesh.instanceColor.needsUpdate = true; this.mesh.visible = true;
  }
  update(dt) {
    if (!this.mesh.visible || dt <= 0) return; let any = false, ch = false;
    for (let k = 0; k < this.N; k++) {
      const q = this.P[k]; if (!q.on) continue; any = true; q.t += dt;
      if (!q.rest) {
        // light, draggy bits: gravity against strong air drag (terminal ~1-2 m/s), fluttering sideways as they tumble
        q.v.y -= 9.8 * dt; q.v.multiplyScalar(Math.exp(-q.drag * dt));
        q.v.x += Math.sin(q.t * 11 + k) * q.drag * 0.35 * dt; q.v.z += Math.cos(q.t * 9 + k * 1.7) * q.drag * 0.35 * dt;
        q.p.addScaledVector(q.v, dt); q.r.x += q.w.x * dt; q.r.y += q.w.y * dt; q.r.z += q.w.z * dt;
        if (q.p.y < q.gy + 0.004) { q.p.y = q.gy + 0.004; if (Math.abs(q.v.y) < 1.5) { q.rest = true; q.v.set(0, 0, 0); q.r.set(Math.PI / 2 + rnd(0.12), Math.random() * 6.28, rnd(0.12)); } else { q.v.y *= -0.2; q.v.x *= 0.4; q.v.z *= 0.4; q.w.multiplyScalar(0.4); } }
      }
      const fade = Math.min(1, (q.life - q.t) / 1.2); if (q.t >= q.life) { q.on = false; this.mesh.setMatrixAt(k, _m.makeScale(0, 0, 0)); ch = true; continue; }
      // (perf) a bit lying still at full size is already on the GPU as it is
      if (q.rest && fade >= 1 && q.up) continue; q.up = q.rest && fade >= 1; ch = true;
      const sc = q.s * Math.max(0, fade);   // wither away (shrink) at the end of its life
      this.mesh.setMatrixAt(k, _m.compose(q.p, _q.setFromEuler(_e.copy(q.r)), _s.set(sc * q.sx, sc, sc * q.sx)));
    }
    if (ch) this.mesh.instanceMatrix.needsUpdate = true; if (!any) this.mesh.visible = false;
  }
}

export class DummyImpacts {
  constructor(scene, world) {
    this.world = world; this.fx = null; this.last = new Map(); this.pending = [];
    // straw stalk: unit length along Y, ~1/60 thick; fibre = the same, thinner (scale x/z); splinter = a flat tapered sliver
    const stalkG = new THREE.CylinderGeometry(0.009, 0.013, 1, 5, 2);   // ~3-4 mm thick at 15 cm: a straw stalk
    const spl = new THREE.CylinderGeometry(0.004, 0.045, 1, 4, 1); spl.scale(1, 1, 0.35);
    // flying straw / splinters: a faint backlit sheen on the grazing edges so the thin stalks still read against the night
    // (a view-angle rim of their own colour, well below the bloom threshold; built at load, one program)
    const mStraw = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0 });
    mStraw.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float rim = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.5); totalEmissiveRadiance += diffuseColor.rgb * rim * 0.22; }`); };
    mStraw.customProgramCacheKey = () => 'dummyStrawRim1';
    this.straw = new Bits(scene, stalkG, 640, mStraw);
    this.splinters = new Bits(scene, spl, 120, mStraw);
  }
  // a blow lands on dummy d at pos; dir = swing / travel direction (world), power ~0.5..2
  hit(d, pos, dir, power = 1) {
    const now = performance.now(), l = this.last.get(d) || 0; if (now - l < 40) return; this.last.set(d, now);   // one burst per blow (several systems report the same hit)
    if (!dir) {   // no direction given (a wave / blast reports the dummy's own centre): read it from the shove it gets this frame
      const off = _v.set(d.pos.x - pos.x, 0, d.pos.z - pos.z);
      if (off.lengthSq() > 0.01) dir = off.clone().normalize();
      else { this.pending.push({ d, pos: pos.clone(), power, w0: d.wobV.clone() }); return; }
    }
    this.burst(d, pos, dir, power);
  }
  burst(d, pos, dir, power) {
    const W = this.world, grp = d.group; const base = grp.position.y;
    const p = pos.clone(); const h = p.y - base;
    // which material was struck: the crossbar ends / post below the sack are oak, everything else is straw-stuffed burlap
    const dx = p.x - grp.position.x, dz = p.z - grp.position.z, rH = Math.hypot(dx, dz);
    const wood = h < 0.9 || (d.armY && Math.abs(h - d.armY) < 0.07 && rH > 0.36);
    const out = _v.set(dx, 0, dz); if (out.lengthSq() < 1e-6) out.set(-dir.x, 0, -dir.z); out.normalize();   // surface normal-ish (outward at the contact)
    const sd = _w.copy(dir); sd.y *= 0.5; if (sd.lengthSq() < 1e-6) sd.copy(out).negate(); sd.normalize();
    const gy = W ? W.groundAt(grp.position.x, grp.position.z, base + 0.3).y : base;   // the floor under the dummy (not the top of its post's collider)
    // contact point on the dummy's surface, toward the attacker
    if (rH > 0.05) { const r = wood ? 0.09 : 0.29; p.x = grp.position.x + dx / rH * r; p.z = grp.position.z + dz / rH * r; }
    const n = Math.round((wood ? 12 : 46) * power);
    for (let i = 0; i < n; i++) {
            const v = new THREE.Vector3().addScaledVector(sd, 0.8 + Math.random() * 1.8).addScaledVector(out, -0.4 + Math.random() * 1.8).add(new THREE.Vector3(rnd(1.0), 0.6 + Math.random() * 1.6, rnd(1.0))).multiplyScalar((0.6 + 0.4 * power) * 0.7);   // sprayed out of the struck face (mostly back toward the attacker) and along the swing
      if (wood) this.splinters.spawn(p.clone().add(new THREE.Vector3(rnd(0.03), rnd(0.04), rnd(0.03))), v.multiplyScalar(1.2), { size: 0.05 + Math.random() * 0.07, life: 10, gy, drag: 0.9, col: [0.3 + rnd(0.04), 0.22 + rnd(0.03), 0.14], flat: 1 });
      else {
        const fibre = Math.random() < 0.3;   // burlap fibres: thinner, darker, lighter (float longer)
        const c = fibre ? [0.36, 0.27, 0.15] : STRAW_COLS[(Math.random() * STRAW_COLS.length) | 0];
        this.straw.spawn(p.clone().add(new THREE.Vector3(rnd(0.09), rnd(0.1), rnd(0.09))), v, { size: fibre ? 0.06 + Math.random() * 0.05 : 0.1 + Math.random() * 0.1, life: 12, gy, drag: fibre ? 4.5 : 3.2, col: c, flat: fibre ? 0.45 : 1 });
      }
    }
    if (wood && Math.random() < 0.6) for (let i = 0; i < 3; i++) this.straw.spawn(p.clone(), new THREE.Vector3(rnd(0.8), 0.5 + Math.random(), rnd(0.8)), { size: 0.05, life: 5, gy, drag: 4, col: [0.34, 0.26, 0.15], flat: 0.5 });   // a few loose fibres off a padded end
    // chaff / dust puffing out of the sack (or wood dust off the post): soft GPU dust field, kind 4.4
    const gp = this.fx && this.fx.gp;
    if (gp) {
      const m = Math.round((wood ? 10 : 30) * power);
      for (let i = 0; i < m; i++) {
        const v = new THREE.Vector3().addScaledVector(sd, 0.3 + Math.random() * 0.9).addScaledVector(out, -0.1 + Math.random() * 0.7).add(new THREE.Vector3(rnd(0.45), rnd(0.3) + 0.15, rnd(0.45)));
        gp.emit(p.clone().add(new THREE.Vector3(rnd(0.06), rnd(0.08), rnd(0.06))), v, 0.7 + Math.random() * 0.9, wood ? 4.0 : 4.4, 0.03 + Math.random() * 0.03);
      }
    }
    if (this.onHit) this.onHit(d, p, wood, power);   // sound hook (audiohooks: 'dummy_hit' when the audio set has it)
  }
  update(dt) {
    for (const q of this.pending) {   // direction = the impulse the attack added to the sway spring since it was reported
      const dw = q.d.wobV.clone().sub(q.w0); const dir = dw.lengthSq() > 1e-4 ? new THREE.Vector3(dw.x, 0, dw.y).normalize() : new THREE.Vector3(rnd(1), 0, rnd(1)).normalize();
      this.burst(q.d, q.pos.clone().addScaledVector(dir, -0.2), dir, q.power);
    }
    this.pending.length = 0;
    this.straw.update(dt); this.splinters.update(dt);
  }
}
