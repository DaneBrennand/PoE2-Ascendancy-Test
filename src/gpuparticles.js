// GPU particle system: 65,536 particles simulated entirely on the GPU (ping-pong float render targets).
// - CPU only queues spawns each frame (written into a small spawn texture: up to 1024 per frame, ring-buffer slots).
// - Simulation: divergence-free curl field (swirling, dancing motion), buoyancy, drag, gravity per particle kind.
// - Rendering: one Points draw reading the state textures; premultiplied blending so glowing embers add light and
//   abyssal smoke darkens - deep reds stay deep over bright backgrounds.
// kinds: 0 ember (swirling crimson glow), 1 abyss smoke (dark wisps), 2 spark (fast, hot, falls), 3 blood droplet (falls)
import * as THREE from 'three';
import { bitmapTexture } from './texload.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { THEME, GHOST_GLSL, GHOST, ELEMENT, elementRed, gv } from './theme.js';
const f3 = (x) => (+x).toFixed(4);

const W = 256, H = 512, N = W * H, SPAWN = 8192;   // (17:39: 128k - the fine-point stream fields need tens of thousands live)
const QUAD_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const COMMON = /* glsl */`
  uniform sampler2D tPos, tVel, tAttr, tSpawn; uniform float uDt, uTime, uFloor; uniform int uStart, uCount;
  int slot(){ ivec2 c = ivec2(gl_FragCoord.xy); return c.y * ${W} + c.x; }
  int spawnIndex(){ int k = slot() - uStart; if (k < 0) k += ${N}; return k < uCount ? k : -1; }
  // ---- multi-octave curl noise: curl of a vector potential built from 3D gradient noise at three scales
  //      (eddies within eddies; divergence-free, so the flow stays smooth and liquid)
  vec3 hash33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0; }
  float gnoise(vec3 p){ vec3 i = floor(p), f = fract(p); vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(mix(dot(hash33(i), f), dot(hash33(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x),
                   mix(dot(hash33(i + vec3(0,1,0)), f - vec3(0,1,0)), dot(hash33(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
               mix(mix(dot(hash33(i + vec3(0,0,1)), f - vec3(0,0,1)), dot(hash33(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x),
                   mix(dot(hash33(i + vec3(0,1,1)), f - vec3(0,1,1)), dot(hash33(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z); }
  vec3 potential(vec3 p, float t){
    vec3 q = p + vec3(0.0, t * 0.15, 0.0);
    vec3 a = vec3(gnoise(q), gnoise(q + vec3(31.4, 17.1, 9.2)), gnoise(q + vec3(-12.7, 41.3, 23.9)));
    vec3 q2 = q * 2.17 + t * 0.21;
    a += 0.5 * vec3(gnoise(q2 + 5.1), gnoise(q2 + vec3(19.7, 3.3, 47.2)), gnoise(q2 + vec3(7.9, 29.5, -3.1)));
    float f3 = gnoise(q * 4.63 - t * 0.33); a += 0.25 * vec3(f3, -f3, f3 * 0.5);   // fine-scale octave (single channel: cheap)
    return a;
  }
  vec3 curl(vec3 p, float t){
    const float e = 0.1;
    vec3 p0 = potential(p, t), px = potential(p + vec3(e, 0.0, 0.0), t), py = potential(p + vec3(0.0, e, 0.0), t), pz = potential(p + vec3(0.0, 0.0, e), t);
    return vec3((py.z - p0.z) - (pz.y - p0.y), (pz.x - p0.x) - (px.z - p0.z), (px.y - p0.y) - (py.x - p0.x)) / e * 0.6;
  }
  // ---- neighbourhood grid (density + momentum), 64^3 in an 8x8 atlas of 64x64 tiles, following the player
  uniform sampler2D tGrid; uniform vec3 uGMin; uniform float uGSize;
  vec4 gridAt(vec3 p){
    vec3 g = (p - uGMin) / uGSize * 64.0;
    if (any(lessThan(g, vec3(0.5))) || any(greaterThan(g, vec3(63.5)))) return vec4(0.0);
    float z = floor(g.z); float fz = g.z - z;
    vec2 t0 = vec2(mod(z, 8.0), floor(z / 8.0)), t1 = vec2(mod(z + 1.0, 8.0), floor((z + 1.0) / 8.0));
    vec4 a = texture2D(tGrid, (t0 * 64.0 + g.xy) / 512.0), b = texture2D(tGrid, (t1 * 64.0 + g.xy) / 512.0);
    return mix(a, b, fz);
  }
  // cohesion (up the density gradient: particles condense into clumps, ropes and threads) + alignment (match the
  // neighbourhood's average velocity: groups move as coherent streams)
  vec3 flock(vec3 p, vec3 v, float kCoh, float kAli){
    float h = uGSize / 64.0;
    vec4 c = gridAt(p); if (c.a < 0.5) return vec3(0.0);
    vec3 grad = vec3(gridAt(p + vec3(h,0,0)).a - gridAt(p - vec3(h,0,0)).a, gridAt(p + vec3(0,h,0)).a - gridAt(p - vec3(0,h,0)).a, gridAt(p + vec3(0,0,h)).a - gridAt(p - vec3(0,0,h)).a);
    vec3 coh = grad / (c.a + 3.0) * kCoh / h * 0.5;
    vec3 ali = (c.rgb / c.a - v) * kAli;
    return coh + ali;
  }
  // blade attractors (segments hilt->tip) for gather particles
  uniform vec3 uSegA[3]; uniform vec3 uSegB[3]; uniform int uSegN;
  // (23:04) the Arbiter's vortex: centre xz (+ floor y), w = spin (+1 / -1, 0 = none) - the golden wind (4.08) circles it
  uniform vec4 uVortex;
  vec3 nearestOnBlades(vec3 p){
    vec3 best = p; float bd = 1e9;
    for (int i = 0; i < uSegN; i++) { vec3 a = uSegA[i], b = uSegB[i]; vec3 ab = b - a;
      float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-5), 0.0, 1.0); vec3 c = a + ab * t; float d = dot(p - c, p - c); if (d < bd) { bd = d; best = c; } }
    return best; }
  vec3 newVel(vec4 P, vec4 V, vec4 A){
    float kind = A.y; vec3 v = V.xyz; float dt = uDt;
    float age = clamp(1.0 - P.w / max(A.x, 1e-3), 0.0, 1.0);
    // choose field parameters per kind, then evaluate the turbulence exactly once (keeps the compiled shader small)
    float sc = 1.3, ts = 0.9, amp = 2.5, drag = 2.0; vec3 off = vec3(0.0), extra = vec3(0.0);
    if (kind > 22.5) { sc = 1.2; ts = 0.5; amp = 0.8 + age * 1.3; drag = 2.0; off = vec3(23.3); extra = vec3(0.0, -1.4, 0.0);   // blood mist: heavy, sinking, slowly curling
      if (fract(kind) > 0.35) { sc = 0.55; ts = 0.22; amp = 2.4 + age * 2.2; drag = 3.6; off = vec3(41.7); extra = vec3(0.0, -0.12, 0.0); } }   // 23.4 blood streams: a broad slow flow (the 3-octave potential nests the finer curls in it), strong drag so the points ride it as sheets
    else if (kind > 21.5) { sc = 2.2; ts = 1.0; amp = 2.6 + age * 2.0; drag = 1.3; off = vec3(17.3); extra = vec3(0.0, 2.2, 0.0); }                       // flame ember: light, rising, jittering
    else if (kind > 20.5) { sc = 1.1; ts = 0.35; amp = 1.1 + age * 1.2; drag = 2.6; off = vec3(15.7); extra = vec3(0.0, 0.55, 0.0); }        // ghost ember (was a settling frost glitter, 18:27 ghostflame pass): drifts UP like cold fire
    else if (kind > 19.5) { sc = 1.5; ts = 0.5; amp = 2.2 + age * 2.0; drag = 2.0; off = vec3(11.0); extra = vec3(0.0, 1.2, 0.0); if (fract(kind) > 0.3) extra = vec3(0.0, 0.9, 0.0); if (fract(kind) > 0.42) { sc = 2.6; ts = 0.7; amp = 2.8 + age * 1.5; drag = 2.4; off = vec3(29.1); extra = vec3(0.0, 0.45, 0.0); } }   // (18:27 ghostflame: 20.4 / 20.45 rise as cold flame tongues instead of sinking frost vapour)   // 20.45 fine frost mist: a tighter curl field herds the tiny motes into streams and sheets   // 20.4 frost vapour: heavy, rolling low                        // corrupted ash: slow, smouldering, rising
    else if (kind > 18.5) { sc = 3.0; ts = 0.6; amp = 2.4; drag = 4.5; off = vec3(4.4); }                                                    // divine filament: tight streamlines
    else if (kind > 17.5) { sc = 2.8; ts = 1.2; amp = 3.5; drag = 1.6; off = vec3(6.1); extra = vec3(0.0, -7.0, 0.0); }   // holy spark: thrown, crackling, falls                                                    // holy lightning spark: jittering, fast-dying
    else if (kind > 16.5) { sc = 1.2; ts = 0.5; amp = 1.6 + age; drag = 1.4; off = vec3(8.8); extra = vec3(0.0, 1.4, 0.0); }                 // holy mote: drifts up like ash of light
    else if (kind > 15.5) { sc = 1.3; ts = 0.9; amp = 1.3 + age * 2.2; drag = 2.2; off = vec3(12.3); extra = vec3(0.0, 2.3 * (0.4 + age), 0.0); }   // righteous fire (flipbook flame: coherent sway, the sprite carries the licking)
    else if ((kind > 12.5 && kind < 13.5) || kind > 14.5) { sc = 1.05; ts = 0.45; amp = 2.0 + age * 2.4; drag = 1.5; off = vec3(7.7); extra = vec3(0.0, 0.7 + age * 0.6, 0.0); }   // ectoplasm / spirit wisp: slow, curling, lingering
    else if (kind > 11.5 && kind < 12.5) { sc = 1.4; ts = 0.9; amp = 1.5 + age * 2.4; drag = 2.4; off = vec3(3.3); extra = vec3(0.0, 3.2 * (0.4 + age), 0.0); }   // flipbook flame (hellfire / ghostfire)
    else if (kind > 10.5) { sc = 1.7; ts = 1.1; amp = 3.0 + age * 4.0; drag = 2.6; off = vec3(3.3); extra = vec3(0.0, 4.5 * (0.4 + age), 0.0); }   // flame
    else if (kind > 9.5)  { sc = 1.6; ts = 0.4; amp = 1.6; drag = 2.2; off = vec3(9.0); extra = vec3(0.0, 0.2, 0.0); }                     // abyssal shadow
    else if (kind > 8.5)  { sc = 1.4; ts = 0.8; amp = 2.5; drag = 2.4; }                                                                    // drawn to blades
    else if (kind > 7.5)  { sc = 3.0; ts = 0.6; amp = 0.6; drag = 3.0; off = vec3(2.0); }                                                   // arc mote
    else if (kind > 6.5)  { sc = 2.6; ts = 0.9; amp = 7.0; drag = 3.0; off = vec3(5.3); }                                                   // crackle
    else if (kind > 5.5)  { sc = 3.2; ts = 0.5; amp = 3.6; drag = 5.5; off = vec3(1.7); }                                                   // flow filament
    else if (kind > 3.5 && kind < 4.5) { sc = 0.9; ts = 0.4; amp = 1.0 + age * 1.4; drag = 2.6; off = vec3(21.1); extra = vec3(0.0, -0.4, 0.0); }   // dust: heavy, hugging the floor
    if (kind > 20.55 && kind < 20.95) {   // ghostflame.js (18:52): 20.6 flame tongue - a tight fast curl field licks the strand while it rises and accelerates up; 20.75 ember spark - light, flicking up
      if (fract(kind) < 0.7) { sc = 2.6; ts = 1.5; amp = 2.6 + age * 3.2; drag = 3.2; off = vec3(37.1); extra = vec3(0.0, 2.4 + age * 3.0, 0.0); }
      else if (fract(kind) < 0.8) { sc = 1.8; ts = 1.0; amp = 1.8 + age * 1.5; drag = 1.6; off = vec3(43.3); extra = vec3(0.0, 1.6, 0.0); }
      else { sc = 0.6; ts = 0.3; amp = 2.4 + age * 2.6; drag = 3.4; off = vec3(51.3); extra = vec3(0.0, 0.5 + age * 0.9, 0.0); } }   // 20.85 ghostflame stream: the broad nested flow (like the red streams) rolls the points into caustic sheets, rising slowly
    if (kind > 4.2 && kind < 4.3) { sc = 1.6; ts = 0.6; amp = 1.6 + age * 1.6; drag = 2.2; off = vec3(7.3); extra = vec3(0.0, 0.7, 0.0); }   // 4.25 ghostflame wisps off the coated blade (18:27: was cold vapour sinking like dust): rise like cold fire
    if (kind > 4.05 && kind < 4.1) { sc = 1.1; ts = 0.8; amp = 2.8 + age * 3.0; drag = 1.8; off = vec3(31.7); extra = vec3(0.0, 0.05, 0.0); }   // 4.07 wind: light, carried by a smooth curl flow into coherent swirling gusts
    // 4.08 golden wind inside the vortex: held on its circle (steered toward the swirl's own tangential flow), a gentle curl on top
    if (kind > 4.075 && kind < 4.1 && abs(uVortex.w) > 0.5) {
      vec2 rel = P.xz - uVortex.xz; float r = length(rel);
      if (r < 18.0 && r > 0.3) { vec2 tg = vec2(-rel.y, rel.x) / r * uVortex.w; float vt = 7.0 + max(0.0, P.y - uVortex.y) * 0.55;
        vec2 want = tg * vt - rel / r * 0.5; v.xz = mix(v.xz, want, 1.0 - exp(-4.0 * dt)); amp = 1.1; drag = 0.4; }
    }
    else if (kind > 2.5 && kind < 3.5) { v += vec3(0.0, -9.8, 0.0) * dt; v *= exp(-(fract(kind) > 0.1 ? 1.1 : 0.4) * dt); return v; }   // blood; 3.25 hot metal spark (ballistic, a little air drag)
    if (kind > 12.1 && kind < 12.5) { amp = 0.25; drag = 9.0; extra = vec3(0.0, 0.5, 0.0); }   // 12.25: a flame clinging to a burning surface (the Ascension's outfit): licks in place, never travels - only its embers drift
    if (kind > 8.5 && kind < 9.5) {   // liquid inflow: damped spring toward the nearest blade point, turbulence strongest far out
      vec3 to = nearestOnBlades(P.xyz) - P.xyz; float d = length(to);
      v += to * (14.0 / (0.25 + d)) * dt; amp += d * 2.0; drag += 6.0 / (0.3 + d);
    }
    float kc = 0.0, ka = 0.0;
    if (kind > 20.5) { kc = 0.0; ka = 0.0; } else if (kind > 15.5 && kind < 16.5) { kc = 0.6; ka = 0.7; } else if (kind > 11.5 && kind < 12.5) { kc = 0.8; ka = 0.8; } else if (kind > 15.5) { kc = kind > 18.5 && kind < 19.5 ? 3.5 : 2.0; ka = 1.2; } else if (kind > 10.5) { kc = 2.6; ka = 1.4; } else if (kind > 9.5) { kc = 2.0; ka = 1.0; } else if (kind > 8.5) { kc = 6.0; ka = 3.0; }
    else if (kind > 7.5) { kc = 0.0; ka = 0.0; } else if (kind > 6.5) { kc = 4.0; ka = 2.2; } else if (kind > 5.5) { kc = 3.5; ka = 1.8; }
    if (kc + ka > 0.0) v += flock(P.xyz, v, kc, ka) * dt;
    v += curl(P.xyz * sc + off, uTime * ts) * amp * dt + extra * dt;
    v *= exp(-drag * dt);
    return v;
  }`;

const GP_OLD = typeof location !== 'undefined' && /[?&]gpold\b/.test(location.search);
export class GPUParticles {
  get forceRed() { return ELEMENT.force; }
  set forceRed(v) { ELEMENT.force = v; }
  constructor(renderer, scene) {
    this.renderer = renderer; this.head = 0; this.time = 0; this.enabled = true;
    // (perf 18:24) the LIVE window of the ring: spawns are written at the head and a slot is only reused once the ring wraps,
    // so every living particle sits in one contiguous stretch [oldest live spawn batch, head). The simulation passes, the
    // neighbourhood splat and every draw touch only that stretch (dead slots draw nothing anyway): identical result, a
    // fraction of the work when few particles are alive.
    this.uBase = { value: 0 }; this.absHead = 0; this.batches = []; this._frameLife = 0; this.liveCount = 0;
    const opt = { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false };
    this.rt = [0, 1].map(() => ({ pos: new THREE.WebGLRenderTarget(W, H, opt), vel: new THREE.WebGLRenderTarget(W, H, opt), attr: new THREE.WebGLRenderTarget(W, H, opt) }));
    this.cur = 0;
    this.spawnData = new Float32Array(SPAWN * 3 * 4);
    this.spawnTex = new THREE.DataTexture(this.spawnData, SPAWN, 3, THREE.RGBAFormat, THREE.FloatType);
    this.spawnTex.minFilter = this.spawnTex.magFilter = THREE.NearestFilter; this.spawnTex.needsUpdate = true;
    this.count = 0;
    this.seg = { uSegA: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] }, uSegB: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] }, uSegN: { value: 0 } };
    this.grid = { tGrid: { value: null }, uGMin: { value: new THREE.Vector3() }, uGSize: { value: 14 } };
    this.vortex = { uVortex: { value: new THREE.Vector4(0, 0, 0, 0) } };
    const uni = () => ({ ...this.grid, ...this.vortex, tPos: { value: null }, tVel: { value: null }, tAttr: { value: null }, tSpawn: { value: this.spawnTex }, uDt: { value: 0 }, uFloor: { value: 0 }, uTime: { value: 0 }, uStart: { value: 0 }, uCount: { value: 0 }, ...this.seg });
    this.posQ = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: uni(), vertexShader: QUAD_VS, fragmentShader: COMMON + `
      void main(){ int k = spawnIndex(); ivec2 c = ivec2(gl_FragCoord.xy);
        if (k >= 0) { gl_FragColor = texelFetch(tSpawn, ivec2(k, 0), 0); return; }
        vec4 P = texelFetch(tPos, c, 0); if (P.w <= 0.0) { gl_FragColor = vec4(0.0, -999.0, 0.0, 0.0); return; }
        vec4 V = texelFetch(tVel, c, 0); vec4 A = texelFetch(tAttr, c, 0);
        vec3 p = P.xyz + V.xyz * uDt;   // integrate with the velocity solved last pass (curl evaluated once per particle)
        if (A.y > 2.5 && A.y < 3.5 && p.y < uFloor + 0.02) p.y = uFloor + 0.02;   // (3.25 sparks: bounce in the velocity pass)
        if (A.y > 17.5 && A.y < 18.5 && p.y < uFloor + 0.01) p.y = uFloor + 0.01;
        gl_FragColor = vec4(p, P.w - uDt); }` }));
    this.velQ = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: uni(), vertexShader: QUAD_VS, fragmentShader: COMMON + `
      void main(){ int k = spawnIndex(); ivec2 c = ivec2(gl_FragCoord.xy);
        if (k >= 0) { gl_FragColor = texelFetch(tSpawn, ivec2(k, 1), 0); return; }
        vec4 P = texelFetch(tPos, c, 0); if (P.w <= 0.0) { gl_FragColor = vec4(0.0); return; }
        vec4 V = texelFetch(tVel, c, 0); vec4 A = texelFetch(tAttr, c, 0);
        vec3 v = newVel(P, V, A); bool hotSpark = A.y > 3.1 && A.y < 3.4;
        if (A.y > 2.5 && A.y < 3.5 && !hotSpark && P.y < uFloor + 0.03) v = vec3(0.0);
        if (hotSpark && P.y < uFloor + 0.025 && v.y < 0.0) v = vec3(v.x * 0.5, -v.y * 0.3, v.z * 0.5);   // hot sparks skip off the floor
        if (A.y > 17.5 && A.y < 18.5 && P.y < uFloor + 0.015 && v.y < 0.0) v = vec3(v.x * 0.55, -v.y * 0.35, v.z * 0.55);   // sparks bounce off the floor
        gl_FragColor = vec4(v, V.w); }` }));
    this.attrQ = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: uni(), vertexShader: QUAD_VS, fragmentShader: COMMON + `
      void main(){ int k = spawnIndex(); ivec2 c = ivec2(gl_FragCoord.xy);
        if (k >= 0) { vec4 s0 = texelFetch(tSpawn, ivec2(k, 0), 0); vec4 s2 = texelFetch(tSpawn, ivec2(k, 2), 0); vec4 s1 = texelFetch(tSpawn, ivec2(k, 1), 0);
          gl_FragColor = vec4(s0.w, s1.w, s2.x, s2.y); return; }   // maxLife, kind, size, seed
        gl_FragColor = texelFetch(tAttr, c, 0); }` }));
    // clear state
    const r = renderer; const prev = r.getRenderTarget();
    for (const s of this.rt) for (const t of [s.pos, s.vel, s.attr]) { r.setRenderTarget(t); r.setClearColor(0x000000, 0); r.clear(); }
    r.setRenderTarget(prev);
    // neighbourhood grid: splat every live field particle (velocity, count) into the atlas, then blur it
    const gopt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.gridRT = new THREE.WebGLRenderTarget(512, 512, gopt); this.gridRT2 = new THREE.WebGLRenderTarget(512, 512, gopt);
    const sg = new THREE.BufferGeometry(); const sref = new Float32Array(N * 2); for (let i = 0; i < N; i++) { sref[i * 2] = (i % W + 0.5) / W; sref[i * 2 + 1] = (Math.floor(i / W) + 0.5) / H; }
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); sg.setAttribute('aRef', new THREE.BufferAttribute(sref, 2));
    this.splatMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { tPos: { value: null }, tVel: { value: null }, tAttr: { value: null }, uGMin: this.grid.uGMin, uGSize: this.grid.uGSize, uBase: this.uBase },
      vertexShader: `uniform sampler2D tPos, tVel, tAttr; uniform vec3 uGMin; uniform float uGSize; varying vec4 vV;
        uniform int uBase;
        vec2 _sRef(){ int i = gl_VertexID + uBase; i -= (i / ${N}) * ${N}; return (vec2(float(i - (i / ${W}) * ${W}), float(i / ${W})) + 0.5) / vec2(${W}.0, ${H}.0); }
        #define aRef _sRef()
        void main(){ vec4 P = texture2D(tPos, aRef); vec4 A = texture2D(tAttr, aRef);
          gl_PointSize = 1.0;
          if (P.w <= 0.0 || A.y < 5.5 || (A.y > 7.5 && A.y < 8.5)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vV = vec4(0.0); return; }
          vec3 g = (P.xyz - uGMin) / uGSize * 64.0;
          if (any(lessThan(g, vec3(0.0))) || any(greaterThanEqual(g, vec3(64.0)))) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vV = vec4(0.0); return; }
          float z = floor(g.z); vec2 tile = vec2(mod(z, 8.0), floor(z / 8.0));
          vec2 uv = (tile * 64.0 + floor(g.xy) + 0.5) / 512.0;
          gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
          vV = vec4(texture2D(tVel, aRef).xyz, 1.0); }`,
      fragmentShader: 'varying vec4 vV; void main(){ gl_FragColor = vV; }' });
    this.splatPts = new THREE.Points(sg, this.splatMat); this.splatPts.frustumCulled = false; this.splatScene = new THREE.Scene(); this.splatScene.add(this.splatPts);
    this.splatCam = new THREE.Camera();
    this.gBlur = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tIn: { value: null } }, vertexShader: QUAD_VS,
      fragmentShader: `uniform sampler2D tIn; varying vec2 vUv;
        void main(){ vec2 px = vec2(1.0 / 512.0); vec2 tile = floor(vUv * 8.0); vec2 lo = (tile * 64.0 + 0.5) / 512.0, hi = (tile * 64.0 + 63.5) / 512.0;
          vec4 c = vec4(0.0); float w = 0.0;
          for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { float k = exp(-float(i * i + j * j) / 3.0); c += texture2D(tIn, clamp(vUv + vec2(float(i), float(j)) * px, lo, hi)) * k; w += k; }
          gl_FragColor = c / w * 2.2; }` }));
    // render: instanced streaks stretched along each particle's velocity (fluid strands, not round sprites)
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    const ref = new Float32Array(N * 2); for (let i = 0; i < N; i++) { ref[i * 2] = (i % W + 0.5) / W; ref[i * 2 + 1] = (Math.floor(i / W) + 0.5) / H; }
    g.setAttribute('aRef', new THREE.InstancedBufferAttribute(ref, 2)); g.instanceCount = N;
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { uBase: this.uBase, uSharp: { value: 0 }, uThemeRed: THEME.uThemeRed, uReady: THEME.uReady, tPos: { value: null }, tVel: { value: null }, tAttr: { value: null }, uAspect: { value: 1 }, uTime: { value: 0 }, uPx: { value: 0.002 }, tDepth: { value: null }, uScreen: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.05 }, uFar: { value: 600 } },
      vertexShader: `uniform sampler2D tPos, tVel, tAttr; uniform float uAspect, uPx, uThemeRed, uSharp;
        uniform int uBase;
        vec2 _pRef(){ int i = gl_InstanceID + uBase; i -= (i / ${N}) * ${N}; return (vec2(float(i - (i / ${W}) * ${W}), float(i / ${W})) + 0.5) / vec2(${W}.0, ${H}.0); }
        #define aRef _pRef()
        uniform float uReady;
        ${GHOST_GLSL}
        varying vec4 vCol; varying vec2 vUv; varying float vKind; varying float vSeed; varying float vAge; varying float vAgeK;
        void main(){
          vec4 P = texture2D(tPos, aRef); vec4 V = texture2D(tVel, aRef); vec4 A = texture2D(tAttr, aRef);
          if (P.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float age = clamp(1.0 - P.w / max(A.x, 1e-3), 0.0, 1.0); float kind = A.y; float formRed = step(0.5, A.w); float seed = fract(A.w * 2.0);
          if ((kind > 11.5 && kind < 12.5) || (kind > 13.5 && kind < 14.5) || (kind > 15.5 && kind < 16.5) || (kind > 17.5 && kind < 18.5) || (kind > 21.5 && kind < 22.5)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec4(0.0); return; }   // flames + embers: FLAME_VS
          if (((kind > 7.5 && kind < 8.5) || (kind > 3.1 && kind < 3.4) || (kind > 23.35 && kind < 23.5) || (kind > 20.55 && kind < 20.95)) != (uSharp > 0.5)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec4(0.0); return; }   // streak kind 8 and the hot metal sparks render in the crisp pass
          float fadeIn = smoothstep(0.0, 0.08, age), fadeOut = 1.0 - smoothstep(0.5, 1.0, age);
          float size = A.z; float stretch; vec3 c; float a;
          if (kind < 0.5) {        // ember: tiny glowing mote, twinkles, cools from hot crimson to deep red as it drifts
            c = mix(vec3(1.4, 0.1, 0.03), vec3(0.7, 0.0, 0.01), smoothstep(0.0, 0.5, age)) * (0.7 + 0.6 * fract(sin(seed * 91.0 + age * 40.0) * 43758.5));
            a = 0.85 * fadeIn * fadeOut; stretch = 0.012;
          } else if (kind < 1.5) { // abyssal filament: thin dark tendril that curls through the air
            c = vec3(0.02, 0.0, 0.003); a = 0.4 * fadeIn * fadeOut; stretch = 0.45;
          } else if (kind < 2.5) { // spark: razor-thin hot streak, bright head, motion-stretched tail
            c = mix(vec3(1.9, 0.32, 0.1), vec3(1.0, 0.0, 0.02), smoothstep(0.0, 0.6, age)); a = 0.9 * fadeOut; stretch = 0.07;
          } else if (kind < 3.5 && fract(kind) > 0.1) { // 3.25 hot metal spark (blade on stone): white-yellow -> orange -> dull red,
            // a short shutter-length streak (one 1/90 s of travel), dying out fast; physical, the same in every form
            float tw = 0.75 + 0.25 * fract(sin(seed * 71.0 + floor(age * 30.0)) * 4375.5);
            c = mix(vec3(2.6, 1.7, 0.75), vec3(2.0, 0.6, 0.12), smoothstep(0.0, 0.35, age));
            c = mix(c, vec3(0.6, 0.08, 0.02), smoothstep(0.35, 0.9, age)) * tw;
            a = (1.0 - smoothstep(0.55, 1.0, age)); stretch = 0.011;
          } else if (kind < 3.5) { // blood
            c = vec3(0.45, 0.0, 0.02) + vec3(0.4, 0.01, 0.02) * (1.0 - age); a = 0.85 * fadeOut; stretch = 0.05;
          } else if (kind < 4.5) { // dust / rock smoke: pale warm grey, billowing out and thinning (reads on a dark floor)
            c = fract(kind) > 0.35 ? vec3(0.30, 0.245, 0.15) * (1.0 - 0.3 * age) : fract(kind) > 0.1 ? ${gv(0.40, 0.64, 0.68)} * (1.0 - 0.45 * age) : vec3(0.24, 0.225, 0.21) * (1.0 - 0.3 * age); a = smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.2, 1.0, age)) * 0.42; stretch = 0.3; size *= 1.0 + age * 1.2;   // (alpha/stretch restored: a comment had swallowed them since 081de97)   // 4.4: chaff / straw dust out of a struck training dummy   // 4.25: frost vapour off a frost-coated blade (pale bone-form cyan, sinks like dust) a = smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.2, 1.0, age)) * 0.42; stretch = 0.3; size *= 1.0 + age * 1.2;   // velocity-stretched wisp, noise-eroded strand (never a puff) stretch = 0.02; size *= 0.8 + age * 1.6;
            if (fract(kind) > 0.2 && fract(kind) < 0.3) { c = mix(${gv(0.9, 1.5, 1.6)}, ${gv(0.12, 0.5, 0.58)}, smoothstep(0.0, 0.5, age)) * 0.6 * (0.75 + 0.25 * sin(age * 29.0 + seed * 31.0)); a = smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.35, 1.0, age)) * 0.8; stretch = 0.02; size *= 0.16; }   // 4.25 (18:27): fine flickering ghostflame points, not a pale vapour wisp
            if (fract(kind) > 0.005 && fract(kind) < 0.02) { stretch = 0.008; a *= 0.8; }   // 4.015: the Revert's grey ash flecks curling in - soft motes, never velocity sticks (PC strip 15:20: read as straight grey streaks)
            if (fract(kind) > 0.02 && fract(kind) < 0.1) {   // the human World Splitter's wind blast (windblast.js): 4.03 stone dust rolled out along the floor, 4.07 pale air swept down the cut - soft noise-eroded wisps, low alpha, accumulating into a field
              bool airS = fract(kind) > 0.05;
              float shim = 0.85 + 0.15 * sin(seed * 61.0 + age * 5.0);   // 4.07 wind: a slow soft breathing (no glitter flicker)
              c = airS ? vec3(0.62, 0.64, 0.66) * (1.0 - 0.3 * age) * shim : vec3(0.27, 0.25, 0.225) * (1.0 - 0.3 * age);
              a = smoothstep(0.0, airS ? 0.15 : 0.06, age) * (1.0 - smoothstep(airS ? 0.3 : 0.35, 1.0, age)) * (airS ? 0.03 * shim : 0.12);
              stretch = 0.012; size *= airS ? 0.8 + age * 1.4 : 1.0 + age * 1.8;   // soft motes, never stretched into sticks
              // 4.08: golden holy wind (the Arbiter's vortex, 23:04) - the same soft gusting air, lit gold from within
              if (fract(kind) > 0.075) { c = mix(vec3(2.0, 1.45, 0.62), vec3(1.25, 0.62, 0.16), smoothstep(0.0, 0.7, age)) * shim; a = smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.35, 1.0, age)) * 0.3 * shim; stretch = 0.06; size *= 0.7; }
            }
          } else if (kind < 5.5) { c = vec3(0.0); a = 0.0; stretch = 0.0;
          } else if (kind > 22.5) { // blood mist (the ascension's gore burst): a fine arterial-red spray that billows, darkens and sinks
            c = mix(vec3(0.09, 0.003, 0.005), vec3(0.025, 0.002, 0.003), smoothstep(0.0, 0.35, age)); if (fract(kind) > 0.1) c *= 0.3;   // 23.25: the revert's in-swirling blood mist - darker still (self-lit: it read as glowing crimson in a dark room)
            a = smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(0.25, 1.0, age)) * 1.6;   // dark arterial, never a pink glow stretch = 0.02; size *= 0.8 + age * 1.2;
            if (fract(kind) > 0.35) {   // 23.4: Berserk-ready blood streams (bone form): very fine crisp points (~1-2 px, full-res pass) riding the flow
              // in sheets - density makes the colour; deep crimson cooling to near-black red, a few sparse brighter glints
              float gl = step(0.965, fract(seed * 91.7));
              // (15:39) born as ghostflame (the bone form's own fire) and cooling into deep blood red as they age and fall away,
              // so the Berserk-ready streams grow out of the cyan instead of a separate red layer; in Berserk itself (formRed) born red
              float rk = max(formRed, smoothstep(0.06, 0.42, age));
              // (user 20:58) the young ghostflame is the bright part - a saturated spring-green, not a pale cyan that piles up
              // to white where the sheets are dense - and the turn to blood passes through a darker step (green + red
              // overlapping additively read as a hot white band in the middle)
              vec3 cyan = vec3(${GHOST.mid.map(f3).join(', ')}) * 0.5 * (1.0 + gl * 1.2);
              vec3 blood = mix(vec3(0.34, 0.004, 0.0), vec3(0.07, 0.0, 0.002), smoothstep(0.35, 0.85, age)) * (1.0 + gl * 2.2);
              c = mix(cyan, blood, rk) * (1.0 - 1.6 * rk * (1.0 - rk));
              if (fract(kind) > 0.43) c = mix(${gv(0.7, 1.9, 2.1)}, ${gv(0.08, 0.6, 0.7)}, smoothstep(0.0, 0.7, age)) * 0.55 * (1.0 + gl * 1.6);   // 23.45: the same fine points in frost cyan (bone beam's charge along the blade)
              a = smoothstep(0.0, 0.06, age) * (1.0 - smoothstep(0.45, 1.0, age)); stretch = 0.0; }
          } else if (kind > 20.55 && kind < 20.95) { // ghostflame.js: 20.6 flame tongue / 20.75 ember spark - colour by age: mint-white core -> aqua body -> deep emerald edge (Berserk-born: the red twin)
            if (fract(kind) > 0.8) {   // 20.85: fine ghostflame stream points - density makes the colour; hot aqua cooling to deep emerald, sparse glints
              float gl = step(0.97, fract(seed * 91.7));
              c = mix(vec3(${GHOST.hot.map(f3).join(', ')}), vec3(${GHOST.mid.map(f3).join(', ')}) * 0.8, smoothstep(0.0, 0.3, age)); c = mix(c, vec3(${GHOST.deep.map(f3).join(', ')}), smoothstep(0.45, 1.0, age));
              c = mix(c, vec3(1.0, 0.04, 0.03), formRed) * 0.24 * (1.0 + gl * 2.5); a = smoothstep(0.0, 0.06, age) * (1.0 - smoothstep(0.45, 1.0, age)); stretch = 0.0;
            } else {
            bool emb = fract(kind) > 0.7; float tw = 0.75 + 0.25 * sin(age * 37.0 + seed * 53.0) * sin(age * 11.0 + seed * 19.0);
            vec3 gc = mix(vec3(${GHOST.hot.map(f3).join(', ')}), vec3(${GHOST.mid.map(f3).join(', ')}), smoothstep(0.0, 0.3, age)); gc = mix(gc, vec3(${GHOST.deep.map(f3).join(', ')}) * 1.4, smoothstep(0.4, 1.0, age));
            vec3 rc = mix(vec3(2.2, 0.55, 0.3), vec3(1.1, 0.02, 0.02), smoothstep(0.0, 0.3, age)); rc = mix(rc, vec3(0.25, 0.0, 0.01), smoothstep(0.4, 1.0, age));
            c = mix(gc, rc, formRed) * (emb ? 1.1 * step(0.25, tw) : 0.3) * tw;
            a = smoothstep(0.0, emb ? 0.02 : 0.06, age) * (1.0 - smoothstep(emb ? 0.5 : 0.35, 1.0, age)); stretch = 0.02; }
          } else if (kind > 20.5) { // ghost ember (18:27: was an ice-white twinkling frost glint): a cold flame flicker - mint-white heart, aqua-green body, dying to deep emerald
            float tw = 0.7 + 0.3 * sin(age * 31.0 + seed * 40.0) * sin(age * 13.0 + seed * 17.0);   // smooth flame flicker (no stepped glitter)
            c = mix(mix(mix(${gv(2.7, 3.2, 3.3)}, ${gv(0.25, 1.45, 1.6)}, smoothstep(0.0, 0.35, age)), ${gv(0.04, 0.45, 0.52)}, smoothstep(0.45, 1.0, age)), mix(mix(vec3(2.2, 0.5, 0.3), vec3(1.2, 0.03, 0.02), smoothstep(0.0, 0.35, age)), vec3(0.3, 0.0, 0.01), smoothstep(0.45, 1.0, age)), formRed) * 0.24 * tw;   // (00:41: red twin)
            a = smoothstep(0.0, 0.1, age) * (1.0 - smoothstep(0.45, 1.0, age)); stretch = 0.02;
          } else if (kind > 19.5 && fract(kind) > 0.42) { // 20.45: fine ghostflame wisps (the ghostflame nova, X nova): many tiny low-alpha points that the curl field herds into rolling streams - never puffs
            c = mix(mix(${gv(1.1, 1.7, 1.8)}, ${gv(0.2, 0.48, 0.55)}, smoothstep(0.0, 0.6, age)), mix(vec3(1.7, 0.12, 0.08), vec3(0.42, 0.0, 0.015), smoothstep(0.0, 0.6, age)), formRed) * 0.3 * (0.75 + 0.25 * sin(age * 23.0 + seed * 29.0)); a = smoothstep(0.0, 0.1, age) * (1.0 - smoothstep(0.35, 1.0, age)) * 0.55; stretch = 0.02;   // (18:27: no longer swells like mist)
          } else if (kind > 19.5 && fract(kind) > 0.3) { // 20.4: ghostflame tongues licking up off a bone-form detonation (18:27: was a puffy sinking 'freezing vapour' - now fine points, emitted ~4x denser)
            c = mix(mix(${gv(0.9, 1.5, 1.6)}, ${gv(0.18, 0.42, 0.48)}, smoothstep(0.0, 0.5, age)), mix(vec3(1.5, 0.1, 0.07), vec3(0.38, 0.0, 0.014), smoothstep(0.0, 0.5, age)), formRed) * 0.5 * (0.75 + 0.25 * sin(age * 27.0 + seed * 33.0)); a = smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.35, 1.0, age)) * 0.7; stretch = 0.02; size *= 0.14;
          } else if (kind > 19.5) { // corrupted ash: the holy fire's residue - dark umber-red smoke with a dying ember glint
            c = mix(fract(kind) > 0.1 ? vec3(1.6, 0.07, 0.05) : vec3(1.6, 0.42, 0.08), vec3(0.06, 0.012, 0.006), smoothstep(0.0, 0.3, age)) * 0.3;   // 20.25: a Berserk burn mark's smoke - its glint is the Berserk red a = smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.45, 1.0, age)); stretch = 0.02; size *= 0.9 + age * 2.6;
          } else if (kind > 18.5) { // divine filament: white-gold thread of light (dense streams add up into searing beams)
            float flick = 0.75 + 0.5 * fract(sin(seed * 131.0) * 4375.5);
            c = mix(vec3(3.2, 2.8, 2.2), vec3(2.2, 1.25, 0.32), smoothstep(0.0, 0.4, age)) * flick * 0.24; c = mix(c, vec3(0.6, 0.12, 0.04), smoothstep(0.6, 1.0, age));
            if (fract(kind) > 0.1) { c = mix(${gv(2.5, 3.1, 3.2)}, ${gv(0.3, 1.5, 1.65)}, smoothstep(0.0, 0.4, age)) * flick * 0.24; c = mix(c, ${gv(0.04, 0.3, 0.36)}, smoothstep(0.6, 1.0, age)); }   // 19.25: frost filament (the Lunging Strike's lance) - white-cyan cooling to glacial cyan
            a = fadeIn * (1.0 - smoothstep(0.4, 1.0, age)); stretch = 0.03;
          } else if (kind > 17.5) { // holy lightning spark: blue-white flicker, cooling to gold
            float fz = step(0.3, fract(sin(seed * 51.3 + floor(age * 50.0 + seed * 7.0) * 17.7) * 43758.5));
            c = mix(vec3(2.6, 2.9, 3.6), vec3(2.4, 1.6, 0.5), smoothstep(0.0, 0.45, age)) * (0.25 + 0.75 * fz) * 0.4;
            a = fadeIn * (1.0 - smoothstep(0.25, 1.0, age)); stretch = 0.04;
          } else if (kind > 16.5) { // holy mote: soft gold-white ash of light, slowly fading
            c = mix(vec3(3.0, 2.4, 1.5), vec3(1.6, 0.75, 0.18), smoothstep(0.0, 0.6, age)) * 0.2 * (0.6 + 0.8 * fract(sin(seed * 77.0) * 4375.5));
            a = smoothstep(0.0, 0.15, age) * (1.0 - smoothstep(0.5, 1.0, age)); stretch = 0.02;
          } else if (kind > 15.5) { // righteous fire: white-hot sacred core -> gold -> amber -> a corrupted crimson edge -> ash smoke
            vec3 hot = vec3(4.4, 4.0, 3.2), gold = vec3(3.2, 1.9, 0.5), amber = vec3(1.9, 0.62, 0.08), crim = vec3(0.9, 0.06, 0.03), ash = vec3(0.03, 0.012, 0.008);
            c = mix(hot, gold, smoothstep(0.0, 0.12, age)); c = mix(c, amber, smoothstep(0.16, 0.38, age)); c = mix(c, crim, smoothstep(0.38, 0.6, age)); c = mix(c, ash, smoothstep(0.58, 0.82, age));
            c *= 0.34; a = smoothstep(0.0, 0.06, age) * (1.0 - smoothstep(0.62, 1.0, age)); stretch = 0.03; size *= 0.85 + age * 2.8;
          } else if ((kind > 12.5 && kind < 13.5) || (kind > 14.5 && kind < 15.5)) { // ectoplasm / spirit wisp (15 = the same wisp, never re-themed: blood red) (authored red, re-lit as ghost cyan): a pale core thread that sours into shadow
            c = mix(vec3(2.2, 0.35, 0.22), vec3(0.95, 0.02, 0.03), smoothstep(0.0, 0.3, age)); c = mix(c, vec3(0.03, 0.0, 0.005), smoothstep(0.5, 0.95, age));
            c *= 0.3 * (0.7 + 0.6 * fract(sin(seed * 91.7) * 4375.5)); a = smoothstep(0.0, 0.18, age) * (1.0 - smoothstep(0.55, 1.0, age)); stretch = 0.06; size *= 0.9 + age * 2.4;
            if (fract(kind) > 0.1) { stretch = 0.016; size *= 1.7; c *= 0.55; }   // 13.25 / 15.25: the skull's eye wisps - a soft rising veil, wider and dimmer, barely stretched (thin fast strands read as streaks off the head)
          } else if (kind > 11.5) { // demonic flame wall: brief hot red-white root, deep blood-red body, burning out into black smoke
            vec3 hot = vec3(3.4, 0.9, 0.5), red = vec3(1.45, 0.03, 0.02), deep = vec3(0.32, 0.0, 0.01), smoke = vec3(0.018, 0.0, 0.004);
            c = mix(hot, red, smoothstep(0.0, 0.14, age)); c = mix(c, deep, smoothstep(0.25, 0.55, age)); c = mix(c, smoke, smoothstep(0.5, 0.78, age));
            c *= 0.42; a = smoothstep(0.0, 0.06, age) * (1.0 - smoothstep(0.62, 1.0, age)); stretch = 0.03; size *= 0.9 + age * 3.0;   // a real wall of fire: bright, full-bodied
          } else if (kind > 10.5) { // flame: white-hot core -> orange -> deep blood red, swelling as it burns out
            vec3 hot = vec3(5.0, 3.0, 1.4), orange = vec3(3.2, 0.75, 0.12), red = vec3(1.3, 0.04, 0.02), ember = vec3(0.25, 0.0, 0.01);
            if (fract(kind) > 0.1) { hot = vec3(5.0, 1.1, 0.9); orange = vec3(3.0, 0.14, 0.1); }   // 11.25: a Berserk burn mark's ember - red-based, never orange
            c = mix(hot, orange, smoothstep(0.0, 0.18, age)); c = mix(c, red, smoothstep(0.18, 0.5, age)); c = mix(c, ember, smoothstep(0.5, 1.0, age));
            c *= 0.16; a = smoothstep(0.0, 0.06, age) * (1.0 - smoothstep(0.45, 1.0, age)); stretch = 0.03; size *= 0.7 + age * 2.6;
          } else if (kind > 9.5) { // abyssal shadow: near-black with a faint blood undertone; it darkens what's behind
            c = vec3(0.025, 0.0, 0.004); a = smoothstep(0.0, 0.2, age) * (1.0 - smoothstep(0.4, 1.0, age)) * 0.5; stretch = 0.02;
            if (fract(kind) > 0.3) { c = vec3(0.003, 0.0025, 0.004); a *= 1.3; }   // 10.4: the isometric cut's smoke (occlusion.js): black, like the cut face
          } else if (kind > 8.5) { // drawn-in stream: dim far out, building to hot blood red as it converges on the blade
            c = mix(vec3(0.3, 0.0, 0.01), vec3(1.5, 0.03, 0.025), smoothstep(0.2, 1.0, age)) * 0.2;
            a = smoothstep(0.0, 0.25, age) * (1.0 - smoothstep(0.88, 1.0, age)); stretch = 0.03;
          } else if (kind > 7.5) { // arc mote: thin streak aligned with the swing arc, hot at first, cooling to crimson
            c = mix(vec3(2.0, 0.3, 0.16), vec3(0.8, 0.01, 0.03), smoothstep(0.0, 0.4, age)) * 0.3 * (0.7 + 0.6 * fract(sin(seed * 113.0) * 4375.5));
            a = fadeIn * (1.0 - smoothstep(0.35, 1.0, age)); stretch = 0.05;
          } else if (kind > 6.5) { // crackle: hot core colour cooling to crimson, fizzling (random flicker as it burns out)
            float fz = step(0.35, fract(sin(seed * 71.3 + floor(age * 40.0 + seed * 9.0) * 13.7) * 43758.5));
            c = mix(vec3(2.4, 0.16, 0.08), vec3(0.75, 0.0, 0.02), smoothstep(0.0, 0.35, age)) * (0.25 + 0.75 * fz) * 0.35;   // deep abyssal red, fizzling
            a = fadeIn * (1.0 - smoothstep(0.3, 1.0, age)); stretch = 0.02;
          } else {                 // flow filament: a tiny hot mote streaked along its streamline; dense regions add up into glowing threads
            float flick = 0.75 + 0.5 * fract(sin(seed * 113.0) * 4375.5);
            c = mix(vec3(2.2, 0.32, 0.18), vec3(0.85, 0.01, 0.03), smoothstep(0.0, 0.35, age)) * flick * 0.22;   // faint alone, bright only where streams converge
            c = mix(c, vec3(0.35, 0.0, 0.015), smoothstep(0.55, 1.0, age));
            a = fadeIn * (1.0 - smoothstep(0.4, 1.0, age)); stretch = 0.02;
          }
          vCol = kind > 20.8 && kind < 20.95 ? vec4(c * a, a * 0.08) : kind > 20.55 && kind < 20.95 ? vec4(c * a, a * 0.04) : kind > 23.35 && kind < 23.5 ? vec4(c * a, a * (fract(kind) > 0.43 ? 0.08 : mix(0.08, 0.5, max(formRed, smoothstep(0.06, 0.42, age))))) : kind > 22.5 ? vec4(c * a, a) : ((kind > 5.5 && kind < 9.5) || (kind > 16.5 && kind < 19.5) || (kind > 20.5 && kind < 21.5)) ? vec4(c * a, a * 0.06) : (kind > 15.5 && kind < 16.5) || kind > 19.5 ? vec4(c * a, a * mix(0.18, 0.8, smoothstep(0.45, 0.8, age))) : kind > 11.5 ? vec4(c * a, a * mix(0.22, 0.85, smoothstep(0.45, 0.8, age))) : kind > 10.5 ? vec4(c * a, a * 0.1) : vec4(c * a, a);   // filaments are (almost) purely additive
          if (kind > 3.1 && kind < 3.4) vCol.a *= 0.08;   // hot sparks add light (almost no occlusion)
          // golden wind glows (adds light, hardly occludes)
          if (kind > 4.075 && kind < 4.1) vCol.a *= 0.15;
          vKind = kind; vAgeK = age; vSeed = seed; vAge = age;
          if ((kind < 2.5 || kind > 4.5) && kind < 13.5) vCol.rgb = ghostify(vCol.rgb, 1.0 - formRed);   // (17:39: no longer leaves 30 % of the arc motes red when Berserk is ready - read as a pink streak on the bone slices)   // per-particle element (stamped at birth); kind 14/15 = always red   // bone form: ghostfire cyan (blood stays blood)
          float vl = length(V.xyz); vec3 vdir = vl > 0.05 ? V.xyz / vl : vec3(0.0, 1.0, 0.0);
          bool smoky = (kind > 9.5 && kind < 10.5) || (kind > 19.5 && kind < 20.35) || (kind > 22.5 && fract(kind) < 0.1);   // (20.45 frost mist / 23.25 revert blood mist: fine motes, never puffs)   // shadow smoke / ash: billowing noise-eroded puffs (Niagara-style smoke), not dots
          if (smoky) { size *= 3.2; vCol *= 0.16; }
          bool round = (kind > 4.5 && kind < 5.5) || (kind > 15.5 && kind < 17.5) || kind > 19.5 || smoky;   // smoke / holy flame / holy mote / ash: round soft sprites, never velocity sticks
          if (kind > 17.5 && kind < 18.5) stretch = min(stretch, 0.012);                             // holy sparks: short glinting trails
          vec3 p0 = P.xyz, p1 = round ? P.xyz - vdir * 1e-4 : P.xyz - vdir * max(vl * stretch, size * 3.0);
          if (kind > 4.02 && kind < 4.1) p1 = P.xyz - vdir * min(vl * 0.006, size * 2.0);   // 4.03 / 4.07 blast dust + wind: fine soft points, at most a tiny symmetric smear (no head / tail, no tadpoles)
          if ((kind > 20.35 && kind < 20.5) || (kind > 20.5 && kind < 21.5) || (kind > 4.2 && kind < 4.3)) { float ml = min(vl * 0.014, 0.08); p0 = P.xyz + vdir * ml * 0.5; p1 = P.xyz - vdir * ml * 0.5; }   // ghostflame tongues / wisps / embers (18:27): a short symmetric velocity smear - flame licks, not round motes
          if (kind > 20.55 && kind < 20.8) { float ml = min(vl * (fract(kind) > 0.7 ? 0.012 : 0.008), 0.025); p0 = P.xyz + vdir * ml * 0.5; p1 = P.xyz - vdir * ml * 0.5; }   // tongues: a symmetric motion-blur streak along the lick (embers: a short glint)
          bool fine = (kind > 23.35 && kind < 23.5) || (kind > 20.8 && kind < 20.95);   // 23.4 / 23.45 fine-point streams: velocity motion blur - a SYMMETRIC soft streak of velocity x shutter (1/60 s x 0.6, clamped), gaussian cross-section
          if (fine) { float ml = min(vl * 0.02, 0.18); p0 = P.xyz + vdir * ml * 0.5; p1 = P.xyz - vdir * ml * 0.5; }   // (18:14: stronger blur - shutter 1.2 x 1/60 s like the scene's object blur, clamped 18 cm)
          vec4 c0 = projectionMatrix * modelViewMatrix * vec4(p0, 1.0), c1 = projectionMatrix * modelViewMatrix * vec4(p1, 1.0);
          vec2 s0 = c0.xy / c0.w, s1 = c1.xy / c1.w; vec2 d = (s1 - s0) * vec2(uAspect, 1.0);
          float len = length(d); vec2 dir = len > 1e-5 ? d / len : vec2(0.0, 1.0);
          vec2 perp = vec2(-dir.y, dir.x) / vec2(uAspect, 1.0);
          float w0 = size * projectionMatrix[1][1] / max(c0.w, 0.05); float w = max(w0, uPx * (fine ? 1.4 : 1.3));   // never thinner than ~1.3 px (no shimmering); fine points ~2 px: anti-aliased gaussian, energy scaled by coverage below
          if (fine) { w *= 1.0 + 0.9 * smoothstep(7.0, 30.0, c0.w); vCol *= clamp(w / (w + 0.5 * len), 0.12, 1.0); }   // slight depth-of-field softness far away; energy conserved as the point streaks
          if (kind < 4.5 || kind > 5.5) vCol *= clamp(w0 / w, 0.25, 1.0) * 1.6;   // keep energy when widened
          vCol *= smoothstep(0.5, 2.2, c0.w);   // near-camera fade: a particle drifting into the lens never becomes a screen-filling blob
          vec2 along = dir / vec2(uAspect, 1.0);
          vec4 cp = mix(c0, c1, position.y);
          vec2 ndc = cp.xy / cp.w + perp * position.x * w + along * (position.y * 2.0 - 1.0) * w;
          gl_Position = vec4(ndc * cp.w, cp.z, cp.w);
          vUv = vec2(position.x, position.y);
        }`,
      fragmentShader: `#include <packing>
        uniform sampler2D tDepth; uniform vec2 uScreen; uniform float uNear, uFar;
        float softFade(){   // soft particles: fade smoothly as the particle approaches scene geometry, never clip
          float sd = texture2D(tDepth, gl_FragCoord.xy / uScreen).r;
          float sceneZ = perspectiveDepthToViewZ(sd, uNear, uFar), partZ = perspectiveDepthToViewZ(gl_FragCoord.z, uNear, uFar);
          return clamp((partZ - sceneZ) / 0.35, 0.0, 1.0); }
        uniform float uTime; varying vec4 vCol; varying vec2 vUv; varying float vKind; varying float vSeed; varying float vAge; varying float vAgeK;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        float fbm(vec2 p){ return n2(p) * 0.5 + n2(p * 2.07 + 5.3) * 0.28 + n2(p * 4.3 + 1.7) * 0.14 + n2(p * 8.9 + 9.1) * 0.08; }
        void main(){
          float x = vUv.x, y = vUv.y;
          if (vKind > 4.5 && vKind < 5.5) {
            // smoky puff: billowing fbm smoke, rotating slowly, eaten away at the edges as it dissolves;
            // red caustic veins ripple through the smoke (ridged noise), brightest while young
            vec2 q = vec2(x, y * 2.0 - 1.0); float r = length(q); if (r > 1.0) discard;
            float ang = vSeed * 6.28 + uTime * (0.25 + vSeed * 0.4) * (vSeed > 0.5 ? 1.0 : -1.0);
            q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * q;
            vec2 w = q * 1.6 + vec2(vSeed * 17.0, uTime * 0.25);
            float warp = fbm(w * 0.8 + uTime * 0.15);
            float sm = fbm(w + warp * 1.3);
            float body = smoothstep(1.0, 0.25, r + (sm - 0.5) * 0.7) * smoothstep(vAgeK * 0.9, vAgeK * 0.9 + 0.35, sm);
            float rid = 1.0 - abs(fbm(w * 1.7 - warp * 2.0 + uTime * 0.4) * 2.0 - 1.0);
            float veins = pow(rid, 9.0) * body * (1.0 - vAgeK);
            vec3 smoke = vec3(0.035, 0.0, 0.006) * (0.6 + sm * 0.6);
            vec3 col = smoke * body + vec3(1.15, 0.02, 0.025) * veins * 1.6 + vec3(0.45, 0.0, 0.01) * body * (1.0 - vAgeK) * 0.35;
            float al = body * 0.72;
            gl_FragColor = vec4(col, al) * vCol.a * softFade();
            return;
          }
          if (vKind > 15.5 && vKind < 16.5) {
            // holy flame tongue: a soft billowing flame, licking upward (noise scrolls up), burning away from the
            // edges as it ages - the colour ramp (white-gold core -> amber -> crimson edge) comes from the vertex stage
            vec2 q = vec2(x, y * 2.0 - 1.0);
            vec2 w = q * vec2(1.4, 1.0) + vec2(vSeed * 13.0, -uTime * 2.6 - vSeed * 4.0);
            float fl = fbm(w * 1.7 + fbm(w * 0.9) * 1.2);
            float shape = length(q * vec2(1.25, 0.8) + vec2(0.0, 0.25));                // teardrop: wider low, tapering up
            float body = smoothstep(1.0, 0.15, shape + (fl - 0.5) * 0.9) * smoothstep(vAgeK * 0.85, vAgeK * 0.85 + 0.3, fl);
            float core = smoothstep(0.55, 0.0, shape + (fl - 0.5) * 0.5);
            gl_FragColor = vec4(vCol.rgb * (body * 0.75 + core * 0.9), vCol.a * body) * softFade();
            return;
          }
          if ((vKind > 9.5 && vKind < 10.5) || (vKind > 19.5 && vKind < 20.42) || (vKind > 22.5 && fract(vKind) < 0.1)) {
            // smoke puff: domain-warped fbm body, slowly rotating, eaten from the thin parts as it dissipates
            vec2 q = vec2(x, y * 2.0 - 1.0); float r = length(q); if (r > 1.0) discard;
            float ang = vSeed * 6.28 + uTime * (0.2 + vSeed * 0.3) * (vSeed > 0.5 ? 1.0 : -1.0);
            q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * q;
            vec2 w = q * 1.5 + vec2(vSeed * 17.0, uTime * 0.2);
            float sm = fbm(w + fbm(w * 0.8 + uTime * 0.12) * 1.4);
            float body = smoothstep(1.0, 0.2, r + (sm - 0.5) * 0.9) * smoothstep(vAgeK * 0.8, vAgeK * 0.8 + 0.4, sm);
            gl_FragColor = vCol * body * 1.4 * softFade();
            return;
          }
          if ((vKind > 16.5 && vKind < 17.5) || vKind > 19.5 || (vKind > 4.02 && vKind < 4.1)) {   // holy mote / frost glint / blast dust + wind: a soft symmetric point
            vec2 q = vec2(x, y * 2.0 - 1.0); float r2 = dot(q, q);
            float g = exp(-r2 * 4.0) + (vKind > 4.05 && vKind < 4.1 ? 0.0 : exp(-r2 * 14.0) * 0.35);   // soft: the blurred field, not hard dots (wind: no bright core - no glitter)
            gl_FragColor = vec4(vCol.rgb * g, vCol.a * g) * softFade();
            return;
          }
          // distort across the strand with flowing noise so strands wobble like fluid instead of reading as blobs
          float wob = (n2(vec2(y * 3.0 + vSeed * 17.0, uTime * (vKind > 3.5 ? 7.0 : 2.0) + vSeed * 5.0)) - 0.5) * (vKind > 5.5 ? 0.06 : vKind > 0.5 && vKind < 1.5 ? 0.9 : vKind > 3.5 ? 1.1 : 0.5);
          if (vKind > 3.1 && vKind < 3.4) wob = 0.0;   // hot sparks: crisp straight streaks
          float xx = x + wob;
          float across = exp(-xx * xx * (vKind > 0.5 && vKind < 1.5 ? 2.2 : 3.0)) * (0.6 + 0.4 * n2(vec2(y * 6.0 - uTime * 3.0, vSeed * 31.0)));
          float head = smoothstep(0.0, 0.18, y);                  // y = 0 is the head (current position)
          float tail = 1.0 - smoothstep(0.35, 1.0, y);
          float f = across * mix(1.0, head * tail * 1.4, 0.7);
          if (vKind > 0.5 && vKind < 1.5) f *= 0.55 + 0.9 * n2(vec2(xx * 2.0 + vSeed * 9.0, y * 2.5 - uTime * 0.8));   // fingered wisps
          f *= (1.0 - x * x) * smoothstep(0.0, 0.1, y) * (1.0 - smoothstep(0.8, 1.0, y));   // exactly zero at every quad edge: no square artifacts
          gl_FragColor = vCol * clamp(f, 0.0, 1.0) * softFade();
        }` });
    this.points = new THREE.Mesh(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 6; this.points.userData.noVelocity = true; scene.add(this.points);
    // ---- flames: flipbook fire (the way current engines author it). Every flame particle (kinds 12 hellfire/ghostfire
    // and 16 holy fire) is an axial billboard (stands upright, turns to face the camera) drawing frames of an offline fluid-
    // simulated fire flipbook (assets/tex/flame_flipbook.webp, tools/flame_flipbook.py: R = temperature, G = smoke density),
    // with a random start frame, mirror and slight tilt per particle, growth over life, temperature erosion as it burns out
    // and a blackbody colour ramp per element. Embers (kinds 14 / 22) are thin hot streaks. Drawn crisp at full resolution
    // (never through the blurred haze field) with premultiplied blending: fire adds light, its smoke darkens a little.
    const ftex = bitmapTexture('assets/tex/flame_flipbook.webp', { flipY: true });
    ftex.colorSpace = THREE.NoColorSpace; ftex.generateMipmaps = true; ftex.minFilter = THREE.LinearMipmapLinearFilter; ftex.magFilter = THREE.LinearFilter; ftex.anisotropy = 4;
    this.flameMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uBase: this.uBase, tPos: this.mat.uniforms.tPos, tVel: this.mat.uniforms.tVel, tAttr: this.mat.uniforms.tAttr, tFlame: { value: ftex }, tDepth: { value: null }, uScreen: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.05 }, uFar: { value: 600 }, uFlameI: { value: 1 }, uViewH: { value: 900 } },
      vertexShader: /* glsl */`uniform sampler2D tPos, tVel, tAttr;
        uniform int uBase;
        vec2 _pRef(){ int i = gl_InstanceID + uBase; i -= (i / ${N}) * ${N}; return (vec2(float(i - (i / ${W}) * ${W}), float(i / ${W})) + 0.5) / vec2(${W}.0, ${H}.0); }
        #define aRef _pRef()
        varying vec2 vUv; varying float vFrame, vAge, vSeed, vKind, vRed, vSoft, vFade, vEnergy; uniform float uViewH;
        void main(){
          vEnergy = 1.0;
          vec4 P = texture2D(tPos, aRef); vec4 A = texture2D(tAttr, aRef); float kind = A.y;
          bool flame = (kind > 11.5 && kind < 12.5) || (kind > 15.5 && kind < 16.5);
          bool ember = (kind > 13.5 && kind < 14.5) || (kind > 17.5 && kind < 18.5) || (kind > 21.5 && kind < 22.5);
          if (P.w <= 0.0 || !(flame || ember)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          vec4 V = texture2D(tVel, aRef);
          float age = clamp(1.0 - P.w / max(A.x, 1e-3), 0.0, 1.0); float seed = fract(A.w * 2.0);
          vAge = age; vSeed = seed; vKind = kind; vRed = step(0.5, A.w);
          vec3 up, right; float H, Wd, anchor, rot = 0.0;
          vec3 view = normalize(P.xyz - cameraPosition);
          vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          if (flame) {
            // flame sprite: upright, leaning a little with its motion; grows as it burns
            up = normalize(vec3(0.0, 1.0, 0.0) + V.xyz * 0.12);
            H = A.z * (kind > 15.5 ? 16.0 : 40.0) * (0.75 + 0.55 * age); Wd = H * 0.5; anchor = 0.16;
            rot = (fract(seed * 7.31) - 0.5) * 0.4;
            vFrame = seed * 64.0 + (A.x - P.w) * 26.0;   // 26 fps flipbook from a random start frame
          } else {
            // ember: a short hot streak along its motion
            float vl = length(V.xyz); up = vl > 0.05 ? V.xyz / vl : vec3(0.0, 1.0, 0.0);
            Wd = A.z * 2.2; H = max(vl * (kind > 17.5 && kind < 18.5 ? 0.025 : 0.035), Wd * 3.0); anchor = 0.9; vFrame = 0.0;
            float pxw = 2.0 / uViewH * max(1e-3, -(viewMatrix * vec4(P.xyz, 1.0)).z) / projectionMatrix[1][1];   // world size of one pixel here
            vEnergy = clamp(Wd / max(Wd, pxw * 1.2), 0.2, 1.0); Wd = max(Wd, pxw * 1.2);   // never thinner than ~1 px (no shimmer), energy kept
          }
          vec3 r = cross(up, view); float rl = length(r);
          vec3 rr = mix(camR, r / max(rl, 1e-4), smoothstep(0.08, 0.3, rl)); right = dot(rr, rr) > 1e-6 ? normalize(rr) : camR;   // never normalize a zero vector (NaN)
          vec2 o = vec2(position.x * 0.5 * Wd, (position.y - anchor) * H);
          o = vec2(o.x * cos(rot) - o.y * sin(rot), o.x * sin(rot) + o.y * cos(rot));
          vec4 cp = viewMatrix * vec4(P.xyz + right * o.x + up * o.y, 1.0);
          gl_Position = projectionMatrix * cp;
          vUv = vec2(position.x * 0.5 + 0.5, position.y);
          vSoft = max(0.03, Wd * 0.6);
          vFade = smoothstep(0.08, 0.5, -cp.z);   // never a lens-filling blob
        }`,
      fragmentShader: /* glsl */`#include <packing>
        uniform sampler2D tFlame, tDepth; uniform vec2 uScreen; uniform float uNear, uFar, uFlameI;
        varying vec2 vUv; varying float vFrame, vAge, vSeed, vKind, vRed, vSoft, vFade, vEnergy;
        ${GHOST_GLSL}
        vec4 frameAt(float f, vec2 uv){ vec2 cell = vec2(mod(f, 8.0), floor(f / 8.0));
          return texture2D(tFlame, vec2((cell.x + uv.x) / 8.0, 1.0 - (cell.y + 1.0 - uv.y) / 8.0)); }
        // blackbody-style ramps (linear HDR), tuned to survive AgX: hot cores go white-gold, bodies stay saturated
        vec3 holyRamp(float h){ vec3 c = mix(vec3(0.35, 0.07, 0.015), vec3(1.9, 0.7, 0.12), smoothstep(0.04, 0.3, h));
          c = mix(c, vec3(3.0, 1.85, 0.6), smoothstep(0.28, 0.62, h)); return mix(c, vec3(3.6, 3.2, 2.5), smoothstep(0.62, 0.95, h)); }
        vec3 hellRamp(float h){ vec3 c = mix(vec3(0.18, 0.0, 0.006), vec3(0.95, 0.035, 0.015), smoothstep(0.04, 0.32, h));
          c = mix(c, vec3(2.0, 0.42, 0.08), smoothstep(0.4, 0.75, h)); return mix(c, vec3(3.2, 1.7, 0.8), smoothstep(0.75, 1.0, h)); }
        void main(){
          float sd = texture2D(tDepth, gl_FragCoord.xy / uScreen).r;
          float soft = clamp((perspectiveDepthToViewZ(gl_FragCoord.z, uNear, uFar) - perspectiveDepthToViewZ(sd, uNear, uFar)) / vSoft, 0.0, 1.0) * vFade;
          bool holy = vKind > 15.5 && vKind < 16.5 || vKind > 21.5;
          if ((vKind > 13.5 && vKind < 14.5) || (vKind > 17.5 && vKind < 18.5) || vKind > 21.5) {   // ember / spark streak: bright head, fading tail, cooling
            float x = vUv.x * 2.0 - 1.0, y = vUv.y;
            float f = (1.0 - x * x) * smoothstep(0.0, 0.6, y) * smoothstep(1.0, 0.85, y) * (1.0 - smoothstep(0.45, 1.0, vAge)) * smoothstep(0.0, 0.05, vAge);
            float tw = 0.6 + 0.4 * sin(vSeed * 91.0 + vAge * 40.0);
            vec3 c = holy ? mix(vec3(3.6, 2.4, 0.9), vec3(1.6, 0.45, 0.06), vAge) : mix(vec3(3.0, 0.8, 0.3), vec3(1.0, 0.03, 0.02), vAge);
            if (vKind > 17.5 && vKind < 18.5) {   // holy lightning spark: blue-white crackle cooling to gold, flickering
              tw = 0.3 + 0.7 * step(0.3, fract(sin(vSeed * 51.3 + floor(vAge * 50.0 + vSeed * 7.0) * 17.7) * 43758.5));
              c = mix(vec3(3.0, 3.2, 3.8), vec3(2.6, 1.6, 0.45), smoothstep(0.0, 0.45, vAge)) * 1.4; }
            if (vKind > 13.5 && vKind < 14.5 && fract(vKind) > 0.1) {   // 14.25: a smouldering eye / blade ember (bone form, Berserk ready): deep blood red, never white-hot, a slow glow instead of a strobing twinkle
              tw = 0.8 + 0.2 * sin(vSeed * 91.0 + vAge * 9.0);
              c = mix(vec3(0.8, 0.01, 0.02), vec3(0.3, 0.0, 0.01), smoothstep(0.0, 0.8, vAge)) * 0.7; }   // (17:10: deeper crimson, matching the tracers)
            if (vKind > 21.5 && fract(vKind) > 0.1) {   // 22.25: a ghostflame ember (the Ascension's burning outfit): pale spectral blue-white cooling to deep ghost cyan
              c = mix(${gv(1.9, 2.7, 3.0)}, ${gv(0.04, 0.55, 0.62)}, smoothstep(0.0, 0.6, vAge)) * 0.9; }
            gl_FragColor = vec4(c * f * tw * soft * vEnergy, 0.0); return;
          }
          vec2 uv = vUv; if (fract(vSeed * 3.17) > 0.5) uv.x = 1.0 - uv.x;
          float f0 = floor(vFrame), fb = vFrame - f0;
          vec4 s = mix(frameAt(mod(f0, 64.0), uv), frameAt(mod(f0 + 1.0, 64.0), uv), fb);
          // (user 15:24 / 15:37) a round soft window over every flame sprite: the flipbook frames do not fall fully to zero at
          // their edges, and dozens of overlapping sprites summed those edges into a SQUARE glow (which the bloom then spread)
          float win = 1.0 - smoothstep(0.62, 1.0, length((vUv - 0.5) * 2.0));
          float T = pow(s.r, 1.333) * win, D = pow(s.g, 1.333) * win;
          // burn-out: the thin cool parts erode first, the tongue breaks up into licks, then gutters
          float er = smoothstep(0.25, 1.0, vAge) * 0.6;
          float Te = clamp((T - er) / max(1.0 - er, 1e-3), 0.0, 1.0);
          float fin = smoothstep(0.0, 0.1, vAge) * (1.0 - smoothstep(0.72, 1.0, vAge));   // licks die out before they drift off as fragments
          float heat = Te * ((holy ? 0.88 : 1.1) - 0.45 * vAge);
          vec3 col = holy ? holyRamp(heat) : hellRamp(heat);
          if (!holy) col = ghostify(col, 1.0 - vRed);
          if (vKind > 12.3 && vKind < 12.5) {   // 12.35: the Ascension's fire turning to ghostflame on the bared flesh - orange, a white-hot flash, then cyan, within its life
            vec3 hot = hellRamp(heat); col = mix(hot, ghostify(hot, 1.0) * 0.63, smoothstep(0.22, 0.55, vAge)) + vec3(1.25, 1.2, 1.15) * heat * exp(-pow((vAge - 0.3) / 0.11, 2.0)); }
          float smoke = clamp(D - T * 1.6, 0.0, 1.0) * smoothstep(0.15, 0.6, vAge) * (holy ? 0.12 : 0.3);
          float k = fin * soft * uFlameI;
          gl_FragColor = vec4(col * Te * (holy ? 0.62 : (vRed > 0.5 || (vKind > 12.3 && vKind < 12.5) ? 0.95 : 0.6)) * k, smoke * k);
        }` });
    this.flames = new THREE.Mesh(g, this.flameMat); this.flames.frustumCulled = false; this.flames.renderOrder = 7; this.flames.userData.noVelocity = true;
  }
  // a coherent stream of n particles: shared base velocity with small spread, staggered along it -> reads as a strand/finger
  stream(p, v, n, life, kind, size, spread = 0.25) {
    n = n * 3; size = Math.min(size, kind === 1 ? 0.012 : kind === 2 ? 0.007 : 0.006);   // very fine: sparks / embers read as streaks of light   // fine, dense filaments (never fat blobs)
    for (let i = 0; i < n; i++) {
      const k = i / Math.max(1, n - 1);
      const q = { x: p.x - v.x * k * 0.04 + (Math.random() - 0.5) * spread * 0.2, y: p.y - v.y * k * 0.04 + (Math.random() - 0.5) * spread * 0.2, z: p.z - v.z * k * 0.04 + (Math.random() - 0.5) * spread * 0.2 };
      const vv = { x: v.x * (1 - k * 0.3) + (Math.random() - 0.5) * spread, y: v.y * (1 - k * 0.3) + (Math.random() - 0.5) * spread, z: v.z * (1 - k * 0.3) + (Math.random() - 0.5) * spread };
      this.emit(q, vv, life * (0.8 + Math.random() * 0.4), kind, size * (1 - k * 0.5));
    }
  }
  // flow burst: n tiny filament particles from a point; dir/spread make a cone (spread 1 = sphere), ring=true makes a
  // planar ring. Spawns are queued and fed over several frames so big bursts never hit the per-frame cap.
  flowBurst(p, n, speed, life, { dir = null, spread = 1, ring = false, radius = 0.06, size = 0.0028, inward = 0, kind = 6, per = 70, delay = 0, tail = 0 } = {}) {
    this.pending = this.pending || [];
    this.pending.push({ p: p.clone(), n, speed, life, dir: dir ? dir.clone().normalize() : null, spread, ring, radius, size, inward, kind, per, at: this.time + delay, tail, red: elementRed() });
  }
  _feed() {
    if (!this.pending || !this.pending.length) return;
    let budget = 3200;
    const d = new THREE.Vector3(), q = new THREE.Vector3(), v = new THREE.Vector3();
    this.pending.sort((x, y) => x.at - y.at);
    while (this.pending.length && budget > 0) {
      const b = this.pending[0];
      if (b.at > this.time) break;   // delayed bursts (staggered detonations) wait their turn
      // strands: each strand is one launch direction; its particles leave along that line at different speeds with only
      // tiny jitter, so the flow field bends them together into a single curling thread (coherence = filaments)
      if (!b.strands) {
        const ns = Math.max(10, Math.round(b.n / b.per)); b.per = Math.ceil(b.n / ns); b.strands = [];
        for (let k = 0; k < ns; k++) {
          if (b.ring) { const a = Math.random() * 6.283; d.set(Math.cos(a), (Math.random() - 0.5) * 0.3, Math.sin(a)); }
          else { do d.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1); while (d.lengthSq() > 1 || d.lengthSq() < 0.05); }
          d.normalize(); if (b.dir) d.lerp(b.dir, 1 - b.spread).normalize();
          b.strands.push({ d: d.clone(), sp: b.speed * (b.tail ? 0.2 + Math.pow(Math.random(), b.tail) * 1.5 : 0.45 + Math.random() * 0.55), o: d.clone().multiplyScalar(b.radius * Math.random()), life: b.life * (0.7 + Math.random() * 0.5) });
        }
        b.si = 0;
      }
      while (b.si < b.strands.length && budget > 0) {
        const st = b.strands[b.si++]; budget -= b.per;
        for (let i = 0; i < b.per; i++) {
          const u = Math.pow(Math.random(), 0.7);                       // spread along the strand
          q.copy(b.p).add(st.o);
          v.copy(st.d).multiplyScalar(st.sp * (0.12 + 0.88 * u) * (b.inward ? -1 : 1));
          v.x += (Math.random() - 0.5) * st.sp * 0.05; v.y += (Math.random() - 0.5) * st.sp * 0.05; v.z += (Math.random() - 0.5) * st.sp * 0.05;
          if (b.inward) q.addScaledVector(st.d, b.inward);
          { const fr = this.forceRed; this.forceRed = b.red; this.emit(q, v, st.life * (0.75 + 0.25 * u), b.kind, b.size * (0.7 + Math.random() * 0.6)); this.forceRed = fr; }
        }
      }
      if (b.si >= b.strands.length) this.pending.shift();
    }
  }
  setGridCenter(c) { this.grid.uGMin.value.set(c.x - this.grid.uGSize.value / 2, c.y - 3, c.z - this.grid.uGSize.value / 2); }
  setBlades(blades) { const n = Math.min(3, blades.length); for (let i = 0; i < n; i++) { this.seg.uSegA.value[i].copy(blades[i].pts[0]); this.seg.uSegB.value[i].copy(blades[i].pts[blades[i].pts.length - 1]); } this.seg.uSegN.value = n; }
  // queue one particle
  emit(p, v, life, kind = 0, size = 0.05) {
    if (!this.enabled || this.count >= SPAWN || kind === 2 || kind === 5 || kind === 1 || kind === 0) return;   // only soft field kinds remain   // streak sparks and puffballs removed by request   // streak sparks removed by request   // disabled: the streamer look was rejected
    const i = this.count++, D = this.spawnData;
    D[i * 4] = p.x; D[i * 4 + 1] = p.y; D[i * 4 + 2] = p.z; D[i * 4 + 3] = life;
    const o1 = (SPAWN + i) * 4; D[o1] = v.x; D[o1 + 1] = v.y; D[o1 + 2] = v.z; D[o1 + 3] = kind;
    // the particle's element is stamped at birth (seed's upper half = Berserk red, lower = bone ghostfire), so effects
    // already in the world keep their own colour through a transformation instead of re-colouring
    const red = elementRed();
    if (life > this._frameLife) this._frameLife = life;
    const o2 = (SPAWN * 2 + i) * 4; D[o2] = size; D[o2 + 1] = Math.random() * 0.4999 + (red ? 0.5 : 0); D[o2 + 2] = 0; D[o2 + 3] = 0;
  }
  // (perf) only this frame's spawn columns go to the GPU (count x 3 texels) instead of the whole 8192 x 3 float texture
  // (384 KB every frame something emits); same texels, same result
  _uploadSpawns(r) {
    const tp = r.properties.get(this.spawnTex).__webglTexture;
    if (!tp || GP_OLD) { this.spawnTex.needsUpdate = true; return; }
    const gl = r.getContext(), n = Math.min(SPAWN, this.count);
    r.state.bindTexture(gl.TEXTURE_2D, tp);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, SPAWN);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, 3, gl.RGBA, gl.FLOAT, this.spawnData);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
  }
  update(dt, pixelRatio = 1, viewH = 900) {
    this.time += dt; this._feed();
    {   // live window: batches of spawns with the time their longest-lived particle dies (a small margin over its life)
      const B = this.batches;
      if (this.count) { B.push({ start: this.absHead, death: this.time + this._frameLife + 0.1 }); this._frameLife = 0; }
      while (B.length && B[0].death < this.time) B.shift();
      if (B.length && this.absHead + this.count - B[0].start > N) { while (B.length > 1 && this.absHead + this.count - B[0].start > N) B.shift(); }
      this.liveStart = B.length ? B[0].start : this.absHead + this.count;
      // (?gpold: the whole ring, A/B only)
      if (GP_OLD) this.liveStart = this.absHead + this.count - N;
      this.liveCount = Math.min(N, this.absHead + this.count - this.liveStart);
      this.uBase.value = this.liveStart % N;
      this.points.geometry.instanceCount = this.liveCount; this.splatPts.geometry.setDrawRange(0, this.liveCount);
    }
    const r = this.renderer; const prev = r.getRenderTarget(); const src = this.rt[this.cur], dst = this.rt[1 - this.cur];
    if (this.count) this._uploadSpawns(r);
    {   // neighbourhood grid for cohesion/alignment
      const sm = this.splatMat.uniforms; sm.tPos.value = src.pos.texture; sm.tVel.value = src.vel.texture; sm.tAttr.value = src.attr.texture;
      const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), ac = r.autoClear;
      r.setClearColor(0x000000, 0); r.autoClear = false; r.setRenderTarget(this.gridRT); r.clear(true, false, false); r.render(this.splatScene, this.splatCam);
      this.gBlur.material.uniforms.tIn.value = this.gridRT.texture; r.setRenderTarget(this.gridRT2); this.gBlur.render(r);
      r.setClearColor(cc, ca); r.autoClear = ac; this.grid.tGrid.value = this.gridRT2.texture;
    }
    // rows of the state textures holding the live window (this frame's spawns included): one or two scissor bands
    const s0 = this.liveStart % N, n0 = this.liveCount, bands = this._bands || (this._bands = []); bands.length = 0;
    if (n0 >= N) bands.push(0, H); else if (n0 > 0) { const r0 = Math.floor(s0 / W), r1 = Math.floor((s0 + n0 - 1) / W) + 1;
      if (r1 <= H) bands.push(r0, r1 - r0); else bands.push(r0, H - r0, 0, r1 - H); }
    for (const [q, out] of [[this.posQ, dst.pos], [this.velQ, dst.vel], [this.attrQ, dst.attr]]) {
      const u = q.material.uniforms; u.tPos.value = src.pos.texture; u.tVel.value = src.vel.texture; u.tAttr.value = src.attr.texture;
      u.uDt.value = dt; u.uFloor.value = this.floorY || 0; u.uTime.value = this.time; u.uStart.value = this.head; u.uCount.value = this.count;
      r.setRenderTarget(out);
      for (let b = 0; b < bands.length; b += 2) { out.scissor.set(0, bands[b], W, bands[b + 1]); out.scissorTest = bands[b + 1] < H; r.setRenderTarget(out); q.render(r); }
      out.scissorTest = false;
    }
    r.setRenderTarget(prev);
    this.head = (this.head + this.count) % N; this.absHead += this.count; this.count = 0; this.cur = 1 - this.cur;
    const U = this.mat.uniforms; U.tPos.value = this.rt[this.cur].pos.texture; U.tVel.value = this.rt[this.cur].vel.texture; U.tAttr.value = this.rt[this.cur].attr.texture;
    U.uAspect.value = innerWidth / innerHeight; U.uTime.value = this.time; U.uPx.value = 2 / (innerHeight * pixelRatio); this.flameMat.uniforms.uViewH.value = innerHeight * pixelRatio;
  }
}
