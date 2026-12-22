// Human-form World Splitter: the WIND BLAST. When the blade cleaves into the floor (all charge tiers, scaled by tier)
// a forceful air-pressure blast tears out along the cut and outward from the blade's ground contact. Physical air,
// never a glow: pale steel-white, low opacity, normal (not additive) blending.
//   - ground blast field: a forward-biased fan of swept air streaks hugging the floor behind a noise-broken front
//     (the front's radius wanders with layered simplex noise per angle; the back side fades out: never a ring)
//   - pressure wall: a low curtain of wind standing on that same front, ragged top edge, rushing forward
//   - air-slash crescent: a brief pale band along the blade's swept arc that flies on down the cut and tears apart
//   - refraction: each of the three also writes into the slash-distortion height field (DISTORT_SCENE, main.js), so
//     the world bends behind the blast front like heat haze - the visible shock is the bend, not a drawn ring
//   - particles: air streaks swept along the cut, stone dust rolled out along the floor by the front, grit / chips
// Programs: 6 materials of 3 shader pairs; the meshes always exist (drawRange 0 while idle), so the load-time
// compile + prewarm discovery cover them - nothing compiles during play. Loop-free shaders.
import * as THREE from 'three';
import { DISTORT_SCENE, DIST_DEPTH } from './fx.js';

const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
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
  uniform float uT, uLife, uRad, uRmax, uSeed, uK, uH, uReach, uTravel, uDist, uAlpha; uniform vec3 uCres;
  // the blast front's radius at angle th from the cut: a forward lobe, broken by two octaves of wandering noise
  float frontR(float th){
    float c = cos(th);
    float lobe = mix(0.4, 1.0, pow(max(c, 0.0), 1.4));
    float n = snoise(vec2(th * 2.3 + uSeed, uT * 1.6)) * 0.6 + snoise(vec2(th * 6.1 - uSeed * 1.7, uT * 3.1 + 4.0)) * 0.3;
    return uRad * lobe * (1.0 + 0.17 * n); }
  float lifeFade(){ float k = uT / uLife; return smoothstep(0.0, 0.035, uT) * (1.0 - smoothstep(0.3, 1.0, k)); }`;

// vertex: world position, local blast coordinates, and the screen-space direction the air is pushing (for refraction)
const VS_HEAD = /* glsl */`${SNOISE}
  varying vec3 vL; varying vec2 vDir; varying vec2 vUv;
  vec2 scrDir(vec3 wp, vec3 wdir){ vec4 a = projectionMatrix * viewMatrix * vec4(wp, 1.0), b = projectionMatrix * viewMatrix * vec4(wp + wdir * 0.25, 1.0);
    vec2 d = b.xy / b.w - a.xy / a.w; float l = length(d); return l > 1e-6 ? d / l : vec2(0.0); }`;
// ground fan: a flat grid in local xz (x = along the cut), 12 cm over the floor
const GROUND_VS = VS_HEAD + /* glsl */`
  void main(){ vUv = uv; vec3 p = vec3(position.x * uRmax, 0.12, position.z * uRmax); vL = p;
    vec4 wp = modelMatrix * vec4(p, 1.0); vec2 rd = length(p.xz) > 1e-4 ? normalize(p.xz) : vec2(1.0, 0.0);
    vDir = scrDir(wp.xyz, normalize((modelMatrix * vec4(rd.x, 0.0, rd.y, 0.0)).xyz));
    gl_Position = projectionMatrix * viewMatrix * wp; }`;
// pressure wall: a strip (u = angle, v = height) stood on the front itself
const WALL_VS = VS_HEAD + /* glsl */`
  void main(){ vUv = uv; float th = (uv.x * 2.0 - 1.0) * 1.0; float r = frontR(th) * 0.985;
    float h = uH * (0.55 + 0.45 * max(cos(th), 0.0)) * (0.85 + 0.3 * snoise(vec2(th * 3.0 + uSeed, uT * 2.0)));
    vec3 p = vec3(cos(th) * r, uv.y * h, sin(th) * r); vL = p;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vDir = scrDir(wp.xyz, normalize((modelMatrix * vec4(cos(th), 0.0, sin(th), 0.0)).xyz));
    gl_Position = projectionMatrix * viewMatrix * wp; }`;
// crescent: a vertical sheet in the cut's plane (local x = along the cut, y = up)
const CRES_VS = VS_HEAD + /* glsl */`
  void main(){ vUv = uv; vec3 p = vec3(uCres.x + position.x * uCres.y, 0.02 + position.y * uCres.z, 0.0); vL = p;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vDir = scrDir(wp.xyz, normalize((modelMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz));
    gl_Position = projectionMatrix * viewMatrix * wp; }`;

// ---- shapes (shared by the visible and the refraction pass); each returns x = air density, y = refraction mask
const GROUND_SHAPE = /* glsl */`
  vec2 shape(out float streakOut){
    vec2 p = vL.xz; float r = length(p), th = atan(p.y, p.x);
    float Rf = frontR(th), d = r / max(Rf, 1e-3);
    float ang = smoothstep(-0.45, 0.55, cos(th));                              // the blast is thrown forward; behind fades away
    // streaks stretched along the flow (low radial, high tangential frequency), dragged outward, domain-warped
    vec2 q = vec2(r * 0.55 - uT * 5.0, th * max(r, 0.6) * 2.4 + uSeed);
    q += vec2(snoise(q * 0.45 + 3.1), snoise(q * 0.45 - 7.7)) * 0.7;
    float st = fbm3(q) * 0.5 + 0.5; streakOut = st;
    float grain = snoise(p * 3.1 + uSeed + uT * 1.3) * 0.5 + 0.5;
    float wake = smoothstep(0.12, 0.92, d) * (1.0 - smoothstep(0.9, 1.04, d)) * (0.35 + 0.65 * d * d);
    float dens = wake * smoothstep(0.12, 0.92, st) * (0.6 + 0.4 * grain) * ang;
    float band = exp(-pow((d - 0.94) / 0.075, 2.0)) * ang * (0.45 + 0.55 * st);    // the pressure front itself
    return vec2(dens, band + wake * 0.25 * st) * lifeFade(); }`;
const WALL_SHAPE = /* glsl */`
  vec2 shape(out float streakOut){
    float th = (vUv.x * 2.0 - 1.0) * 1.0, v = vUv.y;
    float ang = smoothstep(0.54, 0.9, cos(th));
    vec2 q = vec2(th * 7.0 + uSeed, v * 1.6 - uT * 3.5); q += vec2(snoise(q * 0.7 + 1.3), snoise(q * 0.7 - 2.9)) * 0.5;
    float st = fbm3(q) * 0.5 + 0.5; streakOut = st;
    float top = 0.35 + 0.65 * (snoise(vec2(th * 4.0 - uSeed, uT * 2.4)) * 0.5 + 0.5);   // ragged, torn top edge
    float vert = smoothstep(0.0, 0.06, v) * (1.0 - smoothstep(top * 0.35, top, v));
    float dens = vert * smoothstep(0.15, 0.95, st) * ang;
    return vec2(dens * 0.26, vert * ang * (0.5 + 0.5 * st)) * lifeFade(); }`;
const CRES_SHAPE = /* glsl */`
  vec2 shape(out float streakOut){
    // the blade's swept arc: about the shoulder (uReach back, 1.5 m up from the contact), flying on down the cut
    vec2 P0 = vec2(-uReach * 0.62 + uTravel, 1.5);
    vec2 rel = vL.xy - P0; float Rc = length(vec2(uReach * 0.62, 1.5)) * (1.0 + 0.25 * uT / uLife);
    float rr = length(rel), phi = atan(rel.x, rel.y);                         // 0 = straight up, increasing toward the cut
    float phiC = atan(uReach * 0.62, -1.5), s = clamp((phi - 0.35) / (phiC - 0.35), 0.0, 1.0);
    float inArc = smoothstep(0.0, 0.08, (phi - 0.35) / (phiC - 0.35)) * (1.0 - smoothstep(0.92, 1.0, (phi - 0.35) / (phiC - 0.35)));
    float w = (0.05 + 0.17 * pow(sin(3.14159 * s), 0.8)) * (0.7 + 0.3 * uK);    // crescent: thick in the middle, tapering to points
    float dd = rr - Rc; float prof = exp(-pow(dd / (dd > 0.0 ? w * 0.45 : w), 2.0));   // crisp leading edge, soft trailing side
    vec2 q = vec2(s * 16.0 - uT * 26.0 + uSeed, dd * 5.0); q += vec2(snoise(q * 0.5 + 2.2), snoise(q * 0.5 - 5.1)) * 0.6;
    float st = fbm3(q) * 0.5 + 0.5; streakOut = st;
    float tear = smoothstep(0.35 + 0.55 * smoothstep(0.1, 0.6, uT / uLife), 0.95, st + 0.2);   // tears apart as it flies
    float k = 1.0 - smoothstep(0.0, 1.0, uT / uLife);
    return vec2(prof * inArc * tear * k * 0.22, prof * inArc * (0.5 + 0.5 * st) * k) * smoothstep(0.0, 0.02, uT); }`;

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
    float st; vec2 s = shape(st); float m = s.y * vis * uDist;
    vec2 rip = vec2(snoise(vL.xz * 5.0 + vL.y * 3.0 + uT * 9.0), snoise(vL.zy * 5.5 - vL.x * 2.0 - uT * 8.0));
    gl_FragColor = vec4((vDir * 1.6 + rip * 0.6) * m, m, 1.0); }`;   // rg: screen offset (pushed outward + shimmer), b: mask

function uniforms() {
  return { uT: { value: 0 }, uLife: { value: 1 }, uRad: { value: 0.01 }, uRmax: { value: 5 }, uCres: { value: new THREE.Vector3(-3, 8, 4) }, uSeed: { value: 0 }, uK: { value: 1 }, uH: { value: 1.5 }, uReach: { value: 2 },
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
    this.u = uniforms(); this.on = false; this.t = 0;
    // ground fan spans x -0.45..1.05, z -0.75..0.75 of the max radius (scaled per blast); wall strip; crescent sheet
    const G = grid(64, 64, (u, v) => [-0.45 + 1.5 * u, 0, -0.75 + 1.5 * v]);
    const W = grid(72, 10, (u, v) => [u, v, 0]);
    const C = grid(56, 40, (u, v) => [u, v, 0]);
    const mk = (geo, vs, shape) => {
      const vis = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: VIS_FS(shape), uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      const dis = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: DIST_FS(shape), uniforms: Object.assign({}, this.u, DIST_DEPTH), transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      const m = new THREE.Mesh(geo, vis), d = new THREE.Mesh(geo, dis);   // (the two share the geometry but not the draw range object - see below)
      d.geometry = geo.clone(); for (const o of [m, d]) { o.frustumCulled = false; o.renderOrder = 5; o.geometry.setDrawRange(0, 0); }
      scene.add(m); DISTORT_SCENE.add(d); return [m, d];   // (DISTORT_SCENE's children must all be meshes: main.js reads their draw ranges)
    };
    this.ground = mk(G, GROUND_VS, GROUND_SHAPE);
    this.wall = mk(W, WALL_VS, WALL_SHAPE);
    this.cres = mk(C, CRES_VS, CRES_SHAPE);
  }
  meshes() { return [...this.ground, ...this.wall, ...this.cres]; }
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
    B.on = true; B.t = 0; B.k = k; B.gy = gy; B.o = new THREE.Vector3(contact.x, gy, contact.z); B.f = f; B.side = new THREE.Vector3(-f.z, 0, f.x);
    B.rmax = [5.0, 7.5, 11.0][k]; B.life = [0.8, 0.95, 1.15][k]; B.reach = Math.max(1.3, reach || 1.5); B.emitT = 0;
    u.uLife.value = B.life; u.uSeed.value = Math.random() * 50; u.uK.value = [0.7, 0.85, 1.0][k]; u.uH.value = [0.7, 1.0, 1.4][k];
    u.uReach.value = B.reach; u.uAlpha.value = [0.42, 0.5, 0.58][k]; u.uDist.value = [1.6, 2.2, 2.8][k];
    // orientation: local +x = the cut, +z = its right side, y up
    const yaw = Math.atan2(-f.z, f.x);
    for (const m of B.meshes()) { m.position.set(B.o.x, gy, B.o.z); m.rotation.set(0, yaw, 0); m.updateMatrixWorld(); }
    u.uRmax.value = B.rmax;
    // crescent sheet: x from behind the shoulder to where it will have flown, y up to above the arc
    const cx0 = -B.reach * 0.62 - 2.2, cx1 = B.reach * 0.62 + 1.2 + [3.0, 4.5, 6.5][k];
    u.uCres.value.set(cx0, cx1 - cx0, 1.5 + B.reach + 1.2);
    B.show(true); this.update(0, B);
    // the first rush of air: pale streaks swept down the cut off the blade line, grit and chips flung forward
    const gp = this.fx.gp, P = 1 + 0.6 * k;
    if (gp) {
      for (let i = 0; i < Math.round(40 * P); i++) {
        const a = Math.random() * B.reach, h = 0.1 + Math.random() * Math.random() * (1.2 + 0.5 * k);
        const p = B.o.clone().addScaledVector(f, a - B.reach * 0.3).addScaledVector(B.side, rnd(0.35 + 0.25 * k)).setY(gy + h);
        const v = f.clone().multiplyScalar((7 + Math.random() * 7) * (0.8 + 0.25 * k)).addScaledVector(B.side, rnd(2.5)).setY(rnd(0.6) + 0.3);
        gp.emit(p, v, 0.3 + Math.random() * 0.4, 4.07, 0.05 + Math.random() * 0.04);
      }
    }
    if (this.fx.van) this.fx.van.chips(B.o.clone().setY(gy + 0.1), Math.round(10 + 8 * k), f, gy, { speed: 5 + 2 * k, up: 2.2 + 0.6 * k, size: 0.028 + 0.01 * k, life: 2.6 });
    return B;
  }
  update(dt, only = null) {
    for (const B of only ? [only] : this.pool) {
      if (!B.on) continue;
      B.t += dt; const u = B.u;
      if (B.t >= B.life) { B.on = false; B.show(false); continue; }
      const kk = 3.2, e = (1 - Math.exp(-kk * B.t)) / (1 - Math.exp(-kk * B.life));
      u.uT.value = B.t; u.uRad.value = Math.max(0.05, B.rmax * 0.92 * e);
      u.uTravel.value = B.t * [7, 9, 12][B.k];
      // stone dust rolled out along the floor by the front while it still has force (first ~55% of its life)
      const gp = this.fx.gp;
      if (gp && dt > 0 && B.t < B.life * 0.55) {
        B.emitT += dt * (160 + 110 * B.k) * (1 - B.t / (B.life * 0.55));
        while (B.emitT >= 1) {
          B.emitT -= 1;
          const th = rnd(1.0) * Math.abs(rnd(1)), c = Math.cos(th), s = Math.sin(th);
          const r = u.uRad.value * (0.4 + 0.6 * Math.pow(Math.max(c, 0), 1.4)) * (0.82 + Math.random() * 0.2);
          const dir = B.f.clone().multiplyScalar(c).addScaledVector(B.side, s);
          const p = B.o.clone().addScaledVector(dir, r).setY(B.gy + 0.03 + Math.random() * 0.12);
          const v = dir.clone().multiplyScalar((1.6 + Math.random() * 2.4) * (1 + 0.3 * B.k)).setY(0.15 + Math.random() * 0.45);
          gp.emit(p, v, 0.7 + Math.random() * 0.7, Math.random() < 0.35 ? 4.07 : 4.03, 0.045 + Math.random() * 0.05);
        }
      }
    }
  }
}
