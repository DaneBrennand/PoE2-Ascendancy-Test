// Blade fire: the fire that burns on the swords while the Blade Buff is on (Berserk = blood-red flame, bone form = cyan
// ghostfire / frost). Only bladebuff.js drives it (fx.bladeFire.set); the forms' own ambient fire is off. Built to read like a simulated volume bound to the steel, not loose sprites:
//  - Every particle is born in its blade's LOCAL space (hand-attachment bone frame, blade along +Y), inside the weapon
//    mesh's own silhouette (profile() samples the blade geometry), denser on the core line, at a density per metre. It stays bound to the blade for its whole (short) life.
//  - Trailing: a particle is drawn where its birth point on the blade WAS a moment ago (the "lag"), and that lag grows
//    with its age. The CPU keeps a short history of each hand's matrix and uploads it as TAPS matrices (0 .. MAXLAG s
//    ago); the vertex shader interpolates them. So a swing leaves the flames smeared along the real motion arc behind
//    the blade (every particle inherits the blade's motion), and when the blade stops the history converges and the
//    fire settles back onto the steel - nothing is ever left hanging in world space.
//  - On top of that, a gentle buoyant rise and a coherent noise displacement field sampled in blade space (neighbours
//    move together: licking tongues, not jitter), all analytic in the vertex shader (no per-particle CPU work).
//  - Two layers: a soft dense BODY (capsule-shaped soft blobs, motion-stretched, drawn into the blurred accumulated
//    particle field) and sharp flame LICKS (the offline fluid-sim flipbook, crisp at full resolution in the flame pass)
//    with per-particle random start frame, rotation, scale, mirror and a domain warp so no two read alike.
//    Heat ramp core -> edge and over life: Berserk hot pink-red core -> blood red -> dark smoke wisps (never yellow);
//    bone white-cyan core -> cyan -> fading.
// API: fx.bladeFire.set(handIndex, element, intensity, source = 'buff')   handIndex 0 = right / greatsword, 1 = left;
//      element 'flame' | 'fire' | 'red' | 'berserk' (red) or 'frost' | 'ghost' | 'ghostfire' | 'bone' | 'cyan' (cyan);
//      intensity 0..1 (sources are combined; the form's own ambient fire is source 'form').
import * as THREE from 'three';
import { gv } from './theme.js';

const TAPS = 8, MAXLAG = 0.022, NB = 8192, NL = 4096;
const RED_EL = new Set(['flame', 'fire', 'red', 'berserk', 'hellfire']);

const SHARED_VS = /* glsl */`
  uniform mat4 uM[${2 * TAPS}]; uniform float uTime, uLag, uBuoy, uTurb;
  attribute vec4 aA;   // blade-local birth point xyz, birth time
  attribute vec4 aB;   // life, size, seed, flags (hand + 2 red + 4 smoke)
  attribute vec3 aC;   // world drift velocity
  float h1(float n){ return fract(sin(n) * 43758.5453); }
  float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float n = i.x + i.y * 57.0 + i.z * 113.0;
    return mix(mix(mix(h1(n), h1(n + 1.0), f.x), mix(h1(n + 57.0), h1(n + 58.0), f.x), f.y),
               mix(mix(h1(n + 113.0), h1(n + 114.0), f.x), mix(h1(n + 170.0), h1(n + 171.0), f.x), f.y), f.z); }
  vec3 tapPos(int h, vec3 lp, float lag){
    float f = clamp(lag / ${MAXLAG.toFixed(4)}, 0.0, 1.0) * ${(TAPS - 1).toFixed(1)}; int i = min(int(f), ${TAPS - 2}); float w = f - float(i);
    vec4 q = vec4(lp, 1.0); return mix((uM[h * ${TAPS} + i] * q).xyz, (uM[h * ${TAPS} + i + 1] * q).xyz, w); }
  // particle state at its current age: world position, trail vector (toward where it was a moment ago), age 0..1
  bool fireState(out vec3 P, out vec3 trail, out float age, out float s, out float seed, out float red, out float smoke){
    float life = aB.x; s = uTime - aA.w; age = s / life; seed = aB.z;
    float fl = aB.w; int h = int(mod(fl, 2.0) + 0.5); red = step(1.5, mod(fl, 4.0)); smoke = step(3.5, fl);
    if (age < 0.0 || age >= 1.0 || life <= 0.0) return false;
    float lag = min(s * uLag * (0.75 + 0.5 * h1(seed * 17.3)) * (smoke > 0.5 ? 1.5 : 1.0) * (0.6 + age), ${MAXLAG.toFixed(4)});   // drags more as it ages
    vec3 base = tapPos(h, aA.xyz, lag), prev = tapPos(h, aA.xyz, lag + 0.03);
    // coherent turbulence in blade space, scrolling up the flame: nearby particles lick together
    // caustic flow: a domain-warped multi-octave noise field in blade space, scrolling up the blade; particles from the
    // same region follow the same streamlines and gather into thin licking veins that drag off and thin out
    vec3 q = aA.xyz * vec3(14.0, 5.0, 14.0) + vec3(0.0, -uTime * 2.6, uTime * 0.5) + aC * s * 6.0;
    vec3 wq = vec3(vn3(q * 0.7 + 3.1), vn3(q * 0.7 + 11.7), vn3(q * 0.7 + 23.3)) - 0.5;
    q += wq * 2.2;
    vec3 n = vec3(vn3(q), vn3(q + 17.1), vn3(q + 31.7)) - 0.5;
    vec3 q2 = q * 2.3 + vec3(uTime * 1.1, -uTime * 4.5, 0.0);
    n += 0.45 * (vec3(vn3(q2), vn3(q2 + 5.3), vn3(q2 + 9.1)) - 0.5);
    P = base + aC * s + vec3(0.0, uBuoy * (smoke > 0.5 ? 1.8 : 1.0), 0.0) * s * s + n * uTurb * (0.15 + s * 3.0) * (smoke > 0.5 ? 1.6 : 1.0);
    trail = prev - base;
    return true; }`;

const BODY_VS = SHARED_VS + /* glsl */`
  varying vec2 vQ; varying float vSeg, vAge, vSeed, vRed, vSmoke, vFade, vSoft;
  void main(){
    vec3 P, tr; float age, s, seed, red, smoke;
    if (!fireState(P, tr, age, s, seed, red, smoke)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vAge = age; vSeed = seed; vRed = red; vSmoke = smoke;
    float w = aB.y * (0.7 + 0.8 * age) * (smoke > 0.5 ? 1.0 + age * 1.2 : 1.0);
    vec3 hv = (viewMatrix * vec4(P, 1.0)).xyz, tv = (viewMatrix * vec4(P + tr * 0.12, 1.0)).xyz;   // barely stretched: density makes the continuity, never sticks
    vec2 ax = tv.xy - hv.xy; float L = length(ax); vec2 d = L > 1e-4 ? ax / L : vec2(0.0, 1.0); vec2 pp = vec2(-d.y, d.x);
    float half_ = 0.5 * L;
    vec3 c = mix(hv, tv, 0.5);
    vec3 v = c + vec3(d * position.y * (half_ + w) + pp * position.x * w, 0.0);
    gl_Position = projectionMatrix * vec4(v, 1.0);
    vQ = vec2(position.x, position.y * (half_ + w) / w); vSeg = half_ / w;
    float sp = length(tr) / 0.03, spk = sp * 0.3; vFade = smoothstep(0.1, 0.5, -c.z) / (1.0 + spk * spk); vSoft = max(0.04, w * 0.8);   // thins out where it is swept fast: a faint drag, not a fan
  }`;
const BODY_FS = /* glsl */`#include <packing>
  uniform sampler2D tDepth; uniform vec2 uScreen; uniform float uNear, uFar, uI, uTime;
  varying vec2 vQ; varying float vSeg, vAge, vSeed, vRed, vSmoke, vFade, vSoft;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  void main(){
    float dy = max(abs(vQ.y) - vSeg, 0.0); float d2 = vQ.x * vQ.x + dy * dy;   // capsule around the smear segment
    float nz = n2(vQ * 1.7 + vSeed * 31.0 + vec2(0.0, uTime * 2.5)) * 0.6 + n2(vQ * 3.9 - vSeed * 7.0 - vec2(0.0, uTime * 4.0)) * 0.4;
    float g = exp(-d2 * 2.6) * (0.55 + 0.9 * nz);
    if (g < 0.004) discard;
    float sd = texture2D(tDepth, gl_FragCoord.xy / uScreen).r;
    float soft = clamp((perspectiveDepthToViewZ(gl_FragCoord.z, uNear, uFar) - perspectiveDepthToViewZ(sd, uNear, uFar)) / vSoft, 0.0, 1.0) * vFade;
    float a = smoothstep(0.0, 0.1, vAge) * (1.0 - smoothstep(0.4, 1.0, vAge));
    float heat = clamp((1.0 - vAge) * (0.45 + 0.75 * g) * (0.8 + 0.4 * h(vec2(vSeed, 3.1))), 0.0, 1.0);
    vec3 col; float cov;
    if (vRed > 0.5) {
      col = mix(vec3(0.04, 0.0, 0.006), vec3(0.55, 0.008, 0.016), smoothstep(0.05, 0.45, heat));    // smoke -> blood red
      col = mix(col, vec3(1.2, 0.12, 0.16), smoothstep(0.6, 0.97, heat));                            // -> hot pink-red core
      cov = 0.05 + 0.2 * smoothstep(0.3, 0.9, vAge);
      if (vSmoke > 0.5) { col = mix(vec3(0.42, 0.005, 0.012), vec3(0.03, 0.0, 0.005), smoothstep(0.0, 0.6, vAge)); cov = 0.18; }
    } else {
      col = mix(${gv(0.0, 0.03, 0.035)}, ${gv(0.04, 0.45, 0.52)}, smoothstep(0.05, 0.45, heat));      // fading -> cyan
      col = mix(col, ${gv(0.55, 1.2, 1.28)}, smoothstep(0.6, 0.97, heat));                            // -> white-cyan core
      cov = 0.02;
      if (vSmoke > 0.5) { col = mix(${gv(0.05, 0.4, 0.46)}, ${gv(0.0, 0.05, 0.06)}, smoothstep(0.0, 0.6, vAge)); cov = 0.04; }
    }
    float k = g * a * soft;
    gl_FragColor = vec4(col * k * uI, k * cov);
  }`;

const LICK_VS = SHARED_VS + /* glsl */`
  varying vec2 vUv; varying float vFrame, vAge, vSeed, vRed, vSoft, vFade;
  void main(){
    vec3 P, tr; float age, s, seed, red, smoke;
    if (!fireState(P, tr, age, s, seed, red, smoke)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vAge = age; vSeed = seed; vRed = red;
    float sp = length(tr) / 0.03;   // m/s at this point of the blade
    // the tongue rises, and is blown back along the arc behind a moving blade (stretching with speed)
    vec3 ax = normalize(vec3(0.0, 1.0, 0.0) + (sp > 0.05 ? tr / max(length(tr), 1e-5) : vec3(0.0)) * min(sp * 0.04, 0.6));
    float H = aB.y * (0.7 + 0.55 * age) * (1.0 + min(sp * 0.01, 0.2));
    float Wd = aB.y * (0.55 + 0.3 * h1(seed * 5.1)) * (0.8 + 0.4 * age);
    vec3 view = normalize(P - cameraPosition);
    vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 r = cross(ax, view); float rl = length(r);
    vec3 rr = mix(camR, r / max(rl, 1e-4), smoothstep(0.08, 0.3, rl)); vec3 right = dot(rr, rr) > 1e-6 ? normalize(rr) : camR;
    float rot = (h1(seed * 7.31) - 0.5) * 0.5;
    vec2 o = vec2(position.x * 0.5 * Wd, (position.y - 0.14) * H);
    o = vec2(o.x * cos(rot) - o.y * sin(rot), o.x * sin(rot) + o.y * cos(rot));
    vec4 cp = viewMatrix * vec4(P + right * o.x + ax * o.y, 1.0);
    gl_Position = projectionMatrix * cp;
    float flip = h1(seed * 3.7) > 0.5 ? 1.0 : 0.0;
    vUv = vec2(mix(position.x * 0.5 + 0.5, 0.5 - position.x * 0.5, flip), position.y);
    vFrame = floor(h1(seed * 11.9) * 64.0) + s * (24.0 + 12.0 * h1(seed * 2.3));
    vSoft = max(0.03, Wd * 0.5); float spk = sp * 0.35; vFade = smoothstep(0.08, 0.45, -cp.z) / (1.0 + spk * spk);
  }`;
const LICK_FS = /* glsl */`#include <packing>
  uniform sampler2D tFlame, tDepth; uniform vec2 uScreen; uniform float uNear, uFar, uI, uTime;
  varying vec2 vUv; varying float vFrame, vAge, vSeed, vRed, vSoft, vFade;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  vec4 frameAt(float f, vec2 uv){ f = mod(f, 64.0); vec2 cell = vec2(mod(f, 8.0), floor(f / 8.0));
    return texture2D(tFlame, vec2((cell.x + uv.x) / 8.0, 1.0 - (cell.y + 1.0 - uv.y) / 8.0)); }
  void main(){
    // domain warp: every lick is distorted by its own scrolling noise (breaks the atlas's repetition, adds licking)
    vec2 w = vec2(n2(vUv * vec2(3.0, 5.0) + vec2(vSeed * 19.0, -uTime * 5.0)), n2(vUv * vec2(4.0, 3.0) + vec2(-uTime * 2.0, vSeed * 7.0))) - 0.5;
    vec2 uv = clamp(vUv + w * vec2(0.18, 0.1) * (0.4 + vUv.y), 0.0, 1.0);
    uv = vec2(0.5 + (uv.x - 0.5) * 0.62, uv.y * 0.9 + 0.03);   // crop to the atlas flame's own extent
    float f0 = floor(vFrame); vec4 t = mix(frameAt(f0, uv), frameAt(f0 + 1.0, uv), vFrame - f0);
    float edge = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x) * smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.75, vUv.y);   // the sprite fades out well inside its quad: never a hard edge
    float T = t.r * edge;
    T *= smoothstep(vAge * 0.55, vAge * 0.55 + 0.3, T + 0.12 * (n2(uv * 7.0 + vSeed * 13.0) - 0.5));   // burns away from the thin parts
    float sd = texture2D(tDepth, gl_FragCoord.xy / uScreen).r;
    float soft = clamp((perspectiveDepthToViewZ(gl_FragCoord.z, uNear, uFar) - perspectiveDepthToViewZ(sd, uNear, uFar)) / vSoft, 0.0, 1.0) * vFade;
    float a = smoothstep(0.0, 0.1, vAge) * (1.0 - smoothstep(0.5, 1.0, vAge)) * soft;
    float heat = T * (1.05 - 0.45 * vAge);
    vec3 col; float cov;
    if (vRed > 0.5) {
      col = mix(vec3(0.07, 0.0, 0.006), vec3(0.62, 0.012, 0.02), smoothstep(0.03, 0.3, heat));    // dark ember -> blood red
      col = mix(col, vec3(1.25, 0.09, 0.12), smoothstep(0.35, 0.72, heat));                        // -> hot red
      col = mix(col, vec3(1.9, 0.38, 0.48), smoothstep(0.78, 1.0, heat));                          // pinkish heart (never yellow)
      cov = t.g * edge * 0.35 * smoothstep(0.2, 0.8, vAge);
    } else {
      col = mix(${gv(0.0, 0.03, 0.04)}, ${gv(0.05, 0.5, 0.58)}, smoothstep(0.03, 0.3, heat));
      col = mix(col, ${gv(0.2, 1.05, 1.15)}, smoothstep(0.35, 0.72, heat));
      col = mix(col, ${gv(0.8, 1.6, 1.7)}, smoothstep(0.78, 1.0, heat));
      cov = 0.0;
    }
    float e = smoothstep(0.0, 0.12, T);
    gl_FragColor = vec4(col * e * a * uI, (e * 0.15 + cov) * a);
  }`;

function mkLayer(n, vs, fs, uniforms, blending) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  const A = new Float32Array(n * 4), B = new Float32Array(n * 4), C = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) A[i * 4 + 3] = -1e6;   // all dead
  const aA = new THREE.InstancedBufferAttribute(A, 4), aB = new THREE.InstancedBufferAttribute(B, 4), aC = new THREE.InstancedBufferAttribute(C, 3);
  for (const a of [aA, aB, aC]) a.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aA', aA); g.setAttribute('aB', aB); g.setAttribute('aC', aC); g.instanceCount = n;
  const mat = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: blending === 'field' ? THREE.ZeroFactor : THREE.OneFactor, blendDstAlpha: blending === 'field' ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.userData.noVelocity = true;
  return { mesh: m, n, head: 0, A, B, C, aA, aB, aC, lo: -1, hi: -1, wrap: false };
}

const rnd = (s) => (Math.random() - 0.5) * s;

export class BladeFire {
  constructor(weapons, gp) {
    this.weapons = weapons; this.time = 0;
    this.hands = [weapons.handR, weapons.handL];
    this.src = [new Map(), new Map()];            // per hand: source -> { red, k }
    this.hist = [[], []];                          // per hand: { t, m } newest last
    this.acc = {};
    this.ambient = { bone: 0, berserk: 0 };   // the forms' own fire on the blades: off (user: blade fire only while the Blade Buff is on)
    this.rates = { body: 2600, lick: 60, smoke: 90 };   // smoke = the wisps that drag off and dissipate   // particles / s / metre of blade at intensity 1
    this.mats = Array.from({ length: 2 * TAPS }, () => new THREE.Matrix4());
    const common = { uM: { value: this.mats }, uTime: { value: 0 }, uLag: { value: 0.2 }, uBuoy: { value: 0.9 }, uTurb: { value: 0.022 } };
    const G = gp.mat.uniforms, F = gp.flameMat.uniforms;
    this.body = mkLayer(NB, BODY_VS, BODY_FS, { ...common, tDepth: G.tDepth, uScreen: G.uScreen, uNear: G.uNear, uFar: G.uFar, uI: { value: 0.14 } }, 'field');
    this.licks = mkLayer(NL, LICK_VS, LICK_FS, { ...common, tFlame: F.tFlame, tDepth: F.tDepth, uScreen: F.uScreen, uNear: F.uNear, uFar: F.uFar, uI: { value: 0.32 } }, 'flame');
    this.common = common;
    this.body.mesh.renderOrder = 6; this.licks.mesh.renderOrder = 7;
    this._m = new THREE.Matrix4(); this._v = new THREE.Vector3(); this._w = new THREE.Vector3();
  }
  get meshes() { return [this.body.mesh, this.licks.mesh]; }
  // public API (the Blade Buff, branch moves, drives source 'buff')
  set(hand, element, intensity, source = 'buff') {
    const S = this.src[hand ? 1 : 0]; const k = Math.max(0, +intensity || 0);
    if (k <= 0) S.delete(source); else S.set(source, { red: RED_EL.has(String(element).toLowerCase()), k });
  }
  clear(source) { for (const S of this.src) S.delete(source); }
  // blade span per hand in hand-local Y (matches Weapons.bladeSamples) and how visible that blade is
  spans() {
    const W = this.weapons, out = [];
    // only what is actually shown: a hidden blade has no fire, and a blade still growing out of the grip (Ascension) /
    // withdrawing into it (Revert) burns only along its revealed part (weapons.js revealFrac) - never its whole shape at once
    const vis = (k) => (W.state[k] && W.items[k] && W.items[k].visible ? 1 - W.state[k].v : 0);
    if (W.deathDrop && W.deathDrop.released) return out;   // empty hands
    if (W.stance === 'dual') {
      const bz = W.baseTier >= 1, L = bz ? 1.42 : 1.16;
      out.push({ h: 0, y0: 0.12, y1: L, w: bz ? 0.035 : 0.025, item: bz ? 'BR' : 'R1', vis: vis(bz ? 'BR' : 'R1') }, { h: 1, y0: 0.12, y1: L, w: bz ? 0.035 : 0.025, item: bz ? 'BL' : 'L1', vis: vis(bz ? 'BL' : 'L1') });
    } else if (W.stance === 'gs') {
      const len = W.tier === 2 ? 2.7 : W.tier === 1 ? 2.05 : 1.42;
      out.push({ h: 0, y0: 0.15, y1: len, w: 0.045 + 0.02 * W.tier, item: W.tier === 2 ? 'GS2' : W.tier === 1 ? 'GS1' : 'GS0', vis: Math.max(vis('GS0'), vis('GS1'), vis('GS2')) });
    }
    for (const sp of out) { const f = W.revealFrac ? W.revealFrac(sp.item) : 1; sp.frac = f; if (f <= 0.02) sp.vis = 0; }
    return out;
  }
  // the blade's own silhouette in hand space, binned along the blade: per bin [centre x, half width x, centre z, half
  // width z] (from the weapon mesh's vertices; cached per weapon). Falls back to a thin uniform blade.
  profile(sp) {
    const W = this.weapons, k = sp.item; this.prof = this.prof || {};
    const id = k + ':' + sp.y1.toFixed(2); if (this.prof[id]) return this.prof[id];
    const n = 28, y0 = sp.y0, dy = (sp.y1 - sp.y0) / n, mn = [], mx = [];
    for (let i = 0; i < n; i++) { mn.push([1e9, 1e9]); mx.push([-1e9, -1e9]); }
    const o = k && W.items[k], hand = this.hands[sp.h];
    if (o) {
      o.updateWorldMatrix(true, true); const inv = new THREE.Matrix4().copy(hand.matrixWorld).invert(), v = new THREE.Vector3();
      o.traverse((m) => { if (!m.isMesh) return; const M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld), pa = m.geometry.attributes.position;
        const st = Math.max(1, Math.floor(pa.count / 20000));
        for (let i = 0; i < pa.count; i += st) { v.fromBufferAttribute(pa, i).applyMatrix4(M); const b = Math.floor((v.y - y0) / dy); if (b < 0 || b >= n) continue;
          mn[b][0] = Math.min(mn[b][0], v.x); mx[b][0] = Math.max(mx[b][0], v.x); mn[b][1] = Math.min(mn[b][1], v.z); mx[b][1] = Math.max(mx[b][1], v.z); } });
    }
    const r = []; let last = [0, sp.w, 0, sp.w * 0.3];
    for (let i = 0; i < n; i++) {
      if (mx[i][0] > mn[i][0]) last = [(mn[i][0] + mx[i][0]) / 2, Math.min(0.2, (mx[i][0] - mn[i][0]) / 2), (mn[i][1] + mx[i][1]) / 2, Math.min(0.2, (mx[i][1] - mn[i][1]) / 2)];
      r.push(last.slice());
    }
    return (this.prof[id] = { n, y0, dy, r });
  }
  record() {
    for (let h = 0; h < 2; h++) {
      const H = this.hist[h], m = this.hands[h].matrixWorld;
      let last = H[H.length - 1];
      if (last && this._v.setFromMatrixPosition(last.m).distanceTo(this._w.setFromMatrixPosition(m)) > 3.0) { H.length = 0; last = null; }   // teleported: no smear across the map
      if (last && last.t >= this.time - 1e-6) last.m.copy(m); else H.push({ t: this.time, m: m.clone() });
      while (H.length > 2 && H[1].t < this.time - MAXLAG - 0.04) H.shift();
    }
  }
  // the TAPS history matrices per hand (call right before drawing, with the final pose)
  prepare() {
    this.record();
    const e = this._m.elements;
    for (let h = 0; h < 2; h++) {
      const H = this.hist[h];
      if (!H.length) continue;
      for (let j = 0; j < TAPS; j++) {
        const t = this.time - (j * MAXLAG) / (TAPS - 1), M = this.mats[h * TAPS + j];
        let i = H.length - 1; while (i > 0 && H[i - 1].t > t) i--;
        if (i <= 0 || H[i].t <= t) { M.copy(H[Math.max(0, i)].m); continue; }
        const a = H[i - 1], b = H[i], w = (t - a.t) / Math.max(1e-6, b.t - a.t);
        if (w <= 0) { M.copy(a.m); continue; }
        const ae = a.m.elements, be = b.m.elements; for (let k = 0; k < 16; k++) e[k] = ae[k] + (be[k] - ae[k]) * w;
        M.copy(this._m);
      }
    }
    this.common.uTime.value = this.time;
    this.flush(this.body); this.flush(this.licks);
  }
  write(L, lx, ly, lz, birth, life, size, seed, flags, vx, vy, vz) {
    const i = L.head; L.head = (L.head + 1) % L.n;
    L.A[i * 4] = lx; L.A[i * 4 + 1] = ly; L.A[i * 4 + 2] = lz; L.A[i * 4 + 3] = birth;
    L.B[i * 4] = life; L.B[i * 4 + 1] = size; L.B[i * 4 + 2] = seed; L.B[i * 4 + 3] = flags;
    L.C[i * 3] = vx; L.C[i * 3 + 1] = vy; L.C[i * 3 + 2] = vz;
    if (L.lo < 0) L.lo = i; L.hi = i; L.cnt = (L.cnt || 0) + 1;
  }
  flush(L) {
    if (L.lo < 0) return;
    const ranges = L.cnt >= L.n ? [[0, L.n]] : L.hi >= L.lo ? [[L.lo, L.hi - L.lo + 1]] : [[L.lo, L.n - L.lo], [0, L.hi + 1]];
    for (const [a, c] of [[L.aA, 4], [L.aB, 4], [L.aC, 3]]) { for (const [s, n] of ranges) a.addUpdateRange(s * c, n * c); a.needsUpdate = true; }
    L.lo = L.hi = -1; L.cnt = 0;
  }
  rate(key, perSec, dt) { const a = (this.acc[key] || 0) + perSec * dt; const n = Math.floor(a); this.acc[key] = a - n; return n; }
  update(dt, player, bz) {
    if (dt <= 0) return;
    this.time += dt;
    // the forms' own fire: Berserk blades burn red, bone-form blades burn with cyan ghostfire (the human form: none)
    const human = player && (player.form === 'human' || player.human);
    const red = bz ? bz.k : 0, bone = Math.max(0, 1 - red * 1.6);
    for (let h = 0; h < 2; h++) {
      const S = this.src[h];
      if (human) { S.delete('form'); S.delete('formB'); continue; }
      if (red * this.ambient.berserk > 0.01) S.set('form', { red: true, k: red * this.ambient.berserk }); else S.delete('form');
      // bone form (user 18:53): at idle only a subtle cold shimmer on the steel; attacks / swings make it flare up into
      // ghostflame licking off the blade, easing back to subtle ~0.5 s after the swing (flare: updated below from blade speed)
      const fl = (this.flare && this.flare[h]) || 0, kb = bone * Math.max(this.ambient.bone, 0.035 + 1.7 * fl);
      if (kb > 0.01) S.set('formB', { red: false, k: kb }); else S.delete('formB');
    }
    this.record();
    const t0 = this.time;
    for (const sp of this.spans()) {
      if (sp.vis < 0.02) continue;
      let kr = 0, kc = 0; for (const s of this.src[sp.h].values()) { if (s.red) kr = Math.max(kr, s.k); else kc = Math.max(kc, s.k); }
      const K = Math.min(1.4, Math.max(kr, kc) + 0.35 * Math.min(kr, kc)) * sp.vis; if (K < 0.005) continue;
      const pRed = kr / Math.max(1e-6, kr + kc);
      // blade speed at the tip (more particles while it moves, so a swing's arc stays continuously covered)
      const H = this.hist[sp.h]; let tipV = 0;
      if (H.length >= 2) { const a = H[H.length - 2], b = H[H.length - 1]; this._v.set(0, sp.y1, 0).applyMatrix4(a.m); this._w.set(0, sp.y1, 0).applyMatrix4(b.m); tipV = this._v.distanceTo(this._w) / Math.max(1e-4, b.t - a.t); }
      {   // the bone-form flare (read at the top of the next update): ramps in fast with blade speed / an attack, decays ~0.5 s after
        const fla = this.flare || (this.flare = [0, 0]), a = player && player.action, atk = !!(a && (a.trail || (a.mv && (a.mv.skill || a.mv.splitter)) || a.charge));
        const tgt = Math.min(1, Math.max(0, (tipV - 2.5) / 7)) * (atk ? 1 : 0.35) + (atk ? 0.3 : 0);
        fla[sp.h] = tgt > fla[sp.h] ? fla[sp.h] + (tgt - fla[sp.h]) * Math.min(1, dt * 16) : fla[sp.h] * Math.exp(-dt * 6.5);
      }
      const mv = pRed > 0.5 ? 1 / (1 + tipV / 5) : 1 / (1 + tipV / 14), len = (sp.y1 - sp.y0) * (sp.frac ?? 1), prof = this.profile(sp);   // (profile keyed on the full blade; sampling clipped to the revealed part)
      const key = sp.h + (this.weapons.stance || '');
      const nb = this.rate('b' + key, this.rates.body * len * K * mv, dt), nl = this.rate('l' + key, this.rates.lick * len * K * mv, dt), ns = this.rate('s' + key, this.rates.smoke * len * K * mv, dt);
      const g = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;   // ~gaussian in [-1, 1]: dense at the core
      const P = this._v;
      // a point inside the blade's own silhouette at a random height: its width at that height (tapering to the tip),
      // denser toward the core line; c = how far in (0 = edge, 1 = core)
      const inside = (spread) => {
        const y = sp.y0 + len * (0.03 + 0.97 * Math.pow(Math.random(), 0.9));
        const bi = Math.min(prof.n - 1, Math.max(0, Math.floor((y - prof.y0) / prof.dy))), r = prof.r[bi];
        const gx = g() * spread, gz = g() * spread;
        P.set(r[0] + gx * r[1], y, r[2] + gz * r[3]);
        return { y, w: Math.max(r[1], r[3]), c: 1 - Math.min(1, Math.hypot(gx, gz)) };
      };
      for (let i = 0; i < nb + nl + ns; i++) {
        const isL = i >= nb && i < nb + nl, isS = i >= nb + nl, r = Math.random() < pRed;
        const birth = t0 - Math.random() * dt;   // spread over the frame: along the arc between last frame's blade and this one
        const flags = sp.h + (r ? 2 : 0) + (isS ? 4 : 0);
        if (isL) { const q = inside(0.45); this.write(this.licks, P.x, P.y, P.z, birth, 0.16 + Math.random() * 0.14, (0.025 + 0.04 * Math.random() + (Math.random() < 0.1 ? 0.04 : 0)) * (0.7 + 0.3 * K), Math.random(), flags, rnd(0.03), 0.04 + Math.random() * 0.06, rnd(0.03)); }
        else if (isS) { const q = inside(0.6); this.write(this.body, P.x, P.y, P.z, birth, 0.2 + Math.random() * 0.2, (0.008 + Math.random() * 0.01), Math.random(), flags, rnd(0.05), 0.06 + Math.random() * 0.1, rnd(0.05)); }
        else { const q = inside(0.55); this.write(this.body, P.x, P.y, P.z, birth, 0.1 + Math.random() * 0.14, (0.006 + Math.random() * 0.008) * (0.8 + 4 * q.w) * (0.7 + 0.5 * q.c), Math.random(), flags, rnd(0.04), 0.03 + Math.random() * 0.06, rnd(0.04)); }
      }
    }
  }
}
