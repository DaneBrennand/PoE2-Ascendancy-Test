// The Arbiter's holy-corrupted effects. White, gold and red.
//  - HolyGround: telegraph sigils, blast scars, righteous-fire ground - computed in the arena floor's own shader (no decals)
//  - HolyLightning: fractal branching channels (white-blue core, gold glow), re-strike flicker, light + sparks + scar
//  - SpearTrail: smooth time-faded ribbon behind the spear (no hard ends)
//  - DivineBeam: Divine Ire - a searing channelled beam with a scrolling energy core, corrupted red fringe
import * as THREE from 'three';
import { CHAR_TEX } from './scorchfield.js';

const NS = 16;
export const HOLYG = {
  uHgTime: { value: 0 }, uHgN: { value: NS },
  uHgA: { value: Array.from({ length: NS }, () => new THREE.Vector4(0, 0, 0, 0)) },   // x, z, radius, type
  uHgB: { value: Array.from({ length: NS }, () => new THREE.Vector4(0, 0, 0, 0)) },   // t0, charge/duration, intensity, seed
  tHgChar: { get value() { return CHAR_TEX.mask; } }, tHgCharN: { get value() { return CHAR_TEX.normal; } },   // charred fractured ground set (shared with scorchfield.js)
};
const HG_GLSL = /* glsl */`
  uniform sampler2D tHgChar, tHgCharN;
  uniform int uHgN; uniform float uHgTime; uniform vec4 uHgA[${NS}]; uniform vec4 uHgB[${NS}];
  float hgH(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float hgN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hgH(i), hgH(i + vec2(1,0)), f.x), mix(hgH(i + vec2(0,1)), hgH(i + vec2(1,1)), f.x), f.y); }
  float hgLine(float d, float wdt, float px){ return 1.0 - smoothstep(wdt, wdt + px * 1.5, abs(d)); }   // crisp anti-aliased line
  float hgGlow(float d, float r){ return exp(-abs(d) / r); }
  float hgF(vec2 p){ return hgN(p) * 0.5 + hgN(p * 2.1 + 3.0) * 0.3 + hgN(p * 4.3 + 7.0) * 0.2; }
  // molten heat colour: dark -> blood red -> red-orange -> gold -> white-gold
  vec3 hgHot(float T){
    vec3 c = mix(vec3(0.0), vec3(0.45, 0.03, 0.008), smoothstep(0.03, 0.2, T));
    c = mix(c, vec3(1.8, 0.32, 0.04), smoothstep(0.18, 0.45, T));
    c = mix(c, vec3(3.2, 1.55, 0.3), smoothstep(0.45, 0.8, T));
    return mix(c, vec3(4.2, 3.4, 2.2), smoothstep(0.8, 1.15, T)); }
  // out: emission; returns (char, glaze, cooled-plate grey, plate gap)
  vec4 holyGround(vec3 w, float plateGap, out vec3 E){
    E = vec3(0.0); vec4 r = vec4(0.0);
    vec4 cm = texture2D(tHgChar, w.xz * 0.42);   // outside the slot loop
    float px = max(length(fwidth(w.xz)), 1e-4);   // world size of a pixel (derivatives must stay outside the runtime-length loop)
    for (int i = 0; i < uHgN; i++) {   // uniform bound (not unrolled)
      vec4 A = uHgA[i], B = uHgB[i]; if (A.w < 0.5) continue;
      vec2 q = w.xz - A.xy; float d = length(q); float R = A.z; if (d > R * 1.6) continue;
      float age = uHgTime - B.x; float ang = atan(q.y, q.x);
      if (A.w < 1.5) {          // TELEGRAPH: a holy sigil that inscribes itself (crisp gold-white lines + soft glow) as it charges
        float k = clamp(age / max(B.y, 0.01), 0.0, 1.0); if (age < 0.0 || age > B.y + 0.15) continue;
        float rot = uHgTime * 0.35 + B.w;
        float a2 = ang + rot * 0.3;
        float lw = 0.012 + 0.004 * k;
        float lines = hgLine(d - R, lw * 1.6, px) + hgLine(d - R * 0.93, lw * 0.8, px);
        float draw = step(fract((ang + 3.14159) / 6.28318 - B.w * 0.1), k);                     // the inner ring draws itself around
        lines += hgLine(d - R * 0.62, lw, px) * draw;
        // rune band: short glyph strokes between the rings, chosen per cell
        float cells = 40.0, cu = (a2 + 3.14159) / 6.28318 * cells; float ci = floor(cu), cf = fract(cu);
        float gsel = hgH(vec2(ci, B.w * 7.0));
        float inBand = step(R * 0.7, d) * step(d, R * 0.86);
        float stroke = gsel > 0.35 ? hgLine(cf - 0.5, 0.06, px * cells / max(d * 6.28318, 0.1)) * step(abs((d - R * 0.78) / (R * 0.08)), 1.0) : 0.0;
        float bar = gsel > 0.7 ? hgLine(d - R * (0.74 + 0.08 * gsel), lw * 0.7, px) * step(abs(cf - 0.5), 0.32) : 0.0;
        lines += (stroke + bar) * inBand * smoothstep(0.15, 0.5, k);
        // hexagram: two rotating triangles inscribed in the inner ring
        float hex = 0.0;
        for (int t = 0; t < 6; t++) { float th = float(t) * 1.0472 + rot * (t < 3 ? 0.25 : -0.25); vec2 nn = vec2(cos(th), sin(th)); hex += hgLine(dot(q, nn) - R * 0.31, lw * 0.7, px); }
        lines += hex * step(d, R * 0.62) * smoothstep(0.3, 0.7, k);
        lines += hgLine(d - R * 0.12, lw, px) * smoothstep(0.5, 0.9, k);
        float glow = (hgGlow(d - R, 0.09) + hgGlow(d - R * 0.62, 0.06) * draw) * 0.35 + exp(-d * d / (R * R * 0.6)) * 0.06 * k;
        float flick = 0.88 + 0.12 * sin(uHgTime * 31.0 + B.w);
        E += (vec3(1.25, 0.98, 0.58) * clamp(lines, 0.0, 1.0) + vec3(0.7, 0.42, 0.14) * glow) * flick * B.z * (0.35 + 0.65 * k);
      } else if (A.w < 2.5) {   // IMPACT BURN: a textured blast scar - fractured, charred ground (char_mask / char_normal):
                                //  char darkest at the strike with an edge that breaks along the plates, fracture lines that
                                //  glow white-gold at the instant of the strike and cool to dark red, then just char
        if (age < 0.0) continue; float fade = 1.0 - smoothstep(B.y * 0.65, B.y, age);
        float rr = d / R;
        float rw = rr + (cm.g - 0.5) * 0.35 + cm.r * 0.12 + (hgF(q * 0.9 + B.w) - 0.5) * 0.25;
        float soot = 1.0 - smoothstep(0.3, 1.0, rw);
        float ray = smoothstep(0.55, 0.9, hgN(vec2(ang * 9.0 + B.w * 7.0, rr * 0.6))) * smoothstep(0.4, 0.7, rr) * (1.0 - smoothstep(0.85, 1.35, rw)) * cm.g;
        float charA = clamp(soot + ray * 0.45, 0.0, 1.0) * fade;
        r.x = max(r.x, charA * 0.95); r.y = max(r.y, (1.0 - smoothstep(0.0, 0.3, rw)) * 0.4 * fade);
        float crack = smoothstep(0.35, 0.9, cm.r) * (1.0 - smoothstep(0.1, 0.6, rw));
        float t = exp(-age / 0.8);
        vec3 hot = mix(mix(vec3(0.45, 0.02, 0.01), vec3(1.5, 0.45, 0.08), smoothstep(0.1, 0.5, t)), vec3(2.0, 1.65, 1.15), smoothstep(0.65, 1.0, t));
        E += hot * crack * 1.4 * t * fade * B.z;
        E += vec3(1.0, 0.85, 0.6) * (1.0 - smoothstep(0.0, 0.3, rw)) * exp(-age / 0.15) * B.z;
      } else if (A.w > 3.5) {   // SCORCHED CRATER (the grand slam) and SLASH MARKS (the blade cutting the floor)
        if (age < 0.0) continue;
        float fade = 1.0 - smoothstep(B.y * 0.7, B.y, age);
        if (A.w < 4.5) {
          // CRATER: a white-gold flash fills the disc, then charred black rock - ember specks, molten cracks and gold
          // fissures, a hot core, a burning rim. It cools into grey plates split by dark gaps, the plates break away
          // (outer ring first) leaving scattered fragments and a scorched rim scored with gold slash lines.
          float seed = fract(B.w * 0.1) * 10.0;
          float rr = d / R;
          float n1 = hgF(q * (2.2 / R) + seed), n2 = hgN(q * 3.1 + seed * 1.7);
          float rw = rr + (n1 - 0.5) * 0.24 + (n2 - 0.5) * 0.09 + (cm.g - 0.5) * 0.08 + (cm.a - 0.5) * 0.05;                       // ragged, plate-broken edge
          float inside = 1.0 - smoothstep(0.92, 1.02, rw);
          float rimB = smoothstep(0.78, 0.94, rw) * (1.0 - smoothstep(0.98, 1.1, rw));       // the scorched rim band
          float brk = smoothstep(1.9, 3.3, age + (n2 - 0.5) * 0.7 - rr * 0.5);               // break-up progress (centre last)
          float keepP = step(brk * 0.92, fract(cm.a * 7.13 + seed * 0.37));                // whole plates survive as fragments
          float charA = inside * mix(1.0, max(keepP * 0.92, rimB * 0.8), brk) * fade;
          r.x = max(r.x, charA);
          float cool = smoothstep(0.55, 1.7, age);
          r.z = max(r.z, cool * charA * (0.75 + 0.25 * n2));
          r.w = max(r.w, plateGap * charA);
          // heat
          float T = exp(-age / 0.75);
          vec2 ec = w.xz * 7.0; vec2 ci = floor(ec); float eh = hgH(ci + seed);
          float ed = length(fract(ec) - 0.5 - (vec2(hgH(ci + 3.1), hgH(ci + 7.7)) - 0.5) * 0.6);
          float elife = 0.6 + 1.6 * hgH(ci + 5.3);
          float ember = step(0.6, eh) * (1.0 - smoothstep(0.03, 0.13, ed)) * exp(-age / elife) * (0.6 + 0.4 * sin(uHgTime * (4.0 + eh * 9.0) + eh * 40.0));
          float crack = max(smoothstep(0.3, 0.8, cm.r), plateGap * 0.8 * smoothstep(0.55, 0.8, n2 * 0.6 + n1 * 0.4));   // the plate seams glow only in patches (no uniform molten net)
          float molten = crack * (0.35 + 0.65 * n2) * exp(-age / (0.5 + 0.9 * cm.r));
          // gold fissures: jagged radial lightning across the char (angular ridged noise, broken into runs)
          // gold fissures: the char texture's own branching fracture network (forks feeding forks, thinning to hairlines),
          // lit in broken regions by two layered noises and bridged by the plate gaps - never a drawn squiggle
          float fzone = smoothstep(0.42, 0.68, hgF(q * (1.6 / R) + seed * 3.0) * 0.7 + n2 * 0.3);
          float fis = smoothstep(0.38, 0.9, cm.r) * fzone * smoothstep(0.05, 0.25, rr) * (1.0 - smoothstep(0.8, 0.98, rw));
          float fisT = exp(-age / 0.9) * (0.75 + 0.25 * sin(uHgTime * 37.0 + d * 3.0));
          // burning rim: streaky gold fire band, then lingering gold slash segments scored into the rim
          float rimN = hgN(vec2(ang * 18.0 + seed, d * 1.5 - uHgTime * 2.0));
          float rimF = exp(-pow((rw - 0.95) / 0.04, 2.0)) * (0.15 + 1.1 * rimN) * smoothstep(0.55, 0.8, hgN(vec2(ang * 5.0 + seed * 2.0, 4.0)) * 0.75 + hgN(vec2(ang * 17.0 + seed, 9.0)) * 0.25 + rimN * 0.15);   // irregular burning patches with dark gaps
          float sl = (1.0 - smoothstep(0.004, 0.016, abs(rw - 0.9 - (hgN(vec2(ang * 5.0, seed)) - 0.5) * 0.08))) * smoothstep(0.68, 0.85, hgN(vec2(ang * 7.0 + seed * 3.0, 1.0)));   // sparse short gold slash lines, never a ring
          // the flash: a blinding core and spiky rays shooting out along the floor (two angular octaves, sharpened), racing
          // outward and gone in ~0.25 s
          float rayN = hgN(vec2(ang * 30.0 + seed * 5.0, 0.5)) * 0.65 + hgN(vec2(ang * 83.0 + seed, 2.5)) * 0.35;
          float reach = min(0.35 + 1.0 * rayN + age * 3.0, 1.45);
          float rays = pow(rayN, 3.0) * (1.0 - smoothstep(reach - 0.35, reach, rr)) * smoothstep(0.0, 0.1, rr);
          float flash = (rays * 1.3 * (1.0 - smoothstep(1.1, 1.5, rr)) + exp(-rr * rr / 0.03) * 0.6 + exp(-rr * rr / 0.25) * 0.12) * exp(-age / 0.09) * (1.0 - smoothstep(0.3, 0.45, age));
          vec3 e = hgHot(T * 1.1) * molten * inside * 1.2
                 + hgHot(0.55 + 0.4 * exp(-age / 0.6)) * ember * inside * smoothstep(0.0, 0.08, age) * 0.9
                 + hgHot(0.3 + 0.75 * fisT) * fis * (0.04 + fisT) * 1.0
                 + hgHot(0.55 + 0.4 * exp(-age / 0.4)) * rimF * exp(-age / 0.45) * 0.9
                 + vec3(2.4, 1.6, 0.6) * sl * smoothstep(0.6, 1.5, age) * exp(-age / 2.0) * fade
                 + vec3(3.2, 2.7, 1.9) * flash;
          E += e * B.z;
        } else {
          // SLASH MARK: a thin seared line where the blade cut the floor - white-gold, cooling to amber and red, the
          // char feathered either side; slightly bowed, its width swells and pinches and it breaks into runs
          vec2 dr = vec2(cos(B.w), sin(B.w)); float al = dot(q, dr), lat = dot(q, vec2(-dr.y, dr.x));
          float u = al / R; if (abs(u) > 1.05) continue;
          float sd = A.x * 0.7 + A.y * 1.3;
          float lc = lat - (u * u - 0.33) * R * 0.08 - (hgN(vec2(al * 1.7, sd)) - 0.5) * 0.06;
          float taper = clamp(1.0 - u * u, 0.0, 1.0);
          float wd = (0.008 + 0.03 * taper) * (0.5 + hgN(vec2(al * 3.3, sd + 4.0)));
          float run = smoothstep(0.22, 0.42, hgN(vec2(al * 1.9, sd + 9.0)));
          float line = (1.0 - smoothstep(wd * 0.35, wd, abs(lc))) * run * taper;
          float soot = (1.0 - smoothstep(wd * 1.5, wd * 5.0 + 0.04, abs(lc) + (cm.g - 0.5) * 0.04)) * taper;
          float T = exp(-age / 1.4);
          r.x = max(r.x, soot * 0.8 * fade);
          E += (hgHot(0.25 + 0.9 * T) * line * (0.4 + 0.6 * T) + vec3(2.0, 1.4, 0.6) * exp(-pow(lc / 0.08, 2.0)) * taper * exp(-age / 0.25)) * fade * B.z;
        }
      } else {                  // RIGHTEOUS FIRE ground: a soft edgeless pool of holy firelight + a crisp turning rune ring
        float on = smoothstep(0.0, 0.6, age) * (1.0 - smoothstep(B.y - 0.8, B.y, age)); if (on <= 0.0) continue;
        float fl = hgF(vec2(ang * 2.0, d * 1.2 - uHgTime * 1.4) + B.w);
        float pool = exp(-d * d / (R * R * 0.45)) * (0.55 + 0.45 * fl);                       // gaussian: no rim, no disc edge
        float rot = uHgTime * 0.22;
        float ring = (hgLine(d - R * 0.82, 0.006, px) + hgLine(d - R * 0.76, 0.004, px)) * 0.3 * (0.5 + 0.5 * fl);
        float cu = (ang + rot + 3.14159) / 6.28318 * 28.0; float gsel = hgH(vec2(floor(cu), 3.0));
        float runes = gsel > 0.4 ? hgLine(fract(cu) - 0.5, 0.07, px * 28.0 / max(d * 6.28318, 0.1)) * step(abs(d - R * 0.79), R * 0.025) : 0.0;
        r.x = max(r.x, pool * on * 0.12);
        E += (vec3(1.1, 0.62, 0.2) * pool * 0.42 + vec3(1.5, 1.1, 0.55) * (ring + runes * 0.6) * 0.6) * on * B.z;
      }
    }
    return r;
  }`;
export function applyHolyGround(mat) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, HOLYG);
    if (!/varying vec3 vWP/.test(sh.vertexShader)) {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;');
    }
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + HG_GLSL)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec4 hgM = texture2D(tHgChar, vWP.xz * 0.42);
        float hgPa = texture2D(tHgChar, vWP.xz * 0.42 + vec2(0.0035, 0.0)).a, hgPb = texture2D(tHgChar, vWP.xz * 0.42 + vec2(0.0, 0.0035)).a;
        float hgGap = smoothstep(0.015, 0.05, max(abs(hgPa - hgM.a), abs(hgPb - hgM.a)));   // plate boundaries (world-space width)
        vec3 hgE; vec4 hgS = holyGround(vWP, hgGap, hgE);
        vec3 hgC = vec3(0.024, 0.02, 0.017) * (0.55 + 0.9 * hgM.b) * (1.0 - 0.75 * hgM.r) + vec3(0.05, 0.047, 0.044) * smoothstep(0.62, 0.9, hgM.g);
        hgC = mix(hgC, vec3(0.085, 0.08, 0.075) * (0.6 + 0.6 * hgM.b) * (0.75 + 0.5 * fract(hgM.a * 5.3)), hgS.z);   // cooled crater: grey slate plates
        hgC *= 1.0 - 0.85 * hgS.w;                                                                                     // dark gaps between the plates
        diffuseColor.rgb = mix(diffuseColor.rgb, hgC, hgS.x); roughnessFactor = mix(mix(roughnessFactor, 0.92, hgS.x), 0.32, hgS.y);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 upV = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz; float flo = smoothstep(0.6, 0.9, dot(normal, upV));
          if (flo * hgS.x > 0.01) { vec3 nt = texture2D(tHgCharN, vWP.xz * 0.42).xyz * 2.0 - 1.0; vec3 nv = normalize((viewMatrix * vec4(nt.x, nt.z, nt.y, 0.0)).xyz); normal = normalize(mix(normal, nv, flo * hgS.x * 0.85)); } }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += hgE;');
  };
  const pk = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
  mat.customProgramCacheKey = () => pk() + '_hg';
  mat.needsUpdate = true;
}

// ---------------------------------------------------------------- light shafts streaming up from holy ground
const SHAFT_VS = /* glsl */`
  uniform vec3 uP; uniform float uH, uW; varying vec2 vUv; varying float vNear;
  void main(){ vUv = vec2(position.x, position.y);
    vec3 up = vec3(0.0, 1.0, 0.0); vec3 toC = cameraPosition - uP; toC.y = 0.0; vec3 right = normalize(cross(up, normalize(toC + vec3(1e-4, 0.0, 0.0))));
    vec3 p = uP + right * position.x * uW + up * position.y * uH;
    vec4 mv = viewMatrix * vec4(p, 1.0); vNear = smoothstep(0.8, 3.5, -mv.z); gl_Position = projectionMatrix * mv; }`;
const SHAFT_FS = /* glsl */`
  uniform float uI, uT, uSeed; varying vec2 vUv; varying float vNear;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
  void main(){
    float x = vUv.x * 2.0, y = vUv.y;
    float flow = n(vec2(x * 3.0 + uSeed, y * 4.0 - uT * 3.0)) * 0.6 + n(vec2(x * 7.0 - uSeed, y * 9.0 - uT * 5.5)) * 0.4;
    float across = exp(-x * x * 3.2) * (0.7 + 0.5 * flow) + exp(-x * x * 40.0) * 0.6;
    float vert = smoothstep(0.0, 0.08, y) * pow(1.0 - y, 1.6);
    vec3 col = mix(vec3(1.25, 0.82, 0.32), vec3(2.0, 1.75, 1.3), exp(-x * x * 20.0));
    gl_FragColor = vec4(col * across * vert * uI * vNear, 1.0);
  }`;
export class LightShafts {
  constructor(scene, n = 32) {
    const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.5, 0);
    this.pool = [];
    for (let i = 0; i < n; i++) {
      const U = { uP: { value: new THREE.Vector3() }, uH: { value: 4 }, uW: { value: 0.4 }, uI: { value: 0 }, uT: { value: 0 }, uSeed: { value: Math.random() * 50 } };
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      m.frustumCulled = false; m.visible = false; m.renderOrder = 7; m.userData.noVelocity = true; scene.add(m);
      this.pool.push({ m, U, t: 0, life: 0, delay: 0, I: 0, H: 4, W: 0.4 });
    }
    this.i = 0; this.time = 0;
  }
  // a shaft of light rising from p: height H, width W, peak intensity I, lasting `life` s after an optional delay
  add(p, H, W, I, life, delay = 0) {
    const s = this.pool[this.i++ % this.pool.length];
    s.U.uP.value.copy(p); s.H = H; s.W = W; s.I = I; s.life = life; s.delay = delay; s.t = 0; s.m.visible = false;
  }
  update(dt) {
    this.time += dt;
    for (const s of this.pool) {
      if (s.life <= 0) continue;
      s.t += dt; const u = (s.t - s.delay) / s.life;
      if (u < 0) continue; if (u >= 1) { s.life = 0; s.m.visible = false; continue; }
      const env = Math.min(1, u / 0.15) * (1 - Math.max(0, (u - 0.6) / 0.4));
      s.m.visible = true; s.U.uI.value = s.I * env; s.U.uT.value = this.time; s.U.uH.value = s.H * (0.6 + 0.4 * Math.min(1, u / 0.2)); s.U.uW.value = s.W;
    }
  }
}
export class HolyGround {
  constructor() { this.time = 0; this.i = 0; this.fire = -1; }
  slot() {
    for (let k = 0; k < NS; k++) { const k2 = (this.i + k) % NS; if (HOLYG.uHgA.value[k2].w < 0.5 && k2 !== this.fire) { this.i = k2 + 1; return k2; } }
    // all busy: replace the oldest mark that is not the fire disc or a crater (those are the big, long-lived reads)
    let best = -1, bt = 1e9;
    for (let k = 0; k < NS; k++) { const A = HOLYG.uHgA.value[k], B = HOLYG.uHgB.value[k]; if (k === this.fire || (A.w > 3.5 && A.w < 4.5)) continue; if (B.x < bt) { bt = B.x; best = k; } }
    if (best >= 0) return best;
    const k = this.i++ % NS; return k === this.fire ? (this.i++ % NS) : k;
  }
  // the grand slam's scorched crater (see the shader): radius R, gone after `life` s
  crater(p, R, life = 10, I = 1) { if (window.__noCrater) return -1; const k = this.slot(); HOLYG.uHgA.value[k].set(p.x, p.z, R, 4); HOLYG.uHgB.value[k].set(this.time, life, I, Math.random() * 10); return k; }
  // a seared line on the floor where the blade cut it: centre p, half length L, direction angle (atan2(z, x))
  slashMark(p, L, ang, life = 6, I = 1) { const k = this.slot(); HOLYG.uHgA.value[k].set(p.x, p.z, L, 5); HOLYG.uHgB.value[k].set(this.time, life, I, ang); return k; }
  telegraph(p, R, charge, I = 1) {
    const k = this.slot(); HOLYG.uHgA.value[k].set(p.x, p.z, R, 1); HOLYG.uHgB.value[k].set(this.time, charge, I, Math.random() * 10);
    if (this.shafts) {   // light streams up from the sigil as it charges: a ring of shafts, then the centre column
      const n = Math.max(3, Math.round(R * 1.2)), a0 = Math.random() * 6.28;
      for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 6.28; this.shafts.add(new THREE.Vector3(p.x + Math.cos(a) * R * 0.93, p.y + 0.02, p.z + Math.sin(a) * R * 0.93), 2.2 + R * 0.5, 0.12 + R * 0.03, 0.16 * I, charge + 0.25, (i / n) * charge * 0.35); }
      this.shafts.add(new THREE.Vector3(p.x, p.y + 0.02, p.z), 5 + R, 0.25 + R * 0.08, 0.3 * I, 0.45, Math.max(0, charge - 0.15));
    }
    return k;
  }
  scar(p, R, life = 14, I = 1) { const k = this.slot(); HOLYG.uHgA.value[k].set(p.x, p.z, R, 2); HOLYG.uHgB.value[k].set(this.time, life, I, Math.random() * 10); return k; }
  fireDisc(p, R, dur, I = 1) { if (this.fire < 0) this.fire = this.slot(); const k = this.fire; HOLYG.uHgA.value[k].set(p.x, p.z, R, 3); HOLYG.uHgB.value[k].set(this.time, dur, I, 1.7); return k; }
  moveFire(p) { if (this.fire >= 0) { const A = HOLYG.uHgA.value[this.fire]; A.x = p.x; A.y = p.z; } }
  clear() { for (let k = 0; k < NS; k++) HOLYG.uHgA.value[k].w = 0; this.fire = -1; }
  update(dt) {
    this.time += dt; HOLYG.uHgTime.value = this.time;
    if (this.shafts) this.shafts.update(dt);
    if (this.gp) for (let k = 0; k < NS; k++) {   // motes of light lifting off every charging sigil's ring
      const A = HOLYG.uHgA.value[k], B = HOLYG.uHgB.value[k]; if (A.w < 0.5 || A.w > 1.5) continue;
      const age = this.time - B.x; if (age < 0 || age > B.y) continue;
      for (let i = 0, n = Math.floor(dt * (30 + A.z * 18) + Math.random()); i < n; i++) {
        const a = Math.random() * 6.28, r = A.z * (0.6 + Math.random() * 0.4);
        this.gp.emit(new THREE.Vector3(A.x + Math.cos(a) * r, (this.groundY ?? 0) + 0.05, A.y + Math.sin(a) * r), new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.8 + Math.random() * 1.6, (Math.random() - 0.5) * 0.2), 0.8 + Math.random() * 0.8, 17, 0.003 + Math.random() * 0.003);
      }
    }
    for (let k = 0; k < NS; k++) { const A = HOLYG.uHgA.value[k], B = HOLYG.uHgB.value[k]; if (A.w < 0.5) continue; const age = this.time - B.x; if ((A.w < 1.5 && age > B.y + 0.2) || (A.w > 1.5 && age > B.y)) { A.w = 0; if (k === this.fire) this.fire = -1; } }
  }
}

// ---------------------------------------------------------------- holy lightning
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Vector3();
const rnd = (s = 1) => (Math.random() * 2 - 1) * s;
export class HolyLightning {
  constructor(scene, camera, maxSeg = 2400) {
    this.camera = camera; this.max = maxSeg; this.bolts = [];
    this.pos = new Float32Array(maxSeg * 4 * 3); this.uv = new Float32Array(maxSeg * 4 * 2); this.al = new Float32Array(maxSeg * 4); this.wd = new Float32Array(maxSeg * 4); this.gd = new Float32Array(maxSeg * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aA', new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aG', new THREE.BufferAttribute(this.gd, 1).setUsage(THREE.DynamicDrawUsage));
    const idx = new Uint32Array(maxSeg * 6); for (let s = 0; s < maxSeg; s++) { const o = s * 4; idx.set([o, o + 1, o + 2, o + 1, o + 3, o + 2], s * 6); }
    g.setIndex(new THREE.BufferAttribute(idx, 1)); this.geo = g;
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float aA, aG; varying vec2 vUv; varying float vA, vG; void main(){ vUv = uv; vG = aG; vec4 mv = modelViewMatrix * vec4(position, 1.0); vA = aA * smoothstep(0.8, 3.0, -mv.z); gl_Position = projectionMatrix * mv; }',   // fades out near the lens
      fragmentShader: `varying vec2 vUv; varying float vA, vG;
        void main(){ float d = abs(vUv.y - 0.5) * 2.0;
          float core = exp(-d * d * 60.0), inner = exp(-d * d * 9.0), glow = exp(-d * d * 2.2) * (1.0 - d);
          vec3 c = mix(vec3(3.0, 3.2, 3.8), vec3(3.6, 2.9, 1.9), vG) * core + vec3(2.4, 1.8, 0.9) * inner * (0.45 + 0.35 * vG) + vec3(1.5, 0.75, 0.18) * glow * (0.28 + 0.2 * vG);   // vG: holy-fire gold crackle
          gl_FragColor = vec4(c * vA, 1.0); }` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.userData.noVelocity = true; this.mesh.renderOrder = 9; scene.add(this.mesh);
  }
  // a strike from a to b: main channel + forks; restrikes = flickers; width metres
  strike(a, b, { life = 0.35, width = 0.12, forks = 5, restrikes = 3, jitter = 0.18, gold = 0, depth = 6 } = {}) {
    const bolt = { a: a.clone(), b: b.clone(), life, t: 0, width, forks, jitter, restrikes, next: 0, chans: [], gold, depth };
    this.reshape(bolt); this.bolts.push(bolt); return bolt;
  }
  frac(a, b, depth, jit, out) {   // midpoint displacement
    if (depth === 0) { out.push(b.clone()); return; }
    const m = a.clone().lerp(b, 0.5); const L = a.distanceTo(b);
    m.add(_v.set(rnd(), rnd() * 0.6, rnd()).multiplyScalar(L * jit));
    this.frac(a, m, depth - 1, jit, out); this.frac(m, b, depth - 1, jit, out);
  }
  reshape(bolt) {
    bolt.chans = [];
    const main = [bolt.a.clone()]; this.frac(bolt.a, bolt.b, bolt.depth || 6, bolt.jitter, main);
    bolt.chans.push({ pts: main, w: 1 });
    for (let f = 0; f < bolt.forks; f++) {
      const i = main.length >= 16 ? 4 + Math.floor(Math.random() * (main.length - 12)) : 1 + Math.floor(Math.random() * (main.length - 3)); const p = main[i];
      const dir = main[Math.min(main.length - 1, i + 4)].clone().sub(p).normalize();
      const L = bolt.a.distanceTo(bolt.b) * (0.12 + Math.random() * 0.28);
      const e = p.clone().add(dir.add(_v.set(rnd(), rnd() * 0.5, rnd()).multiplyScalar(0.9)).normalize().multiplyScalar(L));
      const pts = [p.clone()]; this.frac(p, e, 4, bolt.jitter * 1.2, pts); bolt.chans.push({ pts, w: 0.45 });
    }
  }
  update(dt) {
    let s = 0; const cam = this.camera.position;
    for (const b of this.bolts) {
      b.t += dt; if (b.restrikes > 0 && b.t > b.next) { b.restrikes--; b.next = b.t + 0.05 + Math.random() * 0.06; if (Math.random() < 0.7) this.reshape(b); }
      const k = b.t / b.life; const env = k < 0.08 ? 1.6 : (1 - k) * (0.7 + 0.3 * Math.random());
      for (const ch of b.chans) {
        const P = ch.pts;
        for (let i = 0; i < P.length - 1 && s < this.max; i++) {
          const p0 = P[i], p1 = P[i + 1]; _v.subVectors(p1, p0); _c.subVectors(p0, cam);
          _w.crossVectors(_v, _c).normalize().multiplyScalar(b.width * ch.w * (1 - 0.6 * i / P.length));
          const o = s * 4;
          this.pos.set([p0.x - _w.x, p0.y - _w.y, p0.z - _w.z, p0.x + _w.x, p0.y + _w.y, p0.z + _w.z, p1.x - _w.x, p1.y - _w.y, p1.z - _w.z, p1.x + _w.x, p1.y + _w.y, p1.z + _w.z], o * 3);
          this.uv.set([0, 0, 0, 1, 1, 0, 1, 1], o * 2);
          const al = Math.max(0, env) * ch.w; this.al.set([al, al, al, al], o); this.gd.set([b.gold, b.gold, b.gold, b.gold], o);
          s++;
        }
      }
    }
    this.bolts = this.bolts.filter((b) => b.t < b.life);
    for (let i = s * 4; i < Math.min(this.al.length, (this.lastS || 0) * 4); i++) this.al[i] = 0;
    this.lastS = s; this.geo.setDrawRange(0, s * 6);
    for (const n of ['position', 'uv', 'aA', 'aG']) this.geo.attributes[n].needsUpdate = true;
  }
}

// ---------------------------------------------------------------- spear trail (smooth ribbon, time-faded)
// Holy-fire slash: the ribbon reaches past the spear tip (a heavy cut throws a long crescent of flame), motion-blur
// streaks run along the arc, a white-hot leading edge cools through gold and amber, and the tail breaks into dark
// soot flecks. Premultiplied blending: rgb adds light, alpha darkens (the soot), so both read on any background.
export class SpearTrail {
  constructor(scene, N = 72) {
    this.N = N; this.hist = []; this.on = 0; this.heavy = 0;
    this.SUB = 4; N = this.M = N * this.SUB;   // vertex columns: every recorded sample pair is subdivided (Catmull-Rom) so a fast sweep stays a smooth arc at any frame rate
    this.pos = new Float32Array(N * 2 * 3); this.uv = new Float32Array(N * 2 * 2); this.al = new Float32Array(N * 2); this.hv = new Float32Array(N * 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aA', new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aH', new THREE.BufferAttribute(this.hv, 1).setUsage(THREE.DynamicDrawUsage));
    const idx = []; for (let i = 0; i < N - 1; i++) { const o = i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } g.setIndex(idx); this.geo = g;
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: { value: 0 } },
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: 'attribute float aA, aH; varying vec2 vUv; varying float vA, vH; void main(){ vUv = uv; vA = aA; vH = aH; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uT; varying vec2 vUv; varying float vA, vH;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
        void main(){ float a = vUv.x; float y = vUv.y;   // a: 0 newest -> 1 oldest, y: 0 inner edge -> 1 outer edge
          // a broken, sparky arc - never a surface: many thin anisotropic streaks (noise stretched along the arc, scrolling
          // with the swing), gated into runs, a hot white leading edge cooling to gold and amber, a ragged eroded tail
          float wy = y + (n(vec2(a * 3.0, y * 2.0 + 7.0)) - 0.5) * 0.16 + (n(vec2(a * 9.0 + 4.0, y * 5.0)) - 0.5) * 0.05;   // warped: no regular stripes
          // streaks: one candidate line per cell across the band, each with a random offset, width, brightness and its own
          // run along the arc (present or not) - irregular spacing, never regular stripes
          float streak = 0.0, s1 = 0.0;
          for (int L = 0; L < 2; L++) {
            float K = L == 0 ? 38.0 : 83.0, cy = wy * K + float(L) * 17.0; float id = floor(cy);
            float hx = h(vec2(id, 3.1 + float(L))), hw = h(vec2(id, 7.7)), hb = h(vec2(id, 1.3 + float(L)));
            float off = fract(cy) - 0.5 - (hx - 0.5) * 0.7;
            float line = exp(-off * off / (0.004 + 0.02 * hw * hw));
            float run = smoothstep(0.45, 0.7, n(vec2(a * (2.0 + 3.0 * hw) - uT * 5.0 + id * 3.7, id * 1.9)));
            float on = step(L == 0 ? 0.35 : 0.55, hb);
            float v = line * run * on * (0.35 + 1.3 * hx);
            streak += v * (L == 0 ? 1.0 : 0.7); s1 = max(s1, v);
          }
          float gate = smoothstep(0.5, 0.78, n(vec2(a * 6.0 - uT * 3.0, wy * 12.0 + 3.0))) * smoothstep(0.3, 0.6, n(vec2(a * 2.0 + 9.0, wy * 4.0)));
          float tailN = n(vec2(wy * 40.0, 2.0));
          float alive = 1.0 - smoothstep(0.15 + 0.6 * tailN, 0.25 + 0.65 * tailN, a);                 // each streak dies at its own age
          float edge = smoothstep(0.0, 0.35, y) * smoothstep(0.0, 0.03, a);
          float lead = exp(-a * 12.0);
          vec3 c = mix(vec3(3.2, 2.7, 1.9), vec3(2.6, 1.3, 0.3), smoothstep(0.0, 0.12, a)); c = mix(c, vec3(1.2, 0.32, 0.05), smoothstep(0.3, 0.85, a));   // white-hot only right at the leading edge, then gold -> amber
          float body = smoothstep(0.45, 0.85, n(vec2(a * 3.0 - uT * 2.0, wy * 9.0))) * (1.0 - a) * 0.22;   // a broken glow between the streaks (dense, never a flat sheet)
          float k = vA * edge * alive * ((streak * 1.7 + body) * (gate * 0.7 + 0.3) * (0.5 + 1.0 * y) + lead * streak * 0.8) * (0.7 + 1.0 * vH);   // the leading edge is streaks too, never a flat sheet
          vec3 col = c * k;
          float soot = vH * vA * smoothstep(0.72, 0.86, n(vec2(a * 11.0 + 2.0, wy * 30.0))) * smoothstep(0.2, 0.5, a) * (1.0 - smoothstep(0.7, 0.95, a)) * edge * 0.5;   // dark flecks peel off a heavy cut
          gl_FragColor = vec4(col * (1.0 - soot), soot); }` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.userData.noVelocity = true; this.mesh.renderOrder = 6; scene.add(this.mesh);
  }
  // heavy 0..1: a big cut - the ribbon reaches ~1.2 m past the tip and lingers longer
  push(base, tip, t, on, heavy = 0) {
    this.on += ((on ? 1 : 0) - this.on) * 0.35;
    this.heavy += ((on ? heavy : this.heavy) - this.heavy) * 0.5;
    const ext = 0.12 + 1.3 * this.heavy;   // a big sweep throws the crescent well past the tip: a 2+ m band
    const b0 = base.clone().lerp(tip, -0.15 * this.heavy);
    const p = tip.clone().addScaledVector(tip.clone().sub(base), ext);
    this.hist.unshift({ b: b0, p, t, e: this.on, hv: this.heavy }); if (this.hist.length > this.N) this.hist.pop();
    const H = this.hist, S = this.SUB, M = this.M;
    const cr = (a, b, c, d, u, out) => {   // Catmull-Rom
      const u2 = u * u, u3 = u2 * u;
      return out.set(
        0.5 * (2 * b.x + (-a.x + c.x) * u + (2 * a.x - 5 * b.x + 4 * c.x - d.x) * u2 + (-a.x + 3 * b.x - 3 * c.x + d.x) * u3),
        0.5 * (2 * b.y + (-a.y + c.y) * u + (2 * a.y - 5 * b.y + 4 * c.y - d.y) * u2 + (-a.y + 3 * b.y - 3 * c.y + d.y) * u3),
        0.5 * (2 * b.z + (-a.z + c.z) * u + (2 * a.z - 5 * b.z + 4 * c.z - d.z) * u2 + (-a.z + 3 * b.z - 3 * c.z + d.z) * u3));
    };
    const vb = this._vb || (this._vb = new THREE.Vector3()), vp = this._vp || (this._vp = new THREE.Vector3());
    let n = 0, sweep = 0;
    for (let i = 0; i < H.length && n < M; i++) {
      const h = H[i], h1 = H[Math.min(H.length - 1, i + 1)], h0 = H[Math.max(0, i - 1)], h2 = H[Math.min(H.length - 1, i + 2)];
      let stop = false;
      for (let k = 0; k < (i + 1 < H.length ? S : 1) && n < M; k++) {
        const u = k / S;
        const tt = h.t + (h1.t - h.t) * u, hv = h.hv + (h1.hv - h.hv) * u, e = h.e + (h1.e - h.e) * u;
        const life = 0.13 + 0.25 * hv; /* short: a full spin never closes into a ring */ const age = t - tt; if (age > life) { stop = true; break; }
        cr(h0.b, h.b, h1.b, h2.b, u, vb); cr(h0.p, h.p, h1.p, h2.p, u, vp);
        { const ang = Math.atan2(vp.z - vb.z, vp.x - vb.x); if (n > 0) { let d = ang - this._pa; d -= Math.round(d / 6.2832) * 6.2832; sweep += Math.abs(d); } this._pa = ang; if (sweep > 3.6) { stop = true; break; } }   // never more than ~200 degrees of arc: a spin can't close into a ring
        const a = age / life, f = (1 - a) * e;
        this.pos.set([vb.x, vb.y, vb.z, vp.x, vp.y, vp.z], n * 6); this.uv.set([a, 0, a, 1], n * 4); this.al.set([f, f], n * 2); this.hv.set([hv, hv], n * 2); n++;
      }
      if (stop) break;
    }
    for (let i = n; i < M; i++) { this.al[i * 2] = this.al[i * 2 + 1] = 0; if (n) { this.pos.copyWithin(i * 6, (n - 1) * 6, n * 6); } }
    this.geo.setDrawRange(0, Math.max(0, n - 1) * 6); this.mat.uniforms.uT.value = t;
    for (const k of ['position', 'uv', 'aA', 'aH']) this.geo.attributes[k].needsUpdate = true;
  }
}

// ---------------------------------------------------------------- the burning blade
// A sheath of holy fire along the spear head (camera-facing ribbon, flame shaded in the fragment shader): a white-hot
// core line, a gold body licking toward the point, amber tongues breaking off it. Burns through the grand combo and
// flares on every strike; the planted spear blazes like a pillar.
export class BladeFire {
  constructor(scene) {
    const SEG = 24, pos = [], al = [], sd = [], idx = [];
    for (let i = 0; i <= SEG; i++) for (const s of [-1, 1]) { pos.push(0, 0, 0); al.push(i / SEG); sd.push(s); }
    for (let i = 0; i < SEG; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aAlong', new THREE.Float32BufferAttribute(al, 1)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(sd, 1)); g.setIndex(idx);
    this.U = { uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uW: { value: 0.12 }, uT: { value: 0 }, uI: { value: 0 } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `attribute float aAlong, aSide; uniform vec3 uA, uB; uniform float uW; varying float vAl, vS;
        void main(){ vec3 ax = uB - uA; vec3 p = uA + ax * aAlong; vec3 d = normalize(ax + vec3(1e-5));
          vec3 perp = normalize(cross(d, normalize(cameraPosition - p)) + vec3(1e-5, 0.0, 0.0));
          p += perp * aSide * uW * (0.55 + 0.45 * sin(aAlong * 3.14159)); vAl = aAlong; vS = aSide;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform float uT, uI; varying float vAl, vS;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
        void main(){
          float fl = n(vec2(vAl * 7.0 - uT * 9.0, vS * 1.5 + 3.0)) * 0.6 + n(vec2(vAl * 17.0 - uT * 15.0, vS * 3.0)) * 0.4;   // flame licking toward the point
          float x = abs(vS + (fl - 0.5) * 0.5);
          float core = exp(-x * x / 0.012), body = exp(-x * x / 0.09) * (0.5 + 0.7 * fl), haze = exp(-x * x / 0.4) * 0.25;
          float ends = smoothstep(0.0, 0.18, vAl) * (1.0 - smoothstep(0.7, 1.0, vAl + (fl - 0.5) * 0.3));
          float tongues = smoothstep(0.3, 0.7, n(vec2(vAl * 11.0 - uT * 13.0, vS * 2.0 + 9.0)));   // the sheath breaks into licking tongues
          vec3 c = vec3(2.6, 2.1, 1.4) * core * (0.5 + 0.5 * tongues) + vec3(2.2, 1.1, 0.22) * body * tongues + vec3(0.9, 0.3, 0.05) * haze;
          gl_FragColor = vec4(c * ends * uI * 0.7, 1.0); }` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.userData.noVelocity = true; this.mesh.visible = false; scene.add(this.mesh);
  }
  set(a, b, w, I, t) { this.mesh.visible = I > 0.01; this.U.uA.value.copy(a); this.U.uB.value.copy(b); this.U.uW.value = w; this.U.uI.value = I; this.U.uT.value = t; }
}

// ---------------------------------------------------------------- debris
// Real rock chunks (instanced, lit, shadowed - not sprites): thrown out of craters and take-offs, they tumble, bounce,
// settle, smoulder (hot faces glow and cool), then sink away. Each chunk is an irregular faceted rock.
export class Debris {
  constructor(scene, N = 220) {
    const g = new THREE.IcosahedronGeometry(1, 1); const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); const k = 0.72 + 0.5 * Math.abs(Math.sin(x * 5.1 + y * 3.7) * Math.cos(z * 4.3 - x * 2.1)); P.setXYZ(i, x * k, y * k * 0.55, z * k); }   // flattened, lumpy slab
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ color: 0x1a1714, roughness: 0.9, metalness: 0, flatShading: true });
    m.onBeforeCompile = (sh) => {   // per-instance heat (instanceColor.r) drives a molten glow on the chunk's underside / faces
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #ifdef USE_INSTANCING_COLOR
          { float heat = vColor.r; float fr = 0.5 + 0.5 * sin(dot(vViewPosition, vec3(17.0, 23.0, 13.0)));
            totalEmissiveRadiance += mix(vec3(1.4, 0.18, 0.02), vec3(3.2, 1.6, 0.35), smoothstep(0.5, 1.0, heat)) * heat * heat * (0.4 + 0.6 * fr);
            diffuseColor.rgb *= 0.7 + 0.6 * vColor.g; }
        #endif`);
    };
    m.customProgramCacheKey = () => 'debris1';
    this.mesh = new THREE.InstancedMesh(g, m, N); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); this.mesh.count = N;
    scene.add(this.mesh); this.mesh.visible = false;   // (the load warm-up shows hidden meshes to compile them)
    this.N = N; this.parts = []; this.i = 0; this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
    for (let i = 0; i < N; i++) this.parts.push({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3(), s: 0.1, t: 0, life: 1, heat: 0, tone: 0.5, rest: false });
    this.hideAll();
  }
  hideAll() { this._m.makeScale(0, 0, 0); for (let i = 0; i < this.N; i++) this.mesh.setMatrixAt(i, this._m); this.mesh.instanceMatrix.needsUpdate = true; }
  // throw n chunks from around p: radial speed, up speed, size, ground y, ring radius (0 = from the point), heat
  burst(p, n, { speed = 5, up = 4, size = 0.12, ring = 0, groundY = 0, heat = 0.8, life = 4.5, spread = 1 } = {}) {
    for (let k = 0; k < n; k++) {
      const q = this.parts[this.i++ % this.N]; const a = Math.random() * 6.28, rr = ring * (0.85 + Math.random() * 0.3);
      q.on = true; q.rest = false; q.t = 0; q.life = life * (0.7 + Math.random() * 0.6); q.gy = groundY;
      q.p.set(p.x + Math.cos(a) * rr, groundY + 0.05 + Math.random() * 0.1, p.z + Math.sin(a) * rr);
      const sp = speed * (0.3 + Math.random() * 0.9) * spread;
      q.v.set(Math.cos(a) * sp, up * (0.4 + Math.random() * 0.8), Math.sin(a) * sp);
      q.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); q.w.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      q.s = size * (0.35 + Math.random() * Math.random() * 1.6); q.heat = heat * (0.4 + Math.random() * 0.6); q.tone = Math.random();
    }
  }
  update(dt) {
    if (dt <= 0) return; let any = false;
    for (let i = 0; i < this.N; i++) {
      const q = this.parts[i]; if (!q.on) continue; any = true;
      q.t += dt;
      if (!q.rest) {
        q.v.y -= 14 * dt; q.p.addScaledVector(q.v, dt); q.r.addScaledVector(q.w, dt);
        const floor = q.gy + q.s * 0.35;
        if (q.p.y < floor) { q.p.y = floor; if (Math.abs(q.v.y) < 1.2) { q.rest = true; q.v.set(0, 0, 0); } else { q.v.y *= -0.32; q.v.x *= 0.55; q.v.z *= 0.55; q.w.multiplyScalar(0.5); } }
      }
      q.heat *= Math.exp(-dt / 0.9);
      const sink = Math.max(0, (q.t - q.life) / 0.8);   // settles, then sinks away into the floor (no pop)
      if (sink >= 1) { q.on = false; this._m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, this._m); continue; }
      const s = q.s * (1 - sink * 0.5); const y = q.p.y - sink * q.s;
      this._q.setFromEuler(this._e.set(q.r.x, q.r.y, q.r.z)); this._m.compose(this._s.set(q.p.x, y, q.p.z), this._q, new THREE.Vector3(s, s, s));
      this.mesh.setMatrixAt(i, this._m); this.mesh.setColorAt(i, this._c.setRGB(q.heat, q.tone, 0));
    }
    if (any || this._any) { this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true; }
    this._any = any; this.mesh.visible = any && !window.__noDebris;   // (__noDebris: dev hook)
  }
  clear() { for (const q of this.parts) q.on = false; this.hideAll(); }
}

// ---------------------------------------------------------------- Divine Ire beam
// ---------------------------------------------------------------- Divine Ire: the holy beam
// Built like a film/AAA beam, not a mesh tube: camera-facing ribbons whose cross-section is shaded in the fragment
// shader (white-hot core -> gold body -> soft haze), electric filaments writhing around the core, energy surging
// from source to target; a lens-flare billboard at the source (hot core, halo, long anamorphic streak); a blinding
// impact hotspot with a ground splash; streaming motes / filaments / sparks (GPU particles); real light at both ends.
const BEAM_VS = /* glsl */`
  attribute float aAlong, aSide; uniform vec3 uA, uB; uniform float uW;
  varying float vAlong, vSide, vLen, vNear;
  void main(){
    vec3 ax = uB - uA; float L = length(ax); vec3 d = ax / max(L, 1e-4);
    vec3 p = uA + ax * aAlong;
    vec3 toCam = normalize(cameraPosition - p);
    vec3 perp = normalize(cross(d, toCam) + vec3(1e-5, 0.0, 0.0));
    float taper = smoothstep(0.0, 0.06, aAlong) * 0.6 + 0.4;             // tight at the hands, full almost at once
    p += perp * aSide * uW * taper;
    vAlong = aAlong; vSide = aSide; vLen = L;
    vec4 mv = viewMatrix * vec4(p, 1.0); vNear = smoothstep(0.8, 4.0, -mv.z);   // fades before it reaches the lens
    gl_Position = projectionMatrix * mv;
  }`;
const BEAM_FS = /* glsl */`
  uniform float uT, uI, uW; uniform vec3 uCCore, uCBody, uCHaze, uCFil;
  varying float vAlong, vSide, vLen, vNear;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
  void main(){
    float s = vSide;                                    // -1..1 across the ribbon (ribbon half-width = uW)
    float a = vAlong * vLen;                           // metres from the source
    float surge = n(vec2(a * 0.9 - uT * 30.0, 3.1)) * 0.6 + n(vec2(a * 2.7 - uT * 55.0, 7.7)) * 0.4;   // energy pulses racing along
    float wob = (n(vec2(a * 1.3 - uT * 9.0, 1.0)) - 0.5) * 0.06;
    float x = abs(s + wob);
    float core = exp(-pow(x / 0.075, 2.0));
    float body = exp(-pow(x / 0.24, 2.0));
    float haze = exp(-pow(x / 0.62, 2.0)) * (1.0 - smoothstep(0.75, 1.0, x));
    // electric filaments: thin bright strands writhing around the core, flickering on and off
    float fil = 0.0;
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float c = (n(vec2(a * (1.6 + fk * 0.7) - uT * (12.0 + fk * 5.0), fk * 13.0)) - 0.5) * 0.7;
      float on = smoothstep(0.45, 0.75, n(vec2(a * 0.6 - uT * 20.0, fk * 7.0 + 40.0)));
      fil += exp(-pow((s - c) / 0.018, 2.0)) * on;
    }
    float ends = smoothstep(0.0, 0.35, a) * (1.0 - smoothstep(vLen - 0.6, vLen, a));
    vec3 col = uCCore * core * (0.85 + 0.4 * surge)
             + uCBody * body * (0.5 + 0.6 * surge)
             + uCHaze * haze * 0.12
             + uCFil * fil * 0.8;
    gl_FragColor = vec4(col * uI * ends * vNear, 1.0);
  }`;
const FLARE_VS = /* glsl */`
  uniform vec3 uP; uniform float uS, uAspect; varying vec2 vUv;
  void main(){ vUv = uv * 2.0 - 1.0; vec4 c = projectionMatrix * viewMatrix * vec4(uP, 1.0);
    // screen-space sized: the flare reads the same at any distance; wide quad for the anamorphic streak
    c.xy += vec2(position.x * uS * 9.0 / uAspect, position.y * uS) * c.w; gl_Position = c; }`;
const FLARE_FS = /* glsl */`
  uniform float uI, uKind, uT; uniform vec3 uFCore, uFHalo, uFStreak; varying vec2 vUv;
  void main(){
    vec2 q = vUv * vec2(9.0, 1.0); float r = length(q);
    float core = exp(-r * r / 0.0025) * 3.0 + exp(-r / 0.06) * 1.1;
    float halo = exp(-r / 0.32) * 0.35;
    float ax = abs(q.x), thin = 0.006 + 0.01 * exp(-ax * 1.5);              // thins as it travels out
    float streak = exp(-abs(q.y) / thin) * (exp(-ax / 0.35) * 0.6 + exp(-ax / (uKind > 0.5 ? 2.0 : 3.2)) * 0.55);   // anamorphic: bright near the source, a long thin tail fading to nothing
    float ring = exp(-pow((r - 0.42) / 0.025, 2.0)) * 0.08 * (uKind > 0.5 ? 0.0 : 1.0);         // faint lens ghost ring at the source
    float flick = 0.9 + 0.1 * sin(uT * 47.0) * sin(uT * 23.0);
    vec3 col = uFCore * core + uFHalo * halo + uFStreak * streak + uFHalo * 0.75 * ring;
    float edge = (1.0 - smoothstep(0.7, 1.0, abs(vUv.x))) * (1.0 - smoothstep(0.6, 1.0, abs(vUv.y)));   // long soft fade to the quad edge (never a visible cut)
    gl_FragColor = vec4(col * uI * flick * edge, 1.0);
  }`;
export const BEAM_PALETTES = {
  holy: { core: [2.3, 2.15, 1.85], body: [1.3, 0.85, 0.26], haze: [0.7, 0.32, 0.09], fil: [2.4, 1.9, 1.25], fCore: [3.0, 2.8, 2.4], fHalo: [1.6, 1.05, 0.4], fStreak: [2.0, 1.35, 0.6], light: 0xffe2b0, vol: [1.0, 0.78, 0.42], kinds: { stream: [19, 17], spark: 18, wisp: 17 } },
  ice: { core: [1.9, 2.5, 2.6], body: [0.18, 1.35, 1.5], haze: [0.06, 0.55, 0.62], fil: [1.2, 2.3, 2.5], fCore: [2.4, 2.9, 3.0], fHalo: [0.2, 1.25, 1.4], fStreak: [0.45, 1.9, 2.1], light: 0x5ff4ff, vol: [0.32, 0.95, 1.0], kinds: { stream: [21, 21], spark: 21, wisp: 21 } },
};
export class DivineBeam {
  constructor(scene, gp = null, palette = 'holy') {
    this.gp = gp; this.palette = null; this.hitK = 1; this.flareK = 1;   // hitK: impact flare/sparks (0 = the beam ends in open air)
    const SEG = 96, pos = [], along = [], side = [], idx = [];
    for (let i = 0; i <= SEG; i++) for (const sd of [-1, 1]) { pos.push(0, 0, 0); along.push(i / SEG); side.push(sd); }
    for (let i = 0; i < SEG; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1)); g.setIndex(idx);
    this.U = { uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uW: { value: 0.6 }, uT: { value: 0 }, uI: { value: 0 }, uCCore: { value: new THREE.Vector3() }, uCBody: { value: new THREE.Vector3() }, uCHaze: { value: new THREE.Vector3() }, uCFil: { value: new THREE.Vector3() } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: BEAM_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 8; this.mesh.userData.noVelocity = true; scene.add(this.mesh);
    const mkFlare = (kind) => {
      const U = { uP: { value: new THREE.Vector3() }, uS: { value: 0.12 }, uAspect: { value: 1.7 }, uI: { value: 0 }, uKind: { value: kind }, uT: { value: 0 }, uFCore: { value: new THREE.Vector3() }, uFHalo: { value: new THREE.Vector3() }, uFStreak: { value: new THREE.Vector3() } };
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, vertexShader: FLARE_VS, fragmentShader: FLARE_FS, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
      m.frustumCulled = false; m.visible = false; m.renderOrder = 12; m.userData.noVelocity = true; scene.add(m); return { m, U };
    };
    this.src = mkFlare(0); this.hit = mkFlare(1);
    this.light = new THREE.PointLight(0xffe2b0, 0, 16, 2); scene.add(this.light);
    this.hitLight = new THREE.PointLight(0xffd090, 0, 10, 2); scene.add(this.hitLight);
    this._d = new THREE.Vector3(); this._p = new THREE.Vector3(); this.acc = 0;
    this.setPalette(palette);
  }
  setPalette(name) {
    if (this.palette === name) return; this.palette = name; const P = this.pal = BEAM_PALETTES[name];
    this.U.uCCore.value.fromArray(P.core); this.U.uCBody.value.fromArray(P.body); this.U.uCHaze.value.fromArray(P.haze); this.U.uCFil.value.fromArray(P.fil);
    for (const f of [this.src, this.hit]) { f.U.uFCore.value.fromArray(P.fCore); f.U.uFHalo.value.fromArray(P.fHalo); f.U.uFStreak.value.fromArray(P.fStreak); }
    this.light.color.set(P.light); this.hitLight.color.set(P.light);
  }
  set(from, to, radius, I, t) {
    const on = I > 0.002;
    this.mesh.visible = on; this.src.m.visible = on; this.hit.m.visible = on && this.hitK > 0.01 && from.distanceToSquared(to) > 1;
    if (!on) { this.light.intensity = 0; this.hitLight.intensity = 0; return; }
    const L = from.distanceTo(to);
    this.U.uA.value.copy(from); this.U.uB.value.copy(to); this.U.uW.value = radius * 2.2; this.U.uT.value = t; this.U.uI.value = I;
    const asp = innerWidth / innerHeight;
    this.src.U.uP.value.copy(from); this.src.U.uI.value = I * 0.9 * this.flareK; this.src.U.uS.value = (0.09 + 0.05 * Math.min(1, I)) * Math.sqrt(this.flareK); this.src.U.uAspect.value = asp; this.src.U.uT.value = t;
    this.hit.U.uP.value.copy(to); this.hit.U.uI.value = I * 0.4 * this.hitK; this.hit.U.uS.value = 0.07; this.hit.U.uAspect.value = asp; this.hit.U.uT.value = t + 3.0;
    this.light.position.copy(from).lerp(to, Math.min(0.25, 4 / Math.max(L, 1e-3))); this.light.intensity = 6 * I;   // near the source (a very long beam must not light a spot 40 m away)
    this.hitLight.position.copy(to).y += 0.4; this.hitLight.intensity = 6 * I * this.hitK * (0.85 + 0.15 * Math.sin(t * 37));
    // streaming particles: motes and filaments racing down the beam, sparks spraying off the impact, wisps shed sideways
    const gp = this.gp; if (!gp || L < 1) return;
    const dt = Math.max(0, Math.min(0.05, t - (this.lastT ?? t))); this.lastT = t; this.acc += dt;
    const d = this._d.subVectors(to, from).divideScalar(L);
    for (let k = 0, n = Math.floor(dt * 220 * I); k < n; k++) {
      const u = Math.random() * 0.25; this._p.copy(from).addScaledVector(d, u * L);
      const j = new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(radius * 1.2);
      const K = this.pal.kinds; gp.emit(this._p.clone().add(j), d.clone().multiplyScalar(26 + Math.random() * 14).add(j.multiplyScalar(2)), 0.25 + Math.random() * 0.35, K.stream[Math.random() < 0.5 ? 0 : 1], 0.003 + Math.random() * 0.003);
    }
    for (let k = 0, n = Math.floor(dt * 160 * I * this.hitK); k < n; k++) {   // impact sparks
      const v = new THREE.Vector3((Math.random() - 0.5) * 2, 0.4 + Math.random() * 1.6, (Math.random() - 0.5) * 2).normalize().multiplyScalar(4 + Math.random() * 7).addScaledVector(d, -3);
      gp.emit(to.clone().add(new THREE.Vector3(0, 0.1, 0)), v, 0.25 + Math.random() * 0.4, this.pal.kinds.spark, 0.0025 + Math.random() * 0.002);
    }
    for (let k = 0, n = Math.floor(dt * 40 * I); k < n; k++) {    // wisps shed off the beam, drifting up
      this._p.copy(from).addScaledVector(d, Math.random() * L);
      gp.emit(this._p.clone(), new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.6 + Math.random() * 0.8, (Math.random() - 0.5) * 0.8), 0.6 + Math.random() * 0.6, this.pal.kinds.wisp, 0.004 + Math.random() * 0.003);
    }
  }
}
