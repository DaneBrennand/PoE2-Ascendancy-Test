// Human hair: anisotropic strand shading + strand physics on the authored PoE hair chains.
//
// SHADING (hairShade): a dual-lobe strand BRDF along the fibre tangent instead of a surface BRDF.
//   - fibre tangent: per-vertex tangents (geometry.computeTangents at load: smooth per card, skinned like the normal -
//     never screen derivatives, which threw white fireflies at the temple on thin cards), turned by the authored flow map
//     (Hair_STRDEX_C_Flow, the Hair.fxgraph 'Anisotropic_TEX': R = sideways bend, G = along +V, image space)
//   - R lobe (primary): white, narrow, shifted toward the root; TRT lobe (secondary): tinted by the hair colour, broader,
//     shifted toward the tip; both jittered per strand by the strand pattern in the albedo (no single uniform band)
//   - Kajiya-Kay diffuse blended with a soft wrap (fibres scatter light around the clump), card-depth AO (the AO channel)
//     on diffuse AND specular, TT forward scattering when backlit (Hair.fxgraph SSS_MultRGB / SSS_MultA: a warm red-brown)
//   - anti-aliasing: lobe roughness widened by the screen-space variance of the normal and the tangent
//     (Kaplanyan-Tokuyoshi style), the lobe peak bounded, NaN-safe normalisation - no sparkle, no white flicker
//   Parameters from the material (Hair_STRDEX_Cc.mat: Hair.fxgraph): RoughnessFibre 0.18, RoughnessTangent 0.45,
//   Hair Colour / Hair Tip Colour, SSS_MultRGB (0.278, 0.099, 0) x SSS_MultA 0.305.
//
// PHYSICS (HairSim): the Gladiator's hair is the Duelist 'HairDefault' attachment; its own rig carries 18 authored
// phys_tri joints (L/R side locks 2 x 2, L/R back locks 3, fringe 1 + 3) with skin weights (tools/hair_maya1.py audit,
// tools/build_hair_rig.py -> assets/human/hair_rig.json). Each joint gets a bone on the hair mesh's own skeleton (the
// shared body bones + 18 hair bones); its animated target is the authored body skin at the joint (head / neck / chest /
// clavicle blend), so at rest the hair sits exactly where the authored skin puts it. The chains run as Verlet particles
// at a fixed 120 Hz: pinned roots, inertia from the head / body motion (partly carried with the body so a run doesn't
// stream the hair backwards), gravity relative to the head's tilt, spring back to the target (soft toward the tips),
// inextensible segments, a deviation limit, and collision spheres on the skull, face, neck, collar and shoulders -
// relative to the target pose (a particle may only be as deep in a sphere as its rest pose is), so the hair never clips
// the body and the rest pose is never pushed. Teleports / warps / form switches snap it back to the target.
import * as THREE from 'three';

// ------------------------------------------------------------------------------------------- shading
const HAIR_PARS = /* glsl */`
uniform sampler2D uHairFlow; uniform vec4 uHairLobe; uniform vec4 uHairSpec; uniform vec3 uHairTT;
vec3 hairT; float hairJit; float hairAO; float hairAA;
// Marschner-style fibre lobes (the shape used by Unreal's hair BSDF): longitudinal Gaussian on sinL + sinV (shifted per
// lobe), azimuthal terms for R / TT / TRT, Fresnel of a fibre (n 1.55), absorption by the hair colour
float hairG(float B, float t) { return exp(-0.5 * t * t / (B * B)) / (2.5066283 * B); }
float hairF(float c) { return 0.04652 + 0.95348 * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
void RE_Direct_Hair(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  vec3 L = directLight.direction, V = geometryViewDir, N = geometryNormal, T = hairT;
  float NoL = dot(N, L);
  // diffuse: Kajiya-Kay (sin T,L) blended with a soft wrap so each clump keeps its volume, card-depth AO
  float sL = clamp(dot(L, T), -1.0, 1.0), sV = clamp(dot(V, T), -1.0, 1.0);
  float wrap = clamp((NoL + 0.4) / 1.4, 0.0, 1.0);
  float lit = smoothstep(-0.35, 0.25, NoL);   // the clump's own shadowed side (cards carry no self-shadow)
  reflectedLight.directDiffuse += directLight.color * BRDF_Lambert(material.diffuseColor) * mix(wrap, sqrt(1.0 - sL * sL) * lit, 0.45) * hairAO;
  // fibre geometry: azimuth between L and V around the fibre, half-difference angle
  vec3 Lp = L - sL * T, Vp = V - sV * T;
  float cosPhi = clamp(dot(Lp, Vp) * inversesqrt(max(dot(Lp, Lp) * dot(Vp, Vp), 1e-6)), -1.0, 1.0);
  float cosHalfPhi = sqrt(clamp(0.5 + 0.5 * cosPhi, 0.0, 1.0));
  float cosThD = cos(0.5 * abs(asin(sV) - asin(sL)));
  float VoL = dot(V, L);
  float B = sqrt(uHairLobe.z * uHairLobe.z + hairAA), sh = uHairLobe.x + hairJit;
  vec3 base = max(material.diffuseColor, vec3(1e-4));
  // R: white, narrow, toward the root
  float R = hairG(B * 1.41421 * cosHalfPhi, sL + sV + 2.0 * sh) * 0.25 * cosHalfPhi * hairF(sqrt(clamp(0.5 + 0.5 * VoL, 0.0, 1.0)));
  // TRT: tinted by the fibre's pigment (passes it twice), broader, toward the tip
  float B2 = sqrt(uHairLobe.w * uHairLobe.w + hairAA * 2.0);
  float f2 = hairF(cosThD * 0.5);
  vec3 TRT = vec3(hairG(B2, sL + sV - 4.0 * sh) * exp(17.0 * cosPhi - 16.78) * (1.0 - f2) * (1.0 - f2) * f2) * pow(base, vec3(0.8 / max(cosThD, 0.2)));
  // TT: forward scattering through the fibre when the light is behind it
  float h = cosHalfPhi * (1.0 + 0.645 * (0.6 - 0.8 * cosPhi)); float ft = hairF(cosThD * sqrt(clamp(1.0 - h * h, 0.0, 1.0)));
  vec3 TT = vec3(hairG(B * 0.5 + 0.02, sL + sV - sh) * exp(-3.65 * cosPhi - 3.98) * (1.0 - ft) * (1.0 - ft)) * pow(base, vec3(0.5 * sqrt(clamp(1.0 - h * h * 0.416, 0.0, 1.0)) / max(cosThD, 0.2)));
  vec3 spec = min(vec3(R * uHairSpec.x) + TRT * uHairSpec.y, vec3(4.0)) * lit * hairAO;
  reflectedLight.directSpecular += directLight.color * spec * uHairSpec.z;
  reflectedLight.directDiffuse += directLight.color * min(TT, vec3(4.0)) * uHairTT * mix(1.0, hairAO, 0.5) * uHairSpec.w;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Hair
`;
const HAIR_FRAG = /* glsl */`
{ // strand tangent from the vertex tangent frame turned by the flow map (image space: x right, y down = +V)
  #ifdef HAIR_FLOW
    vec2 fl = texture2D(uHairFlow, vNormalMapUv).rg; vec2 fd = vec2(fl.r, max(fl.g, 0.05));
  #else
    vec2 fd = vec2(0.0, 1.0);
  #endif
  fd *= inversesqrt(max(dot(fd, fd), 1e-6));
  vec3 tu = vTangent, tv = vBitangent;
  tu *= inversesqrt(max(dot(tu, tu), 1e-10)); tv *= inversesqrt(max(dot(tv, tv), 1e-10));
  vec3 t = fd.x * tu + fd.y * tv; t -= normal * dot(t, normal);
  float tl = dot(t, t); hairT = tl > 1e-8 ? t * inversesqrt(tl) : normalize(cross(normal, vec3(0.0, 0.0, 1.0)) + 1e-4);
  // per-strand shift jitter from the strand pattern (albedo luminance around its mean) + a hashed per-card offset
  float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
  hairJit = clamp((lum / max(HAIR_LUM_MEAN, 1e-4) - 1.0) * 0.03, -0.04, 0.04);
  hairAO = mix(1.0, texture2D(aoMap, vAoMapUv).r, 0.75);
  // specular anti-aliasing: screen-space variance of the shading normal and the fibre tangent widens the lobes
  vec3 dn = fwidth(normal), dt = fwidth(hairT);
  hairAA = min(0.5 * (dot(dn, dn) + 0.5 * dot(dt, dt)), 0.25);
}
`;
// patch a MeshStandardMaterial (alpha cut-out hair cards) into the strand shader. Chains onBeforeCompile (later patches
// - roughness floors, alpha-mip coverage, the ascension burn mask - still apply on top).
export function hairShade(m, o = {}) {
  const U = {
    uHairFlow: { value: o.flow || null },
    // x: cuticle shift (sin domain, R toward the root, TRT / TT follow), z: R / TT width, w: TRT width
    uHairLobe: { value: new THREE.Vector4(o.shift ?? 0.035, 0, o.roughR ?? 0.14, o.roughTRT ?? 0.28) },
    // x: R strength, y: TRT strength, z: overall spec, w: TT strength
    uHairSpec: { value: new THREE.Vector4(o.specR ?? 2.0, o.specTRT ?? 2.0, o.spec ?? 1.0, o.tt ?? 1.0) },
    uHairTT: { value: o.ttColor || new THREE.Color(1.0, 0.78, 0.6) },   // warm (Hair.fxgraph SSS_MultRGB leans red)
  };
  m.userData.hairU = U;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + HAIR_PARS)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + HAIR_FRAG);
    if (prev) prev(sh, r);
  };
  m.defines = Object.assign({}, m.defines, { HAIR_LUM_MEAN: (o.lumMean ?? 0.03).toFixed(4) }, o.flow ? { HAIR_FLOW: '' } : {});
  return m;
}
// per-vertex tangents for the strand frame (three's computeTangents), with degenerate UV triangles repaired
export function hairTangents(g) {
  if (g.attributes.tangent) return;
  g.computeTangents();
  const t = g.attributes.tangent, n = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < t.count; i++) {
    a.fromBufferAttribute(t, i);
    if (!(a.lengthSq() > 1e-10) || !Number.isFinite(a.x + a.y + a.z)) {
      b.fromBufferAttribute(n, i); a.set(0, 1, 0).cross(b); if (a.lengthSq() < 1e-6) a.set(1, 0, 0); a.normalize();
      t.setXYZW(i, a.x, a.y, a.z, 1);
    }
  }
}

// ------------------------------------------------------------------------------------------- physics
const H = 1 / 120;          // fixed substep
const G = new THREE.Vector3(0, -9.81, 0);
// collision spheres: bind-world centre (m), radius, carrying bone (they move rigidly with it)
const COLLIDERS = [
  ['head_jntBnd', [0, 1.79, 0.0], 0.084],          // skull
  ['head_jntBnd', [0, 1.705, 0.035], 0.068],       // face / jaw
  ['neck_jntBnd', [0, 1.635, -0.012], 0.062],      // neck
  ['chest_jntBnd', [0, 1.555, -0.085], 0.09],      // upper back / collar
  ['L_clavicle_jntBnd', [0.125, 1.575, -0.035], 0.078],   // trapezius / shoulder
  ['R_clavicle_jntBnd', [-0.125, 1.575, -0.035], 0.078],
];
const PR = 0.006;            // particle radius (a lock's thickness)
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3();

export class HairSim {
  // mesh: the HumanHair SkinnedMesh (bound to the shared body skeleton); rig: hair_rig.json
  constructor(char, mesh, rig) {
    this.ok = false; this.mesh = mesh; this.char = char;
    const sk = mesh.skeleton, nb = rig.boneBase;
    if (sk.bones.length !== nb) { console.warn('hair rig: skeleton mismatch', sk.bones.length, nb); return; }
    // vertex match (0.1 mm keys) -> authored phys weights onto this geometry
    const g = mesh.geometry, pos = g.attributes.position, n = pos.count;
    const dec = (s, T) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); };
    const key = dec(rig.key, Int32Array), si = dec(rig.skinIndex, Uint16Array), sw = dec(rig.skinWeight, Float32Array);
    const map = new Map(); for (let i = 0; i < rig.count; i++) map.set(key[i * 3] + ',' + key[i * 3 + 1] + ',' + key[i * 3 + 2], i);
    const SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4); let miss = 0;
    for (let i = 0; i < n; i++) {
      const k = Math.round(pos.getX(i) * 1e4) + ',' + Math.round(pos.getY(i) * 1e4) + ',' + Math.round(pos.getZ(i) * 1e4);
      const j = map.get(k);
      if (j === undefined) { miss++; for (let c = 0; c < 4; c++) { SI[i * 4 + c] = g.attributes.skinIndex.getComponent(i, c); SW[i * 4 + c] = g.attributes.skinWeight.getComponent(i, c); } continue; }
      for (let c = 0; c < 4; c++) { SI[i * 4 + c] = si[j * 4 + c]; SW[i * 4 + c] = sw[j * 4 + c]; }
    }
    if (miss > n * 0.05) { console.warn('hair rig: vertex match failed', miss, '/', n, '- hair stays on the authored body skin'); return; }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
    // joints: bones on the hair mesh's own skeleton (shared body bones first, same indices)
    const byName = new Map(char.meta.joints.map((nm, i) => [nm, i]));
    const bindM = mesh.bindMatrix;
    this.J = rig.joints.map((jd, k) => {
      const bone = new THREE.Bone(); bone.name = jd.name; bone.matrixAutoUpdate = false; bone.matrixWorldAutoUpdate = false;
      const tg = jd.target.map(([nm, w]) => ({ i: byName.get(nm), w }));
      return { name: jd.name, k, bone, parent: null, child: null, tg, bind: new THREE.Vector3().fromArray(jd.bind).applyMatrix4(bindM),
        tipBind: jd.tip ? new THREE.Vector3().fromArray(jd.tip).applyMatrix4(bindM) : null, blend: new THREE.Matrix4() };
    });
    const JN = new Map(this.J.map((j) => [j.name, j]));
    rig.joints.forEach((jd, k) => { if (jd.parent) { const p = JN.get(jd.parent); this.J[k].parent = p; p.child = this.J[k]; } });
    // particles: one per joint + one per chain-end tip; depth along the chain sets its softness
    this.P = [];
    const mkP = (j, tip, depth, pin) => { const p = { j, tip, depth, pin, x: new THREE.Vector3(), xp: new THREE.Vector3(), t: new THREE.Vector3(), t0: new THREE.Vector3(), t1: new THREE.Vector3(), up: null, len: 0 }; this.P.push(p); return p; };
    for (const j of this.J) if (!j.parent) {
      let d = 0, prev = null, c = j;
      const fringe = /fringe/.test(j.name);
      while (c) { const p = mkP(c, false, d, !c.parent); p.up = prev; p.fringe = fringe; c.p = p; prev = p; d++;
        if (!c.child) { const tp = mkP(c, true, d, false); tp.up = prev; tp.fringe = fringe; c.tipP = tp; }
        c = c.child; }
    }
    this.cols = COLLIDERS.map(([bn, c, r]) => ({ i: byName.get(bn), c: new THREE.Vector3().fromArray(c), r, w: new THREE.Vector3() })).filter((c) => c.i !== undefined);
    this.bodyIdx = [...new Set([...this.J.flatMap((j) => j.tg.map((t) => t.i)), ...this.cols.map((c) => c.i), byName.get('head_jntBnd')])];
    this.headI = byName.get('head_jntBnd');
    this.S = new Map();   // body bone skin matrices this frame
    const bones = [...sk.bones, ...this.J.map((j) => j.bone)];
    const inv = [...sk.boneInverses, ...this.J.map(() => new THREE.Matrix4())];
    this.skeleton = new THREE.Skeleton(bones, inv);
    mesh.bind(this.skeleton, mesh.bindMatrix);
    this.body = sk; this.acc = 0; this.inited = false; this.enabled = true; this.headPrev = new THREE.Vector3(); this.headNow = new THREE.Vector3();
    this.stats = { maxDev: 0, steps: 0 };
    this.ok = true; this.reset();
  }
  // body skin matrices (bone world x inverse bind) and each joint's animated target blend
  pose() {
    const b = this.body;
    for (const i of this.bodyIdx) { const bone = b.bones[i]; bone.updateWorldMatrix(true, false);
      let M = this.S.get(i); if (!M) this.S.set(i, M = new THREE.Matrix4()); M.multiplyMatrices(bone.matrixWorld, b.boneInverses[i]); }
    for (const j of this.J) {
      const e = j.blend.elements; e.fill(0);
      for (const t of j.tg) { const s = this.S.get(t.i).elements; for (let q = 0; q < 16; q++) e[q] += s[q] * t.w; }
    }
    for (const p of this.P) p.t1.copy(p.tip ? p.j.tipBind : p.j.bind).applyMatrix4(p.j.blend);
    for (const c of this.cols) c.w.copy(c.c).applyMatrix4(this.S.get(c.i));
    this.headNow.setFromMatrixPosition(this.S.get(this.headI));
  }
  reset() {
    this.pose();
    for (const p of this.P) { p.t0.copy(p.t1); p.t.copy(p.t1); p.x.copy(p.t1); p.xp.copy(p.t1); }
    this.headPrev.copy(this.headNow); this.acc = 0; this.inited = true; this.writeBones();
  }
  update(dt) {
    if (!this.ok || !this.enabled) return;
    if (!this.mesh.parent || !this.mesh.parent.visible) { this.inited = false; return; }   // human set hidden: resume from the pose
    if (!this.inited) { this.reset(); return; }
    this.pose();
    // teleport / warp / snap: the head jumped - restart from the target pose
    if (this.headNow.distanceToSquared(this.headPrev) > 0.6 * 0.6 || !Number.isFinite(this.P[0].x.x)) { this.reset(); return; }
    this.acc = Math.min(this.acc + Math.max(0, dt), H * 8);
    const steps = Math.floor(this.acc / H); this.acc -= steps * H;
    // gravity relative to the head's tilt: zero when the head is upright as authored, pulls the locks down when it tilts
    _m.copy(this.S.get(this.headI)); _m.setPosition(0, 0, 0);
    const gRel = _v3.copy(G).applyMatrix4(_m).multiplyScalar(-1).add(G);
    const h2 = H * H;
    for (let s = 1; s <= steps; s++) {
      const f = s / steps;
      for (const p of this.P) p.t.lerpVectors(p.t0, p.t1, f);
      // the body's own motion: this share of the head's displacement is carried with it (the rest is inertia)
      _a.subVectors(this.headNow, this.headPrev).multiplyScalar(0.7 / steps);
      for (const p of this.P) {
        if (p.pin) { p.xp.copy(p.x); p.x.copy(p.t); continue; }
        p.x.add(_a); p.xp.add(_a);   // carried with the body (translation only: keeps its velocity relative to it)
        _v.subVectors(p.x, p.xp).multiplyScalar(0.955);   // velocity (damped)
        p.xp.copy(p.x); p.x.add(_v).addScaledVector(gRel, h2 * 0.8);
        // spring back to the animated pose: firm at the roots / fringe, soft toward the tips
        const k = p.fringe ? 0.18 : (p.tip ? 0.045 : 0.07 / p.depth);
        p.x.lerp(p.t, k);
      }
      for (let it = 0; it < 2; it++) this.constrain();
    }
    if (steps) { for (const p of this.P) p.t0.copy(p.t1); this.headPrev.copy(this.headNow); this.writeBones(); }   // (no step this frame: the motion carries into the next)
    this.stats.steps += steps;
  }
  constrain() {
    for (const p of this.P) {
      if (p.pin) continue;
      const u = p.up;
      // inextensible: keep the animated segment length (the target blend may stretch it slightly - follow that)
      const L = _b.subVectors(p.t, u.t).length();
      _v.subVectors(p.x, u.x); const d = _v.length();
      if (d > 1e-6) p.x.copy(u.x).addScaledVector(_v, L / d);
      // deviation limit from the animated pose (soft locks never fly off)
      const lim = p.fringe ? 0.015 : 0.016 + 0.012 * p.depth;   // 2.8 / 4.0 / 5.2 cm down a lock
      _v.subVectors(p.x, p.t); const dv = _v.length();
      if (dv > lim) p.x.copy(p.t).addScaledVector(_v, lim / dv);
      // collisions, relative to the animated pose: never deeper in a sphere than the rest pose already is
      for (const c of this.cols) {
        const r = c.r + PR;
        const dt = r - _v2.subVectors(p.t, c.w).length();
        const minD = r - Math.max(0, dt);
        _v.subVectors(p.x, c.w); const dd = _v.length();
        if (dd < minD) { if (dd > 1e-6) p.x.copy(c.w).addScaledVector(_v, minD / dd); else p.x.copy(p.t); }
      }
    }
  }
  // bone = T(sim) . swing(target segment -> simulated segment) . T(-target) . authored target blend
  writeBones() {
    let md = 0;
    for (const j of this.J) {
      const p = j.p, c = j.child ? j.child.p : j.tipP;
      _a.subVectors(c.t, p.t); _b.subVectors(c.x, p.x);
      if (_a.lengthSq() > 1e-12 && _b.lengthSq() > 1e-12) _q.setFromUnitVectors(_a.normalize(), _b.normalize()); else _q.identity();
      _m.makeTranslation(-p.t.x, -p.t.y, -p.t.z).premultiply(_m2.makeRotationFromQuaternion(_q));
      _m.elements[12] += p.x.x; _m.elements[13] += p.x.y; _m.elements[14] += p.x.z;
      j.bone.matrixWorld.multiplyMatrices(_m, j.blend);
      md = Math.max(md, p.x.distanceTo(p.t), c.x.distanceTo(c.t));
    }
    this.stats.maxDev = md;
  }
}
