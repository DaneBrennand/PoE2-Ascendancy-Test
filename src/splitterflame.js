// Bone-form World Splitter: the fissure becomes a long WALL OF GHOSTFLAME (user 18:52, atlas cell 6 paint-over; built to
// the 19:09 standing order - layered, never a scrolling texture alone):
//  1. FLIPBOOK TONGUES: upright camera-facing flame cards drawing the offline fluid-simulated fire flipbook
//     (assets/tex/flame_flipbook.webp, tools/flame_flipbook.py - the same atlas the GPU flame particles use), 2-3 per
//     burning point at RANDOM offsets along / across the crack, random size, start frame, rate, mirror, sway; their
//     heights clump into licking groups by moving noise and gutter unevenly. Ghostflame ramp from the sim's temperature.
//     Drawn in the particle system's crisp flame pass (full res, depth-soft against the floor/walls).
//  2. FLAME FIELD: three crossed vertical sheets per point (one along the line, two yawed +-55 deg) carrying a
//     domain-warped fbm flame field in WORLD coordinates (one continuous field along the crack). Drawn into the particle
//     system's half-res FIELD pass, which is blurred into the soft luminous body / bloom falloff around the tongues.
//  3. FINE-POINT STREAMS: ghostflame.js tongue strands (kind 20.6) emitted continuously at random positions along the crack with a
//     noise-modulated, randomised rate (never a grid / equal sub-steps), riding the curl field up as licking streams;
//     ghost embers (kind 21) flicked out of it.
//  4. HEAT SHIMMER: a refraction sheet along the wall in the distortion pass (DISTORT_SCENE): the world behind wobbles.
//  5. GHOST ARMS (ghostarms.js) clawing up out of the wall along its first ~24 m, then burning away.
// Colours: the locked ghostflame palette (theme.js GHOST). Everything is allocated + compiled at load (0 runtime programs).
import * as THREE from 'three';
import { GHOST } from './theme.js';
import { GhostArms } from './ghostarms.js';
import { DISTORT_SCENE, DIST_DEPTH } from './fx.js';
import { GF } from './ghostflame.js';   // the approved ghostflame stream pieces (20:27): coherent tongue strands + embers

const v3 = (c, k = 1) => `vec3(${c.map((x) => (x * k).toFixed(4)).join(', ')})`;
const MAXP0 = 440, LAYERS = 3, TPP = 4;
const LAYER = [[0, 1.0, 1.0, 0.0], [0.96, 0.75, 0.8, 0.6], [-0.96, 0.75, 0.72, 0.6]];   // yaw (rad), width (m), height scale, seed offset
const PAL = `vec3 deep = ${v3(GHOST.deep)}, mid = ${v3(GHOST.mid)}, hot = ${v3(GHOST.hot)}, core = ${v3(GHOST.core)};`;
const NOISE = /* glsl */`
  vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0; }
  float gn(vec3 p){ vec3 i = floor(p), f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(dot(h33(i), f), dot(h33(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x),
                   mix(dot(h33(i + vec3(0,1,0)), f - vec3(0,1,0)), dot(h33(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
               mix(mix(dot(h33(i + vec3(0,0,1)), f - vec3(0,0,1)), dot(h33(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x),
                   mix(dot(h33(i + vec3(0,1,1)), f - vec3(0,1,1)), dot(h33(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z) * 0.5 + 0.5; }
  float fbm(vec3 p){ return gn(p) * 0.5 + gn(p * 2.07 + 5.3) * 0.3 + gn(p * 4.13 - 2.1) * 0.2; }
  // the wall's life at a point: ignites fast, burns, gutters out unevenly along the crack
  uniform float uDecay;   // (nova3) the guttering span (s): 2.4 for the World Splitter wall, shorter for the novas' fire bands
  float wallEnv(float age, float life, float s, float t){
    float e = clamp(age / 0.12, 0.0, 1.0) * (1.0 - clamp((age - (life - uDecay)) / uDecay, 0.0, 1.0));
    return smoothstep(0.0, 0.5, e * 1.35 - 0.35 * gn(vec3(s * 1.3, t * 0.9, 3.0)));
  }
  // licking groups: tongue heights clump along the crack and over time
  float clumpH(float s, float t){ return smoothstep(0.25, 0.75, fbm(vec3(s * 0.42, t * 0.33, 1.7))) * (0.55 + 0.8 * gn(vec3(s * 1.1 + 7.0, t * 0.7, 4.0))); }
`;
const DEPTH_SOFT = /* glsl */`
  uniform sampler2D tDepth; uniform vec2 uScreen; uniform float uNear, uFar;
  float softAt(float k){ float sd = texture2D(tDepth, gl_FragCoord.xy / uScreen).r;
    return clamp((perspectiveDepthToViewZ(gl_FragCoord.z, uNear, uFar) - perspectiveDepthToViewZ(sd, uNear, uFar)) / k, 0.0, 1.0); }
`;

// ---- 2. flame field sheets (field pass: blurred into the soft luminous body)
const SHEET_VS = /* glsl */`
  attribute vec4 iA; attribute vec4 iB; attribute vec4 iC;   // iA: pos, birth; iB: dir.xz, life, seed; iC: yaw, width, height, layer
  uniform float uTime, uH;
  varying vec3 vW, vN; varying float vY, vSeed, vAge, vLife, vH, vS, vX;
  void main(){
    vec2 d0 = iB.xy; float cy = cos(iC.x), sy = sin(iC.x);
    vec3 dir = vec3(d0.x * cy - d0.y * sy, 0.0, d0.x * sy + d0.y * cy);
    float H = uH * iC.z;
    vec3 p = iA.xyz + dir * (position.x * iC.y) + vec3(0.0, position.y * H - 0.06, 0.0);
    vAge = uTime - iA.w; vLife = iB.z;
    vS = dot(p.xz, d0); vX = position.x; vH = H; vSeed = iB.w + iC.w * 13.0; vY = position.y * H;
    vN = vec3(-dir.z, 0.0, dir.x); vW = p;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const SHEET_FS = '#include <packing>\n' + /* glsl */`
  uniform float uTime, uInt, uRed;
  varying vec3 vW, vN; varying float vY, vSeed, vAge, vLife, vH, vS, vX;
  ${NOISE}${DEPTH_SOFT}
  void main(){
    float y = vY, t = uTime, s = vS;
    float env = wallEnv(vAge, vLife, s, t); if (env <= 0.003) discard;
    float win = 0.5 - 0.5 * cos(6.28318 * (vX + 0.5));   // overlapping sheets: Hann windows sum smoothly along the line
    vec3 V = normalize(cameraPosition - vW); float ndv = abs(dot(V, vN)); float eo = smoothstep(0.03, 0.3, ndv) * pow(min(1.0, ndv * 1.3), 1.5);
    float Hl = vH * (0.12 + 0.95 * clumpH(s, t)) * env;
    vec3 q = vec3(s * 2.3, y * 1.45 - t * 2.4, vSeed * 0.37 + t * 0.15);
    vec3 w = vec3(fbm(q * 0.55 + vec3(0.0, -t * 0.4, 1.7)), fbm(q * 0.55 + vec3(4.1, -t * 0.5, 8.3)), 0.0) - 0.5;
    q.xy += w.xy * (1.2 + 1.6 * clamp(y / max(vH, 0.1), 0.0, 1.0));
    float n = fbm(q);
    float rg = 1.0 - abs(2.0 * gn(q * vec3(1.4, 0.7, 1.0) + w * 2.0) - 1.0);
    float shape = n * 1.05 + rg * rg * 0.32 - y / max(Hl, 0.06) * 0.95 + 0.08;
    if (shape <= 0.0) discard;
    ${PAL}
    if (uRed > 0.5) { deep = vec3(0.25, 0.0, 0.01); mid = vec3(1.1, 0.02, 0.02); hot = vec3(2.2, 0.55, 0.3); core = vec3(3.0, 1.3, 0.8); }   // (nova3) the Berserk twin
    float dens = smoothstep(0.0, 0.12, shape), body = smoothstep(0.1, 0.45, shape);
    vec3 c = deep * dens * 1.2 + mid * body * 0.5 + hot * rg * rg * rg * body * 0.2;
    c *= win * 0.14 * eo * uInt * softAt(0.25) * smoothstep(0.0, 0.08, y + 0.02) * (1.0 - smoothstep(0.15, 0.55, y));   // a soft glow at the base only (dark gaps stay dark up high)
    gl_FragColor = vec4(c, 0.0);
  }`;

// ---- 1. flipbook tongues (crisp flame pass)
const TONGUE_VS = /* glsl */`
  attribute vec4 iA; attribute vec4 iB; attribute vec4 iC;   // iA: pos, birth; iB: life, seed, width, height; iC: frame rate, sway phase, mirror, lean
  uniform float uTime;
  varying vec2 vUv; varying float vFrame, vEnv, vMir, vSoft, vFade, vSeed, vAlong;
  ${NOISE}
  void main(){
    float age = uTime - iA.w, t = uTime; float s = iA.x * 0.7071 + iA.z * 0.7071;
    vEnv = wallEnv(age, iB.x, s, t);
    float cl = clumpH(s, t); float H = iB.w * smoothstep(0.0, 0.12, cl) * (0.6 + 0.55 * cl) * (0.35 + 0.65 * vEnv), Wd = iB.z * (0.75 + 0.25 * vEnv);
    vec3 view = normalize(iA.xyz - cameraPosition);
    vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    float sw = sin(t * 1.7 + iC.y) * 0.08 + sin(t * 3.1 + iC.y * 2.3) * 0.05 + 0.13 * sin(t * 0.45 + s * 0.23) + 0.06 * sin(t * 0.9 - s * 0.5);   // + a slow wind leaning whole stretches
    // seen down the wall's length the cards pile up on screen: thin them by how foreshortened the line is
    vec3 ld = vec3(cos(iC.w), 0.0, sin(iC.w)); vAlong = mix(0.22, 1.0, smoothstep(0.15, 0.75, length(cross(view, ld))));
    vec3 up = normalize(vec3(0.0, 1.0, 0.0) + camR * sw);
    vec3 r = cross(up, view); float rl = length(r); vec3 right = rl > 1e-3 ? r / rl : camR;
    vec3 p = iA.xyz + right * position.x * Wd + up * (position.y * H - 0.08 * H);
    vec4 cp = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * cp;
    vUv = vec2(position.x + 0.5, position.y); vMir = iC.z; vSeed = iB.y;
    vFrame = iB.y * 64.0 + age * iC.x;
    vSoft = max(0.05, Wd * 0.35); vFade = smoothstep(0.3, 1.2, -cp.z) * step(0.0, age);
  }`;
const TONGUE_FS = '#include <packing>\n' + /* glsl */`
  uniform sampler2D tFlame; uniform float uInt, uRed;
  varying vec2 vUv; varying float vFrame, vEnv, vMir, vSoft, vFade, vSeed, vAlong;
  ${DEPTH_SOFT}
  vec4 frameAt(float f, vec2 uv){ vec2 cell = vec2(mod(f, 8.0), floor(f / 8.0));
    return texture2D(tFlame, vec2((cell.x + uv.x) / 8.0, 1.0 - (cell.y + 1.0 - uv.y) / 8.0)); }
  void main(){
    if (vEnv <= 0.003 || vFade <= 0.0) discard;
    vec2 uv = vUv; if (vMir > 0.5) uv.x = 1.0 - uv.x;
    float f0 = floor(vFrame), fb = vFrame - f0;
    vec4 s = mix(frameAt(mod(f0, 64.0), uv), frameAt(mod(f0 + 1.0, 64.0), uv), fb);
    float T = pow(s.r, 1.333);
    // the flame erodes as the wall dies: only the hotter cores survive
    float er = (1.0 - vEnv) * 0.35; T = clamp((T - er) / max(0.2, 1.0 - er), 0.0, 1.0);
    if (T <= 0.004) discard;
    ${PAL}
    if (uRed > 0.5) { deep = vec3(0.25, 0.0, 0.01); mid = vec3(1.1, 0.02, 0.02); hot = vec3(2.2, 0.55, 0.3); core = vec3(3.0, 1.3, 0.8); }   // (nova3) the Berserk twin
    // saturated: a dark teal body, aqua licks, mint only in the thin hottest cores
    vec3 c = mix(deep * 0.8, mid * 0.55, smoothstep(0.2, 0.6, T));
    c = mix(c, hot * 0.75, smoothstep(0.72, 0.9, T)); c = mix(c, core, smoothstep(0.93, 1.0, T));
    float a = smoothstep(0.04, 0.3, T);
    float fl = 0.85 + 0.15 * sin(vFrame * 1.7 + vSeed * 40.0);   // flicker
    gl_FragColor = vec4(c * a * fl * uInt * softAt(vSoft) * vFade * vAlong * 0.55, 0.0);
  }`;

// ---- 4. heat shimmer (distortion pass height field: rg = signed offset, b = mask)
const DIST_FS = '#include <packing>\n' + /* glsl */`
  uniform float uTime; uniform sampler2D tDepth; uniform vec2 uScreen; uniform float uNear, uFar;
  varying vec3 vW, vN; varying float vY, vSeed, vAge, vLife, vH, vS, vX;
  ${NOISE}
  void main(){
    float t = uTime; float env = wallEnv(vAge, vLife, vS, t); if (env <= 0.003) discard;
    float sd = texture2D(tDepth, gl_FragCoord.xy / uScreen).r;
    float vis = clamp((perspectiveDepthToViewZ(gl_FragCoord.z, uNear, uFar) - perspectiveDepthToViewZ(sd, uNear, uFar)) / 0.08 + 1.0, 0.0, 1.0);
    float win = 0.5 - 0.5 * cos(6.28318 * (vX + 0.5));
    float hy = vY / max(vH, 0.1); float prof = smoothstep(0.0, 0.15, hy) * (1.0 - smoothstep(0.55, 1.0, hy));
    vec3 q = vec3(vS * 4.0, vY * 3.0 - t * 3.2, 0.0);
    q.xy += (vec2(gn(q * 0.5 + 3.1), gn(q * 0.5 - 7.7)) - 0.5) * 1.2;
    vec2 rip = vec2(gn(q + vec3(0.0, 0.0, t * 0.7)), gn(q + vec3(9.1, 3.3, -t * 0.6))) - 0.5;
    float m = win * prof * env * vis * 0.66;
    gl_FragColor = vec4(rip * 2.4 * m, m, 1.0);
  }`;

const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
function instGeo(seg, n) {
  const g = new THREE.InstancedBufferGeometry(); const base = new THREE.PlaneGeometry(1, 1, 1, seg); base.translate(0, 0.5, 0);
  g.index = base.index; g.setAttribute('position', base.attributes.position);
  const at = [0, 1, 2].map(() => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('iA', at[0]); g.setAttribute('iB', at[1]); g.setAttribute('iC', at[2]);
  g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  return { g, at };
}
const ADD = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation };

export class SplitterFlame {
  // scene: the arms; fxScene: the particle system's scene (field + flame passes, main.js particlePass)
  // opts (nova3): maxP - burning-point pool (default 440); arms - the ghost arms (World Splitter only); red - Berserk palette
  constructor(scene, fxScene, gp, camera, char, opts = {}) {
    const MAXP = opts.maxP || MAXP0, MAXI = MAXP * LAYERS, MAXT = MAXP * TPP; this.MAXP = MAXP; this.MAXT = MAXT;
    this.scene = scene; this.gp = gp; this.camera = camera; this.time = 0; this.pts = []; this.live = 0;
    const gpU = gp.mat.uniforms, flU = gp.flameMat.uniforms;   // depth + the pass's screen size (kept current by main.js per pass)
    // 2. field sheets
    const S = instGeo(4, MAXI); this.sheetAt = S.at;
    this.sheetMat = new THREE.ShaderMaterial({ vertexShader: SHEET_VS, fragmentShader: SHEET_FS, ...ADD,
      uniforms: { uTime: { value: 0 }, uH: { value: 2.3 }, uInt: { value: 1 }, uRed: { value: opts.red ? 1 : 0 }, uDecay: { value: opts.decay || 2.4 }, tDepth: gpU.tDepth, uScreen: gpU.uScreen, uNear: gpU.uNear, uFar: gpU.uFar } });
    this.sheet = new THREE.Mesh(S.g, this.sheetMat);
    // 1. flipbook tongues
    const Tg = instGeo(1, MAXT); this.tongueAt = Tg.at;
    this.tongueMat = new THREE.ShaderMaterial({ vertexShader: TONGUE_VS, fragmentShader: TONGUE_FS, ...ADD,
      uniforms: { uTime: this.sheetMat.uniforms.uTime, uInt: { value: 1 }, uRed: this.sheetMat.uniforms.uRed, uDecay: this.sheetMat.uniforms.uDecay, tFlame: flU.tFlame, tDepth: flU.tDepth, uScreen: flU.uScreen, uNear: flU.uNear, uFar: flU.uFar } });
    this.tongue = new THREE.Mesh(Tg.g, this.tongueMat);
    for (const m of [this.sheet, this.tongue]) { m.frustumCulled = false; m.userData.noVelocity = true; m.visible = false; fxScene.add(m); }
    this.sheet.renderOrder = 4; this.tongue.renderOrder = 7;
    // which particle pass is drawing (main.js particlePass): the flame pass hides the points; the field pass draws them
    // with uSharp = 0. The sheets go into the blurred field, the tongues into the crisp flame pass.
    const prev = fxScene.onBeforeRender;
    fxScene.onBeforeRender = (...a) => {
      if (prev) prev.apply(fxScene, a);
      if (this.warm) return;
      const on = this.live > 0, flamePass = !gp.points.visible, fieldPass = gp.points.visible && gpU.uSharp.value < 0.5;
      this.sheet.visible = on && fieldPass; this.tongue.visible = on && flamePass;
    };
    // 4. shimmer
    this.distMat = new THREE.ShaderMaterial({ vertexShader: SHEET_VS, fragmentShader: DIST_FS, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: Object.assign({ uTime: this.sheetMat.uniforms.uTime, uH: { value: 2.9 }, uDecay: this.sheetMat.uniforms.uDecay }, DIST_DEPTH) });
    const Dg = instGeo(4, MAXP); this.distAt = Dg.at;
    this.dist = new THREE.Mesh(Dg.g, this.distMat); this.dist.frustumCulled = false; this.dist.geometry.setDrawRange(0, 0); this.dist.userData.noVelocity = true;
    DISTORT_SCENE.add(this.dist);
    // 5. arms
    this.arms = opts.arms === false ? null : new GhostArms(scene, gp); if (this.arms && char && char.root) this.arms.build(char.root);
  }
  // a burning point laid on the rift (corruption.js rendUpdate): q = { p, t, life, seed, side }, u = metres from the first touch
  // (nova3) a burning point without the arms (the novas' fire bands): q = { p, t, life, seed, side, dir, hs }; tongue heights h0 + rand * hr (m)
  layPoint(q, h0 = 1.5, hr = 0.7, w0 = 0.55, wr = 0.5) {
    this.pts.push(q); q.tg = [];
    for (let i = 0, nT = 3 + (Math.random() < 0.5 ? 1 : 0); i < nT; i++) q.tg.push({ a: rnd(0.3), s: rnd(0.16), w: w0 + Math.random() * wr, h: h0 + Math.random() * hr, rate: 18 + Math.random() * 14, ph: Math.random() * 6.28, mir: Math.random() < 0.5 ? 1 : 0, lean: rnd(0.06), seed: Math.random(), dt: Math.random() * 0.08 });
  }
  lay(q, w, u) {
    q.dir = w.fwd; this.pts.push(q);
    // its flipbook tongues: random positions around the point (points are 0.32 m apart: these overlap and scatter)
    q.tg = [];
    const nT = 3 + (Math.random() < 0.5 ? 1 : 0);   // a continuous curtain (cards overlap ~2x along the crack)
    for (let i = 0; i < nT; i++) q.tg.push({ a: rnd(0.3), s: rnd(0.16), w: 0.55 + Math.random() * 0.5, h: 1.5 + Math.random() * 0.7, rate: 18 + Math.random() * 14, ph: Math.random() * 6.28, mir: Math.random() < 0.5 ? 1 : 0, lean: rnd(0.06), seed: Math.random(), dt: Math.random() * 0.08 });
    // ghost arms claw up out of the wall, staggered along its first stretch
    const A = w.gsArms || (w.gsArms = { n: 0, next: 0.9 + Math.random() * 0.8, side: Math.random() < 0.5 ? 1 : -1 });
    if (u >= A.next) {   // along the whole path (20:00)
      A.next = u + 1.5 + Math.random() * 1.0; A.n++; if (Math.random() < 0.75) A.side = -A.side;
      const p = q.p.clone().addScaledVector(q.dir, rnd(0.3));   // rooted on the crack's centre line (jitter only along it)
      const yw = Math.random() * Math.PI * 2; const face = new THREE.Vector3(Math.sin(yw), 0, Math.cos(yw));   // any heading along the path
      this.arms.spawn(p, face, { scale: 1.6 + Math.random() * 0.6, mirror: Math.random() < 0.5, delay: 0.05 + Math.random() * 0.4 + u * 0.02,   // staggered: they claw up in a wave behind the opening cut
         life: 2.6 + Math.random() * 0.8 });
    }
  }
  // per-frame particle emission for one burning point (corruption.updateWall's bone branch): random positions over the
  // stretch around the point, a randomised rate modulated by the moving clump noise - continuous, never a grid
  emit(q, env, clump, near, big, dt, budget) {
    const gp = this.gp; if (!gp || budget <= 0) return 0;
    // distance LOD (20:04): dense streams near the camera (<= 7 m), thinning to none by 25 m where the flame cards carry it alone
    const lod = 1 - Math.min(1, Math.max(0, ((q.d ?? 10) - 7) / 18)); if (lod <= 0) return 0;
    q.acc += dt * 95 * env * (0.25 + clump) * lod * lod * (0.4 + 1.2 * Math.random());
    let n = Math.floor(q.acc); q.acc -= n; n = Math.min(n, budget);
    for (let k = 0; k < n; k++) {
      const s = rnd(0.24), a = (Math.random() - 0.5) * 0.5;
      const p = _v.copy(q.p).addScaledVector(q.side, s * Math.abs(s) * 4).addScaledVector(q.dir, a); p.y += 0.02 + Math.random() * Math.random() * 0.3;
      const up = (0.9 + Math.random() * 1.9) * (0.5 + 0.7 * clump);
      GF.tongue(gp, p, _w.set(rnd(0.25), up, rnd(0.25)).addScaledVector(q.side, -s * 0.8), { n: 7, len: 0.06 + 0.06 * clump, life: (0.45 + Math.random() * 0.5) * (0.7 + 0.4 * clump) });   // a licking strand
    }
    // wisps peeling off the tongue tops: single fine points released high in the flame (never clumped bursts)
    if (Math.random() < dt * 60 * env * lod * clump) { const p = q.p.clone().addScaledVector(q.dir, rnd(0.3)).addScaledVector(q.side, rnd(0.15)); p.y += (0.8 + Math.random() * 1.0) * (0.6 + 0.6 * clump);
      gp.emit(p, new THREE.Vector3(rnd(0.3) + 0.2, 0.9 + Math.random() * 0.9, rnd(0.3)), 0.6 + Math.random() * 0.5, 20.45, 0.018 + Math.random() * 0.01); }
    if (Math.random() < dt * 14 * env * lod) GF.ember(gp, q.p.clone().add(_w.set(rnd(0.25), 0.2 + Math.random() * 1.0, rnd(0.25))), new THREE.Vector3(rnd(0.5), 1.0 + Math.random() * 1.8, rnd(0.5)), 0.9);
    return n;
  }
  update(dt, T) {
    this.time = T; this.sheetMat.uniforms.uTime.value = T; this.tongueMat.uniforms.uTime.value = T;
    const P = this.pts;
    for (let i = P.length - 1; i >= 0; i--) if (T - P[i].t > P[i].life) P.splice(i, 1);
    const n = Math.min(P.length, this.MAXP), MAXT = this.MAXT;
    const [A, B, C] = this.sheetAt.map((a) => a.array), [TA, TB, TC] = this.tongueAt.map((a) => a.array), [DA, DB, DC] = this.distAt.map((a) => a.array);
    let k = 0, j = 0, d = 0;
    for (let i = P.length - n; i < P.length; i++) {
      const q = P[i];
      for (let l = 0; l < LAYERS; l++, k++) {
        const L = LAYER[l], o = k * 4;
        A[o] = q.p.x; A[o + 1] = q.p.y; A[o + 2] = q.p.z; A[o + 3] = q.t;
        B[o] = q.dir.x; B[o + 1] = q.dir.z; B[o + 2] = q.life; B[o + 3] = q.seed;
        C[o] = L[0] + (q.seed % 1 - 0.5) * 0.3; C[o + 1] = L[1]; C[o + 2] = L[2] * (0.85 + 0.3 * ((q.seed * 7.3) % 1)) * (q.hs || 1); C[o + 3] = l;
      }
      { const o = d * 4; d++;   // shimmer sheet: along the line, a little wider, full height
        DA[o] = q.p.x; DA[o + 1] = q.p.y; DA[o + 2] = q.p.z; DA[o + 3] = q.t; DB[o] = q.dir.x; DB[o + 1] = q.dir.z; DB[o + 2] = q.life; DB[o + 3] = q.seed;
        DC[o] = 0; DC[o + 1] = 1.3; DC[o + 2] = 1.0; DC[o + 3] = 0; }
      for (const g of q.tg || []) {
        if (j >= MAXT) break; const o = j * 4; j++;
        TA[o] = q.p.x + q.dir.x * g.a + q.side.x * g.s; TA[o + 1] = q.p.y; TA[o + 2] = q.p.z + q.dir.z * g.a + q.side.z * g.s; TA[o + 3] = q.t + g.dt;
        TB[o] = q.life; TB[o + 1] = g.seed; TB[o + 2] = g.w; TB[o + 3] = g.h;
        TC[o] = g.rate; TC[o + 1] = g.ph; TC[o + 2] = g.mir; TC[o + 3] = Math.atan2(q.dir.z, q.dir.x);
      }
    }
    const up = (ats, cnt) => { for (const a of ats) { a.clearUpdateRanges(); a.addUpdateRange(0, cnt * 4); a.needsUpdate = true; } };
    this.sheet.geometry.instanceCount = k; this.tongue.geometry.instanceCount = j; this.dist.geometry.instanceCount = d; this.live = k;
    this.dist.geometry.setDrawRange(0, d ? this.dist.geometry.index.count : 0);
    if (k) { up(this.sheetAt, k); up(this.tongueAt, j); up(this.distAt, d); }
    if (this.arms) this.arms.update(dt, this.camera);
  }
}
