// Ascension mask (transform.js): one noise field over the character's bind-pose space drives every layer of the
// transformation - the outfit and the hair burn away along it, the skin tears along it, and the bone body appears
// exactly where the skin has gone. Shared by the shaded materials and every auxiliary pass (shadow depth, GTAO, SSS
// occluders, contact-shadow depth) so a burned-away surface is gone from all of them, not only from the colour pass.
// Idle cost: the front uniforms sit outside the field's range, the field is never evaluated (uniform branch).
import * as THREE from 'three';

// layers: 0 outfit (clothes / armour / sandals), 1 hair, 2 skin, 3 the bone body being revealed
export const TR = {
  uTrFront: { value: new THREE.Vector4(-1, -1, -1, 9) },
  uTrBrief: { value: 9 },
  uTrToLocal: { value: new THREE.Matrix4() },   // world -> the character's root space (~ bind space): rigid burnables (weapons, scabbards)   // the outfit's loincloth / briefs region (briefK) never burns past this front: kept until the bone plates there appear   // per-layer threshold in field units (idle: nothing cut)
  // rigid burnables (human blades, stowed weapons, scabbards) run on their own, later timeline (transform.js TL.wpn): a
  // front along each piece from its far end (0) to its origin / grip (1); -1 idle
  uTrRig: { value: -1 },
  uTrTime: { value: 0 }, uTrHeat: { value: 0 }, uTrWet: { value: 0 }, uTrGlow: { value: 1 }, uTrCrack: { value: 0 },
  layer: [0, 1, 2, 3].map((i) => ({ value: i })),
};
export const TR_LAYER = { cloth: 0, hair: 1, skin: 2, bone: 3 };

// the field: domain-warped value-noise fbm + distance from the pelvis, inverted: it all starts at the extremities (face,
// hands, feet) and converges on the pelvis last, so the groin stays covered until the bone armour there is revealed.
// Polynomial hash (no sin): transform.js evaluates the identical function on the CPU to place embers / blood at the
// burning front, so the GPU and CPU fronts agree.
export const TR_GLSL = /* glsl */`
  uniform vec4 uTrFront; uniform float uTrTime, uTrHeat, uTrWet, uTrGlow, uTrCrack, uTrLayer, uTrBrief;
  varying vec3 vTrP;
  float trH(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float trN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(trH(i), trH(i + vec3(1,0,0)), f.x), mix(trH(i + vec3(0,1,0)), trH(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(trH(i + vec3(0,0,1)), trH(i + vec3(1,0,1)), f.x), mix(trH(i + vec3(0,1,1)), trH(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float trField(vec3 p){
    vec3 q = p * 4.0;
    vec3 w = vec3(trN(q * 0.6 + vec3(1.3, 7.1, 3.7)), trN(q * 0.6 + vec3(5.2, 2.9, 8.4)), trN(q * 0.6 + vec3(9.1, 4.4, 1.6)));
    q += (w - 0.5) * 2.2;
    float n = trN(q) * 0.5 + trN(q * 2.07 + 5.3) * 0.3 + trN(q * 4.31 + 1.7) * 0.2;
    float d = length((p - vec3(0.0, 0.93, 0.02)) * vec3(1.0, 1.0, 1.3));   // distance from the pelvis: the extremities (face, hands, feet) go first, the pelvis last
    return (1.25 - d) * 0.6 + n * 0.45;
  }
  // the briefs region (bind pose, metres): below the navel down to the tops of the thighs, front and back, soft-edged
  float trBriefK(vec3 p){ return smoothstep(0.70, 0.76, p.y) * (1.0 - smoothstep(1.0, 1.06, p.y)) * (1.0 - smoothstep(0.17, 0.24, abs(p.x))); }
  // signed distance (field units) of this surface point from its layer's front: < 0 = gone (outfit / hair / skin
  // burned away; bone not yet revealed). 9.0 = idle (no transformation running for this layer)
#ifdef TR_RIGID
  varying vec3 vTrO; uniform float uTrRig, uTrLen;
  // rigid piece: burns from its far end (tip) in to its origin (the grip), noise-broken; units: fraction of its length
  float trEdge(){ if (uTrRig < -0.5) return 9.0; return 1.0 - length(vTrO) / uTrLen + (trN(vTrO * 22.0) * 0.6 + trN(vTrO * 57.0) * 0.4 - 0.5) * 0.12 - uTrRig; }
#else
  float trEdge(){
    float th = uTrLayer < 0.5 ? uTrFront.x : uTrLayer < 1.5 ? uTrFront.y : uTrLayer < 2.5 ? uTrFront.z : uTrFront.w;
    if (uTrLayer < 0.5 && th > -0.5) th = mix(th, min(th, uTrBrief), trBriefK(vTrP));   // the outfit over the groin outlasts the bone reveal there
    if (uTrLayer > 2.5) return th > 8.0 ? 9.0 : th - trField(vTrP);
    return th < -0.5 ? 9.0 : trField(vTrP) - th;
  }
#endif`;

// ---- shading of the burning / tearing / revealed surfaces (MeshStandard / MeshPhysical chunk injection)
const FRAG_CUT = `float trE = trEdge(); if (trE < 0.0) discard;
  float trEmb = 0.0, trWetK = 0.0, trCrackK = 0.0, trBump = 0.0;`;
const FRAG_ALBEDO = /* glsl */`
  if (trE < 8.0 || (uTrLayer > 1.5 && uTrLayer < 2.5 && uTrHeat > 0.001) || (uTrLayer > 2.5 && uTrWet > 0.001)) {
    vec3 tp = vTrP;
    float grain = trN(tp * 61.0) * 0.6 + trN(tp * 143.0) * 0.4;   // fibre / pore scale break-up of the bands
    if (uTrLayer < 1.5) {
      // outfit / hair: scorch (browning) ahead of the front -> charring to black -> a thin glowing ember rim -> gone
      float wS = uTrLayer > 0.5 ? 0.11 : 0.17, wC = uTrLayer > 0.5 ? 0.05 : 0.08, wE = uTrLayer > 0.5 ? 0.03 : 0.045;
      float e = trE - (grain - 0.5) * 0.02;
      float scorch = 1.0 - smoothstep(wC, wS, e), chr = 1.0 - smoothstep(wE * 0.6, wC, e);
#ifdef TR_RIGID
      chr *= 0.3;   // rigid burnables (steel blades, scabbards): heat-darkened, not charred to a black husk - the ember rim eats them
#endif
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.42, 0.27, 0.15), scorch * 0.85);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.014, 0.012), chr);
      trEmb = (1.0 - smoothstep(0.0, wE, e)) * (0.55 + 0.9 * grain);
      trEmb += chr * smoothstep(0.62, 0.9, grain) * 0.35;   // the char smoulders: embers glowing in the cracks of the burnt crust
      trBump = chr * 0.5;
    } else if (uTrLayer < 2.5) {
      // skin: heat sears it (darkening, raw red blotches, blisters swelling), glowing cyan fissures open as the bone
      // light breaks through, then it tears along the front with a wet, bloody rim
      float h = uTrHeat;
      vec3 wq = tp * 9.0 + (vec3(trN(tp * 5.0), trN(tp * 5.0 + 3.1), trN(tp * 5.0 + 7.7)) - 0.5) * 2.4;
      float blot = smoothstep(0.35, 0.8, trN(wq) * 0.7 + grain * 0.3);
      vec3 seared = mix(diffuseColor.rgb * vec3(0.62, 0.3, 0.26), vec3(0.2, 0.025, 0.018), blot);
      diffuseColor.rgb = mix(diffuseColor.rgb, seared, smoothstep(0.0, 0.7, h));
      float bl = smoothstep(0.55, 0.85, trN(tp * 52.0 + trN(tp * 17.0) * 2.0)) * smoothstep(0.25, 0.8, h);   // blisters
      trBump = bl * 0.9 + blot * h * 0.25;
      float rid = 1.0 - abs(trN(wq * 1.3 + 11.0) * 2.0 - 1.0);
      float crackZone = smoothstep(0.45, 0.75, trN(tp * 3.3 + 17.0) * 0.65 + trN(tp * 7.9 + 4.0) * 0.35);   // fissures open in patches, not everywhere
      trCrackK = smoothstep(0.93, 0.985, rid) * crackZone * smoothstep(0.35, 0.9, h) * uTrCrack;
      diffuseColor.rgb *= 1.0 - trCrackK * 0.85;
      // melting: glossy wet streaks running down the burned skin, a torn red rim at the front
      float run = smoothstep(0.5, 0.85, trN(vec3(tp.x * 40.0 + tp.z * 31.0, tp.y * 3.0 + uTrTime * 0.6, 0.0))) * smoothstep(0.3, 0.9, h);
      // molten: the seared flesh turns glossy and liquid (a wet film over everything hot, thickest in the blotches)
      trWetK = smoothstep(0.3, 0.9, h) * (0.45 + 0.4 * blot);
      float rim = 1.0 - smoothstep(0.0, 0.07, trE);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.004, 0.008), max(rim, run * 0.7));
      trWetK = max(trWetK, max(rim, run * 0.9) + bl * h * 0.4);
    } else {
      // revealed bone: wet with fresh blood where the skin just tore away, drying / sliding off over a few seconds
      float edge = trE < 8.0 ? 1.0 - smoothstep(0.0, 0.09, trE) : 0.0;
      float cov = smoothstep(0.35, 0.65, trN(vec3(tp.x * 30.0 + tp.z * 23.0, tp.y * 6.0 + uTrTime * 0.25, 1.7)) * 0.6 + grain * 0.4);
      trWetK = max(edge, uTrWet * cov);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.38, 0.03, 0.03) + vec3(0.06, 0.0, 0.004), trWetK);
      trEmb = edge;
    }
  }`;
const FRAG_ROUGH = `if (trWetK > 0.0) roughnessFactor = mix(roughnessFactor, 0.14, clamp(trWetK, 0.0, 1.0)); if (trBump > 0.0 && uTrLayer < 1.5) roughnessFactor = mix(roughnessFactor, 0.95, trBump);`;
const FRAG_METAL = `if (trE < 0.2 || trWetK > 0.0) metalnessFactor = mix(metalnessFactor, 0.0, clamp(max(trWetK, 1.0 - smoothstep(0.0, 0.2, trE)), 0.0, 1.0));`;
// blisters / charred crust as a height bump (screen-space derivative bump, Mikkelsen)
const FRAG_NORMAL = /* glsl */`
  if (uTrLayer < 2.5 && (uTrFront.x > -0.5 || uTrHeat > 0.0)) {   // uniform branch: the derivatives below stay in uniform control flow
    float hh = trBump * (trN(vTrP * 52.0 + trN(vTrP * 17.0) * 2.0) * 0.7 + trN(vTrP * 130.0) * 0.3) * 0.004;
    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float dhx = dFdx(hh), dhy = dFdy(hh);
    vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
    vec3 g = sign(det) * (dhx * r1 + dhy * r2);
    if (trBump > 0.001) normal = normalize(abs(det) * normal - g);
  }`;
const FRAG_EMIT = /* glsl */`
  if (trEmb > 0.0 || trCrackK > 0.0) {
    float fl = 0.65 + 0.35 * trN(vec3(vTrP.xy * 30.0, uTrTime * 6.0));
    vec3 ember = uTrLayer > 2.5 ? vec3(0.0) : mix(vec3(3.4, 0.5, 0.08), vec3(8.0, 3.4, 1.0), smoothstep(0.6, 1.2, trEmb));   // blackbody rim (the revealed bone: no glow of its own - only wet blood)
    totalEmissiveRadiance += ember * trEmb * fl * uTrGlow;
    totalEmissiveRadiance += vec3(1.1, 0.16, 0.03) * trCrackK * (0.35 + 0.35 * fl) * uTrGlow;   // the flesh splitting over molten heat (deep ember red - no cyan sheen on the body)
  }`;

// vertex: the burning edge curls up and away (peels) and the melting skin sags (same field, same fronts)
const TR_VERT = /* glsl */`
  uniform vec4 uTrFront; uniform float uTrHeat, uTrLayer, uTrBrief;
  float trHv(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float trNv(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(trHv(i), trHv(i + vec3(1,0,0)), f.x), mix(trHv(i + vec3(0,1,0)), trHv(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(trHv(i + vec3(0,0,1)), trHv(i + vec3(1,0,1)), f.x), mix(trHv(i + vec3(0,1,1)), trHv(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float trFieldV(vec3 p){
    vec3 q = p * 4.0;
    vec3 w = vec3(trNv(q * 0.6 + vec3(1.3, 7.1, 3.7)), trNv(q * 0.6 + vec3(5.2, 2.9, 8.4)), trNv(q * 0.6 + vec3(9.1, 4.4, 1.6)));
    q += (w - 0.5) * 2.2;
    float n = trNv(q) * 0.5 + trNv(q * 2.07 + 5.3) * 0.3 + trNv(q * 4.31 + 1.7) * 0.2;
    float d = length((p - vec3(0.0, 0.93, 0.02)) * vec3(1.0, 1.0, 1.3));
    return (1.25 - d) * 0.6 + n * 0.45;
  }`;
const VERT_DISP = /* glsl */`
#ifndef TR_RIGID
  if (uTrLayer < 1.5) {
    float th = uTrLayer < 0.5 ? uTrFront.x : uTrFront.y;
    if (uTrLayer < 0.5 && th > -0.5) th = mix(th, min(th, uTrBrief), smoothstep(0.70, 0.76, vTrP.y) * (1.0 - smoothstep(1.0, 1.06, vTrP.y)) * (1.0 - smoothstep(0.17, 0.24, abs(vTrP.x))));
    if (th > -0.5) { float e = trFieldV(vTrP) - th; float k = 1.0 - smoothstep(0.0, 0.07, e); k *= step(0.0, e);
      transformed += normalize(objectNormal) * k * k * 0.014 + vec3(0.0, 0.006, 0.0) * k; }   // the burning edge curls up and away
  } else if (uTrLayer < 2.5 && uTrHeat > 0.001) {
    float sag = uTrHeat * uTrHeat * (0.006 + 0.016 * trNv(vTrP * 7.0));
    transformed.y -= sag; transformed -= normalize(objectNormal) * sag * 0.25;   // the melting flesh slumps
  }
#endif`;
function inject(sh, layerU, rigid = false, lenU = null) {
  if (rigid) Object.assign(sh.uniforms, { uTrRig: TR.uTrRig, uTrLen: lenU || { value: 1 } });
  Object.assign(sh.uniforms, { uTrToLocal: TR.uTrToLocal, uTrFront: TR.uTrFront, uTrBrief: TR.uTrBrief, uTrTime: TR.uTrTime, uTrHeat: TR.uTrHeat, uTrWet: TR.uTrWet, uTrGlow: TR.uTrGlow, uTrCrack: TR.uTrCrack, uTrLayer: layerU });
  // skinned meshes: bind-pose position; rigid burnables (weapons, scabbards on bones): their world position in the character's root space
  sh.vertexShader = sh.vertexShader.replace('void main() {', (rigid ? '#define TR_RIGID\n' : '') + 'varying vec3 vTrP; uniform mat4 uTrToLocal;\n' + (rigid ? 'varying vec3 vTrO;\n' : '') + TR_VERT + '\nvoid main() {\n  vTrP = ' + (rigid ? '(uTrToLocal * modelMatrix * vec4(position, 1.0)).xyz; vTrO = position' : 'position') + ';');
  sh.fragmentShader = sh.fragmentShader.replace('void main() {', (rigid ? '#define TR_RIGID\n' : '') + TR_GLSL + '\nvoid main() {');
}
// shaded material: cut + burn / tear / wet shading. layer: TR_LAYER value. Call before the material first compiles.
export function applyTrMask(m, layer, rigid = false, len = 1) {
  if (m.userData.trLayer !== undefined) return m;
  m.userData.trLayer = layer; if (rigid) { m.userData.trRigid = true; m.userData.trLen = { value: len }; }
  const prev = m.onBeforeCompile, layerU = TR.layer[layer];
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    inject(sh, layerU, rigid, m.userData.trLen);
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_DISP);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + FRAG_CUT);
    // (a material may have replaced <map_fragment> with its own albedo code - e.g. the human eyes: then after <alphamap_fragment>)
    sh.fragmentShader = sh.fragmentShader.includes('#include <map_fragment>') ? sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + FRAG_ALBEDO)
      : sh.fragmentShader.replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n' + FRAG_ALBEDO);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + FRAG_ROUGH)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + FRAG_METAL)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_NORMAL)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FRAG_EMIT);
  };
  const key = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
  m.customProgramCacheKey = () => key() + (rigid ? '_trR' : '_tr');
  m.needsUpdate = true;
  return m;
}
// auxiliary pass variant (depth / normal / black occluder): only the cut. Used by character.js cutoutVariant.
export function trCutChunks(layer, rigid = false, lenU = null) {
  const layerU = TR.layer[layer];
  return { inject: (sh) => { inject(sh, layerU, rigid, lenU); sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + FRAG_CUT); } };
}

// ---- CPU twin of trField (identical maths) for placing particles on the burning front
const fr = (x) => x - Math.floor(x);
function h3(x, y, z) { x = fr(x * 0.3183099 + 0.1) * 17; y = fr(y * 0.3183099 + 0.1) * 17; z = fr(z * 0.3183099 + 0.1) * 17; return fr(x * y * z * (x + y + z)); }
function n3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(h3(ix, iy, iz), h3(ix + 1, iy, iz), fx), L(h3(ix, iy + 1, iz), h3(ix + 1, iy + 1, iz), fx), fy),
           L(L(h3(ix, iy, iz + 1), h3(ix + 1, iy, iz + 1), fx), L(h3(ix, iy + 1, iz + 1), h3(ix + 1, iy + 1, iz + 1), fx), fy), fz);
}
const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const trBriefKJS = (p) => sst(0.70, 0.76, p.y) * (1 - sst(1.0, 1.06, p.y)) * (1 - sst(0.17, 0.24, Math.abs(p.x)));
export function trFieldJS(p) {
  let qx = p.x * 4, qy = p.y * 4, qz = p.z * 4;
  const wx = n3(qx * 0.6 + 1.3, qy * 0.6 + 7.1, qz * 0.6 + 3.7), wy = n3(qx * 0.6 + 5.2, qy * 0.6 + 2.9, qz * 0.6 + 8.4), wz = n3(qx * 0.6 + 9.1, qy * 0.6 + 4.4, qz * 0.6 + 1.6);
  qx += (wx - 0.5) * 2.2; qy += (wy - 0.5) * 2.2; qz += (wz - 0.5) * 2.2;
  const n = n3(qx, qy, qz) * 0.5 + n3(qx * 2.07 + 5.3, qy * 2.07 + 5.3, qz * 2.07 + 5.3) * 0.3 + n3(qx * 4.31 + 1.7, qy * 4.31 + 1.7, qz * 4.31 + 1.7) * 0.2;
  const dx = p.x, dy = p.y - 0.93, dz = (p.z - 0.02) * 1.3;
  return (1.25 - Math.sqrt(dx * dx + dy * dy + dz * dz)) * 0.6 + n * 0.45;
}
