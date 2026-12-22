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
import { GHOST } from './theme.js';
import { DISTORT_SCENE, DIST_DEPTH } from './fx.js';

const v3 = (c, k = 1) => `vec3(${c.map((x) => (x * k).toFixed(4)).join(', ')})`;
const NB = 18;   // rig joints
const POOL = 64, NBUCKET = 48;   // (20:00: smaller arms along the whole fissure; the oldest is reused if they ever run out)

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
  uniform mat4 uB[${NB}]; uniform float uShell, uTime, uScale;
  attribute vec2 aSk; attribute float aSw, aChain; attribute vec3 aSmooth;
  varying vec3 vW, vN, vL; varying float vChain;
  ${NOISE}
  void main(){
    mat4 M = uB[int(aSk.x + 0.5)] * aSw + uB[int(aSk.y + 0.5)] * (1.0 - aSw);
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
  uniform float uShell, uTime, uBurn, uFade, uGround, uSeed, uInt;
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
    // fades out toward the floor over ~0.35 m (noise-broken): never a visible intersection line; rising = this line sliding up
    float gnd = smoothstep(0.0, 0.38, vW.y - uGround + (ga_n(vec3(vW.xz * 6.0, uTime * 0.8 + uSeed)) - 0.5) * 0.14);
    if (gnd <= 0.0) discard;
    vec3 deep = ${v3(GHOST.deep)}, mid = ${v3(GHOST.mid)}, hot = ${v3(GHOST.hot)}, core = ${v3(GHOST.core)};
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
    c *= uFade * uInt * gnd * gnd * (1.0 + edge * 0.5);
    gl_FragColor = vec4(c, 1.0);
  }`;

// heat shimmer around each arm (distortion pass height field: rg = signed offset, b = mask), same skinning + shell inflation
const DFS = '#include <packing>\n' + /* glsl */`
  uniform float uTime, uBurn, uFade, uGround, uSeed; uniform sampler2D tDepth; uniform vec2 uScreen; uniform float uNear, uFar;
  varying vec3 vW, vN, vL; varying float vChain;
  ${NOISE}
  void main(){
    if (vW.y < uGround) discard;
    float front = 1.05 - uBurn * 1.25; if (vChain - front > 0.12) discard;
    float sd = texture2D(tDepth, gl_FragCoord.xy / uScreen).r;
    float vis = clamp((perspectiveDepthToViewZ(gl_FragCoord.z, uNear, uFar) - perspectiveDepthToViewZ(sd, uNear, uFar)) / 0.08 + 1.0, 0.0, 1.0);
    vec3 V = normalize(cameraPosition - vW); float F = 1.0 - abs(dot(normalize(vN), V));
    vec3 q = vW * vec3(7.0, 4.0, 7.0) + vec3(uSeed, -uTime * 3.4, 0.0);
    vec2 rip = vec2(ga_n(q), ga_n(q + vec3(9.1, 3.3, 5.7))) - 0.5;
    float m = (0.35 + 0.65 * F) * uFade * vis * 0.9 * smoothstep(0.0, 0.4, vW.y - uGround);
    gl_FragColor = vec4(rip * 2.6 * m, m, 1.0);
  }`;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const nz = (x, s) => Math.sin(x * 1.7 + s) * 0.5 + Math.sin(x * 2.9 + s * 1.3 + 1.1) * 0.3 + Math.sin(x * 5.3 + s * 0.7 + 2.3) * 0.2;

// ---- extract the left arm from the character (bind space) and build its rig
export function extractArm(root) {
  const meshes = [];
  for (const n of ['BodyOpaque', 'Gloves']) {
    const o = root.getObjectByName(n); if (!o) continue;
    o.traverse((c) => { if (c.isSkinnedMesh) meshes.push(c); });
  }
  if (!meshes.length) return null;
  const sk = meshes[0].skeleton, names = sk.bones.map((b) => b.name);
  const digits = ['thumb_1', 'finger_1', 'finger_2', 'finger_3', 'finger_4'];
  const J = ['L_shoulder_jntBnd', 'L_elbow_jntBnd', 'L_wrist_jntBnd'];
  for (const d of digits) for (let k = 1; k <= 3; k++) J.push(`L_${d}_jntBnd_${k}`);
  const par = [-1, 0, 1]; for (let d = 0; d < 5; d++) par.push(2, 3 + d * 3, 4 + d * 3);
  // every skeleton bone that should drive a rig joint
  const map = (n) => {
    if (!n.startsWith('L_')) return -1;
    if (/clavicle|shoulder|upperArm/.test(n)) return 0;
    if (/elbow/.test(n)) return 1;
    if (/wrist/.test(n)) return 2;
    const i = J.indexOf(n); return i;
  };
  const armW = (n) => n.startsWith('L_') && /shoulder|upperArm|elbow|wrist|thumb|finger/.test(n);
  const bindW = (i) => sk.boneInverses[i].clone().invert();
  const Bw = J.map((n) => bindW(names.indexOf(n)));
  const jp = Bw.map((m) => new THREE.Vector3().setFromMatrixPosition(m));
  // geometry: triangles whose three vertices are mostly arm-weighted
  const P = [], Nn = [], SK = [], SW = [];
  const tmpP = new THREE.Vector3(), tmpN = new THREE.Vector3();
  for (const mesh of meshes) {
    const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const bm = mesh.bindMatrix, bn = new THREE.Matrix3().getNormalMatrix(bm);
    const msk = mesh.skeleton.bones.map((b) => b.name);
    const nV = pos.count, keep = new Uint8Array(nV), rig = new Array(nV);
    for (let v = 0; v < nV; v++) {
      let a = 0; const acc = new Float32Array(NB);
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(v, k); if (w <= 0) continue; const n = msk[si.getComponent(v, k)]; if (armW(n)) a += w; const j = map(n); acc[j >= 0 ? j : 0] += w; }
      if (a > 0.5) { keep[v] = 1; let i0 = 0; for (let j = 1; j < NB; j++) if (acc[j] > acc[i0]) i0 = j; let i1 = i0 === 0 ? 1 : 0; for (let j = 0; j < NB; j++) if (j !== i0 && acc[j] > acc[i1]) i1 = j;
        const s = acc[i0] + acc[i1]; rig[v] = [i0, i1, s > 0 ? acc[i0] / s : 1]; }
    }
    const idx = g.index ? g.index.array : null, nT = idx ? idx.length / 3 : nV / 3;
    for (let t = 0; t < nT; t++) {
      const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
      if (!keep[a] || !keep[b] || !keep[c]) continue;
      for (const v of [a, b, c]) {
        tmpP.fromBufferAttribute(pos, v).applyMatrix4(bm); tmpN.fromBufferAttribute(nor, v).applyMatrix3(bn).normalize();
        P.push(tmpP.x, tmpP.y, tmpP.z); Nn.push(tmpN.x, tmpN.y, tmpN.z); SK.push(rig[v][0], rig[v][1]); SW.push(rig[v][2]);
      }
    }
  }
  // rig frame: shoulder at the origin, arm axis (shoulder -> middle fingertip) up, palm toward +Z
  const sh = jp[0], tipM = jp[3 + 2 * 3 + 2].clone().add(jp[3 + 2 * 3 + 2].clone().sub(jp[3 + 2 * 3 + 1]));
  const up = tipM.clone().sub(sh); const len = up.length(); up.normalize();
  const hand = jp[3 + 2 * 3].clone().sub(jp[2]).normalize(), across = jp[3 + 4 * 3].clone().sub(jp[3 + 1 * 3]).normalize();
  let palm = new THREE.Vector3().crossVectors(hand, across).normalize();
  const thumbTip = jp[3 + 2].clone().sub(jp[2]); if (thumbTip.dot(palm) < 0) palm.negate();   // the thumb sits on the palm side
  const z = palm.clone().addScaledVector(up, -palm.dot(up)).normalize(), x = new THREE.Vector3().crossVectors(up, z);
  const A = new THREE.Matrix4().makeBasis(x, up, z).transpose().multiply(new THREE.Matrix4().makeTranslation(-sh.x, -sh.y, -sh.z));   // bind world -> rig
  // chain parameter (0 shoulder .. 1 fingertips) along the arm axis, in bind space
  const ch = new Float32Array(P.length / 3);
  for (let i = 0; i < ch.length; i++) ch[i] = Math.min(1, Math.max(0, (_v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).sub(sh)).dot(up) / len));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
  geo.setAttribute('aSk', new THREE.Float32BufferAttribute(SK, 2)); geo.setAttribute('aSw', new THREE.Float32BufferAttribute(SW, 1)); geo.setAttribute('aChain', new THREE.Float32BufferAttribute(ch, 1));
  { // welded (smooth) normals: the flame shell is pushed along these, so hard edges never tear it into shards
    const key = (i) => `${Math.round(P[i * 3] * 2000)},${Math.round(P[i * 3 + 1] * 2000)},${Math.round(P[i * 3 + 2] * 2000)}`;
    const acc = new Map(), nV = P.length / 3, S = new Float32Array(nV * 3);
    for (let i = 0; i < nV; i++) { const k = key(i); let a = acc.get(k); if (!a) acc.set(k, a = [0, 0, 0]); a[0] += Nn[i * 3]; a[1] += Nn[i * 3 + 1]; a[2] += Nn[i * 3 + 2]; }
    for (let i = 0; i < nV; i++) { const a = acc.get(key(i)), l = Math.hypot(a[0], a[1], a[2]) || 1; S[i * 3] = a[0] / l; S[i * 3 + 1] = a[1] / l; S[i * 3 + 2] = a[2] / l; }
    geo.setAttribute('aSmooth', new THREE.BufferAttribute(S, 3)); }
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 100);
  // rest locals + joint axes (given in bind world, stored in each joint's local frame)
  const L = Bw.map((m, i) => (par[i] < 0 ? m.clone() : Bw[par[i]].clone().invert().multiply(m)));
  const inv = Bw.map((m) => m.clone().invert());
  const loc = (i, a) => a.clone().applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(Bw[i]).invert()).normalize();
  const uA = jp[1].clone().sub(jp[0]).normalize(), fA = jp[2].clone().sub(jp[1]).normalize();
  const elbowAx = new THREE.Vector3().crossVectors(uA, fA).normalize();
  const curlW = new THREE.Vector3().crossVectors(palm, hand).normalize();   // fallback curl axis (toward the palm)
  const curl = [], spread = [];
  for (let i = 0; i < NB; i++) {
    if (i < 3) { curl.push(null); spread.push(null); continue; }
    const d = (i - 3) / 3 | 0;
    const dir = ((i - 3) % 3) < 2 ? jp[i + 1].clone().sub(jp[i]).normalize() : jp[i].clone().sub(jp[i - 1]).normalize();
    // curl axis: perpendicular to the bone and the palm normal (thumb: about the hand axis-ish)
    let ax = new THREE.Vector3().crossVectors(palm, dir).normalize(); if (ax.lengthSq() < 0.5) ax.copy(curlW);
    if (d === 0) ax = new THREE.Vector3().crossVectors(palm, hand).normalize().lerp(hand, 0.5).normalize();
    curl.push(loc(i, ax.negate())); spread.push(loc(i, palm));
  }
  // ghost proportions (lead 19:40): forearm and fingers elongated, limbs thinned. Each joint gets a stretch matrix in its
  // own frame (k along the bone toward its child, kp across it); children are re-seated at the stretched lengths.
  const KS = [[1.15, 0.72], [1.55, 0.68], [1.2, 0.85]]; for (let d = 0; d < 5; d++) for (let k = 0; k < 3; k++) KS.push([d === 0 ? 1.3 : 1.6, 0.8]);
  const kid = (i) => (i < 2 ? i + 1 : i === 2 ? 3 + 2 * 3 : ((i - 3) % 3) < 2 ? i + 1 : -1);
  const S = [], Lsr = [];
  for (let i = 0; i < NB; i++) {
    const c = kid(i); let ax;
    if (c >= 0) ax = jp[c].clone().sub(jp[i]); else ax = jp[i].clone().sub(jp[R_par(i)]);
    ax.normalize(); const al = loc(i, ax); const [k, kp] = KS[i];
    const m = new THREE.Matrix4(); const e = m.elements;   // kp*I + (k - kp) a a^T
    const A2 = [al.x, al.y, al.z];
    for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) e[q * 4 + r] = (r === q ? kp : 0) + (k - kp) * A2[r] * A2[q];
    S.push(m);
  }
  function R_par(i) { return par[i]; }
  // rest locals with the translation scaled by the parent's stretch (rotation untouched)
  for (let i = 0; i < NB; i++) {
    const L0 = L[i].clone(); if (par[i] >= 0) { const t = new THREE.Vector3().setFromMatrixPosition(L0).applyMatrix4(S[par[i]]); L0.setPosition(t); }
    Lsr.push(L0);
  }
  const chainJ = jp.map((p) => Math.min(1, Math.max(0, p.clone().sub(sh).dot(up) / len)));
  return { geo, A, L: Lsr, S, inv, par, kid: Array.from({ length: NB }, (_, i) => kid(i)), len: len * 1.4, elbow: loc(1, elbowAx), wristAx: loc(2, new THREE.Vector3().crossVectors(hand, palm).normalize()), wristTw: loc(2, hand), upperTw: loc(0, uA), curl, spread, chainJ, tris: P.length / 9 };
}

export class GhostArms {
  constructor(scene, gp) {
    this.scene = scene; this.gp = gp; this.pool = []; this.rig = null; this.time = 0;
  }
  build(root) {
    const R = this.rig = extractArm(root); if (!R) { console.warn('ghostarms: no arm geometry'); return; }
    const mk = (shell) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, side: shell ? THREE.DoubleSide : THREE.FrontSide,
      uniforms: { uB: { value: Array.from({ length: NB }, () => new THREE.Matrix4()) }, uShell: { value: shell ? 1 : 0 }, uTime: { value: 0 }, uScale: { value: 1 }, uBurn: { value: 0 }, uFade: { value: 0 }, uGround: { value: -1e4 }, uSeed: { value: 0 }, uInt: { value: 1 } } });
    this.distGeo = R.geo.clone(); this.distGeo.setDrawRange(0, 0);   // (DISTORT_SCENE: a non-zero draw range switches the pass on)
    for (let i = 0; i < POOL; i++) {
      const g = new THREE.Group(); g.visible = false;
      const body = new THREE.Mesh(R.geo, mk(false)), shell = new THREE.Mesh(R.geo, mk(true));
      shell.material.uniforms.uB = body.material.uniforms.uB;   // one pose for both
      for (const m of [body, shell]) { m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.userData.noVelocity = true; g.add(m); }
      body.renderOrder = 5; shell.renderOrder = 6;
      const dist = new THREE.Mesh(this.distGeo, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: DFS, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
        uniforms: Object.assign({ uB: body.material.uniforms.uB, uShell: { value: 1 }, uTime: body.material.uniforms.uTime, uScale: body.material.uniforms.uScale, uBurn: body.material.uniforms.uBurn, uFade: body.material.uniforms.uFade, uGround: body.material.uniforms.uGround, uSeed: body.material.uniforms.uSeed }, DIST_DEPTH) }));
      dist.frustumCulled = false; dist.visible = false; dist.userData.noVelocity = true; DISTORT_SCENE.add(dist); g.userData.dist = dist;
      this.scene.add(g);
      this.pool.push({ g, body, shell, live: false, W: Array.from({ length: NB }, () => new THREE.Matrix4()), jw: Array.from({ length: NB }, () => new THREE.Vector3()) });
    }
  }
  // pos: ground point the arm erupts from; face: horizontal direction it claws toward
  spawn(pos, face, { scale = 2.6, mirror = false, delay = 0, life = 3.0 } = {}) {
    if (!this.rig) return null;
    const a = this.pool.find((s) => !s.live) || this.pool.reduce((x, y) => (x.t0 < y.t0 ? x : y));
    Object.assign(a, { live: true, t0: this.time + delay, pos: pos.clone(), yaw: Math.atan2(face.x, face.z), scale, mirror, life,
      seed: Math.random() * 100, rise: 0.4, claw: 3 + Math.random() * 2, speed: 0.85 + Math.random() * 0.3, ph0: Math.random(), emitAcc: 0, wInit: false,
      tiltX: rnd(0.18), tiltZ: rnd(0.18) });
    a.life = a.rise + a.claw + 0.8;   // rise 0.4 s -> loop 3-5 s -> burn away 0.8 s
    a.burnDur = 0.8;
    a.g.visible = false;
    for (const m of [a.body, a.shell]) { const u = m.material.uniforms; u.uSeed.value = a.seed; u.uScale.value = scale; u.uGround.value = pos.y; }
    return a;
  }
  // ---- ONE shared procedural claw cycle (user 20:02): slow, deliberate reach -> grab (fingers close) -> swipe / drag back ->
  // release -> reach again, smooth easing, no jitter. Every arm plays it, offset only in phase / speed, so the pose is
  // evaluated once per phase bucket per frame and shared by all arms in that bucket (instances of one animation).
  cyclePose(ph) {
    const R = this.rig, W = this._W || (this._W = Array.from({ length: NB }, () => new THREE.Matrix4()));
    const e = (a, b, x) => sm(a, b, x);
    // keys over the cycle: reach 0-0.4, grab 0.4-0.55, swipe back 0.55-0.85, release 0.85-1
    const reach = e(0.0, 0.4, ph) * (1 - e(0.55, 0.85, ph));                     // 1 = extended forward
    const grip = Math.max(e(0.4, 0.55, ph) * (1 - e(0.86, 1.0, ph)), 0);         // 1 = fingers closed
    // a seamless loop: reach out, claw, swipe across and back (the side sweep), relaxed - never locked straight
    const swipe = Math.sin(ph * Math.PI * 2 - 1.2) * 0.32, twist = Math.sin(ph * Math.PI * 2 + 0.6) * 0.18;
    const lean = 0.12 + 0.3 * reach - 0.08 * e(0.6, 0.85, ph) * (1 - e(0.9, 1.0, ph));
    const q = _q.setFromEuler(new THREE.Euler(lean, twist, swipe, 'YXZ'));
    W[0].makeRotationFromQuaternion(q).multiply(R.A).multiply(R.L[0]);
    const rot = (i, ax, ang) => W[i].multiply(_m.makeRotationAxis(ax, ang));
    W[1].multiplyMatrices(W[0], R.L[1]); rot(1, R.elbow, 0.38 - 0.3 * reach + 0.1 * grip);   // the elbow always keeps a bend (the bind pose has ~32 deg: total ~35-60 deg)
    W[2].multiplyMatrices(W[1], R.L[2]); rot(2, R.wristAx, 0.1 - 0.15 * reach + 0.3 * grip); rot(2, R.wristTw, swipe * 0.5);
    for (let d = 0; d < 5; d++) for (let k = 0; k < 3; k++) {
      const i = 3 + d * 3 + k, p = R.par[i];
      W[i].multiplyMatrices(W[p], R.L[i]);
      const g = Math.min(1, grip * (1 + 0.08 * (4 - d))) * (d === 0 ? 0.6 : 1);   // the fingers close a touch before the thumb
      rot(i, R.curl[i], (k === 0 ? 0.95 : 1.2) * g + 0.1 - (1 - g) * reach * 0.22 * (k === 0 ? 1 : 0));
      if (k === 0 && d > 0) rot(i, R.spread[i], (d - 2.5) * 0.14 * (1 - g));
    }
    const out = new Float32Array(NB * 16), jw = new Float32Array(NB * 3);
    for (let i = 0; i < NB; i++) { _m.multiplyMatrices(W[i], R.S[i]).multiply(R.inv[i]).toArray(out, i * 16); _v.setFromMatrixPosition(W[i]).toArray(jw, i * 3); }
    return { out, jw };
  }
  pose(a, t) {
    const rise = ease(t / a.rise), cl = t - a.rise, burnT = Math.max(0, cl - a.claw) / a.burnDur;
    const ph = (((Math.max(0, cl) * a.speed) / 1.5 + a.ph0) % 1 + 1) % 1;
    const b = Math.round(ph * NBUCKET) % NBUCKET;
    let P = this.cache.get(b); if (!P) { P = this.cyclePose(b / NBUCKET); this.cache.set(b, P); }
    const U = a.body.material.uniforms.uB.value;
    for (let i = 0; i < NB; i++) { U[i].fromArray(P.out, i * 16); a.jw[i].fromArray(P.jw, i * 3); }
    return { rise, burnT };
  }
  update(dt, cam) {
    this.time += dt; const T = this.time, gp = this.gp; (this.cache || (this.cache = new Map())).clear();
    if (this.distGeo) { let any = false; for (const a of this.pool) { const on = a.live && a.g.visible; a.g.userData.dist.visible = on; any = any || (a.live && T >= a.t0); } this.distGeo.setDrawRange(0, any ? Infinity : 0); }
    for (const a of this.pool) {
      if (!a.live) continue;
      const t = T - a.t0; if (t < 0) { a.g.visible = false; continue; }
      if (t > a.life + 0.1) { a.live = false; a.g.visible = false; continue; }
      const { rise, burnT } = this.pose(a, t);
      const sc = a.scale;
      // the root climbs out of the ground (shoulder stays buried), with a little heave
      a.g.position.copy(a.pos); a.g.position.y += (-1.0 + 0.92 * rise) * this.rig.len * sc;   // shoulder ends just under the floor, on the crack's centre line
      a.g.rotation.set(a.tiltX, a.yaw, a.tiltZ, 'YXZ'); a.g.scale.set(a.mirror ? -sc : sc, sc, sc); a.g.visible = true;
      a.g.updateMatrixWorld(true);
      { const D = a.g.userData.dist; D.matrixAutoUpdate = false; D.matrix.copy(a.g.matrixWorld); }
      // joint world positions + velocities (wisps leave the arm with its motion)
      if (!a.ww) { a.ww = Array.from({ length: NB }, () => new THREE.Vector3()); a.wv = Array.from({ length: NB }, () => new THREE.Vector3()); a.wInit = false; }
      for (let i = 0; i < NB; i++) { _v.copy(a.jw[i]).applyMatrix4(a.g.matrixWorld); if (a.wInit && dt > 1e-4) a.wv[i].subVectors(_v, a.ww[i]).divideScalar(dt).clampLength(0, 8); else a.wv[i].set(0, 0, 0); a.ww[i].copy(_v); }
      a.wInit = true;
      const fade = sm(0, 0.15, t) * (1 - sm(0.85, 1.0, burnT));
      for (const m of [a.body, a.shell]) { const u = m.material.uniforms; u.uTime.value = T; u.uBurn.value = burnT; u.uFade.value = fade; }
      if (!gp) continue;
      // flame streaming UP off the whole arm (it is made of ghostflame): fine points at random spots along its bones, a
      // few flipbook licks, embers; while it burns away the emission gathers at the burn front
      gp.forceRed = false;
      const front = 1.05 - burnT * 1.25, M = a.g.matrixWorld, R = this.rig;
      // emission scales with the arm's size and its distance (the far arms along the path need far fewer points)
      const dc = cam ? a.pos.distanceTo(cam.position) : 10, nearK = (1 - sm(7, 25, dc)) * (sc / 2.2);   // distance LOD: full streams <= 7 m, none by 25 m (the arm itself stays)
      a.emitAcc += dt * (burnT > 0 ? 1300 : 950) * fade * (0.5 + Math.random()) * nearK;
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
        else if (q < 0.9) gp.emit(_v.clone(), _w.copy(av).add(new THREE.Vector3(rnd(0.2), 0.7 + Math.random() * 1.4, rnd(0.2))).clone(), 0.3 + Math.random() * 0.45, 20.4, 0.018 + Math.random() * 0.012);
        else gp.emit(_v.clone(), _w.copy(av).add(new THREE.Vector3(rnd(0.6), 0.6 + Math.random() * 1.6, rnd(0.6))).clone(), 0.7 + Math.random() * 0.8, 21, 0.002 + Math.random() * 0.002);
      }
      gp.forceRed = null;
    }
  }
  get active() { return this.pool.some((a) => a.live); }
}
