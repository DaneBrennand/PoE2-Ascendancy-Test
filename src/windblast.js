// Human-form World Splitter: the WIND BLAST. When the blade cleaves into the floor (all charge tiers, scaled by tier) a
// VERTICAL air-slash shockwave stands up in the plane of the downward cut and surges away along the cut line (user
// 12:49: "a vertical slice / air blast wave, not a horizontal one along the ground"). Physical air, never a glow:
// pale steel-white, low opacity, normal (not additive) blending.
//   - the wave: a tall crescent of displaced air, its convex face forward, its foot on the floor; a crisp leading edge
//     and a soft trailing wake, the edge wandering with layered simplex noise, streaked along its curve, tearing apart
//     as it decelerates and fades. ONE clean sheet (user 12:57: a single slice, no squiggly lines inside it): smooth
//     gradients, a razor leading edge, only a very broad soft thinning of the wake as it fades.
//   - refraction: the wave writes into the slash-distortion height field (DISTORT_SCENE, main.js), so the world bends
//     across the sheet (pushed forward + shimmer)
//   - the body is mostly refraction (strong at the edge, falling off behind) with a thin compressed-air edge highlight and
//     smooth flow-noise speed lines streaming back; a dense field of fine shimmering wind motes is shed off the edge and
//     carried behind it by the particle sim's curl flow (user 13:34: perlin-like gusts, no zigzag sticks),
//     a soft turbulent wake of air / dust curls behind it, and dust + grit kick up beneath its foot (user 13:15)
// Programs: 2 materials (visible + refraction) ; the meshes always exist (drawRange
// 0 while idle), so the load-time compile + prewarm discovery cover them - nothing compiles during play. Loop-free.
import * as THREE from 'three';
import { DISTORT_SCENE, DIST_DEPTH } from './fx.js';

const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const _c = new THREE.Vector3();
const SNOISE = /* glsl */`
  vec3 wbP(vec3 x){ return mod(((x * 34.0) + 1.0) * x, 289.0); }
  float snoise(vec2 v){   // 2D simplex noise (Ashima / Gustavson)
    const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
    vec2 i = floor(v + dot(v, C.yy)); vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec4 x12 = x0.xyxy + C.xxzz; x12.xy -= i1; i = mod(i, 289.0);
    vec3 p = wbP(wbP(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
    vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0); m = m * m; m = m * m;
    vec3 x = 2.0 * fract(p * C.www) - 1.0; vec3 h = abs(x) - 0.5; vec3 ox = floor(x + 0.5); vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
    vec3 g; g.x = a0.x * x0.x + h.x * x0.y; g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130.0 * dot(m, g); }
  float fbm3(vec2 p){ return snoise(p) * 0.55 + snoise(p * 2.07 + 5.3) * 0.3 + snoise(p * 4.31 + 1.7) * 0.15; }   // ~[-1, 1]
  uniform float uT, uLife, uSeed, uK, uH, uTravel, uDist, uAlpha; uniform vec3 uCres;`;

// vertex: world position, local blast coordinates, and the screen-space direction the air is pushing (for refraction)
const VS_HEAD = /* glsl */`${SNOISE}
  varying vec3 vL; varying vec2 vDir; varying vec2 vUv;
  vec2 scrDir(vec3 wp, vec3 wdir){ vec4 a = projectionMatrix * viewMatrix * vec4(wp, 1.0), b = projectionMatrix * viewMatrix * vec4(wp + wdir * 0.25, 1.0);
    vec2 d = b.xy / b.w - a.xy / a.w; float l = length(d); return l > 1e-6 ? d / l : vec2(0.0); }`;
// crescent: a vertical sheet in the cut's plane (local x = along the cut, y = up)
const CRES_VS = VS_HEAD + /* glsl */`
  void main(){ vUv = uv; vec3 p = vec3(uCres.x + position.x * uCres.y, 0.02 + position.y * uCres.z, 0.0); vL = p;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vDir = scrDir(wp.xyz, normalize((modelMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz));
    gl_Position = projectionMatrix * viewMatrix * wp; }`;

// ---- shapes (shared by the visible and the refraction pass); each returns x = air density, y = refraction mask
const CRES_SHAPE = /* glsl */`
  vec2 shape(out float streakOut){
    // ONE standing crescent ")" in the cut plane: circle about C (behind the apex, at half height), its arc running
    // from the floor (foot) up to the crest; the apex rides at uTravel along the cut
    float H = uH, Rc = H * 0.78;
    vec2 C = vec2(uTravel - Rc, H * 0.5);
    vec2 rel = vL.xy - C; float rr = length(rel), ang = atan(rel.y, rel.x);
    float amax = asin(clamp(0.5 * H / Rc, 0.0, 1.0)), u = ang / amax;      // -1 at the floor, +1 at the crest
    float s = clamp(u * 0.5 + 0.5, 0.0, 1.0);
    float inArc = smoothstep(-1.08, -0.95, u) * (1.0 - smoothstep(0.6, 1.0, u));   // foot on the floor, tapering to a point at the crest
    float w = (0.1 + 0.3 * pow(sin(3.14159 * clamp(s * 0.9 + 0.05, 0.0, 1.0)), 0.7)) * (0.75 + 0.25 * uK) * (1.0 + 0.6 * uT / uLife);
    float dd = rr - Rc * (1.0 + 0.02 * snoise(vec2(s * 1.5 + uSeed, uT * 1.5)));   // a smooth, barely wandering edge
    float prof = dd > 0.0 ? exp(-pow(dd / (w * 0.12), 2.0)) : exp(-pow(dd / (w * 1.5), 2.0));   // razor-crisp leading face, smooth wake behind
    // violent moving AIR, not a shaded surface (user 13:15): the body is almost all refraction; what is drawn is a thin
    // compressed-air edge highlight plus faint speed lines streaming back from it along the travel direction. The speed
    // lines are smooth flow noise (simplex, fine across the arc, long along the travel, flowing backwards) - no squiggles
    float k = uT / uLife;
    float behind = max(-dd, 0.0);
    float lines = snoise(vec2(s * 9.0 + uSeed, behind * 0.3 + uT * 2.0)) * 0.5 + 0.5;
    lines = smoothstep(0.2, 1.0, lines) * (snoise(vec2(s * 5.0 - uSeed, behind * 0.25 - uT * 1.5)) * 0.35 + 0.65);
    float trail = exp(-behind / (0.6 + 1.2 * uK)) * step(dd, 0.0);           // the streaming wake, falling off behind the edge
    float hi = exp(-pow(dd / (w * 0.09), 2.0));                                 // the compressed-air edge
    float fade = smoothstep(0.0, 0.03, uT) * (1.0 - smoothstep(0.45, 1.0, k));
    streakOut = 0.55 + 0.45 * hi;
    float vis = hi * 0.42 + prof * 0.012;                                      // only the thin compressed-air edge is drawn; the body is refraction
    float bend = hi * 1.0 + prof * 0.7 + trail * (0.4 + 0.2 * lines);         // refraction: strongest at the edge, the wake shimmering behind
    return vec2(vis, bend) * inArc * fade; }`;

const VIS_FS = (shape) => /* glsl */`${SNOISE}
  varying vec3 vL; varying vec2 vDir; varying vec2 vUv;
  ${shape}
  void main(){ float st; vec2 s = shape(st);
    float a = clamp(s.x * uAlpha, 0.0, 0.4); if (a < 0.002) discard;
    vec3 col = mix(vec3(0.72, 0.74, 0.76), vec3(0.88, 0.9, 0.92), st);        // pale steel / dust-white air, no glow
    gl_FragColor = vec4(col, a); }`;
const DIST_FS = (shape) => '#include <packing>\n' + /* glsl */`${SNOISE}
  uniform sampler2D tDepth; uniform vec2 uScreen; uniform float uNear, uFar;
  varying vec3 vL; varying vec2 vDir; varying vec2 vUv;
  ${shape}
  void main(){
    float sd = texture2D(tDepth, gl_FragCoord.xy / uScreen).r;               // hidden behind something nearer: no bend
    float vis = clamp((perspectiveDepthToViewZ(gl_FragCoord.z, uNear, uFar) - perspectiveDepthToViewZ(sd, uNear, uFar)) / 0.08 + 1.0, 0.0, 1.0);
    float st; vec2 s = shape(st); float m = min(s.y, 1.6) * vis * uDist;
    // heat haze: a smooth domain-warped simplex offset field in wave-relative coordinates, streaming back off the edge,
    // on top of the coherent forward push - the world behind the sheet wobbles like air under pressure
    vec2 q = vec2((vL.x - uTravel) * 3.2 + uT * 6.0, vL.y * 3.6) + uSeed;
    vec2 wq = q + vec2(snoise(q * 0.5 + 3.1), snoise(q * 0.5 - 7.7)) * 0.6;
    vec2 hz = vec2(snoise(wq), snoise(wq + 19.3)) * 0.7 + vec2(snoise(wq * 2.3 + 5.0), snoise(wq * 2.3 - 2.0)) * 0.3;
    gl_FragColor = vec4((vDir * 0.9 + hz * 0.32) * m, m, 1.0); }`;   // a fine, gentle haze: a few pixels of shimmer, never a melting glass sheet   // rg: screen offset (forward push + haze), b: mask

function uniforms() {
  return { uT: { value: 0 }, uLife: { value: 1 }, uCres: { value: new THREE.Vector3(-1, 8, 4) }, uSeed: { value: 0 }, uK: { value: 1 }, uH: { value: 3 },
    uTravel: { value: 0 }, uDist: { value: 1 }, uAlpha: { value: 0.5 } };
}
function grid(nx, ny, f) {   // (u, v) grid -> f(u, v) = [x, y, z]
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny; pos.push(...f(u, v)); uv.push(u, v); }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 30); return g;
}

class Blast {
  constructor(scene) {
    this.u = uniforms(); this.on = false; this.t = 0; this.leaves = [];
    const C = grid(96, 64, (u, v) => [u, v, 0]);   // the wave's sheet (local x = along the cut, y = up), sized per blast in the vertex shader
    {
      const U = this.u;
      const vis = new THREE.ShaderMaterial({ vertexShader: CRES_VS, fragmentShader: VIS_FS(CRES_SHAPE), uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      const dis = new THREE.ShaderMaterial({ vertexShader: CRES_VS, fragmentShader: DIST_FS(CRES_SHAPE), uniforms: Object.assign({}, U, DIST_DEPTH), transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      const m = new THREE.Mesh(C, vis), d = new THREE.Mesh(C.clone(), dis);
      for (const o of [m, d]) { o.frustumCulled = false; o.renderOrder = 5; o.geometry.setDrawRange(0, 0); o.userData.tilt = 0; }
      scene.add(m); DISTORT_SCENE.add(d);   // (DISTORT_SCENE's children must all be meshes: main.js reads their draw ranges)
      this.leaves.push(m, d);
    }
  }
  meshes() { return this.leaves; }
  show(on) { for (const m of this.meshes()) m.geometry.setDrawRange(0, on ? m.geometry.index.count : 0); }
}

export class WindBlast {
  constructor(scene, fx) {
    this.fx = fx; this.pool = [new Blast(scene), new Blast(scene)]; this.i = 0;
  }
  // contact: the blade's ground contact; fwd: the cut's direction on the floor; tier 0..2; reach: the blade's length
  blast(contact, fwd, tier, reach, world) {
    const B = this.pool[this.i++ % this.pool.length], u = B.u, k = Math.min(2, Math.max(0, tier | 0));
    const f = fwd.clone().setY(0).normalize(), gy = world ? world.groundAt(contact.x, contact.z, contact.y + 0.5).y : contact.y;
    B.on = true; B.t = 0; B.k = k; B.gy = gy; B.o = new THREE.Vector3(contact.x, gy, contact.z); B.f = f; B.side = new THREE.Vector3(-f.z, 0, f.x); B.world = world;
    B.range = [6, 9, 13][k]; B.life = [0.8, 0.95, 1.15][k]; B.emitT = 0; B.emitE = 0; B.x = 0;
    u.uLife.value = B.life; u.uSeed.value = Math.random() * 50; u.uK.value = [0.7, 0.85, 1.0][k]; u.uH.value = [2.4, 3.3, 4.6][k];
    u.uAlpha.value = [0.85, 0.95, 1.0][k]; u.uDist.value = [2.0, 2.6, 3.2][k];
    // the sheet spans from just behind the contact to past the wave's full run, and up over its crest
    const H = u.uH.value; u.uCres.value.set(-H * 0.4, B.range + H * 0.4, H * 1.08);
    // orientation: local +x = the cut, y up
    const yaw = Math.atan2(-f.z, f.x);
    for (const m of B.meshes()) { m.position.set(B.o.x, gy, B.o.z); m.rotation.set(m.userData.tilt, yaw, 0, 'YXZ'); m.updateMatrixWorld(); }
    B.show(true); this.update(0, B);
    if (this.fx.van) this.fx.van.chips(B.o.clone().setY(gy + 0.1), Math.round(8 + 6 * k), f, gy, { speed: 4 + 2 * k, up: 2.4 + 0.6 * k, size: 0.026 + 0.01 * k, life: 2.6 });
    return B;
  }
  update(dt, only = null) {
    for (const B of only ? [only] : this.pool) {
      if (!B.on) continue;
      B.t += dt; const u = B.u;
      if (B.t >= B.life) { B.on = false; B.show(false); continue; }
      const kk = 2.6, e = (1 - Math.exp(-kk * B.t)) / (1 - Math.exp(-kk * B.life));
      const x0 = B.x; B.x = B.range * e; u.uT.value = B.t; u.uTravel.value = B.x;
      const gp = this.fx.gp; if (!gp || dt <= 0) continue;
      const live = 1 - B.t / B.life, spd = (B.x - x0) / dt, H = u.uH.value, Rc = H * 0.78, amax = Math.asin(Math.min(1, 0.5 * H / Rc));
      // wind (user 14:05: no big single motes - "sperms"): MANY tiny faint points released continuously from a set of
      // fixed source points along the crescent's edge. As the edge surges forward each source lays down a streakline,
      // so the points form continuous trailing streams; the curl / perlin flow then bends and curls those streams in
      // the wake. Each source's output breathes with its own phase, so density varies along every filament.
      if (!B.src) B.src = Array.from({ length: 56 }, (_, n) => ({ a: ((n + Math.random()) / 56) * 1.9 - 0.95, ph: Math.random() * 6.28, wf: 3 + Math.random() * 5, w: 0.5 + Math.random(), sd: rnd(0.5), acc: 0 }));
      const total = (2000 + 1000 * B.k) * live * dt, p = new THREE.Vector3(), v = new THREE.Vector3(), j = new THREE.Vector3();
      for (const S of B.src) {
        S.acc += total / 56 * S.w * Math.max(0, 0.35 + 0.65 * Math.sin(S.ph + B.t * 9.0) + 0.3 * Math.sin(S.ph * 2.3 + B.t * 23.0));
        // each source wanders slowly along the edge, so its streakline undulates instead of ruling a straight ray
        const a = Math.max(-0.97, Math.min(0.97, S.a + 0.09 * Math.sin(S.ph * 1.7 + B.t * S.wf) + 0.05 * Math.sin(S.ph * 3.1 + B.t * S.wf * 2.3))) * amax;
        const ex = B.x - Rc + Math.cos(a) * Rc, ey = H * 0.5 + Math.sin(a) * Rc;
        v.copy(B.f).multiplyScalar(spd * 0.22).addScaledVector(B.side, S.sd + 0.4 * Math.sin(S.ph + B.t * S.wf * 0.7)).setY(Math.sin(a) * 0.15 + 0.12 * Math.sin(S.ph * 0.6 + B.t * S.wf));   // (no upward bias: the air streams back, it doesn't rise into a glitter cloud)
        while (S.acc >= 1) {
          S.acc -= 1;
          const back = Math.random() * Math.max(0.02, B.x - x0);   // spread along this frame's stretch of travel: no frame-rate beads
          p.copy(B.o).addScaledVector(B.f, ex - back - 0.04).addScaledVector(B.side, rnd(0.08)).setY(B.gy + Math.max(0.04, ey + rnd(0.06)));
          // a tight cluster of ~6 points sharing one velocity: they ride the flow together as a short soft filament
          j.set(rnd(0.12), rnd(0.08), rnd(0.12)).add(v); const lf = 0.45 + Math.random() * 0.5;
          for (let q = 0; q < 6; q++) gp.emit(_c.set(p.x + rnd(0.035), p.y + rnd(0.025), p.z + rnd(0.035)), j.clone().addScaledVector(B.f, rnd(0.08)), lf * (0.9 + Math.random() * 0.2), 4.07, 0.01 + Math.random() * 0.008);
        }
      }
      // dust + grit kicked up beneath its foot and rolled along the floor in its wake: clustered fine grains, not puffs
      const c = new THREE.Vector3();
      B.emitT += dt * (70 + 45 * B.k) * live;   // clusters per second (x ~14 grains each)
      while (B.emitT >= 1) {
        B.emitT -= 1;
        const low = Math.random() < 0.7, h = low ? 0.03 + Math.random() * 0.12 : Math.random() * H * 0.5;
        c.copy(B.o).addScaledVector(B.f, x0 + Math.random() * (B.x - x0) - 0.3 - Math.random() * 0.6).addScaledVector(B.side, (Math.random() - 0.5) * (0.5 + 0.3 * B.k)).setY(B.gy + h);
        v.copy(B.f).multiplyScalar(spd * (0.1 + Math.random() * 0.25)).addScaledVector(B.side, rnd(1.6)).setY((low ? 0.5 : 0.1) + Math.random() * (0.9 + 0.3 * B.k));
        const n = 10 + (Math.random() * 10 | 0), r = 0.06 + Math.random() * 0.12, life = 0.6 + Math.random() * 0.7;
        for (let q = 0; q < n; q++) {
          p.set(c.x + rnd(r), c.y + rnd(r * 0.6), c.z + rnd(r));
          gp.emit(p, v.clone().add(new THREE.Vector3(rnd(0.15), rnd(0.1), rnd(0.15))), life * (0.8 + Math.random() * 0.4), 4.03, 0.007 + Math.random() * 0.008);
        }
      }
    }
  }
}
