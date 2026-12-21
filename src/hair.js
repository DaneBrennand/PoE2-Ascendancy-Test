// Human hair: anisotropic strand shading.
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
// Strand physics: follow-up branch hair2 (authored PoE phys_tri chains, tools/build_hair_rig.py).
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

