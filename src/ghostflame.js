// GHOSTFLAME toolkit (user 18:52 paint-over: "we need this very ghost-flamey look"). One reusable set of pieces that every
// bone-form effect is now made of - cold fire, never ribbons / flat gradients / ring lines:
//  (a) GF_GLSL: a flame-SHEET field for ribbons / arcs / rings / beams. Domain-warped multi-octave value noise scrolling
//      along a flow direction with a flame-shaped falloff: a bright root/core that breaks up into many thin licking
//      tongues (ragged ridged filaments, varying tongue heights along the sheet) with soft flowing edges. Periodic in x
//      on request (closed rings have no seam). All loops are fixed-count (no uniform loop bounds, no texture reads) -
//      cheap, ANGLE/D3D friendly, compiled at load with the effect that includes it.
//      gfFlame(x, y, t, per) -> flame value f (> 0 inside the flame; ~1 at the hot root). x: across the sheet (tongue
//      coordinate, already scaled to tongue frequency), y: 0 root .. 1 tongue tips (the flow direction), per: x period
//      (0 = not periodic).  gfHeat(f) -> 0..1 heat.  gfRampRed(h): the ramp authored in the Berserk (red) palette - the
//      themed shaders' ghostify() re-lights it onto theme.js GHOST (deep -> mid -> hot -> mint-white core).
//  (b) fine-point FLAME TONGUES (GPU particle kind 20.6): emitted as short coherent streams (a few cm of points sharing
//      a velocity) that rise and curl in a tight curl field, each stretched along its velocity (per-particle motion
//      blur), coloured by age mint-white core -> aqua body -> deep emerald edge: many of them read as licking tongues.
//  (c) EMBER SPARKS (kind 20.75): sparse, tiny, bright points flicking up out of the fire.
// Colour is never set here: the locked ghostflame palette (theme.js) is the only source.
import * as THREE from 'three';
import { GHOST_GLSL } from './theme.js';

export const GF_GLSL = /* glsl */`
  float gfH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // value noise; per > 0: periodic in x with that period (integer lattice)
  float gfN(vec2 p, float per){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    vec2 i1 = i + vec2(1.0, 0.0);
    if (per > 0.5) { i.x = mod(i.x, per); i1.x = mod(i1.x, per); }
    return mix(mix(gfH(i), gfH(vec2(i1.x, i.y)), f.x), mix(gfH(vec2(i.x, i.y + 1.0)), gfH(vec2(i1.x, i.y + 1.0)), f.x), f.y); }
  float gfF(vec2 p, float per){   // 4 octaves (the period doubles with the frequency, so the sum stays periodic)
    return gfN(p, per) * 0.5 + gfN(p * 2.0 + vec2(0.0, 7.3), per * 2.0) * 0.27 + gfN(p * 4.0 + vec2(0.0, 3.1), per * 4.0) * 0.15 + gfN(p * 8.0 + vec2(0.0, 11.9), per * 8.0) * 0.08; }
  // THE FIRE: returns vec2(body, core). x: across the sheet (already in tongue units), y: 0 root .. 1 tips (flow), t: time,
  // per: x period (0 = none; else an EVEN integer - the warp / height octaves run at x / 2, so closed rings have no seam).
  //  body: the translucent flame bodies (tongues of varying height, broken into wisps by a streak noise stretched along
  //        the flow, separated by dark gaps); core: thin bright licking filaments inside them + the hot root.
  vec2 gfFireS(float x, float y, float t, float per, float uGfSharp){
    float ph = per * 0.5;
    vec2 q = vec2(x, y * 1.3 - t * 1.6);
    vec2 w = vec2(gfF(vec2(q.x * 0.5, q.y * 0.7 + t * 0.3), ph), gfF(vec2(q.x * 0.5 + 17.0 * step(per, 0.5), q.y * 0.7 + 5.2 - t * 0.2), ph)) - 0.5;
    vec2 qw = q + w * vec2(1.4 + 1.2 * y, 0.6 + 0.8 * y);              // curling grows toward the tips
    float n = gfF(qw, per);
    float hgt = 0.3 + 0.85 * gfF(vec2(x * 0.5 + w.x * 0.6, t * 0.5 + 2.0), ph);   // tongue heights along the sheet
    float f = (1.0 - y / hgt) + (n - 0.5) * 1.5;
    float body = smoothstep(0.0, 1.0, f);
    float st = gfF(vec2(qw.x * 2.0, qw.y * 0.45 - t * 0.5), per * 2.0);   // wisps: streaks along the flow
    body *= 0.15 + 0.85 * smoothstep(0.35, 0.8, st);
    float r = 1.0 - abs(2.0 * gfF(vec2(qw.x * 1.5 + 3.1 * step(per, 0.5), qw.y * 0.55), per * 1.5) - 1.0);
    float core = pow(r, uGfSharp) * smoothstep(-0.15, 0.4, f) + smoothstep(0.8, 1.6, f) * 0.5;
    return vec2(body, core);
  }
  float gfHeat(float f){ return clamp(f, 0.0, 1.4); }
  // authored in the Berserk palette (ghostify maps it onto theme.js GHOST): deep crimson -> blood red -> hot rose -> white
  vec3 gfRampRed(float h){
    vec3 c = mix(vec3(0.10, 0.0, 0.01), vec3(0.85, 0.02, 0.03), smoothstep(0.0, 0.3, h));
    c = mix(c, vec3(1.5, 0.35, 0.22), smoothstep(0.3, 0.75, h));
    return mix(c, vec3(1.9, 1.35, 1.25), smoothstep(0.75, 1.25, h)); }
  vec2 gfFire(float x, float y, float t, float per){ return gfFireS(x, y, t, per, 10.0); }
  // premultiplied colour of the fire in the Berserk-authored ramp (ghostify -> GHOST palette)
  vec3 gfColor(vec2 bc){ return gfRampRed(bc.x * 0.5 + bc.y * 0.9) * (bc.x * 0.6 + bc.y); }
  // legacy scalar form (heat-like): > 0 inside
  float gfFlame(float x, float y, float t, float per){ vec2 bc = gfFire(x, y, t, per); return bc.x * 0.6 + bc.y; }
`;

// ---- (b) / (c): particle helpers. gp = GPUParticles. All rates are per call; callers scale by dt.
const _q = new THREE.Vector3(), _v = new THREE.Vector3();
const rnd = (s = 1) => (Math.random() * 2 - 1) * s;
export const GF = {
  TONGUE: 20.6, EMBER: 20.75,
  // one licking tongue: n points strung a few cm along 'vel' (sharing it, tiny jitter) -> the curl field bends them
  // together into one curling lick. len: m of strand; size: point size (m)
  tongue(gp, p, vel, { n = 10, len = 0.07, life = 0.45, size = 0.0022, jitter = 0.08 } = {}) {
    if (!gp) return;
    const vl = vel.length() || 1;
    for (let i = 0; i < n; i++) {
      const k = i / Math.max(1, n - 1);
      _q.copy(p).addScaledVector(vel, -k * len / vl);
      _q.x += rnd(0.006); _q.y += rnd(0.006); _q.z += rnd(0.006);
      _v.copy(vel).multiplyScalar(1 - 0.35 * k); _v.x += rnd(jitter); _v.y += rnd(jitter); _v.z += rnd(jitter);
      gp.emit(_q, _v, life * (0.75 + 0.5 * Math.random()) * (1 - 0.3 * k), GF.TONGUE, size * (0.7 + 0.6 * Math.random()));
    }
  },
  // (19:09 next-gen layering) a flipbook flame (kind 12: the offline fluid-sim fire atlas, assets/tex/flame_flipbook.webp via
  // tools/flame_flipbook.py, random start frame / mirror / tilt per particle, drawn crisp in the flame pass), stamped with the
  // live element (bone: ghostify -> GHOST). Flame height = size * 40 m
  flame(gp, p, vel, size = 0.009, life = 0.4) { if (gp) gp.emit(p, vel, life * (0.75 + 0.5 * Math.random()), 12, size * (0.75 + 0.5 * Math.random())); },
  // noise-modulated emission rate (never a constant stream): ~0.45 .. 1.55, smooth in time, per-emitter seed
  nmod(t, seed = 0) { return 1 + 0.55 * Math.sin(t * 7.3 + seed * 3.1) * Math.sin(t * 2.9 + seed * 1.7 + Math.sin(t * 1.3 + seed)); },
  ember(gp, p, vel, life = 0.8, size = 0.0016) { if (gp) gp.emit(p, vel, life * (0.6 + 0.8 * Math.random()), GF.EMBER, size * (0.7 + 0.6 * Math.random())); },
};

// scene depth for soft fades (set each frame by main.js through fx.js TRAIL_DEPTH, which IS this object)
export const GF_DEPTH = { tTDepth: { value: null }, uTScreen: { value: new THREE.Vector2(1, 1) }, uTNear: { value: 0.05 }, uTFar: { value: 600 } };
// ---- (d) GhostRibbons: the approved swing method (user 20:27) as a reusable emitter. n soft, camera-facing smoky flame
// ribbons, each trailing behind a moving spine point that the effect pushes every frame (a point on a wave's edge, a nova
// ring, an eye, a bone...). The vertex shader billows the spine with large-scale 3D value noise growing with age, lifts it,
// and spreads the ribbon perpendicular to both the spine and the view (never edge-on); the fragment shader fades all
// borders with noise-driven falloffs and erodes it into separate wisps with large-scale domain-warped noise (+ a finer
// octave); teal bodies, mint only on thin spines (theme.js palette via ghostify). One program for every instance.
const RIB_VS = /* glsl */`
  attribute vec3 aTan; attribute float aSide; attribute float aAge; attribute float aArc; attribute float aTail; attribute float aW; attribute float aK;
  uniform float uTime, uRise, uWidth, uBillow;
  varying float vAge, vSide, vTail, vW, vArc, vFace, vK; varying vec3 vScr;
  float h1(float n){ return fract(sin(n) * 43758.5453); }
  float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float n = i.x + i.y * 57.0 + i.z * 113.0;
    return mix(mix(mix(h1(n), h1(n + 1.0), f.x), mix(h1(n + 57.0), h1(n + 58.0), f.x), f.y),
               mix(mix(h1(n + 113.0), h1(n + 114.0), f.x), mix(h1(n + 170.0), h1(n + 171.0), f.x), f.y), f.z); }
  vec3 nz3(vec3 p){ return vec3(vn3(p), vn3(p + vec3(17.1, 3.3, 9.7)), vn3(p + vec3(5.9, 23.1, 11.3))) - 0.5; }
  void main(){
    vAge = aAge; vSide = aSide; vTail = aTail; vW = aW; vArc = aArc; vK = aK;
    float a = clamp(aAge, 0.0, 1.0), k = aK;
    vec3 p = position;
    vec3 q = p * 0.5 + vec3(0.0, -uTime * 0.45, uTime * 0.25) + mod(k, 13.0) * 3.7;
    vec3 dsp = (nz3(q) * (0.1 + 1.12 * a * a) + nz3(q * 2.4 + 7.0) * (0.025 + 0.23 * a)) * uBillow;
    p += dsp + vec3(0.0, uRise * (0.55 + 0.1 * fract(k * 0.37) * 5.0) * pow(a, 1.25), 0.0);
    vec3 V = normalize(p - cameraPosition);
    vec3 T = normalize(aTan + 1e-5);
    vec3 B = cross(T, V); float bl = length(B); B = bl > 1e-4 ? B / bl : vec3(0.0, 1.0, 0.0);
    vFace = smoothstep(0.08, 0.35, bl);
    float w = uWidth * (0.55 + 1.7 * a) * (0.8 + 0.45 * fract(k * 0.618 + 0.3));
    p += B * aSide * w;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); vScr = gl_Position.xyw;
  }`;
const RIB_FS = '#include <packing>\n' + GHOST_GLSL + GF_GLSL + /* glsl */`
  uniform float uTime, uIntensity, uDist, uSoft, uRed; uniform sampler2D tTDepth; uniform float uTNear, uTFar; varying float vAge, vSide, vTail, vW, vArc, vFace, vK; varying vec3 vScr;
  void main(){
    // soft fade against the scene depth: nothing ever visibly cuts into the floor / walls / bodies
    vec2 suv = vScr.xy / vScr.z * 0.5 + 0.5;
    float sZ = perspectiveDepthToViewZ(texture2D(tTDepth, suv).r, uTNear, uTFar), mZ = perspectiveDepthToViewZ(gl_FragCoord.z, uTNear, uTFar);
    float soft = clamp((mZ - sZ) / uSoft, 0.0, 1.0);
    float k = vK, age = clamp(vAge, 0.0, 1.0), x = vSide;
    vec2 p2 = vec2(vArc * 0.9 + mod(k, 17.0) * 7.3, x * 0.9 + age * 1.7 - uTime * 0.45);
    vec2 w2 = vec2(gfF(p2 * 0.4 + vec2(0.0, uTime * 0.1), 0.0), gfF(p2 * 0.4 + vec2(9.2, 4.1 - uTime * 0.08), 0.0)) - 0.5;
    float n = gfF(p2 * (0.6 + 0.6 * age) + w2 * 2.8, 0.0);
    float ax = abs(x) + (n - 0.5) * 0.35;
    float prof = exp(-ax * ax * 3.0) * (1.0 - smoothstep(0.6, 1.0, abs(x)));
    float lifeK = 0.62 + 0.33 * fract(sin(k * 12.9898 + 4.1) * 437.585);
    float ends = smoothstep(0.0, 0.06 + 0.14 * n, age) * (1.0 - smoothstep(lifeK - 0.45, lifeK, age + (n - 0.5) * 0.45)) * smoothstep(0.0, 0.3, vTail + (n - 0.5) * 0.15);
    float erode = smoothstep(0.3 + 0.35 * age, 0.68 + 0.2 * age, n + prof * 0.15);
    float fine = gfF(vec2(vArc * 4.2 + mod(k, 11.0) * 3.1, x * 1.8 - uTime * 1.1 + age * 2.0) + w2 * 1.6, 0.0);
    erode *= 0.35 + 0.9 * smoothstep(0.3, 0.8, fine);
    float body = prof * erode * ends * clamp(vW, 0.0, 1.0) * vFace * soft;
    float spine = exp(-x * x * 30.0) * smoothstep(0.45, 0.8, n) * ends * clamp(vW, 0.0, 1.0) * vFace * soft * (1.0 - smoothstep(0.05, 0.5, age));
    float I = uIntensity * (0.9 + 0.1 * sin(uTime * 17.0 + k * 2.3));
    vec3 col = (gfRampRed(body * 0.42) * body * 0.5 + gfRampRed(0.9 + spine * 0.3) * spine * 0.45) * I;
    if (uDist > 0.5) {   // the heat-shimmer twin (distortion pass): rg = refraction offset, b = mask
      vec2 fc = gl_FragCoord.xy * 0.05; vec2 rip = vec2(gfN(fc + vec2(0.0, -uTime * 5.0), 0.0) - 0.5, gfN(fc * 1.13 + vec2(7.3, -uTime * 6.1), 0.0) - 0.5);
      float m = clamp(body * 1.3 + spine, 0.0, 1.0); gl_FragColor = vec4(rip * 2.2 * m, m, 1.0); return; }
    gl_FragColor = vec4(ghostify(col, 1.0 - uRed), body * 0.06);   // uRed 1: the Berserk twin (the authored red ramp as is)
  }`;
export class GhostRibbons {
  // n ribbons x cols samples; life (s); width / rise (m); billow (x the swing's); intensity
  constructor(scene, { n = 8, cols = 40, life = 0.75, width = 0.135, rise = 0.56, billow = 1, intensity = 0.8, distortScene = null, soft = 0.12 } = {}) {
    this.n = n; this.C = cols; this.RW = 5; this.life = life; this.time = 0; this.hist = Array.from({ length: n }, () => []); this.arc = new Float32Array(n);
    const NV = n * cols * this.RW, g = new THREE.BufferGeometry();
    this.A = {}; for (const [nm, sz] of [['position', 3], ['aTan', 3], ['aAge', 1], ['aArc', 1], ['aTail', 1], ['aW', 1]]) { this.A[nm] = new Float32Array(NV * sz); g.setAttribute(nm, new THREE.BufferAttribute(this.A[nm], sz).setUsage(THREE.DynamicDrawUsage)); }
    const side = new Float32Array(NV), kk = new Float32Array(NV), idx = [];
    for (let k = 0; k < n; k++) for (let c = 0; c < cols; c++) for (let r = 0; r < this.RW; r++) { const v = (k * cols + c) * this.RW + r; side[v] = -1 + 2 * r / (this.RW - 1); kk[v] = k; }
    for (let k = 0; k < n; k++) for (let c = 0; c < cols - 1; c++) for (let r = 0; r < this.RW - 1; r++) { const a = (k * cols + c) * this.RW + r, b = a + 1, d = a + this.RW, e = d + 1; idx.push(a, d, b, b, d, e); }
    g.setAttribute('aSide', new THREE.BufferAttribute(side, 1)); g.setAttribute('aK', new THREE.BufferAttribute(kk, 1)); g.setIndex(idx);
    this.U = { uTime: { value: 0 }, uRise: { value: rise }, uWidth: { value: width }, uBillow: { value: billow }, uIntensity: { value: intensity }, uDist: { value: 0 }, uSoft: { value: soft }, uRed: { value: 0 }, ...GF_DEPTH };
    this.mat = new THREE.ShaderMaterial({ vertexShader: RIB_VS, fragmentShader: RIB_FS, uniforms: this.U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.userData.noVelocity = true; this.geo = g; g.setDrawRange(0, 0); scene.add(this.mesh);   // (starts empty: update() opens the range)
    if (distortScene) {   // heat shimmer: the same ribbons drawn into the distortion pass (fx.js DISTORT_SCENE)
      this.dmat = new THREE.ShaderMaterial({ vertexShader: RIB_VS, fragmentShader: RIB_FS, uniforms: { ...this.U, uDist: { value: 1 } }, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      this.dmesh = new THREE.Mesh(g, this.dmat); this.dmesh.frustumCulled = false; distortScene.add(this.dmesh);
    }
  }
  // this frame's spine point of ribbon k (w: 0..1 strength - fade in / out with it)
  // drift (optional Vector3, m/s): the sample keeps moving after it is laid (a static source still streams: eyes, a burning body)
  push(k, p, w = 1, drift = null) {
    const H = this.hist[k], h0 = H[0];
    if (h0) this.arc[k] += Math.min(1, h0.p.distanceTo(p) + (drift ? drift.length() * (this.time - h0.t) : 0));
    else this.arc[k] = Math.random() * 40;
    if (h0 && this.time - h0.c < this.life / (this.C - 3) && H.length > 1) { h0.p.copy(p); h0.w = w; h0.arc = this.arc[k]; h0.t = this.time; if (drift) h0.d.copy(drift); return; }   // too soon for a new column: move the newest
    H.unshift({ p: p.clone(), t: this.time, c: this.time, w, arc: this.arc[k], d: drift ? drift.clone() : null });
  }
  cut(k) { this.hist[k].length = 0; }
  // a whole ribbon given at once (a ring segment rebuilt every frame): pts newest -> oldest, ages 0..1, arcs (noise coordinate)
  setStrip(k, pts, ages, arcs, w = 1) {
    const H = this.hist[k]; H.length = 0;
    for (let i = 0; i < pts.length && i < this.C; i++) H.push({ p: pts[i], t: this.time - ages[i] * this.life, c: 0, w, arc: arcs[i], d: null });
  }
  update(dt) {
    this.time += dt; this.U.uTime.value = this.time;
    const A = this.A, RW = this.RW, C = this.C; let any = false;
    for (let k = 0; k < this.n; k++) { const H = this.hist[k]; while (H.length && this.time - H[H.length - 1].t > this.life) H.pop(); if (H.length > C) H.length = C; if (H.length >= 2) any = true; }
    // (perf2) nothing to draw: no vertex rebuild / attribute upload (an empty draw range draws nothing either way)
    if (!any) { if (this.mesh.visible || this.geo.drawRange.count) { this.mesh.visible = false; this.geo.setDrawRange(0, 0); } if (this.dmesh) this.dmesh.visible = false; return; }
    // (perf) ribbons dead now and last frame are already zero-weight on the GPU: not rebuilt, not re-uploaded
    const live = this._live || (this._live = new Uint8Array(this.n)); let k0 = this.n, k1 = -1;
    for (let k = 0; k < this.n; k++) {
      const H = this.hist[k];
      const m = H.length;
      const now = m >= 2 ? 1 : 0; if (!now && !live[k]) continue; live[k] = now; if (k < k0) k0 = k; k1 = k;
      for (const h of H) { if (!h.q) h.q = new THREE.Vector3(); h.q.copy(h.p); if (h.d) h.q.addScaledVector(h.d, this.time - h.t); }
      for (let c = 0; c < C; c++) {
        const i = Math.min(c, Math.max(0, m - 1)), h = H[i], dead = c >= m || m < 2;
        const hp = H[Math.max(0, i - 1)], hn = H[Math.min(m - 1, i + 1)];
        for (let r = 0; r < RW; r++) { const v = (k * C + c) * RW + r;
          if (dead) { A.aW[v] = 0; if (h) { A.position[v * 3] = h.q.x; A.position[v * 3 + 1] = h.q.y; A.position[v * 3 + 2] = h.q.z; } continue; }
          A.position[v * 3] = h.q.x; A.position[v * 3 + 1] = h.q.y; A.position[v * 3 + 2] = h.q.z;
          A.aTan[v * 3] = hn.q.x - hp.q.x; A.aTan[v * 3 + 1] = hn.q.y - hp.q.y; A.aTan[v * 3 + 2] = hn.q.z - hp.q.z;
          A.aAge[v] = (this.time - h.t) / this.life; A.aArc[v] = h.arc; A.aTail[v] = 1 - i / (m - 1); A.aW[v] = h.w; }
      }
    }
    for (const nm in A) { const a = this.geo.attributes[nm]; a.clearUpdateRanges(); if (k1 >= k0) { a.addUpdateRange(k0 * C * RW * a.itemSize, (k1 - k0 + 1) * C * RW * a.itemSize); a.needsUpdate = true; } }
    this.mesh.visible = any; this.geo.setDrawRange(0, any ? Infinity : 0);   // (empty: the distortion pass stays off)
    if (this.dmesh) this.dmesh.visible = true;
  }
}
