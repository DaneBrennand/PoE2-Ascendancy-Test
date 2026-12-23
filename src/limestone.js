// Natural limestone for every environment surface (temple, plaza, stairs, sanctum). One shared PBR texture set
// (tools/gen_limestone.py -> assets/tex/limestone_*.webp: albedo, normal, cavity-AO / roughness / height), mapped in
// WORLD space (triplanar, sharp blend) so merged geometry, stairs and rotated pieces all line up with no UVs.
// Anti-tiling: every masonry block samples the texture at its own random offset (seams hide the discontinuity),
// two octaves of low-frequency world noise tint and roughen it (macro breakup), and per-block tone varies.
// Masonry: optional ashlar courses / head joints (running bond with jittered joints, noise-warped and chipped arrises,
// recessed grooves in the normal, darker / rougher / occluded joints). Joints fade out by pixel footprint (no shimmer).
// Every limestone material shares ONE program (variants are uniforms only): no extra compiles, all built at load.
// Texture sampling uses textureGrad with derivatives taken outside branches (D3D/ANGLE safe), no loops.
import * as THREE from 'three';
import { bitmapTexture } from './texload.js';

const TILE_M = 2.6;
const LIME_LOOP = !(typeof location !== 'undefined' && /[?&]limeold/.test(location.search));   // (perf3) ?limeold: the three inlined face copies   // metres per texture tile
let TEX = null;
function textures() {
  if (TEX) return TEX;
  const ld = (f, srgb) => { const t = bitmapTexture('assets/tex/' + f, { srgb, flipY: true }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; };
  TEX = { a: ld('limestone_albedo.webp', true), n: ld('limestone_normal.webp', false), r: ld('limestone_orm.webp', false),
    wm: ld('weather_mask.webp', false), wn: ld('weather_normal.webp', false) };   // weathering (tools/gen_weather.py)
  return TEX;
}

export const LIME_GLSL = /* glsl */`
  uniform sampler2D tLimeA, tLimeN, tLimeR;
  uniform vec3 uLimeTint;          // albedo multiplier (per material)
  uniform vec4 uLimeSeam;          // x: course height (0 = no courses), y: head-joint length (0 = none), z: bed origin y, w: joint width (m)
  uniform vec4 uLimeTop;           // horizontal faces: x,y block size (0 = no joints), z: normal strength, w: macro strength
  uniform float uLimeRough;        // roughness offset
  uniform sampler2D tWeaM, tWeaN;  // weathering: R cracks, G grime, B run-off streaks, A spalls (+ their normal)
  uniform vec4 uLimeWea;           // x: damage amount, y: cracks / spalls, z: grime, w: run-off streaks
  // integer hash (exact on every GPU / compiled variant): the classic fract(sin(x) * 43758) hash is NOT - at world-scale
  // arguments its result depends on the driver's sin() precision, which differs between the shader variants D3D drivers
  // build for different pipeline states, so the stone's per-block texture offsets / noise lattice could switch from one
  // frame to the next (the floor texture 'jumping'). Inputs are quantised to 1/64 (lattice points and cell ids are exact).
  float lh1(vec2 p){ uvec2 q = uvec2(ivec2(floor(p * 64.0 + 0.5))); uint h = (q.x * 0x9E3779B1u) ^ ((q.y + 0x7F4A7C15u) * 0x85EBCA77u); h ^= h >> 15; h *= 0x2C1B3C6Du; h ^= h >> 12; h *= 0x297A2D39u; h ^= h >> 15; return float(h >> 8) * (1.0 / 16777216.0); }
  float ln2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(lh1(i), lh1(i + vec2(1.0, 0.0)), f.x), mix(lh1(i + vec2(0.0, 1.0)), lh1(i + vec2(1.0, 1.0)), f.x), f.y); }
  // ashlar: p = (along, up) in metres, S = (block length, course height). Returns joint profile (0 centre .. 1 in the
  // joint), tilt (groove wall normal in the face plane), cell id. Head joints jitter per row; edges warp + chip with noise
  // rowK >= 0: the row is given (steps: one stone per step, no bed joints)
  vec3 limeAshlar(vec2 p, vec2 S, float jw, float rowK, out vec2 cell, out vec2 tilt){
    vec2 w = vec2(ln2(p * 1.7 + 3.1), ln2(p * 1.7 + 17.9)) - 0.5;
    p += w * 0.018 + (vec2(ln2(p * 7.3), ln2(p * 7.3 + 9.0)) - 0.5) * 0.006;   // joints never perfectly straight
    if (rowK >= 0.0) S.y = 0.0;
    float row = S.y > 0.0 ? floor(p.y / S.y) : max(rowK, 0.0);
    float vy = S.y > 0.0 ? p.y - row * S.y : 1e3;
    float dv = S.y > 0.0 ? min(vy, S.y - vy) : 1e3;
    float sv = vy < S.y * 0.5 ? -1.0 : 1.0;
    float du = 1e3, su = 0.0, col = 0.0;
    if (S.x > 0.0) {
      float off = (fract(row * 0.5) + (lh1(vec2(row, 3.7)) - 0.5) * 0.3) * S.x;
      float u = p.x - off, k = floor(u / S.x);
      float b0 = (k + 0.32 * (lh1(vec2(k, row)) - 0.5)) * S.x, b1 = (k + 1.0 + 0.32 * (lh1(vec2(k + 1.0, row)) - 0.5)) * S.x;
      if (u < b0) { k -= 1.0; b1 = b0; b0 = (k + 0.32 * (lh1(vec2(k, row)) - 0.5)) * S.x; }
      else if (u > b1) { k += 1.0; b0 = b1; b1 = (k + 1.0 + 0.32 * (lh1(vec2(k + 1.0, row)) - 0.5)) * S.x; }
      du = min(u - b0, b1 - u); su = (u - b0) < (b1 - u) ? -1.0 : 1.0; col = k;
    }
    cell = vec2(col, row);
    float chip = smoothstep(0.55, 0.85, ln2(p * 5.0 + cell * 7.0)) * 0.022 + smoothstep(0.6, 0.9, ln2(p * 19.0)) * 0.008;   // chipped arrises
    float jwu = jw * (0.8 + 0.4 * ln2(p * 2.3 + 5.0));
    float d = min(du, dv), hw = jwu * 0.5 + chip;
    float prof = 1.0 - smoothstep(hw * 0.55, hw + 0.012, d);          // groove + bevelled edge
    prof = max(prof, (1.0 - smoothstep(hw, hw + 0.05, d)) * 0.35 * (0.6 + 0.8 * ln2(p * 3.7 + 1.0)));   // grime / weathering spreading from the joint
    float wall = smoothstep(hw * 0.4, hw, d) * (1.0 - smoothstep(hw, hw + 0.014, d));   // the sloped arris
    tilt = du < dv ? vec2(-su * wall, 0.0) : vec2(0.0, -sv * wall);
    return vec3(prof, d, hw);
  }
  // weathering of one projection plane: p in metres, g* its derivatives, dmg the local damage level (clustered world
  // noise + per-block luck), vert 1 on walls, ct position within the course (0 bottom .. 1 top). Adds the crack / spall
  // relief to tnxy and returns (crack, grime, streak, spall) for the albedo / AO / roughness pass.
  // Anti-repetition: o carries a per-block random offset, and a second copy (rotated ~53 deg, 1.37x larger) is blended
  // in by the large-scale field wb, so neither the crack network nor the grime blotches repeat on a visible grid.
  vec4 limeWeather(vec2 p, vec2 gx, vec2 gy, vec2 o, float wb, float dmg, float vert, float ct, inout vec2 tnxy) {
    const float S = 1.0 / 3.4, S2 = 1.0 / 4.65;
    const mat2 R = mat2(0.6, 0.8, -0.8, 0.6);
    vec2 uv = p * S + o, uv2 = R * p * S2 + o.yx * 1.7 + 0.37;
    vec4 m = textureGrad(tWeaM, uv, gx * S, gy * S);
    vec2 wn = textureGrad(tWeaN, uv, gx * S, gy * S).xy * 2.0 - 1.0;
    if (wb > 0.02) {   // (wb is uniform over large areas: a coherent branch, derivatives taken outside)
      vec4 m2 = textureGrad(tWeaM, uv2, R * gx * S2, R * gy * S2);
      vec2 wn2 = transpose(R) * (textureGrad(tWeaN, uv2, R * gx * S2, R * gy * S2).xy * 2.0 - 1.0);
      m = mix(m, m2, wb); wn = mix(wn, wn2, wb);
    }
    float cv = smoothstep(0.12, 0.5, dmg) * uLimeWea.y, pv = smoothstep(0.32, 0.7, dmg) * uLimeWea.y;
    float crack = m.r * cv, pit = m.a * pv;
    tnxy += wn * max(cv, pv) * 1.2;
    float streak = vert * m.b * mix(0.25, 1.0, ct * ct) * uLimeWea.w;
    return vec4(crack, m.g, streak, pit);
  }
`;

// shared per-fragment evaluation: albedo, roughness, AO, world normal
const FRAG_EVAL = /* glsl */`
  vec3 limeAlb = vec3(0.0); float limeR = 0.85, limeAO = 1.0, limeNVar = 0.0; vec3 limeNW;
  {
    vec3 nW = normalize(vLimeN); vec3 P = vLimeW;
    vec3 bw = pow(abs(nW), vec3(6.0)); bw /= (bw.x + bw.y + bw.z);
    vec3 sgn = vec3(nW.x < 0.0 ? -1.0 : 1.0, nW.y < 0.0 ? -1.0 : 1.0, nW.z < 0.0 ? -1.0 : 1.0);
    // projection coordinates in metres: X face (z, y), Y face (x, z), Z face (x, y)
    vec2 pX = vec2(P.z * sgn.x, P.y), pY = vec2(P.x * sgn.y, P.z), pZ = vec2(-P.x * sgn.z, P.y);
    vec2 gXx = dFdx(pX), gXy = dFdy(pX), gYx = dFdx(pY), gYy = dFdy(pY), gZx = dFdx(pZ), gZy = dFdy(pZ);
    float fw = max(length(fwidth(P)), 1e-4);                         // metres per pixel (joint anti-aliasing)
    float jw = uLimeSeam.w;
    float jfade = clamp((jw * 4.0 + 0.03) / fw - 0.5, 0.0, 1.0);    // joints (with their grime band) thinner than ~a pixel fade away
    // macro breakup: two octaves of world noise + a slow third
    float m1 = ln2(P.xz * 0.14 + P.y * 0.09), m2 = ln2(P.xz * 0.47 + vec2(P.y * 0.31, 3.0)), m3 = ln2(P.xz * 0.031 + 11.0);
    float macro = (m1 * 0.5 + m2 * 0.3 + m3 * 0.2) - 0.5;
    vec3 aS = vec3(0.0), nS = vec3(0.0); vec3 rS = vec3(0.0); float joint = 0.0, tone = 0.0, nVar = 0.0;
    const float TI = 1.0 / ${TILE_M.toFixed(2)};
    vec4 wea = vec4(0.0);
    // damage clusters: a slow world field (some areas battered, others nearly intact)
    // (sampled from the weathering texture's fbm channel on rotated coordinates: thresholded value noise reads blocky)
    vec2 qW = vec2(P.x + P.z * 0.35, P.z - P.x * 0.35 + P.y);
    vec2 uvD = mat2(0.8, 0.6, -0.6, 0.8) * qW * (1.0 / 15.0) + 0.21, uvP = mat2(0.6, -0.8, 0.8, 0.6) * P.xz * (1.0 / 12.0) + 0.63;
    float dmgW = textureGrad(tWeaM, uvD, dFdx(uvD), dFdy(uvD)).g;
    float patchW = textureGrad(tWeaM, uvP, dFdx(uvP), dFdy(uvP)).g;
    dmgW = clamp((dmgW - 0.32) * 1.5 + 0.35, 0.0, 1.0);
    // very large / large breakup (9, 23, 61 m, each rotated differently, from the weathering fbm channel): drives tone,
    // grime, damage and which weathering copy is used, so from a distance no tile period is readable
    vec2 qB = bw.y > 0.5 ? P.xz : vec2(P.x + P.z, P.y * 1.3);
    vec2 uB1 = mat2(0.80, -0.60, 0.60, 0.80) * qB * (1.0 / 9.0) + 0.11, uB2 = mat2(0.26, 0.97, -0.97, 0.26) * qB * (1.0 / 23.0) + 0.47, uB3 = mat2(-0.5, 0.87, -0.87, -0.5) * qB * (1.0 / 61.0) + 0.83;
    float B1 = textureGrad(tWeaM, uB1, dFdx(uB1), dFdy(uB1)).g, B2 = textureGrad(tWeaM, uB2, dFdx(uB2), dFdy(uB2)).g, B3 = textureGrad(tWeaM, uB3, dFdx(uB3), dFdy(uB3)).g;
    float bigN = B1 * 0.25 + B2 * 0.4 + B3 * 0.35;                        // 0..1, smooth, no visible period
    float wBlend = smoothstep(0.3, 0.55, B2 * 0.6 + B1 * 0.4);
    float dFar = smoothstep(0.006, 0.03, fw);                              // 0 near .. 1 far (metres per pixel)
    dmgW = clamp(dmgW + (B3 - 0.4) * 0.6, 0.0, 1.0);
    float courseT = uLimeSeam.x > 0.0 ? fract((P.y - uLimeSeam.z) / uLimeSeam.x) : fract(P.y / 2.2);
    float rowK = uLimeSeam.x < 0.0 ? ceil((P.y - uLimeSeam.z) / -uLimeSeam.x - 0.03) : -1.0;   // step mode: course < 0 = riser height
${LIME_LOOP ? `    // (perf3) the three projection faces as ONE rolled loop (was three inlined copies): the same math per face, a third
    // of the code for the D3D shader compiler - this program was the long pole of the first launch (~16-20 s in FXC)
    for (int f = 0; f < 3; f++) {
      float bwf = f == 0 ? bw.x : (f == 1 ? bw.y : bw.z);
      if (bwf > 0.01) {
        vec2 pF = f == 0 ? pX : (f == 1 ? pY : pZ), gFx = f == 0 ? gXx : (f == 1 ? gYx : gZx), gFy = f == 0 ? gXy : (f == 1 ? gYy : gZy);
        vec2 cell = vec2(0.0), tl = vec2(0.0); vec3 j = vec3(0.0);
        bool ash = f == 1 ? (uLimeTop.x > 0.0 || uLimeTop.y > 0.0) : (uLimeSeam.x != 0.0 || uLimeSeam.y > 0.0);
        if (ash) j = limeAshlar(f == 1 ? pY : vec2(pF.x, pF.y - uLimeSeam.z), f == 1 ? uLimeTop.xy : uLimeSeam.yx, jw, rowK, cell, tl);
        vec2 o = f == 0 ? vec2(lh1(cell + 0.3), lh1(cell + 7.7)) * vec2(5.3, 3.1) : (f == 1 ? vec2(lh1(cell + 1.3), lh1(cell + 5.7)) * vec2(4.7, 6.1) : vec2(lh1(cell + 9.3), lh1(cell + 3.7)) * vec2(6.3, 2.9));
        vec2 uv = pF * TI + o;
        vec3 a = textureGrad(tLimeA, uv, gFx * TI, gFy * TI).rgb; vec3 r = textureGrad(tLimeR, uv, gFx * TI, gFy * TI).rgb;
        vec3 tn = textureGrad(tLimeN, uv, gFx * TI, gFy * TI).xyz * 2.0 - 1.0; nVar += max(0.0, 0.985 - length(tn)) / max(length(tn), 0.2) * bwf; tn.xy *= uLimeTop.z;
        tn.xy += tl * 0.9 * jfade;
        { float hk = f == 0 ? 8.8 : (f == 1 ? 9.9 : 7.4);
          float dm = clamp(dmgW + (lh1(cell + hk) - 0.5) * 0.55, 0.0, 1.0) * uLimeWea.x;
          vec2 wo = f == 0 ? vec2(0.13, 0.41) : (f == 1 ? vec2(0.71, 0.29) : vec2(0.53, 0.87));
          vec4 we = limeWeather(pF, gFx, gFy, wo + vec2(lh1(cell + hk + 0.5), lh1(cell + hk + 2.5)) * vec2(2.3, 3.7), wBlend, dm, f == 1 ? 0.0 : 1.0, courseT, tn.xy); wea += we * bwf; }
        if (f == 0) { tn = vec3(tn.xy + nW.zy * vec2(sgn.x, 1.0), abs(tn.z) * nW.x); nS += vec3(tn.z, tn.y, tn.x * sgn.x) * bwf; }   // whiteout blend (sign-corrected)
        else if (f == 1) { tn = vec3(tn.xy + nW.xz * vec2(sgn.y, 1.0), abs(tn.z) * nW.y); nS += vec3(tn.x * sgn.y, tn.z, tn.y) * bwf; }
        else { tn = vec3(tn.xy + nW.xy * vec2(-sgn.z, 1.0), abs(tn.z) * nW.z); nS += vec3(-tn.x * sgn.z, tn.y, tn.z) * bwf; }
        aS += a * bwf; rS += r * bwf; joint += j.x * bwf * jfade;
        tone += (lh1(cell + (f == 0 ? 2.1 : (f == 1 ? 4.1 : 6.1))) - 0.5) * bwf * (f == 1 ? step(0.001, uLimeTop.x + uLimeTop.y) : step(0.001, abs(uLimeSeam.x) + uLimeSeam.y));
      }
    }
` : `    if (bw.x > 0.01) {
      vec2 cell = vec2(0.0), tl = vec2(0.0); vec3 j = vec3(0.0);
      if (uLimeSeam.x != 0.0 || uLimeSeam.y > 0.0) j = limeAshlar(vec2(pX.x, pX.y - uLimeSeam.z), uLimeSeam.yx, jw, rowK, cell, tl);
      vec2 o = vec2(lh1(cell + 0.3), lh1(cell + 7.7)) * vec2(5.3, 3.1);
      vec2 uv = pX * TI + o;
      vec3 a = textureGrad(tLimeA, uv, gXx * TI, gXy * TI).rgb; vec3 r = textureGrad(tLimeR, uv, gXx * TI, gXy * TI).rgb;
      vec3 tn = textureGrad(tLimeN, uv, gXx * TI, gXy * TI).xyz * 2.0 - 1.0; nVar += max(0.0, 0.985 - length(tn)) / max(length(tn), 0.2) * bw.x; tn.xy *= uLimeTop.z;
      tn.xy += tl * 0.9 * jfade;
      { float dm = clamp(dmgW + (lh1(cell + 8.8) - 0.5) * 0.55, 0.0, 1.0) * uLimeWea.x;
        vec4 we = limeWeather(pX, gXx, gXy, vec2(0.13, 0.41) + vec2(lh1(cell + 8.8 + 0.5), lh1(cell + 8.8 + 2.5)) * vec2(2.3, 3.7), wBlend, dm, 1.0, courseT, tn.xy); wea += we * bw.x; }
      tn = vec3(tn.xy + nW.zy * vec2(sgn.x, 1.0), abs(tn.z) * nW.x);   // whiteout blend (sign-corrected)
      aS += a * bw.x; rS += r * bw.x; nS += vec3(tn.z, tn.y, tn.x * sgn.x) * bw.x; joint += j.x * bw.x * jfade; tone += (lh1(cell + 2.1) - 0.5) * bw.x * step(0.001, abs(uLimeSeam.x) + uLimeSeam.y);
    }
    if (bw.y > 0.01) {
      vec2 cell = vec2(0.0), tl = vec2(0.0); vec3 j = vec3(0.0);
      if (uLimeTop.x > 0.0 || uLimeTop.y > 0.0) j = limeAshlar(pY, uLimeTop.xy, jw, rowK, cell, tl);
      vec2 o = vec2(lh1(cell + 1.3), lh1(cell + 5.7)) * vec2(4.7, 6.1);
      vec2 uv = pY * TI + o;
      vec3 a = textureGrad(tLimeA, uv, gYx * TI, gYy * TI).rgb; vec3 r = textureGrad(tLimeR, uv, gYx * TI, gYy * TI).rgb;
      vec3 tn = textureGrad(tLimeN, uv, gYx * TI, gYy * TI).xyz * 2.0 - 1.0; nVar += max(0.0, 0.985 - length(tn)) / max(length(tn), 0.2) * bw.y; tn.xy *= uLimeTop.z;
      tn.xy += tl * 0.9 * jfade;
      { float dm = clamp(dmgW + (lh1(cell + 9.9) - 0.5) * 0.55, 0.0, 1.0) * uLimeWea.x;
        vec4 we = limeWeather(pY, gYx, gYy, vec2(0.71, 0.29) + vec2(lh1(cell + 9.9 + 0.5), lh1(cell + 9.9 + 2.5)) * vec2(2.3, 3.7), wBlend, dm, 0.0, courseT, tn.xy); wea += we * bw.y; }
      tn = vec3(tn.xy + nW.xz * vec2(sgn.y, 1.0), abs(tn.z) * nW.y);
      aS += a * bw.y; rS += r * bw.y; nS += vec3(tn.x * sgn.y, tn.z, tn.y) * bw.y; joint += j.x * bw.y * jfade; tone += (lh1(cell + 4.1) - 0.5) * bw.y * step(0.001, uLimeTop.x + uLimeTop.y);
    }
    if (bw.z > 0.01) {
      vec2 cell = vec2(0.0), tl = vec2(0.0); vec3 j = vec3(0.0);
      if (uLimeSeam.x != 0.0 || uLimeSeam.y > 0.0) j = limeAshlar(vec2(pZ.x, pZ.y - uLimeSeam.z), uLimeSeam.yx, jw, rowK, cell, tl);
      vec2 o = vec2(lh1(cell + 9.3), lh1(cell + 3.7)) * vec2(6.3, 2.9);
      vec2 uv = pZ * TI + o;
      vec3 a = textureGrad(tLimeA, uv, gZx * TI, gZy * TI).rgb; vec3 r = textureGrad(tLimeR, uv, gZx * TI, gZy * TI).rgb;
      vec3 tn = textureGrad(tLimeN, uv, gZx * TI, gZy * TI).xyz * 2.0 - 1.0; nVar += max(0.0, 0.985 - length(tn)) / max(length(tn), 0.2) * bw.z; tn.xy *= uLimeTop.z;
      tn.xy += tl * 0.9 * jfade;
      { float dm = clamp(dmgW + (lh1(cell + 7.4) - 0.5) * 0.55, 0.0, 1.0) * uLimeWea.x;
        vec4 we = limeWeather(pZ, gZx, gZy, vec2(0.53, 0.87) + vec2(lh1(cell + 7.4 + 0.5), lh1(cell + 7.4 + 2.5)) * vec2(2.3, 3.7), wBlend, dm, 1.0, courseT, tn.xy); wea += we * bw.z; }
      tn = vec3(tn.xy + nW.xy * vec2(-sgn.z, 1.0), abs(tn.z) * nW.z);
      aS += a * bw.z; rS += r * bw.z; nS += vec3(-tn.x * sgn.z, tn.y, tn.z) * bw.z; joint += j.x * bw.z * jfade; tone += (lh1(cell + 6.1) - 0.5) * bw.z * step(0.001, abs(uLimeSeam.x) + uLimeSeam.y);
    }
`}    limeNW = normalize(nS);
    float mw = uLimeTop.w;
    vec3 tint = uLimeTint * (1.0 + macro * 0.5 * mw + tone * 0.18) * mix(vec3(1.0), vec3(1.03, 1.0, 0.95), clamp(m2 - 0.35, 0.0, 1.0) * mw);   // warmer / cooler patches
    limeAlb = aS * tint * (1.0 - joint * 0.58);
    // large-scale tone: lighter / darker, warmer / cooler, rougher / smoother regions
    limeAlb *= (1.0 + (bigN - 0.4) * 0.7 * mw) * mix(vec3(0.97, 0.99, 1.03), vec3(1.04, 1.0, 0.94), clamp(B2 * 1.4 - 0.2, 0.0, 1.0));
    limeAO = rS.r * (1.0 - joint * 0.5);
    limeR = clamp(rS.g + uLimeRough + macro * 0.12 * mw + joint * 0.08, 0.35, 1.0);
    limeNVar = nVar * uLimeTop.z * uLimeTop.z;
    // ---- weathering: grime, old soot, run-off, cracks and spalled chips
    {
      float wy = mix(wea.y, 0.15 + 0.9 * bigN * bigN, dFar * 0.7);   // far: small blotches give way to the big field
      float gr = smoothstep(0.15, 0.85, wy) * (0.45 + 1.1 * smoothstep(0.2, 0.7, B2 * 0.5 + B3 * 0.5)) * uLimeWea.z * clamp(0.55 + macro * 1.2 + (1.0 - bw.y) * 0.25, 0.0, 1.0);
      float soot = bw.y * smoothstep(0.55, 0.85, patchW) * smoothstep(0.2, 0.7, wy) * uLimeWea.z;   // old burn scars on the paving
      float damp = bw.y * smoothstep(0.25, 0.45, patchW) * (1.0 - smoothstep(0.5, 0.62, patchW)) * smoothstep(0.4, 0.85, wy) * uLimeWea.z * 0.8;     // damp, darker hollows
      limeAlb *= mix(vec3(1.0), vec3(0.66, 0.62, 0.55), gr * 0.75);
      limeAlb *= mix(vec3(1.0), vec3(0.2, 0.17, 0.15), soot * 0.8);
      limeAlb *= mix(vec3(1.0), vec3(0.72, 0.72, 0.7), damp);
      limeAlb *= mix(vec3(1.0), vec3(0.42, 0.41, 0.39), clamp(wea.z * 1.15, 0.0, 1.0));                                  // run-off streaks
      // rising damp / splash grime at the foot of walls and columns: a ragged band above the floor level they stand on
      // (the map's walking levels: sanctum 0, sunken court -1.4, terrace -6.4, natural ground -12.4 - world.js MAP)
      float lv = P.y > -0.05 ? 0.0 : (P.y > -1.45 ? -1.4 : (P.y > -6.45 ? -6.4 : -12.4));
      float bandH = 0.45 + 0.9 * wy * (0.5 + bigN) + 0.25 * macro;
      float foot = (1.0 - bw.y) * (1.0 - smoothstep(bandH * 0.35, bandH, P.y - lv)) * uLimeWea.z;
      limeAlb *= mix(vec3(1.0), vec3(0.5, 0.48, 0.44), foot * 0.85);
      limeR = clamp(limeR - foot * 0.12, 0.3, 1.0);
      wea.xw *= 1.0 - dFar * 0.55;
      limeAlb *= (1.0 - 0.85 * wea.x) * (1.0 - 0.3 * wea.w);
      limeAlb = mix(limeAlb, limeAlb * vec3(1.06, 1.04, 1.0) + 0.012, wea.w * 0.6 * (1.0 - wea.x));                     // fresh chipped faces read paler
      limeAO *= (1.0 - 0.6 * wea.x) * (1.0 - 0.35 * wea.w);
      limeR = clamp(limeR + wea.x * 0.08 + soot * 0.06 - damp * 0.22 - wea.z * 0.04, 0.3, 1.0);
    }   // Toksvig: normal-map variance lost in the mips (scaled by the applied strength)
  }

`;


// specular anti-aliasing, part 1 (after the per-material layer, so the sanctum's gold gets it too): Toksvig - the normal
// map's variance lost in its mips widens the lobe, so sub-pixel grain never turns into crawling specular sparkle. (Part 2,
// the screen-space normal-variance term, is applied to every lit material in sscs.js applyContactShadows.)
const SPEC_AA = /* glsl */`
  { float a = limeR * limeR; limeR = sqrt(sqrt(clamp(a * a + min(2.0 * limeNVar, 0.18), 0.0, 1.0))); }`;


// ---- (user 14:31-14:50) the isometric camera's clearance - a boolean cut-away (after the user's Unreal ViewFade):
// stone standing up high between the camera and the scene (roofs, wall tops, the upper drums of columns) is cut off
// above one smooth, slowly undulating height field (~3.4 m above the player's feet, on the camera's side of the view),
// and the cut is CAPPED with real geometry: a fine grid deformed to the same height field, kept only inside the solid
// shapes the world is built from (occlusion.js - exact boxes and fluted shafts, no bake). So a cut column is a solid
// stump with a real cross-section face, never thin walls or a hollow. The stone keeps its look below the cut with a
// darkening downward from the cut; the cap is an abyssal near-black void with dark vapour streaming up off it. Eases in / out with the
// isometric camera (OCC.uOccK). The same height-field test runs in the depth / normal prepasses (character.js
// cutoutVariant). Shadows are untouched (the moon still sees whole pillars). Pieces with no registered shape (arena
// arches) show their back faces as a flat cut face instead.
export const OCC_MAXS = 40;   // shapes judged to stand in front of the player this frame (occlusion.js picks them)
export const OCC = { uOccCam: { value: new THREE.Vector3() }, uOccTgt: { value: new THREE.Vector3() }, uOccK: { value: 0 }, uOccT: { value: 0 },
  uOS: { value: Array.from({ length: OCC_MAXS }, () => new THREE.Vector4()) }, uOR: { value: Array.from({ length: OCC_MAXS }, () => new THREE.Vector4()) },
  uOE: { value: Array.from({ length: OCC_MAXS }, () => new THREE.Vector4()) }, uOccN: { value: 0 } };
export const OCC_H = 2.0;   // (user 15:11: lower, closer to the ground)
export const OCC_R0 = 16.0, OCC_R1 = 26.0;   // lateral reach (m): full until R0, gone by R1 - the whole view
export const OCC_GLSL = /* glsl */`
  uniform vec3 uOccCam, uOccTgt; uniform float uOccK, uOccT;
  uniform vec4 uOS[${OCC_MAXS}], uOR[${OCC_MAXS}], uOE[${OCC_MAXS}]; uniform int uOccN;
  float occH2(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float occN2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(occH2(i), occH2(i + vec2(1, 0)), f.x), mix(occH2(i + vec2(0, 1)), occH2(i + vec2(1, 1)), f.x), f.y); }
  // the cut's base height at (x, z): one smooth field (two broad octaves, so the cap grid follows it exactly)
  float occBase(vec2 xz){
    vec2 d = uOccTgt.xz - uOccCam.xz; float L2 = max(dot(d, d), 1e-3);
    float t = dot(xz - uOccCam.xz, d) / L2, r = length((xz - uOccCam.xz) - d * t);
    float n = occN2(xz * 0.3 + vec2(uOccT * 0.06, -uOccT * 0.04)) * 0.65 + occN2(xz * 0.85 + vec2(7.1, uOccT * 0.05)) * 0.35;
    return uOccTgt.y + ${OCC_H.toFixed(2)} + (n - 0.5) * 1.0 + smoothstep(${OCC_R0.toFixed(1)}, ${OCC_R1.toFixed(1)}, r) * 40.0 + (1.0 - uOccK) * 60.0;
  }
  // (user 15:58-16:15, from the camera's point of view) every pillar, wall and roof is a registered shape; occlusion.js
  // eases each one's cut in (sinking from its top down over ~0.4 s) while it stands wholly between the camera and the
  // player, and back out after. uOE.w: that shape's cut offset above the base height. Returns 1e4 when the point is in
  // no listed shape (then: cut only once well in front of the player, 2-3 m nearer the camera).
  float occOff(vec3 p, float pad, bool useY){
    float o = 1e4;
    for (int i = 0; i < ${OCC_MAXS}; i++) { if (i >= uOccN) break; vec4 a = uOS[i], b = uOR[i];
      if (useY && (p.y < b.z - 0.1 || p.y > b.w + 0.1)) continue;
      vec2 q = p.xz - a.xy; bool inside;
      if (a.z < 0.0) { float r = max(-a.z, a.w) + pad; inside = dot(q, q) < r * r; }
      else { vec2 l = vec2(q.x * b.x - q.y * b.y, q.x * b.y + q.y * b.x); inside = abs(l.x) <= a.z + pad && abs(l.y) <= a.w + pad; }
      if (inside) o = min(o, uOE[i].w);
    }
    return o; }
  float occHeightAt(vec3 p){
    float h = occBase(p.xz), o = occOff(p, 0.08, true); if (o < 1e3) return h + o;
    vec2 d = uOccTgt.xz - uOccCam.xz; float L = max(length(d), 1e-3), along = dot(p.xz - uOccCam.xz, d) / L;
    return h + smoothstep(L - 3.0, L - 2.0, along) * 40.0; }
  // signed height above the cut (> 0: removed). occIn: within the cut's reach (back faces elsewhere stay culled)
  float occCut(vec3 P, out float occIn, float front){
    occIn = 0.0; if (uOccK < 0.001) return -1e3;
    float s = P.y - occHeightAt(P);
    // (16:14) the insides (back faces) draw wherever the stone is below the cut - gated on the base height only, so a
    // piece whose cut is raised (easing in, or not in front) never loses its inside and turns see-through
    occIn = P.y > occBase(P.xz) - 4.0 ? 1.0 : 0.0;
    return s;
  }`;

// (15:24) the same isometric cut on a non-stone material (the arena's gold capitals): discard above the cut only - no
// cap, no darkening (pieces that sit wholly above the cut, so nothing is left floating). Prepasses / motion blur follow via
// userData.occ (character.js cutoutVariant, motionblur.js matOcc).
export function addOccCut(mat) {
  const prev = mat.onBeforeCompile;
  mat.userData.occ = true;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, OCC);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOccCW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvOccCW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOccCW;\n' + OCC_GLSL)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n { float occIn; if (occCut(vOccCW, occIn, 1.0) > 0.0) discard; }');
  };
  const pk = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => pk() + '|occcut';
  return mat;
}

// opts: tint [r,g,b] (multiplies the pale limestone), seam {course, len, y0, jw}, top [lx, lz] (horizontal joints),
// normal (strength), macro (breakup strength), rough (offset), extra: { header, pre (before map_fragment, may change
// limeAlb / limeR / limeMetal), key } for materials that layer more on top (the sanctum floor's gold sigil)
export function limestone(mat, opts = {}) {
  const T = textures();
  const s = opts.seam || {};
  const U = {
    tLimeA: { value: T.a }, tLimeN: { value: T.n }, tLimeR: { value: T.r },
    uLimeTint: { value: new THREE.Vector3(...(opts.tint || [1, 1, 1])) },
    uLimeSeam: { value: new THREE.Vector4(s.course || 0, s.len || 0, s.y0 || 0, s.jw ?? 0.012) },
    uLimeTop: { value: new THREE.Vector4(...(opts.top || [0, 0]), (opts.normal ?? 0.55) * 0.55, opts.macro ?? 1.0) },   // normal relief softened: at full strength the grazing key light read as sponge
    uLimeRough: { value: opts.rough ?? 0 },
    tWeaM: { value: T.wm }, tWeaN: { value: T.wn },
    uLimeWea: { value: new THREE.Vector4(...(opts.weather || [1, 1, 1, 1])) },
  };
  const ex = opts.extra || {};
  const occ = !!opts.occ;
  if (occ) { mat.side = THREE.DoubleSide; mat.shadowSide = THREE.BackSide; mat.userData.occ = true; }   // (back faces: the cut faces; shadows as before)
  mat.userData.lime = U;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, ex.uniforms || {}); if (occ) Object.assign(sh.uniforms, OCC);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLimeW; varying vec3 vLimeN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvLimeW = (modelMatrix * vec4(transformed, 1.0)).xyz; vLimeN = normalize(mat3(modelMatrix) * objectNormal);');
    // everything is inserted BEFORE the standard chunks' include tokens, so the blood / scorch / holy-ground layers
    // (which insert right after those tokens) still stack on top of the stone
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLimeW; varying vec3 vLimeN;\n' + LIME_GLSL + (ex.header || ''))
      .replace('#include <map_fragment>', FRAG_EVAL + '\nfloat limeMetal = metalness;\n' + (ex.pre || '') + SPEC_AA + '\ndiffuseColor.rgb *= limeAlb;\n#include <map_fragment>')
      .replace('#include <roughnessmap_fragment>', '#define roughness limeR\n#include <roughnessmap_fragment>')
      .replace('#include <metalnessmap_fragment>', '#undef roughness\n#define metalness limeMetal\n#include <metalnessmap_fragment>')
      .replace('#include <normal_fragment_begin>', '#undef metalness\n#include <normal_fragment_begin>')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(limeNW, 0.0)).xyz);\n#include <normal_fragment_maps>')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= limeAO; reflectedLight.indirectSpecular *= mix(1.0, limeAO, 0.8);\n#include <aomap_fragment>');
    if (occ) {
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + OCC_GLSL)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          float occIn; float occE = occCut(vLimeW, occIn, gl_FrontFacing ? 1.0 : 0.0);
          if (occE > 0.0 || (!gl_FrontFacing && occIn < 0.5)) discard;`)
        .replace('float limeMetal = metalness;', `float limeMetal = metalness;
          if (!gl_FrontFacing) {   // no registered shape here: the inside is the same abyssal void as the cap (never a lit interior)
            float occHh = vLimeW.y - occE; vec3 occD = vLimeW - uOccCam;
            vec3 occQ = uOccCam + occD * clamp((occHh - uOccCam.y) / min(occD.y, -1e-3), 0.0, 1.0);
            limeNW = vec3(0.0, 1.0, 0.0); limeAlb = vec3(0.012, 0.011, 0.014) * (0.6 + 0.8 * occN2(occQ.xz * 1.7)); limeAO = 0.2; limeR = 1.0; }
          // (user 15:00, the Unreal look) the stone darkens downward from the cut: near-black at the edge, back to its
          // own colour ~1.4 m below (an abyssal stain soaking down from the void)
          else if (occIn > 0.5) { float occNear = smoothstep(-1.4, 0.0, occE); occNear *= occNear; limeAlb *= 1.0 - 0.94 * occNear; limeAO *= 1.0 - 0.6 * occNear; limeR = mix(limeR, 1.0, occNear); }`)
        // (user 15:59) the inside of a cut is pure black and unlit (no lighting, no tint)
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n if (!gl_FrontFacing) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);')
;
    }
  };
  const key = 'lime' + (occ ? 'occ' : '') + (ex.key || '');
  mat.customProgramCacheKey = () => key + '|' + mat.onBeforeCompile.toString().length + mat.onBeforeCompile.toString().slice(0, 200);
  return mat;
}

// preset materials (all share one program)
export function limeMat(kind, extra = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const P = {
    // walls / podium / large masonry: 0.8 m courses, ~1.7 m blocks
    wall: { tint: [0.62, 0.6, 0.58], seam: { course: 0.8, len: 1.7, y0: -6.4, jw: 0.012 }, top: [1.7, 0.8] },
    // paving: big flagstones
    floor: { tint: [0.6, 0.585, 0.565], top: [1.8, 1.25], seam: { jw: 0.01 } },
    // steps: one stone per step in depth, joints across the width (rows follow the 16/17 cm risers)
    step: { tint: [0.64, 0.62, 0.6], seam: { course: -0.16, len: 1.9, y0: -6.4, jw: 0.01 }, top: [1.9, 0] },
    // columns / round work: drums
    column: { tint: [0.64, 0.62, 0.6], seam: { course: 1.45, len: 0, y0: -6.4, jw: 0.01 } },
    // rough natural ground beyond the terrace: no joints, heavier breakup, darker
    ground: { tint: [0.36, 0.35, 0.335], normal: 0.8, macro: 1.6, rough: 0.05, weather: [0.8, 0.5, 1, 0] },
    // weathered darker stone (trims, plinths, sanctum dark work)
    dark: { tint: [0.4, 0.385, 0.37], seam: { course: 0, len: 0, jw: 0.01 }, rough: 0.03 },
  }[kind];
  return limestone(m, { occ: kind === 'wall' || kind === 'column' || kind === 'dark', ...P, ...extra });   // (user 15:17) only walls, roofs and pillars are cut - never floors, ground or the stairs   
}
