// Ghost arms (bone-form World Splitter, user 18:52): ghostly arms claw up out of the ghostflame wall along the fissure,
// flail and grasp, then burn away from the fingertips down.
// The arm is the BeastShell's own left arm (shoulder -> fingertips), ripped off the character mesh at load: every
// BodyOpaque / Gloves triangle whose vertices are weighted mainly to the arm's bones is copied into one geometry, and its
// skin is re-bound to a small rig of 18 joints (shoulder, elbow, wrist, 5 digits x 3) re-based to a local root at the
// shoulder with the arm pointing up (+Y), palm facing +Z. The rig is posed procedurally on the CPU (reach / claw cycle,
// finger curl waves, writhing noise) and skinned in the vertex shader from a uniform mat4 array (2 bones per vertex).
// Material: translucent ghostflame (theme.js GHOST palette) - fresnel rim, internal upward noise flow, a flame shell
// licking off the silhouette, a dissolve front that burns from the fingertips downward with a hot burn edge; additive,
// no depth write (no z-fight, order independent). Everything is pooled and compiled at load: 0 runtime programs.
import * as THREE from 'three';
import { GHOST, BZ_PAL, THEME } from './theme.js';
import { DISTORT_SCENE, DIST_DEPTH } from './fx.js';
import { GF } from './ghostflame.js';

const v3 = (c, k = 1) => `vec3(${c.map((x) => (x * k).toFixed(4)).join(', ')})`;
// arm timing (s): emerge, claw loop, disintegrate - the World Splitter cooldown is derived from these (corruption.js)
export const ARM_T = { rise: [0.8, 1.2], claw: [6, 9], burn: [1.2, 1.8] };
const NB = 18;   // animated (core) joints: shoulder, elbow, wrist, 5 digits x 3
const MAXB = 28;  // the arm's real joints (26 on the BeastShell) - uniform array size
const POOL = 72;
// the shared clip: [time, lean, swipe, twist, elbow, wrist, roll, grip] (cyclic, CLIP_LEN s)
const CLIP_LEN = 10;
const THUMB_IN = -1;   // (sign checked on the dev hand strip: folds the thumb in toward the palm)
const EMERGE = [0.0, 0.0, 0.0, 1.05, 0.55, 0.0, 1.05];   // the folded pose it grows out of the crack in
const NAMP = [0.22, 0.38, 0.3, 0.4, 0.34, 0.42];   // per-arm noise amplitudes: lean, swipe, twist, elbow, wrist, roll
const CLIP = [
  [0.0, 0.05, 0.0, 0.0, 0.3, -0.1, 0.0, 0.15],    // reaching up
  [1.2, 0.18, 0.12, 0.1, 0.15, -0.25, 0.2, 0.0],   // full reach, hand open
  [1.9, 0.3, 0.05, 0.0, 0.5, 0.35, 0.1, 1.0],      // grab
  [2.6, 0.25, -0.12, -0.1, 0.85, 0.3, -0.2, 0.9],  // pull in
  [3.4, 0.42, 0.1, 0.15, 0.4, 0.0, 0.3, 0.3],      // claw out at the air
  [4.0, 0.36, 0.16, 0.1, 0.8, 0.45, 0.0, 0.95],    // claw in
  [4.8, 0.3, -0.5, -0.22, 0.55, 0.2, -0.35, 0.5],  // wind up the swipe
  [5.8, 0.38, 0.52, 0.25, 0.65, 0.3, 0.4, 0.75],   // slow swipe across
  [6.6, 0.45, 0.22, 0.1, 0.95, 0.45, 0.1, 0.4],    // settle
  [7.4, 0.48, 0.15, 0.0, 1.0, 0.7, 0.2, 0.3],      // idle: relaxed, drooping
  [8.4, 0.42, -0.12, -0.15, 0.95, 0.6, -0.1, 0.35],// idle sway
  [9.2, 0.22, 0.0, 0.0, 0.55, 0.1, 0.0, 0.2],      // reaching up again
];   // (20:00: smaller arms along the whole fissure; the oldest is reused if they ever run out)

const NOISE = /* glsl */`
  vec3 ga_h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0; }
  float ga_n(vec3 p){ vec3 i = floor(p), f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(dot(ga_h33(i), f), dot(ga_h33(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x),
                   mix(dot(ga_h33(i + vec3(0,1,0)), f - vec3(0,1,0)), dot(ga_h33(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
               mix(mix(dot(ga_h33(i + vec3(0,0,1)), f - vec3(0,0,1)), dot(ga_h33(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x),
                   mix(dot(ga_h33(i + vec3(0,1,1)), f - vec3(0,1,1)), dot(ga_h33(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z) * 0.5 + 0.5; }
  float ga_fbm(vec3 p){ return ga_n(p) * 0.55 + ga_n(p * 2.03 + 7.1) * 0.3 + ga_n(p * 4.11 - 3.3) * 0.15; }
`;

const VS = /* glsl */`
  uniform mat4 uB[${MAXB}]; uniform float uShell, uTime, uScale;
  attribute vec4 aSk, aSw; attribute float aChain; attribute vec3 aSmooth;
  varying vec3 vW, vN, vL; varying float vChain;
  ${NOISE}
  void main(){
    // the authored 4-influence skin, on the arm's real joints
    mat4 M = uB[int(aSk.x + 0.5)] * aSw.x + uB[int(aSk.y + 0.5)] * aSw.y + uB[int(aSk.z + 0.5)] * aSw.z + uB[int(aSk.w + 0.5)] * aSw.w;
    vec3 p = (M * vec4(position, 1.0)).xyz; vec3 n = normalize(mat3(M) * aSmooth);   // welded normals: the plating's hard facets read as one smooth ghost-flesh surface
    vL = position * 7.0; vChain = aChain;
    if (uShell > 0.5) {   // the flame shell: pushed out along the normal, tongues stretched upward by moving noise
      float f = ga_n(vec3(position * 9.0) + vec3(0.0, -uTime * 2.2, 0.0));
      p += normalize(mat3(M) * aSmooth) * (0.004 + 0.016 * f * f);
    }
    vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz;
    vN = normalize(mat3(modelMatrix) * n);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const FS = /* glsl */`
  uniform float uShell, uTime, uBurn, uFade, uGround, uSeed, uInt, uForm, uRed;
  varying vec3 vW, vN, vL; varying float vChain;
  ${NOISE}
  void main(){
    if (vW.y < uGround - 0.01) discard;
    vec3 V = normalize(cameraPosition - vW); vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
    float ndv = abs(dot(N, V)); float F = 1.0 - ndv;
    // rising flame flow in world space (licks upward over the arm) + a slower internal churn in the arm's own space
    vec3 wq = vW * vec3(5.0, 2.4, 5.0) + vec3(uSeed, -uTime * 2.6, 0.0);
    vec3 wrp = vec3(ga_n(wq * 0.6 + 3.1), ga_n(wq * 0.6 + 9.4), 0.0) * 1.6;
    float fl = ga_fbm(wq + wrp);
    float ch = ga_fbm(vL + vec3(0.0, -uTime * 1.3, uSeed));
    // burn-away: the front sinks from the fingertips (chain 1) to the shoulder (chain 0); its edge licks upward
    float front = 1.05 - uBurn * 1.25;
    float d = vChain + (fl - 0.5) * 0.28 + (ch - 0.5) * 0.12 - front;
    if (d > 0.0) discard;
    float edge = (1.0 - smoothstep(0.0, 0.05, -d)) * smoothstep(0.0, 0.04, uBurn);
    // materialise (22:02): the arm forms out of ghostflame from the fingertips down - a noise-broken reveal front with a
    // glowing edge (the reverse of the burn-away)
    // (a noise dissolve-in over the whole surface, fingertips first, so whatever has risen above the floor is always forming -
    // never a floating hand)
    float fr = ga_fbm(vL * 1.3 + vec3(uSeed)) + (vChain - 0.5) * 0.3 - (0.95 - uForm * 1.5);
    if (fr < 0.0) discard;
    edge = max(edge, (1.0 - smoothstep(0.0, 0.08, fr)) * (1.0 - smoothstep(0.85, 1.0, uForm)));
    // fades out toward the floor over ~0.35 m (noise-broken): never a visible intersection line; rising = this line sliding up
    float gnd = smoothstep(0.0, 0.38, vW.y - uGround + (ga_n(vec3(vW.xz * 6.0, uTime * 0.8 + uSeed)) - 0.5) * 0.14);
    if (gnd <= 0.0) discard;
    // (00:22) Berserk World Splitter: the same arms in the Berserk red palette (theme.js BZ_PAL)
    vec3 deep = mix(${v3(GHOST.deep)}, ${v3(BZ_PAL.deep)}, uRed), mid = mix(${v3(GHOST.mid)}, ${v3(BZ_PAL.mid)}, uRed), hot = mix(${v3(GHOST.hot)}, ${v3(BZ_PAL.hot)}, uRed), core = mix(${v3(GHOST.core)}, ${v3(BZ_PAL.core)}, uRed);
    vec3 c; float a;
    if (uShell > 0.5) {
      // flame licking off the silhouette: only at grazing angles, broken into rising tongues
      float t = smoothstep(0.35, 0.95, fl + F * 0.55 - 0.25) * pow(F, 1.3);
      c = mix(deep * 1.4, mid * 0.8, t) * t * 0.9 + mid * edge * 0.5;
      a = t;
    } else {
      // translucent ghost body: dim emerald interior with drifting flame flow, bright mint rim
      // dark teal ghost-flesh with flame flowing up inside it, a saturated aqua rim, mint only at the very edge
      float body = 0.1 + 0.25 * ch * ch + 0.65 * smoothstep(0.5, 0.88, fl);
      float streak = smoothstep(0.62, 0.95, fl) * (0.4 + 0.6 * F);
      // the silhouette is flame, not a clean glass edge: noise-eroded at grazing angles, licking upward
      float rag = ga_fbm(vW * vec3(9.0, 4.0, 9.0) + vec3(uSeed, -uTime * 3.2, 0.0));
      if (F > 0.72 && rag < 0.35 + (F - 0.72) * 1.6) discard;
      c = deep * body * 1.5 + mid * (pow(F, 2.6) * 0.75 + streak * 0.35) + hot * pow(F, 9.0) * 0.25;
      a = body + F;
      c += mix(mid, hot, edge) * edge * 0.9;   // the burning edge
    }
    c *= uFade * uInt * gnd * gnd * (1.0 + edge * 0.5) * 1.6;   // (smaller arms: brighter so they read against the wall)
    gl_FragColor = vec4(c, 1.0);
  }`;

// heat shimmer around each arm (distortion pass height field: rg = signed offset, b = mask), same skinning + shell inflation
const DFS = '#include <packing>\n' + /* glsl */`
  uniform float uTime, uBurn, uFade, uGround, uSeed, uForm; uniform sampler2D tDepth; uniform vec2 uScreen; uniform float uNear, uFar;
  varying vec3 vW, vN, vL; varying float vChain;
  ${NOISE}
  void main(){
    if (vW.y < uGround) discard;
    float front = 1.05 - uBurn * 1.25; if (vChain - front > 0.12) discard;
    if (uForm < 0.02) discard;
    float sd = texture2D(tDepth, gl_FragCoord.xy / uScreen).r;
    float vis = clamp((perspectiveDepthToViewZ(gl_FragCoord.z, uNear, uFar) - perspectiveDepthToViewZ(sd, uNear, uFar)) / 0.08 + 1.0, 0.0, 1.0);
    vec3 V = normalize(cameraPosition - vW); float F = 1.0 - abs(dot(normalize(vN), V));
    vec3 q = vW * vec3(7.0, 4.0, 7.0) + vec3(uSeed, -uTime * 3.4, 0.0);
    vec2 rip = vec2(ga_n(q), ga_n(q + vec3(9.1, 3.3, 5.7))) - 0.5;
    float m = (0.35 + 0.65 * F) * uFade * vis * 0.9 * smoothstep(0.0, 0.4, vW.y - uGround);
    gl_FragColor = vec4(rip * 2.6 * m, m, 1.0);
  }`;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _sv = new THREE.Vector3();
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const ease2 = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 2);
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const nz = (x, s) => Math.sin(x * 1.7 + s) * 0.5 + Math.sin(x * 2.9 + s * 1.3 + 1.1) * 0.3 + Math.sin(x * 5.3 + s * 0.7 + 2.3) * 0.2;

// ---- extract the left arm from the character, on its OWN authored rig (user 22:02): the BeastShell's real arm joint chain
// (shoulder, upper-arm / shoulder attachments + twist, elbow + its 3 twist joints + attachment, wrist, every finger and thumb
// joint) with their authored bind matrices, and the sectioned triangles with their authored 4-influence skin weights (indices
// remapped onto the kept joints; weight on any excluded bone - clavicle / chest - goes to its nearest kept ancestor, i.e. the
// shoulder). The procedural animation rotates the REAL joints (fingers bend at the real knuckles about each joint's own
// authored axis), so the skinning is exactly the character's.
export function extractArm(root) {
  const meshes = [];
  for (const n of ['BodyOpaque', 'Gloves']) { const o = root.getObjectByName(n); if (!o) continue; o.traverse((c) => { if (c.isSkinnedMesh) meshes.push(c); }); }
  if (!meshes.length) return null;
  const sk = meshes[0].skeleton, bones = sk.bones, names = bones.map((b) => b.name);
  const isArm = (n) => n.startsWith('L_') && /shoulder|upperArm|elbow|wrist|thumb|finger/.test(n);
  const depth = (b) => { let d = 0; while (b.parent) { d++; b = b.parent; } return d; };
  const K = bones.map((b, i) => i).filter((i) => isArm(names[i])).sort((a, b) => depth(bones[a]) - depth(bones[b]));   // parents first
  const kIdx = new Map(K.map((bi, k) => [bi, k]));
  const ROOT = kIdx.get(names.indexOf('L_shoulder_jntBnd'));
  const keptOf = (bi) => { let b = bones[bi]; while (b) { const j = names.indexOf(b.name); if (kIdx.has(j)) return kIdx.get(j); b = b.parent; } return ROOT; };
  const NK = K.length;
  const par = K.map((bi, k) => { if (k === ROOT) return -1; let b = bones[bi].parent; while (b) { const j = names.indexOf(b.name); if (kIdx.has(j)) return kIdx.get(j); b = b.parent; } return ROOT; });
  const Bw = K.map((bi) => sk.boneInverses[bi].clone().invert());
  const P0 = Bw.map((m) => new THREE.Vector3().setFromMatrixPosition(m));
  const kn = (n) => kIdx.get(names.indexOf(n));
  const CORE = [kn('L_shoulder_jntBnd'), kn('L_elbow_jntBnd'), kn('L_wrist_jntBnd')];   // the 18 animated joints (by role)
  for (const d of ['thumb_1', 'finger_1', 'finger_2', 'finger_3', 'finger_4']) for (let k = 1; k <= 3; k++) CORE.push(kn(`L_${d}_jntBnd_${k}`));
  const jp = CORE.map((k) => P0[k]);
  const P = [], Nn = [], SKI = [], SKW = [];
  const tmpP = new THREE.Vector3(), tmpN = new THREE.Vector3();
  for (const mesh of meshes) {
    const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const bm = mesh.bindMatrix, bn = new THREE.Matrix3().getNormalMatrix(bm);
    const mb = mesh.skeleton.bones.map((b) => names.indexOf(b.name));
    const nV = pos.count, keep = new Uint8Array(nV), inf = new Array(nV);
    for (let v = 0; v < nV; v++) {
      let a = 0; const m = new Map();
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(v, k); if (w <= 0) continue; const bi = mb[si.getComponent(v, k)]; if (isArm(names[bi])) a += w; const kk = keptOf(bi); m.set(kk, (m.get(kk) || 0) + w); }
      if (a > 0.5) { keep[v] = 1; const e = [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4); const t = e.reduce((x, y) => x + y[1], 0) || 1;
        while (e.length < 4) e.push([ROOT, 0]); inf[v] = e.map(([k, w]) => [k, w / t]); }
    }
    const idx = g.index ? g.index.array : null, nT = idx ? idx.length / 3 : nV / 3;
    for (let t = 0; t < nT; t++) {
      const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
      if (!keep[a] || !keep[b] || !keep[c]) continue;
      for (const v of [a, b, c]) {
        tmpP.fromBufferAttribute(pos, v).applyMatrix4(bm); tmpN.fromBufferAttribute(nor, v).applyMatrix3(bn).normalize();
        P.push(tmpP.x, tmpP.y, tmpP.z); Nn.push(tmpN.x, tmpN.y, tmpN.z);
        for (let k = 0; k < 4; k++) { SKI.push(inf[v][k][0]); SKW.push(inf[v][k][1]); }
      }
    }
  }
  const sh = jp[0], tipM = jp[3 + 2 * 3 + 2].clone().add(jp[3 + 2 * 3 + 2].clone().sub(jp[3 + 2 * 3 + 1]));
  const up = tipM.clone().sub(sh); const len = up.length(); up.normalize();
  const hand = jp[3 + 2 * 3].clone().sub(jp[2]).normalize(), across = jp[3 + 4 * 3].clone().sub(jp[3 + 1 * 3]).normalize();
  let palm = new THREE.Vector3().crossVectors(hand, across).normalize();
  const thumbTip = jp[3 + 2].clone().sub(jp[2]); if (thumbTip.dot(palm) < 0) palm.negate();
  const z = palm.clone().addScaledVector(up, -palm.dot(up)).normalize(), x = new THREE.Vector3().crossVectors(up, z);
  const A = new THREE.Matrix4().makeBasis(x, up, z).transpose().multiply(new THREE.Matrix4().makeTranslation(-sh.x, -sh.y, -sh.z));
  const ch = new Float32Array(P.length / 3);
  for (let i = 0; i < ch.length; i++) ch[i] = Math.min(1, Math.max(0, (_v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).sub(sh)).dot(up) / len));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
  geo.setAttribute('aSk', new THREE.Float32BufferAttribute(SKI, 4)); geo.setAttribute('aSw', new THREE.Float32BufferAttribute(SKW, 4)); geo.setAttribute('aChain', new THREE.Float32BufferAttribute(ch, 1));
  { const key = (i) => `${Math.round(P[i * 3] * 2000)},${Math.round(P[i * 3 + 1] * 2000)},${Math.round(P[i * 3 + 2] * 2000)}`;
    const acc = new Map(), nV = P.length / 3, S = new Float32Array(nV * 3);
    for (let i = 0; i < nV; i++) { const k = key(i); let a = acc.get(k); if (!a) acc.set(k, a = [0, 0, 0]); a[0] += Nn[i * 3]; a[1] += Nn[i * 3 + 1]; a[2] += Nn[i * 3 + 2]; }
    for (let i = 0; i < nV; i++) { const a = acc.get(key(i)), l = Math.hypot(a[0], a[1], a[2]) || 1; S[i * 3] = a[0] / l; S[i * 3 + 1] = a[1] / l; S[i * 3 + 2] = a[2] / l; }
    geo.setAttribute('aSmooth', new THREE.BufferAttribute(S, 3)); }
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 100);
  // axes in each joint's local frame; finger curl snapped to the joint's nearest AUTHORED local axis (its real hinge)
  const loc = (k, a) => a.clone().applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(Bw[k]).invert()).normalize();
  const snap = (v) => { const ax = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)]; const i = ax.indexOf(Math.max(...ax)); const o = new THREE.Vector3(); o.setComponent(i, Math.sign(v.getComponent(i)) || 1); return o; };
  const uA = jp[1].clone().sub(jp[0]).normalize(), fA = jp[2].clone().sub(jp[1]).normalize();
  const elbowAx = new THREE.Vector3().crossVectors(uA, fA).normalize();
  const curl = [], spread = [];
  for (let c = 0; c < 18; c++) {
    if (c < 3) { curl.push(null); spread.push(null); continue; }
    const d = (c - 3) / 3 | 0, kk = (c - 3) % 3;
    const dir = kk < 2 ? jp[c + 1].clone().sub(jp[c]).normalize() : jp[c].clone().sub(jp[c - 1]).normalize();
    let ax = new THREE.Vector3().crossVectors(palm, dir).normalize();
    if (d === 0) ax = new THREE.Vector3().crossVectors(palm, hand).normalize().lerp(hand, 0.5).normalize();
    const la = loc(CORE[c], ax.negate());
    curl.push(snap(la)); spread.push(snap(loc(CORE[c], palm)));
  }
  // ghost proportions: segment stretch in bind world (k along the segment, kp across), children re-seated hierarchically
  const segOf = (k) => { const n = names[K[k]];
    if (/thumb|finger/.test(n)) { const c = CORE.indexOf(k); const kk = (c - 3) % 3, d = (c - 3) / 3 | 0; const ax = kk < 2 ? jp[c + 1].clone().sub(jp[c]) : jp[c].clone().sub(jp[c - 1]); return [ax.normalize(), d === 0 ? 1.1 : 1.6, 0.8]; }
    if (/wrist/.test(n)) return [hand.clone(), 1.2, 0.85];
    if (/elbow/.test(n)) return [fA.clone(), 1.55, 0.68];
    return [uA.clone(), 1.15, 0.72]; };
  const Sw = [], Pp = [];
  for (let k = 0; k < NK; k++) {
    const [a, kl, kp] = segOf(k); const m = new THREE.Matrix4(), e = m.elements, A2 = [a.x, a.y, a.z];
    for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) e[q * 4 + r] = (r === q ? kp : 0) + (kl - kp) * A2[r] * A2[q];
    Sw.push(m);
    Pp.push(par[k] < 0 ? P0[k].clone() : P0[k].clone().sub(P0[par[k]]).applyMatrix4(Sw[par[k]]).add(Pp[par[k]]));
  }
  const Bs = Bw.map((m, k) => m.clone().setPosition(Pp[k]));   // stretched bind frames (rotation as authored)
  const L = Bs.map((m, k) => (par[k] < 0 ? m.clone() : Bs[par[k]].clone().invert().multiply(m)));
  const pre = Bs.map((m, k) => m.clone().invert().multiply(new THREE.Matrix4().makeTranslation(Pp[k].x, Pp[k].y, Pp[k].z)).multiply(Sw[k]).multiply(new THREE.Matrix4().makeTranslation(-P0[k].x, -P0[k].y, -P0[k].z)));
  const twist = K.map((bi) => { const m = /elbow_Twist_jntBnd_(\d)/.exec(names[bi]); return m ? +m[1] / 4 : 0; });
  const twistAx = K.map((bi, k) => loc(k, fA));
  const chainJ = jp.map((p) => Math.min(1, Math.max(0, p.clone().sub(sh).dot(up) / len)));
  const coreOf = K.map((bi, k) => { let j = k; while (j >= 0 && !CORE.includes(j)) j = par[j]; return Math.max(0, CORE.indexOf(j)); });
  const NS = 900, SP = new Float32Array(NS * 3), SB = new Uint8Array(NS * 4), SWt = new Float32Array(NS * 4), SC = new Float32Array(NS);
  for (let k = 0; k < NS; k++) { const v = Math.random() * (P.length / 3) | 0; for (let j = 0; j < 3; j++) SP[k * 3 + j] = P[v * 3 + j]; for (let j = 0; j < 4; j++) { SB[k * 4 + j] = SKI[v * 4 + j]; SWt[k * 4 + j] = SKW[v * 4 + j]; } SC[k] = ch[v]; }
  const kid = (i) => (i < 2 ? i + 1 : i === 2 ? 3 + 2 * 3 : ((i - 3) % 3) < 2 ? i + 1 : -1);
  return { NK, CORE, coreOf, coreIdx: K.map((bi, k) => CORE.indexOf(k)), surf: { n: NS, p: SP, b: SB, w: SWt, c: SC }, geo, A, L, pre, par, twist, twistAx, kid: Array.from({ length: 18 }, (_, i) => kid(i)),
    len: len * 1.4, elbow: loc(CORE[1], elbowAx), wristAx: loc(CORE[2], new THREE.Vector3().crossVectors(hand, palm).normalize()), wristTw: loc(CORE[2], hand), upperTw: loc(CORE[0], uA),
    curl, spread, chainJ, tris: P.length / 9 };
}

export class GhostArms {
  constructor(scene, gp) {
    this.scene = scene; this.gp = gp; this.pool = []; this.rig = null; this.time = 0;
  }
  build(root) {
    const R = this.rig = extractArm(root); if (!R) { console.warn('ghostarms: no arm geometry'); return; }
    const mk = (shell) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, side: shell ? THREE.DoubleSide : THREE.FrontSide,
      uniforms: { uB: { value: Array.from({ length: MAXB }, () => new THREE.Matrix4()) }, uShell: { value: shell ? 1 : 0 }, uTime: { value: 0 }, uScale: { value: 1 }, uBurn: { value: 0 }, uFade: { value: 0 }, uGround: { value: -1e4 }, uSeed: { value: 0 }, uInt: { value: 1 }, uForm: { value: 0 }, uRed: { value: 0 } } });
    { // how deep the folded emerging arm starts: its highest fingertip just at the floor
      const A0 = { tn: 0, nz: new Array(18).fill(0), fr: new Array(20).fill(0) }; const P = this.clipPose(0, A0, 1);
      let top = -1e9; for (let i = 3; i < NB; i++) top = Math.max(top, P.jw[i * 3 + 1]); this.tipEm = -top - 0.02; }
    this.distGeo = R.geo.clone(); this.distGeo.setDrawRange(0, 0);   // (DISTORT_SCENE: a non-zero draw range switches the pass on)
    for (let i = 0; i < POOL; i++) {
      const g = new THREE.Group(); g.visible = false;
      const body = new THREE.Mesh(R.geo, mk(false)), shell = new THREE.Mesh(R.geo, mk(true));
      shell.material.uniforms.uB = body.material.uniforms.uB; shell.material.uniforms.uForm = body.material.uniforms.uForm;   // one pose for both
      for (const m of [body, shell]) { m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.userData.noVelocity = true; g.add(m); }
      body.renderOrder = 5; shell.renderOrder = 6;
      const dist = new THREE.Mesh(this.distGeo, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: DFS, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
        uniforms: Object.assign({ uB: body.material.uniforms.uB, uShell: { value: 1 }, uTime: body.material.uniforms.uTime, uScale: body.material.uniforms.uScale, uBurn: body.material.uniforms.uBurn, uFade: body.material.uniforms.uFade, uForm: body.material.uniforms.uForm, uGround: body.material.uniforms.uGround, uSeed: body.material.uniforms.uSeed }, DIST_DEPTH) }));
      dist.frustumCulled = false; dist.visible = false; dist.userData.noVelocity = true; DISTORT_SCENE.add(dist); g.userData.dist = dist;
      this.scene.add(g);
      this.pool.push({ g, body, shell, live: false, jw: Array.from({ length: NB }, () => new THREE.Vector3()) });
    }
  }
  // pos: ground point the arm erupts from; face: horizontal direction it claws toward
  spawn(pos, face, { scale = 2.6, mirror = false, delay = 0, life = 3.0, red = false } = {}) {
    if (!this.rig) return null;
    const a = this.pool.find((s) => !s.live) || this.pool.reduce((x, y) => (x.t0 < y.t0 ? x : y));
    Object.assign(a, { live: true, red, t0: this.time + delay, pos: pos.clone(), yaw: Math.atan2(face.x, face.z), scale, mirror, life,
      seed: Math.random() * 100, rise: ARM_T.rise[0] + Math.random() * (ARM_T.rise[1] - ARM_T.rise[0]), claw: ARM_T.claw[0] + Math.random() * (ARM_T.claw[1] - ARM_T.claw[0]), speed: 0.8 + Math.random() * 0.4, ph0: Math.random(),
      nz: Array.from({ length: 18 }, (_, i) => (i % 3 === 0 ? 0.35 + Math.random() * 0.9 : Math.random() * 6.283)),
      fr: Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? 2.2 + Math.random() * 5.5 : Math.random() * 6.283)), emitAcc: 0, wInit: false,
      tiltX: rnd(0.18), tiltZ: rnd(0.18) });
    { // start time: the candidate farthest (around the loop) from every live arm's current clip time
      const taus = this.pool.filter((o) => o.live && o !== a && o.ph0 !== undefined).map((o) => ((((this.time - o.t0) * o.speed + o.ph0 * CLIP_LEN) % CLIP_LEN) + CLIP_LEN) % CLIP_LEN);
      let best = Math.random(), bd = -1;
      if (taus.length) for (let c = 0; c < 12; c++) { const ph = Math.random(), tc = ((delay * a.speed + ph * CLIP_LEN) % CLIP_LEN);
        let md = 1e9; for (const x of taus) { const d = Math.abs(x + delay - tc); md = Math.min(md, Math.min(d % CLIP_LEN, CLIP_LEN - (d % CLIP_LEN))); }
        if (md > bd) { bd = md; best = ph; } }
      a.ph0 = best; }
    a.burnDur = ARM_T.burn[0] + Math.random() * (ARM_T.burn[1] - ARM_T.burn[0]); a.life = a.rise + a.claw + a.burnDur;   // emerge 0.8-1.2 s -> loop 6-9 s -> disintegrate 1.2-1.8 s
    a.g.visible = false;
    for (const m of [a.body, a.shell]) { const u = m.material.uniforms; u.uSeed.value = a.seed; u.uScale.value = scale; u.uGround.value = pos.y; u.uRed.value = red ? 1 : 0; }
    return a;
  }
  // ---- ONE shared looping clip (user 20:14), ~10 s: reach up -> reach & grab -> claw at the air -> a slow swipe across ->
  // idle (relaxed, drooping, swaying) with small twitches -> reach up again. Keyed phase poses joined by cyclic Catmull-Rom
  // splines, layered with periodic smooth noise; the wrist trails the elbow and the fingers trail the wrist (overlapping
  // action); every finger and the thumb flex on their own noise timing with the odd quick twitch. All joints limited.
  // Every arm plays this same clip from a random start time (+-10% speed): the pose is a function of clip time only, so it
  // is evaluated once per 1/30 s bucket per frame and shared by every arm in that bucket.
  clipParams(tau, A) {
    const K = CLIP, n = K.length, T = CLIP_LEN; tau = ((tau % T) + T) % T;
    let i = 0; while (i < n - 1 && K[i + 1][0] <= tau) i++;
    const k0 = K[(i - 1 + n) % n], k1 = K[i], k2 = K[(i + 1) % n], k3 = K[(i + 2) % n];
    const t1 = k1[0], t2 = i + 1 < n ? k2[0] : T + k2[0], u = (tau - t1) / Math.max(1e-4, t2 - t1);
    const out = new Array(k1.length - 1);
    for (let j = 1; j < k1.length; j++) { const p0 = k0[j], p1 = k1[j], p2 = k2[j], p3 = k3[j];
      out[j - 1] = 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u); }
    const w = (2 * Math.PI) / T, ns = (a, b, c) => Math.sin(w * a * tau + b) * c;   // periodic noise (the loop stays seamless)
    out[0] += ns(3, 0.4, 0.06) + ns(7, 2.1, 0.03); out[1] += ns(2, 1.3, 0.08) + ns(5, 0.2, 0.04); out[2] += ns(4, 2.8, 0.07);
    out[3] += ns(3, 1.7, 0.1) + ns(9, 0.9, 0.04); out[4] += ns(5, 0.5, 0.08); out[5] += ns(4, 1.1, 0.1);
    if (A) {   // this arm's own slow noise layer (own seeds / rates, aperiodic): no two arms ever move alike
      const t = A.tn, z = A.nz;
      for (let j = 0; j < 6; j++) out[j] += (Math.sin(t * z[j * 3] + z[j * 3 + 1]) * 0.6 + Math.sin(t * z[j * 3] * 2.31 + z[j * 3 + 2]) * 0.4) * NAMP[j];
    }
    const tw = (t0, wd) => { let d = tau - t0; d -= Math.round(d / T) * T; return Math.exp(-(d / wd) * (d / wd)); };   // twitches
    const tA = tw(7.55, 0.07), tB = tw(8.45, 0.06), tC = tw(3.0, 0.05);
    out[3] += tA * 0.35 - tB * 0.2; out[4] += tA * 0.3 + tC * 0.25; out[1] += tB * 0.18;
    return out;   // lean, swipe, twist, elbow, wrist, roll, grip
  }
  clipPose(tau, A, em = 0) {
    const R = this.rig, NK = R.NK, W = this._W || (this._W = Array.from({ length: MAXB }, () => new THREE.Matrix4()));
    const c = (x, a, b) => Math.min(b, Math.max(a, x));
    const P = this.clipParams(tau, A); A.tn -= 0.14; const Pw = this.clipParams(tau - 0.14, A); A.tn -= 0.1; const Pf = this.clipParams(tau - 0.24, A); A.tn += 0.24;   // wrist / fingers lag
    if (em > 0) for (const Q of [P, Pw, Pf]) for (let j = 0; j < 7; j++) Q[j] += (EMERGE[j] - Q[j]) * em;   // growing out of the crack: folded, fist closed, unfurling as it rises
    if (this.dbg) { P.fill(0); Pw.fill(0); Pf.fill(0); P[3] = Pw[3] = Pf[3] = 0.3; Pf[6] = this.dbg.grip; }   // (dev: hand open/close strip)
    const lean = c(P[0], -0.15, 0.55), swipe = c(P[1], -0.6, 0.6), twist = c(P[2], -0.5, 0.5);
    const elbowMax = c(1.25 - Math.max(0, lean) * 1.1 - Math.abs(swipe) * 0.4, 0.25, 1.25);   // the forearm never ends up pointing at the floor (arm reaches up / out)
    const rot = (i, ax, ang) => W[i].multiply(_m.makeRotationAxis(ax, ang));
    // per-digit curl: own timing + twitch (per arm)
    const g = [];
    for (let d = 0; d < 5; d++) {
      const fr = A.fr, ft = A.tn;
      const fn = this.dbg ? 0 : (Math.sin(ft * fr[d * 4] + fr[d * 4 + 1]) * 0.22 + Math.sin(ft * fr[d * 4 + 2] + fr[d * 4 + 3]) * 0.12) * (1 - em);
      let d2 = (ft + fr[d * 4 + 1] * 3.1) % 4.7 - 2.35; const twc = this.dbg ? 0 : Math.exp(-(d2 / 0.06) * (d2 / 0.06)) * 0.5 * (1 - em);
      g.push(c(Pf[6] + fn + twc, -0.15, 1.1) * (d === 0 ? 0.65 : 1));
    }
    const roll = c(Pw[5], -0.7, 0.7);
    for (let k = 0; k < NK; k++) {
      const p = R.par[k];
      if (p < 0) { W[k].makeRotationFromQuaternion(_q.setFromEuler(new THREE.Euler(lean, twist, swipe, 'YXZ'))).multiply(R.A).multiply(R.L[k]); }
      else W[k].multiplyMatrices(W[p], R.L[k]);
      const ci = R.coreIdx[k];
      if (ci === 0) rot(k, R.upperTw, c(P[2] * 0.8 + P[5] * 0.3, -0.6, 0.6));                    // shoulder roll
      else if (ci === 1) rot(k, R.elbow, c(P[3] * 0.6 - 0.15, -0.3, elbowMax * 0.6));   // (with the bind's ~32 deg bend: ~15-75 deg - the forearm keeps reaching up / out)                                  // + the bind's ~32 deg: ~32-105 deg
      else if (ci === 2) { rot(k, R.wristAx, c(Pw[4], -0.45, 0.95)); rot(k, R.wristTw, roll); }
      else if (ci >= 3) { const d = (ci - 3) / 3 | 0, kk = (ci - 3) % 3;
        rot(k, R.curl[ci], (kk === 0 ? 0.9 : 1.15) * g[d] + 0.12);                              // at the real knuckle, about its authored hinge axis
        if (kk === 0 && d > 0) rot(k, R.spread[ci], (d - 2.5) * 0.13 * c(1 - g[d], 0, 1));
        if (kk === 0 && d === 0) rot(k, R.spread[ci], THUMB_IN * (0.2 + 0.55 * g[0])); }   // the thumb folds in across the palm as the hand closes
      if (R.twist[k] > 0) rot(k, R.twistAx[k], roll * R.twist[k]);                              // forearm twist joints share the wrist roll (no candy-wrap)
    }
    const out = new Float32Array(MAXB * 16), jw = new Float32Array(NB * 3);
    for (let k = 0; k < NK; k++) _m.multiplyMatrices(W[k], R.pre[k]).toArray(out, k * 16);
    for (let i = 0; i < NB; i++) _v.setFromMatrixPosition(W[R.CORE[i]]).toArray(jw, i * 3);
    return { out, jw };
  }
  pose(a, t) {
    const rise = ease2(t / a.rise), cl = t - a.rise, burnT = Math.max(0, cl - a.claw) / a.burnDur;
    const tw = Math.sin(t * (0.3 + a.nz[0] * 0.6) + a.nz[1]) * 1.6 + Math.sin(t * (0.9 + a.nz[3]) + a.nz[4]) * 0.5;   // its own time warp through the clip (pace varies ~+-60%)
    const tau = (((t * a.speed + a.ph0 * CLIP_LEN + tw) % CLIP_LEN) + CLIP_LEN) % CLIP_LEN;
    a.tn = t + a.seed;   // (20:31: evaluated per arm - no shared pose buckets, so no two arms can ever match)
    const em = 1 - ease2(t / a.rise);
    const P = this.clipPose(tau, a, em);
    const U = a.body.material.uniforms.uB.value;
    for (let k = 0; k < this.rig.NK; k++) U[k].fromArray(P.out, k * 16);
    for (let i = 0; i < NB; i++) a.jw[i].fromArray(P.jw, i * 3);
    return { rise, burnT };
  }
  update(dt, cam) {
    this.time += dt; const T = this.time, gp = this.gp;
    if (this.distGeo) { let any = false; for (const a of this.pool) { const on = a.live && a.g.visible; a.g.userData.dist.visible = on; any = any || (a.live && T >= a.t0); } this.distGeo.setDrawRange(0, any ? Infinity : 0); }
    for (const a of this.pool) {
      if (!a.live) continue;
      const t = T - a.t0; if (t < 0) { a.g.visible = false; continue; }
      if (t > a.life + 0.1) { a.live = false; a.g.visible = false; continue; }
      const { rise, burnT } = this.pose(a, t);
      const sc = a.scale;
      // the root climbs out of the ground (shoulder stays buried), with a little heave
      a.g.position.copy(a.pos); a.g.position.y += (this.tipEm + (-0.08 * this.rig.len - this.tipEm) * rise) * sc;   // eased rise (ease-out): the fingertips break the surface first; the shoulder ends just under the floor on the crack's centre line
      a.g.rotation.set(a.tiltX, a.yaw, a.tiltZ, 'YXZ'); a.g.scale.set(a.mirror ? -sc : sc, sc, sc); a.g.visible = true;
      a.g.updateMatrixWorld(true);
      { const D = a.g.userData.dist; D.matrixAutoUpdate = false; D.matrix.copy(a.g.matrixWorld); }
      // joint world positions + velocities (wisps leave the arm with its motion)
      if (!a.ww) { a.ww = Array.from({ length: NB }, () => new THREE.Vector3()); a.wv = Array.from({ length: NB }, () => new THREE.Vector3()); a.wInit = false; }
      for (let i = 0; i < NB; i++) { _v.copy(a.jw[i]).applyMatrix4(a.g.matrixWorld); if (a.wInit && dt > 1e-4) a.wv[i].subVectors(_v, a.ww[i]).divideScalar(dt).clampLength(0, 8); else a.wv[i].set(0, 0, 0); a.ww[i].copy(_v); }
      a.wInit = true;
      const fade = 1 - sm(0.85, 1.0, burnT), fx = Math.min(1, t / (a.rise * 0.75)), form = 1 - (1 - fx) * (1 - fx);   // no pop: it materialises (reveal front) instead of fading in
      for (const m of [a.body, a.shell]) { const u = m.material.uniforms; u.uTime.value = T; u.uBurn.value = burnT; u.uFade.value = fade; }
      a.body.material.uniforms.uForm.value = form;
      if (!gp) continue;
      gp.forceRed = !!a.red;
      if (burnT > 0 && burnT < 1) this.crumble(a, burnT, dt, cam);
      if (form < 1) this.gather(a, form, dt, cam);
      // flame streaming UP off the whole arm (it is made of ghostflame): fine points at random spots along its bones, a
      // few flipbook licks, embers; while it burns away the emission gathers at the burn front
      gp.forceRed = !!a.red;
      const front = 1.05 - burnT * 1.25, M = a.g.matrixWorld, R = this.rig;
      // emission scales with the arm's size and its distance (the far arms along the path need far fewer points)
      const dc = cam ? a.pos.distanceTo(cam.position) : 10, nearK = (1 - sm(7, 25, dc)) * (sc / 2.2);   // distance LOD: full streams <= 7 m, none by 25 m (the arm itself stays)
      a.emitAcc += dt * (burnT > 0 ? 380 : 260) * fade * (0.5 + Math.random()) * nearK;
      let n = Math.floor(a.emitAcc); a.emitAcc -= n; n = Math.min(n, 200);
      const kz = Math.min(1.4, sc / 3);
      for (let k = 0; k < n; k++) {
        let i;
        if (burnT > 0 && Math.random() < 0.75) { let best = 0, bd = 9; for (let tries = 0; tries < 4; tries++) { const j = Math.random() * 18 | 0, dd = Math.abs(R.chainJ[j] - front + 0.05 * Math.random()); if (dd < bd) { bd = dd; best = j; } } i = best; }
        else i = Math.random() < 0.35 ? (Math.random() * 3 | 0) : 3 + (Math.random() * 15 | 0);
        if (burnT > 0 && R.chainJ[i] > front + 0.05) continue;   // (nothing left up there)
        const c = R.kid[i]; const u = Math.random();
        _v.copy(a.ww[i]); if (c >= 0) _v.lerp(a.ww[c], u); if (_v.y < a.pos.y + 0.25 * Math.random()) continue;   // (none from the faded-out base)
        const av = new THREE.Vector3().copy(a.wv[i]); if (c >= 0) av.lerp(a.wv[c], u); av.multiplyScalar(0.8);
        const r = (i < 2 ? 0.06 : 0.025) * sc; _v.x += rnd(r); _v.y += rnd(r); _v.z += rnd(r);
        const q = Math.random();
        // short flipbook licks clinging to the arm surface (kind 12.25: licks in place), carried with the arm's motion
        if (q < (burnT > 0 ? 0.07 : 0.04)) gp.emit(_v.clone(), _w.copy(av).add(new THREE.Vector3(rnd(0.08), 0.2 + Math.random() * 0.3, rnd(0.08))).clone(), 0.22 + Math.random() * 0.2, 12.25, (0.004 + Math.random() * 0.003) * kz);
        else if (q < 0.9) GF.tongue(gp, _v.clone(), _w.copy(av).add(new THREE.Vector3(rnd(0.2), 0.7 + Math.random() * 1.4, rnd(0.2))).clone(), { n: 5, len: 0.05, life: 0.3 + Math.random() * 0.4 });
        else GF.ember(gp, _v.clone(), _w.copy(av).add(new THREE.Vector3(rnd(0.6), 0.6 + Math.random() * 1.6, rnd(0.6))).clone(), 0.9);
        // (00:40) Berserk ready (bone arms): red fine-point streams threaded off the arm with the ghostflame
        const Rr = a.red ? 0 : THEME.uReady.value;
        if (Rr > 0.01) for (let r = 0, m = Math.floor(Rr * 4 + Math.random()); r < m; r++) gp.emit(_w.copy(_v).add(new THREE.Vector3(rnd(0.04), rnd(0.04), rnd(0.04))).clone(), new THREE.Vector3(rnd(0.15), 0.3 + Math.random() * 0.6, rnd(0.15)).add(av), 0.5 + Math.random() * 0.6, 23.4, 0.0011 + Math.random() * 0.0008);
      }
      gp.forceRed = null;
    }
  }
  // ---- disintegration: surface samples near the (patchy) burn front are skinned with the arm's current pose and shed
  // fine ghostflame embers + ash points that inherit the arm's motion and drift up through the curl field, with small flame
  // licks clinging at the front - the arm crumbles into particles rather than fading
  crumble(a, burnT, dt, cam) {
    const S = this.rig.surf, U = a.body.material.uniforms.uB.value, M = a.g.matrixWorld, gp = this.gp;
    const front = 1.05 - burnT * 1.25, dc = cam ? a.pos.distanceTo(cam.position) : 10, lod = 1 - sm(10, 32, dc);
    let budget = Math.round((1100 * dt) * (0.4 + lod) * (a.scale / 2));   // ~2.6k points/s per arm near the camera
    const p = _v, q = _w, m1 = _m;
    for (let tries = 0; tries < budget * 3 && budget > 0; tries++) {
      const k = Math.random() * S.n | 0; const c = S.c[k] + (Math.random() - 0.5) * 0.12;
      if (Math.abs(c - front) > 0.05) continue;   // (patchy: the jitter breaks the front up)
      budget--;
      this.skinSample(k, U, M, p); const b0 = S.b[k * 4];
      if (p.y < a.pos.y + 0.1) continue;
      const vb = a.wv ? a.wv[this.rig.coreOf[b0]] : null;
      const v = new THREE.Vector3(rnd(0.35), 0.35 + Math.random() * 1.1, rnd(0.35)); if (vb) v.addScaledVector(vb, 0.7);
      const r = Math.random();
      if (r < 0.62) GF.tongue(gp, p.clone(), v, { n: 3, len: 0.03, life: 0.5 + Math.random() * 0.6 });          // fine ghostflame ash strands
      else if (r < 0.94) GF.ember(gp, p.clone(), v.multiplyScalar(1.3), 1.0);   // glowing embers
      else gp.emit(p.clone(), v.multiplyScalar(0.3), 0.2 + Math.random() * 0.2, 12.25, 0.004 + Math.random() * 0.003);   // a small lick clinging at the front
    }
  }
  // one surface sample, skinned on the CPU with the arm's current pose (its authored 4 influences) -> world
  skinSample(k, U, M, out) {
    const S = this.rig.surf; out.set(0, 0, 0);
    for (let j = 0; j < 4; j++) { const w = S.w[k * 4 + j]; if (w <= 0) continue; _sv.set(S.p[k * 3], S.p[k * 3 + 1], S.p[k * 3 + 2]).applyMatrix4(U[S.b[k * 4 + j]]); out.addScaledVector(_sv, w); }
    return out.applyMatrix4(M);
  }
  // ---- materialise: fine ghostflame points gather INWARD onto the arm's surface at the reveal front (reverse burn-away)
  gather(a, form, dt, cam) {
    const S = this.rig.surf, U = a.body.material.uniforms.uB.value, M = a.g.matrixWorld, gp = this.gp;
    const front = 1.05 - form * 1.35, dc = cam ? a.pos.distanceTo(cam.position) : 10, lod = 1 - sm(8, 28, dc);
    let budget = Math.round(1400 * dt * lod * (a.scale / 2) * (1 - form)); if (budget <= 0) return;
    gp.forceRed = !!a.red;
    for (let tries = 0; tries < budget * 3 && budget > 0; tries++) {
      const k = Math.random() * S.n | 0; if (S.c[k] < front - 0.6 * Math.random()) continue;   // (fingertips first, then the whole arm)
      budget--;
      const p = this.skinSample(k, U, M, _v); if (p.y < a.pos.y + 0.05) continue;
      const life = 0.22 + Math.random() * 0.18, off = (0.12 + Math.random() * 0.25) * (a.scale / 2);
      _w.set(rnd(1), rnd(1), rnd(1)).normalize().multiplyScalar(off);
      gp.emit(p.clone().add(_w), _w.clone().multiplyScalar(-1 / life), life, Math.random() < 0.7 ? 20.45 : 20.75, Math.random() < 0.7 ? 0.016 : 0.0016);
    }
    gp.forceRed = null;
  }
  get active() { return this.pool.some((a) => a.live); }
}
