// Red "corruption power" VFX: crackling lightning ribbons, travelling energy waves (lit, crackling, collide with
// the world and dummies, explode on impact), explosions (shock shell, fireball, smoke, arcs, embers), hit bursts.
// Every material is created once up-front and every light is pooled: nothing here triggers shader recompiles.
import * as THREE from 'three';
import { ARM_T } from './ghostarms.js';
import { themeShader, themeColor, THEME, elementRed, ELEMENT, ghostArr, ghostHex } from './theme.js';
import { GF_GLSL, GF, GhostRibbons } from './ghostflame.js';
import { DISTORT_SCENE } from './fx.js';   // (circular import: only read in the constructor, after fx.js has evaluated)
const THEME_RED = () => elementRed();

// AgX desaturates very bright reds toward pink/white, so corruption colours stay deep and saturated; bloom carries the glow
const C_HOT = new THREE.Color(1.9, 0.14, 0.14), C_CORE = new THREE.Color(1.5, 0.0, 0.11), C_DEEP = new THREE.Color(0.45, 0.0, 0.04);
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const gss = (a = 1) => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5 * a;   // soft (bell-shaped) random: no hard edges
const GHOST_LIGHT = ghostHex(0x3cf2ff);
const SHOCK_RED = new THREE.Vector3(0.9, 0.08, 0.04), SHOCK_FROST = new THREE.Vector3(...ghostArr(0.12, 0.55, 0.62));   // an impact's instant flash: the element's colour, moderate (the default was a 3.0 / 1.6 / 1.2 white-hot core)
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();

// ------------------------------------------------------------------ lightning: camera-facing jagged ribbons
class Bolts {
  constructor(scene, max = 96, segs = 14) {
    this.max = max; this.segs = segs; this.list = [];
    const nv = max * (segs + 1) * 2;
    this.pos = new Float32Array(nv * 3); this.uv = new Float32Array(nv * 2); this.al = new Float32Array(nv);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aA', new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage));
    const idx = []; for (let b = 0; b < max; b++) for (let s = 0; s < segs; s++) { const o = b * (segs + 1) * 2 + s * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    g.setIndex(idx); this.geo = g;
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide,
      vertexShader: 'attribute float aA; varying vec2 vUv; varying float vA; void main(){ vUv=uv; vA=aA; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec2 vUv; varying float vA;
        void main(){ float d = abs(vUv.y - 0.5) * 2.0; float core = smoothstep(0.35, 0.0, d); float glow = pow(1.0 - d, 2.0);
          vec3 c = vec3(1.1, 0.0, 0.03) * glow + vec3(1.5, 0.12, 0.06) * core;
          gl_FragColor = vec4(c * vA, clamp(glow * vA * 0.7, 0.0, 1.0)); }` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.userData.noVelocity = true; scene.add(this.mesh);
  }
  // a bolt from a to b; jitter = displacement scale; life seconds; width metres; flicker re-randomises the path
  add(a, b, { jitter = 0.25, life = 0.1, width = 0.035, branch = 0.3 } = {}) {
    return;   // lightning crackles removed by request
    if (this.list.length >= this.max) this.list.shift();
    const bolt = { a: a.clone(), b: b.clone(), jitter, life, t: 0, width, pts: [] };
    this.reshape(bolt); this.list.push(bolt);
    if (branch > 0 && Math.random() < branch && this.list.length < this.max - 1) {
      const k = 0.3 + Math.random() * 0.4; const m = bolt.pts[Math.floor(k * this.segs)];
      const len = a.distanceTo(b) * (0.3 + Math.random() * 0.3);
      const e = m.clone().add(_v.set(rnd(), rnd(), rnd()).normalize().multiplyScalar(len));
      this.add(m, e, { jitter: jitter * 0.7, life: life * 0.8, width: width * 0.6, branch: 0 });
    }
  }
  reshape(bolt) {
    const N = this.segs; const pts = bolt.pts; pts.length = 0;
    const L = bolt.a.distanceTo(bolt.b);
    for (let i = 0; i <= N; i++) {
      const t = i / N; const p = bolt.a.clone().lerp(bolt.b, t);
      if (i > 0 && i < N) { const amp = Math.sin(Math.PI * t) * bolt.jitter * L * 0.35; p.add(_v.set(rnd(amp), rnd(amp), rnd(amp))); }
      pts.push(p);
    }
  }
  update(dt, camera) {
    for (const b of this.list) { b.t += dt; if (Math.random() < 0.45) this.reshape(b); }
    this.list = this.list.filter((b) => b.t < b.life);
    const cam = camera.position; let k = 0;
    const S = this.segs + 1;
    for (let bi = 0; bi < this.max; bi++) {
      const b = this.list[bi];
      for (let i = 0; i < S; i++) {
        const o = (bi * S + i) * 2;
        if (!b) { this.al[o] = this.al[o + 1] = 0; this.pos.fill(0, o * 3, o * 3 + 6); continue; }
        const p = b.pts[i], q = b.pts[Math.min(i + 1, S - 1)], r = b.pts[Math.max(i - 1, 0)];
        _u.subVectors(q, r).normalize(); _w.subVectors(cam, p).normalize(); _v.crossVectors(_u, _w).normalize().multiplyScalar(b.width * (0.6 + Math.random() * 0.6));
        this.pos[o * 3] = p.x + _v.x; this.pos[o * 3 + 1] = p.y + _v.y; this.pos[o * 3 + 2] = p.z + _v.z;
        this.pos[o * 3 + 3] = p.x - _v.x; this.pos[o * 3 + 4] = p.y - _v.y; this.pos[o * 3 + 5] = p.z - _v.z;
        this.uv[o * 2] = i / (S - 1); this.uv[o * 2 + 1] = 0; this.uv[o * 2 + 2] = i / (S - 1); this.uv[o * 2 + 3] = 1;
        const fl = (1 - b.t / b.life) * (0.55 + Math.random() * 0.45) * Math.sin(Math.PI * (i / (S - 1))) ** 0.3;
        this.al[o] = this.al[o + 1] = fl;
      }
      if (b) k = bi + 1;
    }
    this.geo.setDrawRange(0, k * this.segs * 6);
    // (perf) only the drawn bolts' vertices go to the GPU (nothing while there are none)
    for (const n of ['position', 'uv', 'aA']) { const a = this.geo.attributes[n]; a.clearUpdateRanges(); if (k) { a.addUpdateRange(0, k * S * 2 * a.itemSize); a.needsUpdate = true; } }
  }
}

// ------------------------------------------------------------------ shells (shockwave spheres / fireball cores), pooled
const SHELL_FS = `uniform float uT; uniform float uKind; varying vec3 vN; varying vec3 vV; varying vec3 vP;
  float h(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float vn(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
    return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
  void main(){
    float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uKind > 0.5 ? 1.2 : 6.0);
    float n = vn(vP * 5.0 + uT * 3.0) * 0.6 + vn(vP * 11.0 - uT * 5.0) * 0.4;
    float fade = 1.0 - uT;
    vec3 c;
    if (uKind > 0.5) { // fireball core: hot centre turning to deep red, breaking up
      float a = smoothstep(uT * 0.9, uT * 0.9 + 0.25, n) * fade;
      c = mix(vec3(0.25, 0.0, 0.02), vec3(1.9, 0.12, 0.14), (1.0 - fres) * fade * fade) * a;
      gl_FragColor = vec4(c, a * 0.85); return;
    }
    // shock shell: thin rim that darkens/reddens what's behind it
    float r = fres * fade * fade * (0.5 + n * 0.8);
    gl_FragColor = vec4(vec3(1.4, 0.0, 0.1) * r, clamp(r * 0.25, 0.0, 0.3));
  }`;
class Shells {
  constructor(scene, n = 10) {
    const geo = new THREE.IcosahedronGeometry(1, 3);
    const base = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { uT: { value: 0 }, uKind: { value: 0 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP=position; vec4 w=modelMatrix*vec4(position,1.0); vN=mat3(modelMatrix)*normal; vV=cameraPosition-w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: SHELL_FS });
    this.pool = [];
    for (let i = 0; i < n; i++) { const m = new THREE.Mesh(geo, base.clone()); m.visible = false; m.frustumCulled = false; m.userData.noVelocity = true; scene.add(m); this.pool.push({ m, t: 1, dur: 1, r0: 0, r1: 1 }); }
  }
  spawn(pos, r0, r1, dur, kind) {
    let s = this.pool.find((p) => !p.m.visible) || this.pool.reduce((a, b) => (a.t / a.dur > b.t / b.dur ? a : b));
    s.m.position.copy(pos); s.t = 0; s.dur = dur; s.r0 = r0; s.r1 = r1; s.m.visible = true; s.m.material.uniforms.uKind.value = kind; if (s.el) s.el.value = elementRed() ? 1 : 0;
    s.m.rotation.set(Math.random() * 6, Math.random() * 6, 0);
  }
  update(dt) {
    for (const s of this.pool) {
      if (!s.m.visible) continue; s.t += dt; const k = Math.min(1, s.t / s.dur);
      s.m.scale.setScalar(s.r0 + (s.r1 - s.r0) * (1 - (1 - k) ** 3)); s.m.material.uniforms.uT.value = k;
      if (k >= 1) s.m.visible = false;
    }
  }
}

// ------------------------------------------------------------------ flares: camera-facing radial glows (explosion cores, impacts)
class Flares {
  constructor(scene, camera, n = 10) {
    this.camera = camera; this.pool = [];
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { uA: { value: 0 }, uSeed: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv*2.0-1.0; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform float uA; uniform float uSeed; varying vec2 vUv;
        void main(){ float r = length(vUv); float ang = atan(vUv.y, vUv.x);
          float rays = pow(abs(sin(ang * 5.0 + uSeed)) * 0.5 + abs(sin(ang * 9.0 - uSeed * 1.7)) * 0.5, 6.0) * smoothstep(1.0, 0.1, r) * 0.7;
          float core = exp(-r * r * 18.0); float halo = exp(-r * r * 3.5);
          vec3 c = vec3(1.4, 0.1, 0.05) * core + vec3(0.9, 0.0, 0.03) * (halo * 0.7 + rays);
          gl_FragColor = vec4(c * uA, clamp((halo * 0.55 + core) * uA, 0.0, 0.95)); }` });
    const geo = new THREE.PlaneGeometry(2, 2);
    for (let i = 0; i < n; i++) { const m = new THREE.Mesh(geo, mat.clone()); m.visible = false; m.frustumCulled = false; m.userData.noVelocity = true; m.renderOrder = 5; scene.add(m); this.pool.push({ m, t: 1, dur: 1, s0: 1, s1: 1 }); }
  }
  spawn(pos, s0, s1, dur) {
    const f = this.pool.find((p) => !p.m.visible) || this.pool.reduce((a, b) => (a.t / a.dur > b.t / b.dur ? a : b));
    f.m.position.copy(pos); f.t = 0; f.dur = dur; f.s0 = s0; f.s1 = s1; f.m.visible = true; f.m.material.uniforms.uSeed.value = Math.random() * 6; if (f.el) f.el.value = elementRed() ? 1 : 0;
  }
  update(dt) {
    for (const f of this.pool) {
      if (!f.m.visible) continue; f.t += dt; const k = Math.min(1, f.t / f.dur);
      f.m.quaternion.copy(this.camera.quaternion); f.m.scale.setScalar(f.s0 + (f.s1 - f.s0) * Math.sqrt(k));
      f.m.material.uniforms.uA.value = (1 - k) ** 1.5; if (k >= 1) f.m.visible = false;
    }
  }
}

// ------------------------------------------------------------------ energy waves (crescents)
const WAVE_FS = `uniform float uFade; uniform float uTime; uniform float uAlive[12]; uniform float uGF, uSeed; varying vec2 vUv; varying vec3 vWp;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
  float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  ${GF_GLSL}
  void main(){
    if (uGF > 0.5) {
      // GHOSTFLAME crescent (bone-form Unleash / sword-art waves, 18:52): a roaring sheet of cold fire - tongues rooted
      // along the leading edge stream back over the blade toward its trailing edge, curling and licking, ragged; the
      // glow copy (uSeed 1, larger) adds a second, offset sheet of licks peeling off ahead of and around it
      float fsx = clamp(vUv.x * 12.0 - 0.5, 0.0, 11.0); int j0 = int(floor(fsx)); int j1 = min(j0 + 1, 11);
      float aliveG = mix(uAlive[j0], uAlive[j1], smoothstep(0.0, 1.0, fract(fsx)));
      float alongG = pow(max(sin(3.14159 * vUv.x), 0.0), 0.55);
      float y = (1.0 - vUv.y) * (0.95 + 0.5 * (1.0 - alongG)) - 0.04;
      vec2 bc = gfFireS(vUv.x * 16.0 + uSeed * 37.0, max(y, 0.0), uTime * 1.25 + uSeed * 3.0, 0.0, 4.0);
      bc *= smoothstep(0.0, 0.25, alongG) * smoothstep(0.0, 0.6, aliveG + (bc.x - 0.5) * 0.3);
      float hG = bc.x;
      vec3 fnr = normalize(cross(dFdx(vWp), dFdy(vWp))); float face = smoothstep(0.12, 0.55, abs(dot(fnr, normalize(cameraPosition - vWp))));   // grazing: the flat crescent fades (the ribbons carry it)
      bc *= face;
      vec3 c = gfColor(bc) * uFade * 0.5;
      gl_FragColor = vec4(c, clamp(smoothstep(0.0, 0.7, hG) * 0.22 * uFade, 0.0, 1.0));
      return;
    }
    float along = pow(max(sin(3.14159 * vUv.x), 0.0), 0.7);
    float e = vUv.y;                                     // 1 = leading (convex) edge
    float flow = n2(vec2(vUv.x * 14.0 - uTime * 9.0, e * 5.0 + uTime * 3.0)) * 0.6 + n2(vec2(vUv.x * 33.0 + uTime * 6.0, e * 11.0)) * 0.4;
    float body = smoothstep(0.0, 0.55, e) * (0.35 + flow * 0.9);
    float edge = smoothstep(0.78, 1.0, e);
    float tear = smoothstep(0.25, 0.5, flow + e * 0.5);   // ragged trailing edge
    vec3 c = vec3(0.9, 0.0, 0.07) * body + vec3(1.6, 0.02, 0.12) * edge * (0.8 + flow * 0.6) + vec3(1.9, 0.3, 0.25) * pow(edge, 6.0);
    // sections that have cut into something are consumed: masked out with a ragged burning boundary
    float fs = clamp(vUv.x * 12.0 - 0.5, 0.0, 11.0); int i0 = int(floor(fs)); int i1 = min(i0 + 1, 11);
    float alive = mix(uAlive[i0], uAlive[i1], smoothstep(0.0, 1.0, fract(fs)));
    float m = smoothstep(0.0, 0.6, alive + (flow - 0.5) * 0.35);
    float cov = clamp((body * 0.8 + edge) * along * tear * uFade * m, 0.0, 1.0);
    gl_FragColor = vec4(c * along * tear * uFade * m + vec3(2.2, 0.3, 0.1) * (1.0 - smoothstep(0.0, 0.25, abs(alive - 0.25))) * along * uFade * 0.6 * step(0.02, alive), cov * 0.55);
  }`;

// World Splitter effect lifetimes (s) - the wall's burning points, per element. The skill's cooldown (22:04: "resets roughly
// when the previous ones have faded out") is derived from these + the ghost arms' timing, so they stay in step.
export const SPLIT_FX = { boneWall: [9.0, 11.5], redWall: [5.0, 7.0], open: 1.0 };   // open: the cut tears along the path in ~1-2 s
export function splitterCooldown(human, red, tier) {
  if (tier < 2) return 2.0;   // lower tiers: a short ground-running wave (its cut + crackle are gone in ~1-2 s)
  if (human) return 4.0;      // human (vanilla): wind blast ~1.2 s + rubble chips / dust settling ~2.6 s
  if (red) return SPLIT_FX.redWall[1] + SPLIT_FX.open;                     // Berserk: the red wall burns out (~8 s)
  const arm = ARM_T.rise[1] + ARM_T.claw[1] + ARM_T.burn[1];
  return Math.max(SPLIT_FX.boneWall[1] + SPLIT_FX.open, arm * 0.9 + 0.5);   // bone: the ghostflame wall + the near arms (~12.5 s)
}
export class Corruption {
  constructor(scene, camera, fx) {
    this.scene = scene; this.camera = camera; this.fx = fx; this.time = 0;
    this.bolts = new Bolts(scene); this.shells = new Shells(scene); this.flares = new Flares(scene, camera);
    // Berserk World Splitter flame wall: burning path points + a few flickering lights (created up front, so the
    // light count never changes at runtime and nothing recompiles mid-fight)
    this.wall = []; this.wallLights = [];
    for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xff220a, 0, 7, 2); scene.add(l); this.wallLights.push(l); }
    // crescent geometry: local +X travel (convex edge), Y along the blade
    const seg = 48, A = 1.2; const pos = [], uv = [], idx = [];
    for (let i = 0; i <= seg; i++) {
      const u = i / seg, a = -A + 2 * A * u, th = Math.sin(Math.PI * u) * 0.62 + 0.04;
      pos.push(Math.cos(a), Math.sin(a), 0, Math.cos(a) * (1 - th) - 0.12, Math.sin(a) * (1 - th), 0); uv.push(u, 1, u, 0);
      if (i < seg) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    this.waveGeo = new THREE.BufferGeometry(); this.waveGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); this.waveGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); this.waveGeo.setIndex(idx);
    const wm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide,
      uniforms: { uFade: { value: 0 }, uTime: { value: 0 }, uAlive: { value: new Array(12).fill(1) }, uGF: { value: 0 }, uSeed: { value: 0 } },
      vertexShader: `uniform float uTime; varying vec2 vUv; varying vec3 vWp;
        float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        float nn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }
        void main(){ vUv = uv; vec3 p = position;
          // the blade of energy churns: its surface ripples and its trailing edge tears back
          p.z += (nn(vec2(uv.x * 6.0, uTime * 5.0)) - 0.5) * 0.18 * (1.0 - uv.y * 0.5);
          p.x -= nn(vec2(uv.x * 9.0 + 3.0, uTime * 7.0)) * 0.12 * (1.0 - uv.y);
          vWp = (modelMatrix * vec4(p, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`, fragmentShader: WAVE_FS });
    this.wavePool = [];
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(this.waveGeo, wm.clone()); m.visible = false; m.frustumCulled = false; m.userData.noVelocity = true; scene.add(m);
      const glow = new THREE.Mesh(this.waveGeo, wm.clone()); glow.scale.set(1.12, 1.25, 1); glow.position.x = -0.05; m.add(glow); glow.userData.noVelocity = true; glow.frustumCulled = false;
      const light = new THREE.PointLight(0xff1a08, 0, 7, 2); scene.add(light);
      this.wavePool.push({ m, glow, light, live: false });
    }
    this.waves = [];
    // GHOSTFLAME ribbons (the approved swing method, 20:27): 7 per wave slot streaming off the crescent's edge, 32 per nova ring
    this.gfWave = new GhostRibbons(scene, { n: 6 * 7, cols: 36, life: 0.7, width: 0.24, rise: 0.55, billow: 1.0, intensity: 1.5, distortScene: DISTORT_SCENE });
    this.gfNova = new GhostRibbons(scene, { n: 60, cols: 24, life: 0.42, width: 0.32, rise: 0.5, billow: 1.3, intensity: 1.3, distortScene: DISTORT_SCENE, soft: 0.12 });
    // the X skill's small nova (xnova2): its own set of the same ribbons (same program) scaled to its ~6.5 m reach / ~0.65 s flight;
    // uRed (set per cast) keeps the Berserk twin in the authored red ramp instead of the ghost re-light
    this.gfMini = new GhostRibbons(scene, { n: 40, cols: 20, life: 0.42, width: 0.3, rise: 0.5, billow: 1.2, intensity: 3.4, distortScene: DISTORT_SCENE, soft: 0.1 });
    // slash marks at hit points (thin crescents that flash and fade)
    this.marks = [];
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(this.waveGeo, wm.clone()); m.visible = false; m.frustumCulled = false; m.userData.noVelocity = true; scene.add(m); this.marks.push({ m, t: 1, dur: 1 }); }
    this.crackle = 0;
    // bone form re-lights all of this as cyan ghostfire (theme.js); Berserk keeps the authored blood red
    for (const o of [this.bolts.mesh, ...this.shells.pool.map((p) => p.m), ...this.flares.pool.map((p) => p.m), ...this.wavePool.flatMap((p) => [p.m, p.glow]), ...this.marks.map((k) => k.m)]) themeShader(o.material);
    for (const pl of [...this.shells.pool, ...this.flares.pool]) { pl.el = { value: 0 }; pl.m.material.uniforms.uThemeRed = pl.el; }   // explosions keep the element they were born with
    for (const sl of this.wavePool) { sl.el = { value: 0 }; sl.m.material.uniforms.uThemeRed = sl.el; sl.glow.material.uniforms.uThemeRed = sl.el; }
    for (const sl of this.wavePool) { sl.gf = { value: 0 }; sl.m.material.uniforms.uGF = sl.gf; sl.glow.material.uniforms.uGF = sl.gf; sl.glow.material.uniforms.uSeed.value = 1; }   // ghostflame look: bone-form travelling waves only (never the World Splitter's ground waves: gsarms owns those)   // per-blade element (set at launch, before any compile matters: the object is fixed from here on)
  }

  // ---- travelling energy wave released along the blade swing
  wave(player, { scale = 1, speed = 17, range = 70, power = 1, dir = null, along = null, origin = null, groundRun = false, blade = 0, rend = false, quiet = false } = {}) {
    const slot = this.wavePool.find((s) => !s.live) || (this.waves[0] && this.waves[0].slot); if (!slot) return;
    if (slot.live) this.endWave(slot.w, false);
    const blades = player.weapons.bladeSamples(2); const b = blades[Math.min(blade, blades.length - 1)];
    const base = b.pts[0], tip = b.pts[1];
    const fwd = (dir ? dir.clone() : player.facingVec(new THREE.Vector3())).setY(0).normalize();
    const al = along ? along.clone() : tip.clone().sub(base);
    al.addScaledVector(fwd, -al.dot(fwd)); if (al.lengthSq() < 1e-4) al.set(0, 1, 0); al.normalize();
    const z = new THREE.Vector3().crossVectors(fwd, al).normalize();
    const m = slot.m; m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(fwd, al, z));
    m.position.copy(origin || base.clone().lerp(tip, 0.55)).addScaledVector(fwd, 0.5);
    m.visible = true; slot.live = true;
    const w = { red: THEME_RED(), groundRun, rend, inside: false, lastMark: null, slot, t: 0, life: range / speed, s: 1.35 * scale, vel: fwd.clone().multiplyScalar(speed), fwd, al, power, hit: new Set(), player };
    w.alive = new Array(12).fill(1); w.vis = new Array(12).fill(1); w.lastBlast = -9;
    slot.m.material.uniforms.uAlive.value = w.vis; slot.glow.material.uniforms.uAlive.value = w.vis;
    w.p0 = m.position.clone().addScaledVector(fwd, -0.5);   // the blade's impact point (where the rend's scar starts)
    slot.w = w; this.waves.push(w);
    slot.el.value = w.red ? 1 : 0;   // the blade keeps the element it was launched in
    w.gf = !w.red && !groundRun && !rend; slot.gf.value = 0;   // (20:40) the crisp crescent blade stays as the core (its own shader); the ghostflame is layered on it
    { const si = this.wavePool.indexOf(slot); for (let j = 0; j < 7; j++) this.gfWave.cut(si * 7 + j); }
    if (groundRun) this.startCut(w);
    if (!quiet) { this.fx.flashLight(m.position, 0xff3a18, 10 * power, 6, 0.18); this.fx.addShake(0.08 * power); }
    for (let i = 0; i < (quiet ? 2 : 6); i++) this.boltAlong(w, 0.3);
    return w;
  }
  // ---- the ground cut of a ground-running wave (World Splitter): made on the impact frame, starting exactly where the
  // blade met the floor (w.p0) along the wave's line. It tears open from there at 3x the wave's speed until it reaches
  // the point where the crescent grinds the floor, then rides with it (front()). lead: it already shows on the impact
  // frame, through the hitstop.
  startCut(w) {
    const S = this.scorchField; if (!S || !S.world) return;
    const m = w.slot.m, p0 = w.p0, gy = S.world.groundAt(p0.x, p0.z, p0.y + 0.5).y, v = w.vel.length();
    const o = new THREE.Vector3(p0.x, gy, p0.z);
    w.cut = w.rend
      ? S.addLine(o, gy, w.fwd, { speed: v * 3, halfWidth: (0.32 + w.s * 0.1) * 1.25, height: (m.position.y - gy) + w.s * 1.05, frost: !w.red, heat: 1, life: 1, lead: 0.02 })
      : S.addLine(o, gy, w.fwd, { speed: v * 3, halfWidth: 0.16 + 0.17 * w.s, height: (m.position.y - gy) + w.s, frost: !w.red, heat: 0.85, life: 0.5, lead: 0.02 });
  }
  // the blade, still sinking after the touch, enters the floor further back: open the cut back to that point
  extendCut(w, p) {
    const S = this.scorchField, s = S && w && S._live(w.cut); if (!s) return;
    const a = (p.x - s.o.x) * s.dx + (p.z - s.o.z) * s.dz;
    if (a < -0.02 && s.K - a < 3.0) S.extendBack(w.cut, -a);
  }
  // advance the cut's front to the point where the crescent's arc meets the floor
  cutFront(w, sc, g) {
    const S = this.scorchField, s = S && S._live(w.cut); if (!s) return;
    const m = w.slot.m; const sy = Math.max(-1, Math.min(1, (g - m.position.y) / Math.max(sc, 1e-3)));
    S.front(w.cut, (m.position.x - s.o.x) * s.dx + (m.position.z - s.o.z) * s.dz + sc * Math.sqrt(1 - sy * sy));
  }
  boltAlong(w, life = 0.08) {
    const m = w.slot.m; const s = m.scale.x;
    const a0 = rnd(1.1), a1 = a0 + rnd(0.6);
    const p0 = _v.set(Math.cos(a0), Math.sin(a0), 0).applyQuaternion(m.quaternion).multiplyScalar(s).add(m.position).clone();
    const p1 = _w.set(Math.cos(a1) * (1 + Math.random() * 0.4), Math.sin(a1), rnd(0.3)).applyQuaternion(m.quaternion).multiplyScalar(s).add(m.position).clone();
    this.bolts.add(p0, p1, { jitter: 0.5, life, width: 0.03 * s, branch: 0.25 });
  }
  endWave(w, explode, at) {
    const slot = w.slot; slot.live = false; slot.m.visible = false; slot.light.intensity = 0;
    this.waves = this.waves.filter((x) => x !== w);
    if (explode) this.explode(at || slot.m.position.clone(), w.power * Math.max(0.7, slot.m.scale.x / 1.2), w.player, w.fwd.clone().negate());
  }

  // a single section of a wave cutting into something: crackle + flash; the first strike of a wave also detonates
  // the flame + force burst (one fluid volume, so it isn't re-triggered for every section)
  sectionBurst(w, p, floor = false) {
    const P = w.power;
    if (floor) {   // an edge grazing the floor: a contained glow where it cuts, not a scene-wide flash (no lens burst)
      if (this.fx.gp) this.fx.gp.flowBurst(p, Math.round(260 * P), 1.1 * P, 0.45, { radius: 0.04, size: 0.0016, kind: 7, per: 12 });
      this.fx.flashLight(p.clone(), 0xff3014, 7 * P, 3.2, 0.16);
      return;
    }
    this.impactBurst(p, null, 0.45 * P, false);   // the element's own small burst where this edge cut in
    this.fx.flashLight(p.clone(), 0xff3014, 14 * P, 5, 0.2);
    this.fx.post.burst = { p: p.clone(), I: Math.max(this.fx.post.burst ? this.fx.post.burst.I : 0, 0.3) };
    if (this.time - w.lastBlast > 0.2) { w.lastBlast = this.time; this.fx.addShake(0.08 * P); }   // (no fizzling crackle per section: a crescent strikes along its whole length, and a crackle burst at every section scattered specks over the whole wall)
  }
  // ---- World Splitter rend: the wave never stops. It burns a trench into the ground, cuts through walls (crackle +
  // scorch patch on each face it enters), passes through dummies, darkens the world while it travels, and streams a
  // dense mass of particles off its grinding edge all the way to the horizon.
  rendUpdate(w, sc, dt, world) {
    const m = w.slot.m, gp = this.fx.gp;
    // the swept slab is burned into the surfaces it passes (scorchfield.js, made on the impact frame): advance its front
    // to where the crescent's arc meets the floor ahead of its centre
    const g = world.groundAt(m.position.x, m.position.z, m.position.y + 0.5).y;
    const sy = Math.max(-1, Math.min(1, (g - m.position.y) / Math.max(sc, 1e-3))); const cutAhead = sc * Math.sqrt(1 - sy * sy);
    this.cutFront(w, sc, g);
    const contact = new THREE.Vector3(m.position.x, g, m.position.z).addScaledVector(w.fwd, cutAhead);
    // the rend leaves a wall of fire burning along its path for several seconds (Berserk demonic fire; bone form
    // ghostfire, re-lit cyan by the theme). It is laid ON the glowing rift (its wandering centre line), from where the
    // blade entered the floor up to the cut's opening front, igniting the moment the cut opens under it.
    const S = this.scorchField, s = S && S._live(w.cut);
    if (w.player && s) {
      const red = !!w.player.berserk, side = new THREE.Vector3(-w.fwd.z, 0, w.fwd.x);
      const lay = (u) => {   // u: metres from the first touch (negative: behind it, where the sinking blade entered)
        if (this.wall.length >= 420) return;
        const p = S.riftAt(w.cut, u + s.K, new THREE.Vector3()); p.y = world.groundAt(p.x, p.z, s.o.y + 1.5).y;
        if (Math.abs(p.y - s.o.y) > 2.5) return;
        const WL = red && !this.splitFx ? SPLIT_FX.redWall : SPLIT_FX.boneWall; /* (00:22: the Berserk rend burns the same wall as the bone one, in red) */ const q = { red, p, t: this.time, life: WL[0] + Math.random() * (WL[1] - WL[0]),   // (bone: the ghostflame wall lingers while its arms claw)
           seed: Math.random() * 100, side, acc: 0, anchor: Math.abs(u - Math.round(u / 4.5) * 4.5) < 0.161 };   // (00:55) light anchor every ~4.5 m
        this.wall.push(q);
        if (this.splitFx) this.splitFx.lay(q, w, u);   // the ghostflame wall + ghost arms (splitterflame.js); Berserk: the same, in red (00:22)
      };
      const hi = S.opened(w.cut) - s.K;   // opened so far, in first-touch coordinates
      if (w.wallHi === undefined) { w.wallHi = w.wallLo = 0; lay(0); }
      while (w.wallHi + 0.32 <= hi) { w.wallHi += 0.32; lay(w.wallHi); }
      while (w.wallLo - 0.32 >= -s.K) { w.wallLo -= 0.32; lay(w.wallLo); }
    }
    if (gp) {
      // grinding: crackle erupting where it cuts the ground, and a mass streaming off the crescent edge
      for (let i = 0; i < 70; i++) {
        const v = new THREE.Vector3(rnd(1.2), 0.5 + Math.random() * 1.8, rnd(1.2)).addScaledVector(w.fwd, -1.2 - Math.random() * 1.5);
        gp.emit(contact.clone().add(new THREE.Vector3(rnd(0.25), 0.03, rnd(0.25))), v, 0.4 + Math.random() * 0.6, 7, 0.0016 + Math.random() * 0.0012);
      }
      for (let i = 0; i < 120; i++) {
        const a = rnd(1.15); const p = _v.set(Math.cos(a), Math.sin(a), rnd(0.15)).applyQuaternion(m.quaternion).multiplyScalar(sc).add(m.position).clone();
        gp.emit(p, w.fwd.clone().multiplyScalar(-(0.4 + Math.random() * 1.8)).add(new THREE.Vector3(rnd(0.3), Math.random() * 0.5, rnd(0.3))), 0.45 + Math.random() * 0.5, 8, 0.0018 + Math.random() * 0.0012);
      }
    }
    // cutting through solids: a crackle where it enters each one (the cut itself is burned into the surface)
    let inside = false, entry = null;
    for (let i = 0; i <= 8; i++) {
      const a = -1.1 + 2.2 * i / 8; const p = _v.set(Math.cos(a), Math.sin(a), 0).applyQuaternion(m.quaternion).multiplyScalar(sc).add(m.position);
      if (p.y > g + 0.1) { const hs = world.hitSolid(p); if (!hs || hs.dummy) continue; inside = true; if (!entry) entry = p.clone(); }
    }
    if (inside && !w.inside && entry && gp) { gp.flowBurst(entry, 1400, 2.4, 0.8, { radius: 0.05, size: 0.0016, kind: 7, per: 14 }); this.fx.flashLight(entry.clone(), 0xff2a10, 24, 7, 0.25); }
    w.inside = inside;
    for (const d of world.dummies) {
      if (w.hit.has(d)) continue;
      const dx = d.pos.x - m.position.x, dz = d.pos.z - m.position.z;
      if (Math.hypot(dx, dz) < 0.6 + 0.4 * sc + (d.extra || 0)) {
        w.hit.add(d); world.hitTarget(d, (w.rend ? 160 : 70) * w.power, d.pos, 'wave'); d.flash = 1.8; d.corrupt = 1.5; d.wobV.x += w.fwd.x * 9 * w.power; d.wobV.y += w.fwd.z * 9 * w.power;   // the full-charge rend is devastating
        if (gp && !d.training) gp.flowBurst(d.pos.clone().setY(1.1), 1400, 2.4, 0.8, { radius: 0.05, size: 0.0016, kind: 7, per: 14 });   // (training dummies: straw, not crackle)
      }
    }
    if (w.t >= w.life) this.endWave(w, false);
  }
  // ---- flame wall: each path point is a burning source. Emission is clumped by moving multi-scale noise (tongues
  // that lick up, merge and die back), ignites in a fast run along the path, sustains, then gutters out unevenly.
  // Particles are kind 12 (soft field flame: hot root -> blood red -> black smoke) composited as a dense field.
  // The particle budget is spent near the camera; the far wall toward the horizon is sparser but larger.
  updateWall(dt) {
    const W = this.wall; const gp = this.fx.gp;
    for (const L of this.wallLights) L.intensity = 0;
    if (!W.length) { for (const L of this.wallLights) { L.userData.q = null; L.userData.k = 0; } return; }
    const cam = this.camera.position, T = this.time;
    const nz = (x, y) => Math.sin(x * 1.7 + y * 1.3) * 0.5 + Math.sin(x * 0.63 - y * 2.1 + 1.7) * 0.3 + Math.sin(x * 3.9 + y * 3.3 + 4.1) * 0.2;
    let budget = 200;   // flame sprites per frame for the whole wall (flipbook flames: fewer, each a whole tongue)
    const lit = [];
    for (let i = W.length - 1; i >= 0; i--) {
      const q = W[i]; const age = T - q.t;
      if (age > q.life) { W.splice(i, 1); continue; }
      const ign = Math.min(1, 0.35 + age / 0.08), die = 1 - Math.max(0, Math.min(1, (age - (q.life - 2.2)) / 2.2));
      const along = q.p.x * 0.9 + q.p.z * 0.9;
      const clump = Math.max(0, 0.45 + 0.55 * nz(along * 0.8 - T * 0.9, q.seed * 0.1 + T * 0.6));   // tongues
      const gutter = Math.max(0, Math.min(1, die * 1.4 - 0.4 * (0.5 + 0.5 * nz(along * 2.1, T * 1.7 + q.seed))));   // dies back unevenly
      const env = ign * gutter;
      if (env <= 0.01) continue;
      const d = q.p.distanceTo(cam); const near = 1 / (1 + d / 10);
      q.env = env; q.d = d; lit.push(q);
      if (!gp || budget <= 0) continue;
      gp.forceRed = q.red;   // this stretch burns in the element it was laid in
      const big = 1 + Math.min(1.5, d / 25);   // far flames: fewer but larger
      if (q.red && !this.splitFx) {
        // (legacy, unused while splitterflame.js is loaded) BERSERK - a WALL OF FIRE: dense roots hugging the cut, tall licking tongues (clumped by moving noise) that rise
        // 1.5-3 m, burning hot white-red at the base through blood red to black smoke at the crests, embers spat upward
        q.acc += dt * 95 * env * (0.35 + clump) * near;
        let n = Math.floor(q.acc); q.acc -= n; n = Math.min(n, budget); budget -= n;
        for (let k = 0; k < n; k++) {
          const s = (Math.random() - 0.5) * 0.5, a = (Math.random() - 0.5) * 0.34, root = Math.random() < 0.35;
          const p = _v.copy(q.p).addScaledVector(q.side, s).add(new THREE.Vector3(q.side.z * a, 0.03 + Math.random() * 0.1, -q.side.x * a)).clone();
          const rise = root ? 0.5 + Math.random() * 0.7 : (1.6 + Math.random() * 2.2) * (0.55 + 0.75 * clump);
          const v = new THREE.Vector3((Math.random() - 0.5) * 0.45, rise * (0.7 + 0.3 * env), (Math.random() - 0.5) * 0.45).addScaledVector(q.side, -s * 0.9);
          gp.emit(p, v, (root ? 0.35 + Math.random() * 0.3 : 0.7 + Math.random() * 0.6) * (0.75 + 0.35 * clump), 12, (root ? 0.014 : 0.01) * (0.8 + Math.random() * 0.6) * big);
        }
        if (Math.random() < dt * 9 * env * near) gp.emit(q.p.clone().add(new THREE.Vector3(rnd(0.25), 0.3 + Math.random() * 0.6, rnd(0.25))), new THREE.Vector3(rnd(0.8), 2.5 + Math.random() * 2.5, rnd(0.8)), 0.6 + Math.random() * 0.6, 14, 0.0011 + Math.random() * 0.0008);
        if (Math.random() < dt * 6 * env * near) {   // black smoke breaking off the crests
          const p = q.p.clone().add(new THREE.Vector3(0, 1.6 + Math.random() * 1.0, 0)).addScaledVector(q.side, (Math.random() - 0.5) * 0.4);
          gp.emit(p, new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.8 + Math.random() * 0.6, (Math.random() - 0.5) * 0.4), 1.4 + Math.random() * 0.8, 10, 0.006 + Math.random() * 0.004);
        }
      } else if (this.splitFx) {
        // BONE - a WALL OF GHOSTFLAME (18:52): flame sheets + fine-point tongues + embers + ghost arms (splitterflame.js)
        budget -= Math.ceil(this.splitFx.emit(q, env, clump, near, big, dt, budget * 4) / 4);   // (fine points: 4 per flipbook-sprite unit of the budget)
      } else {
        // BONE - a wall of MISTY GHOST FLAME: lower, slower cold flames (re-lit cyan) wreathed in ectoplasm mist that
        // creeps along the ground and curls up off the line, with spirit wisps drifting away
        q.acc += dt * 110 * env * (0.35 + clump) * near;
        let n = Math.floor(q.acc); q.acc -= n; n = Math.min(n, budget); budget -= n;
        for (let k = 0; k < n; k++) {
          const s = (Math.random() - 0.5) * 0.7, a = (Math.random() - 0.5) * 0.34, mist = Math.random() < 0.45;
          const p = _v.copy(q.p).addScaledVector(q.side, s).add(new THREE.Vector3(q.side.z * a, 0.04 + Math.random() * (mist ? 0.2 : 0.1), -q.side.x * a)).clone();
          if (mist) gp.emit(p, new THREE.Vector3(rnd(0.5), 0.12 + Math.random() * 0.3, rnd(0.5)).addScaledVector(q.side, s * 0.8), 1.1 + Math.random() * 0.9, 13, (0.012 + Math.random() * 0.008) * big);
          else gp.emit(p, new THREE.Vector3(rnd(0.35), (0.8 + Math.random() * 1.3) * (0.55 + 0.6 * clump), rnd(0.35)).addScaledVector(q.side, -s * 0.6), (0.6 + Math.random() * 0.6) * (0.75 + 0.35 * clump), 12, (0.008 + Math.random() * 0.006) * big);
        }
        if (Math.random() < dt * 4 * env * near) gp.emit(q.p.clone().add(new THREE.Vector3(rnd(0.3), 0.8 + Math.random() * 0.8, rnd(0.3))), new THREE.Vector3(rnd(0.3), 0.4 + Math.random() * 0.4, rnd(0.3)), 1.4 + Math.random() * 0.8, 10, 0.006 + Math.random() * 0.004);
      }
    }
    if (gp) gp.forceRed = null;
    this.wallHazard(dt);
    // light (00:55: lights jumped as the camera moved - the nearest-to-camera pick changed every frame): the lights live on
    // FIXED anchor points of the wall (one every ~4.5 m along the rift), chosen near the camera with hysteresis; a light
    // that has to move fades out where it is and only then reappears on its new anchor (fades in). Never teleports.
    const anc = lit.filter((q) => q.anchor).sort((a, b) => a.d - b.d), NL = this.wallLights.length;
    const want = []; for (const q of anc) { if (want.length >= NL) break; if (want.some((w) => w.p.distanceTo(q.p) < 4.5)) continue; want.push(q); }
    const keepRank = new Set(anc.slice(0, NL + 3));   // hysteresis: a lit anchor stays while it is among the nearest few
    const taken = new Set();
    for (const L of this.wallLights) { const S = L.userData; if (S.q && keepRank.has(S.q) && S.q.env > 0.02) taken.add(S.q); }
    for (const L of this.wallLights) {
      const S = L.userData; S.k = S.k || 0;
      const keep = S.q && taken.has(S.q);
      if (!keep && S.k < 0.02) { S.q = null; const nq = want.find((q) => !taken.has(q)) || null; if (nq) { S.q = nq; taken.add(nq); } }
      S.k += ((S.q && taken.has(S.q) ? 1 : 0) - S.k) * Math.min(1, dt * 5);
      const q = S.q; if (!q) continue;
      const fl = 0.75 + 0.25 * Math.sin(T * 23 + q.seed) * Math.sin(T * 9.3 + q.seed * 2.0);
      if (q.red) L.color.set(0xff220a); else L.color.set(GHOST_LIGHT); L.position.copy(q.p).y += 0.7; L.intensity = (q.red ? 26 : 12) * (q.env || 0) * fl * S.k;   // (bone: the ghostflame wall glows less - no teal wash over the scene)
    }
  }
  // (01:24) the World Splitter's wall and its ghost arms are HAZARDS: anything standing in / near them (training dummies, the
  // boss) takes steady damage - a burn tick from the burning wall (scaled by how strongly that stretch burns) and a claw
  // tick from each live arm that has risen and is clawing (not while still emerging or once it is burning away).
  wallHazard(dt) {
    const world = this.world || (this.fx && this.fx.world); const D = world && world.dummies; if (!D || !D.length) return;
    const W = this.wall, A = this.splitFx && this.splitFx.arms, AT = A ? A.time : 0;
    for (const d of D) {
      if (d.dead) continue;
      const ex = d.extra || 0, top = d.pos.y + 1.6 + (d.extraH || 0);
      d._burnT = Math.max(0, (d._burnT || 0) - dt); d._clawT = Math.max(0, (d._clawT || 0) - dt);
      if (d._burnT <= 0 && W.length) {
        let best = 0, red = false, gy = d.pos.y;
        for (const q of W) { const e = q.env || 0; if (e < 0.08) continue; const dx = q.p.x - d.pos.x, dz = q.p.z - d.pos.z, r = 1.0 + ex;
          if (dx * dx + dz * dz < r * r && q.p.y < top && q.p.y > d.pos.y - 2.0 && e > best) { best = e; red = q.red; gy = q.p.y; } }
        if (best > 0) { d._burnT = 0.35; world.hitTarget(d, Math.round((red ? 16 : 12) * (0.4 + 0.6 * best)), d.pos.clone().setY(gy + 0.35 + Math.random() * 0.5), 'burn'); /* (01:34: at the flames' height, low on the target - was over the head) */ d.flash = Math.max(d.flash || 0, 0.6); d.corrupt = Math.min(1.5, (d.corrupt || 0) + 0.15); }
      }
      if (d._clawT <= 0 && A) {
        for (const a of A.pool) { if (!a.live) continue; const t = AT - a.t0; if (t < a.rise * 0.6 || t > a.rise + a.claw + a.burnDur * 0.3) continue;
          const dx = a.pos.x - d.pos.x, dz = a.pos.z - d.pos.z, r = 1.1 + ex;
          if (dx * dx + dz * dz < r * r && a.pos.y > d.pos.y - 2.0 && a.pos.y < top) { d._clawT = 0.5; const hp = d.pos.clone().lerp(a.pos, 0.35); hp.y = a.pos.y + 0.7 + Math.random() * 0.5; world.hitTarget(d, a.red ? 14 : 10, hp, 'claw'); /* (01:34: where the hand rakes it) */ d.flash = Math.max(d.flash || 0, 0.8); break; } }
      }
    }
  }
  // (01:34) every landed hit in bone / Berserk form bursts in the form's element at the impact point: ghostflame tongues +
  // a flipbook lick + embers (bone), the same in red (Berserk) - sized by the hit; the wall's burn ticks only a small flare
  elementHit(pos, dmg, kind, red) {
    const gp = this.fx.gp; if (!gp || !pos) return;
    const k = kind === 'burn' ? 0.35 : kind === 'claw' ? 0.6 : Math.min(1.6, 0.5 + dmg / 120);
    const fr = gp.forceRed; gp.forceRed = !!red;
    for (let i = 0, n = Math.round(10 + 26 * k); i < n; i++) {
      const v = _w.set(rnd(1.2), 0.4 + Math.random() * 1.4, rnd(1.2)).multiplyScalar(0.6 + 0.6 * k);
      GF.tongue(gp, _v.copy(pos).add(_u.set(rnd(0.12), rnd(0.12), rnd(0.12))), v, { n: 6, len: 0.06, life: 0.25 + Math.random() * 0.35, size: 0.0018 + Math.random() * 0.001 });
    }
    for (let i = 0, n = Math.round(1 + 3 * k); i < n; i++) GF.flame(gp, _v.copy(pos).add(_u.set(rnd(0.1), rnd(0.08), rnd(0.1))), _w.set(rnd(0.3), 0.5 + Math.random() * 0.6, rnd(0.3)), (0.006 + Math.random() * 0.005) * (0.7 + 0.5 * k), 0.3);
    for (let i = 0, n = Math.round(3 + 8 * k); i < n; i++) GF.ember(gp, _v.copy(pos), _w.set(rnd(2.2), 0.8 + Math.random() * 2.4, rnd(2.2)).multiplyScalar(0.6 + 0.5 * k), 0.8);
    gp.forceRed = fr;
  }
  // (puffballs retired) -> streaming filament mass
  puffs(pos, n, speed, size, life = 1.6, up = 0.3) {
    const gp = this.fx.gp; if (!gp) return;
    gp.flowBurst(pos, Math.round(n * 120), speed * 1.4, life, { radius: size * 0.5 });
  }
  gpBurst(pos, n, speed, kind, life, size, up = 0.3) {
    const gp = this.fx.gp; if (!gp) return;
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rnd(), rnd() + up, rnd()).normalize().multiplyScalar(speed * (0.25 + Math.random() * 0.75));
      gp.emit(pos.clone().add(new THREE.Vector3(rnd(0.15), rnd(0.15), rnd(0.15))), v, life * (0.6 + Math.random() * 0.8), kind, size * (0.6 + Math.random() * 0.8));
    }
  }
  // ---- energy being drawn IN: embers and sparks spiral inward from all around toward a point
  gather(center, radius, intensity, dt) {
    const gp = this.fx.gp; if (!gp || dt <= 0) return;
    // fine filament streams drawn in toward the core from all around (they spiral on the flow field as they come)
    const n = Math.round(260 * intensity * dt * 60 / 60 * 4);
    if (n > 0) gp.flowBurst(center, Math.round(n * 0.5), radius * 1.6, 0.6, { inward: radius * 0.8, size: 0.0022 });
    this.fx.post.pulse = Math.max(this.fx.post.pulse, intensity * 0.6);
  }
  // ---- Berserk transformation build-up: dark and blood-red streams spiral in toward the player from out across the
  // arena (logarithmic spirals that tighten and speed up as they close), converging on the chest for the flash.
  // Red streams are kind 9 (liquid inflow, sprung onto the torso segment), the dark ones are abyssal shadow (kind 10)
  // laid along the same spirals. progress 0..1 = how far the build-up is toward the transform.
  gatherSwirl(center, progress, dt) {
    const gp = this.fx.gp; if (!gp || dt <= 0) return;
    const top = center.clone().add(new THREE.Vector3(0, 0.45, 0));
    gp.setBlades([{ pts: [center, top] }]);   // the attractor for the inflow streams: the torso
    this.swirls = this.swirls || [];
    const want = Math.round(10 + 22 * progress);
    while (this.swirls.length < want) {
      this.swirls.push({ th0: Math.random() * Math.PI * 2, R0: 6 + Math.random() * 9, y0: -0.3 + Math.random() * 3.2, spin: (Math.random() < 0.85 ? 1 : -1) * (1.6 + Math.random() * 1.4),
        u: 0, sp: 0.35 + Math.random() * 0.3, dark: Math.random() < 0.38 });
    }
    const at = (sw, u) => {   // spiral: radius shrinks with an ease (fast at the end), angle winds on as it closes
      const r = 0.35 + sw.R0 * Math.pow(1 - u, 1.6); const th = sw.th0 + sw.spin * u * u * 2.2;
      return new THREE.Vector3(center.x + Math.cos(th) * r, center.y + sw.y0 * Math.pow(1 - u, 1.2) + 0.15 * u, center.z + Math.sin(th) * r);
    };
    for (const sw of this.swirls) {
      const per = sw.dark ? 7 : 11;
      for (let i = 0; i < per; i++) {
        const u = Math.min(0.97, sw.u + Math.random() * 0.06);
        const p = at(sw, u), q = at(sw, Math.min(1, u + 0.02));
        const v = q.sub(p).multiplyScalar(1 / 0.02 * sw.sp * (0.8 + 0.6 * u) * 0.9);   // along the path, faster as it closes
        if (sw.dark) gp.emit(p.add(new THREE.Vector3(rnd(0.12), rnd(0.12), rnd(0.12))), v.multiplyScalar(0.8), 0.6 + Math.random() * 0.4, 10, 0.012 + Math.random() * 0.01);
        else gp.emit(p.add(new THREE.Vector3(rnd(0.05), rnd(0.05), rnd(0.05))), v, 0.45 + Math.random() * 0.35, 9, 0.0024 + Math.random() * 0.0016);
      }
      sw.u += dt * sw.sp * (0.7 + 0.8 * progress);
    }
    this.swirls = this.swirls.filter((sw) => sw.u < 0.9);
    this.fx.post.pulse = Math.max(this.fx.post.pulse, 0.3 + progress * 0.7);
    this.fx.post.dark = Math.max(this.fx.post.dark || 0, progress * 0.85);   // the world sinks into red-black as the power gathers
  }
  endSwirl() { this.swirls = []; }
  // the nova's blade mesh: built once (also at load, so its shader compiles behind the loading screen - it used to
  // compile at the first Berserk transform)
  mkNova() {
    if (this.novaMesh) return this.novaMesh;
    const build = () => {
      const seg = 192, rows = 6, pos = [], au = [], idx = [];
      for (let i = 0; i <= seg; i++) for (let j = 0; j <= rows; j++) { pos.push(0, 0, 0); au.push(i / seg, j / rows); }
      for (let i = 0; i < seg; i++) for (let j = 0; j < rows; j++) { const a = i * (rows + 1) + j, b = a + rows + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aUE', new THREE.Float32BufferAttribute(au, 2)); g.setIndex(idx);
      const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        uniforms: { uFade: { value: 0 }, uTime: { value: 0 }, uR: { value: 1 }, uThick: { value: 1 }, uAlive: { value: new Array(48).fill(1) }, uGF: { value: 0 }, uGH: { value: 1.2 }, uGY: { value: -0.93 }, uPer: { value: 96 } },
        vertexShader: `uniform float uTime, uR, uThick, uGF, uGH, uGY; attribute vec2 aUE; varying vec2 vUv;
          float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
          float nn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }
          void main(){
            vUv = aUE; float a = aUE.x * 6.2831853, e = aUE.y;          // e = 1: the leading (outer) edge
            vec2 cs = vec2(cos(a), sin(a));
            float tearN = nn(cs * 4.0 + vec2(uTime * 7.0, 3.0));          // the trailing edge tears back, the body churns
            float r = uR - (1.0 - e) * uThick * (1.0 + tearN * 0.45);
            float y = (nn(cs * 6.0 + vec2(uTime * 5.0, 9.0)) - 0.5) * 0.22 * (1.0 - e * 0.5) + (1.0 - e) * (1.0 - e) * 0.18;
            if (uGF > 0.5) {   // GHOSTFLAME: the ring stands up as a burning wall of fire on the floor - rows climb from the ground (e 0)
              // to the flame tips (e 1), leaning out a little with the expansion and swaying with a slow wind
              float sway = (nn(cs * 3.0 + vec2(uTime * 1.3, 4.0)) - 0.5);
              r = uR - 0.1 + e * (0.22 + 0.2 * sway) * uGH; y = uGY + e * uGH;
            }
            gl_Position = projectionMatrix * modelViewMatrix * vec4(sin(a) * r, y, cos(a) * r, 1.0); }`,
        fragmentShader: `uniform float uFade, uTime, uGF, uPer; uniform float uAlive[48]; varying vec2 vUv;
          float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
          float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
          ${GF_GLSL}
          void main(){
            if (uGF > 0.5) {
              // GHOSTFLAME nova (bone: the Ascension's nova + the X skill's small nova, 18:52): a ring OF FIRE - upright licking
              // tongues all round (periodic: no seam), a hot solid root burning along the floor, tips breaking into licks
              float fsg = vUv.x * 48.0; int g0 = int(floor(fsg)); float alg = 1.0;
              for (int i = 0; i < 48; i++) { if (i == g0) alg = mix(uAlive[i], uAlive[i == 47 ? 0 : i + 1], smoothstep(0.0, 1.0, fract(fsg))); }
              float per = uPer;   // tongues round the ring (even; set per nova at launch)
              vec2 bc = gfFireS(vUv.x * per, vUv.y, uTime * 1.35, per, 4.0);
              bc *= smoothstep(0.0, 0.6, alg + (bc.x - 0.5) * 0.3) * (1.0 - smoothstep(0.85, 1.0, vUv.y));
              float hN = bc.x;
              vec3 c = gfColor(bc) * uFade * 0.9;
              gl_FragColor = vec4(c, clamp(smoothstep(0.0, 0.7, hN) * 0.25 * uFade, 0.0, 1.0));
              return;
            }
            float e = vUv.y; vec2 cs = vec2(cos(vUv.x * 6.2831853), sin(vUv.x * 6.2831853));   // periodic: no seam
            float flow = n2(cs * 9.0 + vec2(-uTime * 9.0, e * 5.0 + uTime * 3.0)) * 0.6 + n2(cs * 21.0 + vec2(uTime * 6.0, e * 11.0)) * 0.4;
            float body = smoothstep(0.0, 0.55, e) * (0.35 + flow * 0.9);
            float edge = smoothstep(0.78, 1.0, e);
            float tear = smoothstep(0.25, 0.5, flow + e * 0.5);
            // ghost (the Ascension's ghostflame nova): ghostify lifts red into cyan ~3.5x brighter, which washed the body out into a pale
            // sheet with no edge - so the ghost body is dimmed far more than its front: the same defined edge as the Berserk one
            float gk = 1.0 - uThemeRed;
            vec3 c = vec3(0.9, 0.0, 0.07) * body * mix(0.4, 0.16, gk) + vec3(1.6, 0.02, 0.12) * edge * (0.8 + flow * 0.6) * mix(1.0, 0.42, gk) + vec3(1.9, 0.3, 0.25) * pow(edge, 6.0) * mix(1.0, 0.6, gk);
            float fs = vUv.x * 48.0; int i0 = int(floor(fs)); float al = 1.0;
            for (int i = 0; i < 48; i++) { if (i == i0) al = mix(uAlive[i], uAlive[i == 47 ? 0 : i + 1], smoothstep(0.0, 1.0, fract(fs))); }
            float m = smoothstep(0.0, 0.6, al + (flow - 0.5) * 0.35);
            float cov = clamp((body * 0.8 + edge) * tear * uFade * m, 0.0, 1.0);
            gl_FragColor = vec4(c * tear * uFade * m, cov * 0.55);
          }` });
      const m = new THREE.Mesh(g, themeShader(mat)); m.frustumCulled = false; m.userData.noVelocity = true; m.visible = false;
      m.userData.el = { value: 1 }; m.material.uniforms.uThemeRed = m.userData.el;   // its own element (set at launch)
      this.scene.add(m); return m;
    };
    this.novaMesh = build(); this.novaEl = this.novaMesh.userData.el;
    // X skill (bone / Berserk): the SMALL nova - the same blade ring on a second mesh (identical shader source: the same
    // program, built here at load with the big one); its own uReady so a bone-form cast stays pure cyan
    this.miniMesh = build(); this.miniMesh.material.uniforms.uReady = { value: 0 };
    return this.novaMesh;
  }
  // the nova: ONE continuous blade of energy - the same energy-blade look as the wave slashes (churning body, hot leading
  // edge, ragged torn trailing edge, consumed per section where it strikes), closed into a ring lying at chest height and
  // expanding outward - with streak particles riding and trailing it (updateNova)
  novaRing(center, player, groundY, mini = null) {
    this.mkNova();
    const mesh = mini ? this.miniMesh : this.novaMesh, el = mesh.userData.el;
    const alive = mesh.material.uniforms.uAlive.value; alive.fill(1);
    el.value = (mini && mini.red != null ? mini.red : THEME.uThemeRed.value > 0.5) ? 1 : 0;
    const S = { c: center.clone(), g: groundY, R: 0.6, speed: 17, Rmax: 22, t: 0, player, alive, hit: new Set(), lastBurst: -9, red: el.value > 0.5,
      mesh, mini: !!mini, thick: 1, dens: 1, dmg: 165, push: 8, xp: 1, ...(mini || {}) };
    S.red = el.value > 0.5;
    { const U = mesh.material.uniforms; U.uGF.value = 0; U.uPer.value = S.mini ? 56 : 120; }   // (20:39) the defined blade ring stays the core; ghostflame ribbons are layered on it (ringStep)
    if (mini) this.miniS = S; else this.novaS = S;
    { const RB = S.mini ? this.gfMini : this.gfNova; for (let j = 0; j < RB.n; j++) RB.cut(j); RB.U.uRed.value = S.red ? 1 : 0; }   // (nova3) every nova's wake in its own element
    mesh.position.copy(center); mesh.visible = true;
    return S;
  }
  updateNova(dt, world) {
    if (this.novaS) this.ringStep(this.novaS, dt, world);
    if (this.miniS) this.ringStep(this.miniS, dt, world);
  }
  ringStep(n, dt, world) {
    n.t += dt; const R0 = n.R; n.R += n.speed * dt * (1 - 0.35 * n.R / n.Rmax);   // decelerates slightly as it spreads
    const k = n.R / n.Rmax, fade = Math.pow(Math.max(0, 1 - k), 1.3);
    const gp = this.fx.gp;
    { const U = n.mesh.material.uniforms; U.uR.value = n.R; U.uThick.value = (0.16 + 0.3 * (1 - k)) * n.thick;   // (nova3 22:54) a clean thin rim: the wide streaky blade body read as 'hair'
      U.uFade.value = n.red ? fade : Math.min(1, n.t / 0.06) * Math.pow(Math.max(0, 1 - k), 0.8); U.uTime.value = this.time;
      U.uGY.value = n.g - n.c.y + 0.01; U.uGH.value = (n.mini ? 0.75 : 1.5) * (0.45 + 0.55 * Math.pow(Math.max(0, 1 - k), 0.6)) * (0.6 + 0.4 * Math.min(1, n.t / 0.12)); }
    if (gp) gp.forceRed = n.red;
    const flod = 0.25 + 0.75 * (1 - THREE.MathUtils.smoothstep(this.camera.position.distanceTo(n.c), 10, 30));   // (nova3) flame body distance LOD   // (ghost streaks re-light ~3.5x brighter than red: fewer, so the band reads the same)   // streaks riding and trailing the blade   // a dense band of bright streaks: thick at launch, thinning as it spreads
    for (let i = 0; i < 48; i++) {
      if (n.alive[i] <= 0) continue;
      const a = (i + 0.5) / 48 * Math.PI * 2; const p = new THREE.Vector3(n.c.x + Math.sin(a) * n.R, n.c.y, n.c.z + Math.cos(a) * n.R);
      if (world && world.hitSolid(p)) {   // this part of the ring strikes a wall: it detonates there and is consumed
        n.alive[i] = 0;
        if (this.time - n.lastBurst > 0.06) { n.lastBurst = this.time; if (n.mini) this.miniHitFx(p, n.red, fade); else this.sectionBurst({ power: (1.0 * fade + 0.3) * n.xp, lastBlast: -9 }, p); }
        continue;
      }
      if (!gp) continue;
      // (nova3 23:36, user: "explosive OUTWARD energy - not along the ground, no upward flames, no fibres / dots / hair") the blast body:
      // soft energy streaks (kind 6: drawn into the half-res FIELD pass and blurred - smooth, never a crisp dot or fibre; stretched
      // along their velocity, heavy drag = fast at launch then decelerating, no buoyancy) born on the ring across a vertical band
      // around chest height and fired radially OUTWARD a little faster than the ring: they lead it as a glowing shock front, then
      // slow and fall behind as fading tails - a thick expanding torus of energy. Random angle / height / speed (no radial lines).
      { const tr = (n.mini ? 60 : 70) * (0.3 + 0.7 * fade) * n.dens * dt * flod * Math.max(1, n.R);   // ~ per metre of circumference
        for (let j = tr + Math.random(); j >= 1; j--) {
          const aj = a + ((Math.random() - 0.5) / 48) * Math.PI * 2, rj = n.R - Math.random() * 0.35 * n.thick;
          const sx = Math.sin(aj), sz = Math.cos(aj), dy = (Math.random() + Math.random() + Math.random() - 1.5) * (n.mini ? 0.42 : 0.7);   // ~gaussian band around the ring
          const sp = n.speed * (0.95 + 0.6 * Math.random());
          gp.emit(_w.set(n.c.x + sx * rj, Math.max(n.g + 0.1, n.c.y + dy), n.c.z + sz * rj), _u.set(sx * sp, dy * 1.2, sz * sp), (n.mini ? 0.22 : 0.3) + Math.random() * 0.2, 6, (n.mini ? 0.0045 : 0.006) + Math.random() * 0.003);
        }
      }
    }
    if (false) {   // (nova3 23:36: no floor-hugging / rising flames on the novas) GHOSTFLAME WAKE (21:45) (xnova2: the X nova's red twin too, in the red ramp: gfMini uRed): the rim sheds a broad continuous sheet of flame streaming back toward the centre and up -
      // each ribbon's spine rides the rim (its own angle, slowly wandering; random over the whole circumference), so its history is
      // the wake behind the expanding ring; it drifts up (buoyancy) and billows / breaks into wisps as it ages; soft on the floor
      const RB = n.mini ? this.gfMini : this.gfNova, NT = RB.n, kk = Math.min(1, n.R / n.Rmax), W = Math.pow(Math.max(0, 1 - kk), 0.5) * Math.min(1, n.t / 0.05);
      const ang = n.gfAng || (n.gfAng = Array.from({ length: NT }, () => [Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.25, Math.random()]));
      for (let j = 0; j < NT; j++) {
        const A = ang[j], aa = A[0] + A[1] * n.t;
        const al = n.alive[Math.floor(((aa / (Math.PI * 2)) % 1 + 1) % 1 * 48)]; if (al <= 0) { RB.cut(j); continue; }
        const rr = n.R - 0.1 - 0.25 * A[2], hh = n.g + (0.12 + 0.35 * A[2]) * (n.mini ? 0.95 : 1);
        RB.push(j, _v.set(n.c.x + Math.sin(aa) * rr, hh, n.c.z + Math.cos(aa) * rr), W, _w.set(0, 0.7 + 0.5 * A[2], 0));
      }
    }
    if (world) for (const d of world.dummies) {
      if (n.hit.has(d)) continue;
      const dist = Math.hypot(d.pos.x - n.c.x, d.pos.z - n.c.z);
      if (Math.abs(dist - n.R) < 0.5 + (d.extra || 0)) {
        const a = Math.atan2(d.pos.x - n.c.x, d.pos.z - n.c.z); const si = ((Math.floor(((a / (Math.PI * 2)) % 1 + 1) % 1 * 48)) + 48) % 48;
        if (n.alive[si] <= 0) continue;
        n.hit.add(d); world.hitTarget(d, Math.round(n.dmg * (n.mini ? 0.6 + 0.4 * fade : 1)), d.pos, 'nova'); d.flash = 1.6; d.corrupt = Math.min(1.5, (d.corrupt || 0) + (n.mini ? 0.6 : 1.0));
        const dx = (d.pos.x - n.c.x) / (dist + 0.1), dz = (d.pos.z - n.c.z) / (dist + 0.1); d.wobV.x += dx * n.push * fade; d.wobV.y += dz * n.push * fade;
        if (n.mini && this.hitLog) this.hitLog.push({ t: +this.time.toFixed(2), d: d.name || d.id || 'dummy', dist: +dist.toFixed(2), red: n.red });
        if (n.mini) this.miniHitFx(d.pos.clone().setY(n.c.y), n.red, fade);   // the small nova: fine crackle only (no explosion flash / round energy puffs)
        else this.explode(d.pos.clone().setY(n.c.y), (0.8 * fade + 0.3) * n.xp, n.player, new THREE.Vector3(-dx, 0, -dz));
      }
    }
    if (gp) gp.forceRed = null;
    if (k >= 1 || n.alive.every((x) => x <= 0)) { if (n.mini) this.miniS = null; else this.novaS = null; n.mesh.visible = false; { const RB = n.mini ? this.gfMini : this.gfNova; for (let j = 0; j < RB.n; j++) RB.cut(j); } }
  }
  // (xnova2) the X skill's small nova launch: the Ascension / Berserk nova()'s layers scaled to its ~6.5 m reach - burst spokes outrunning
  // the ring, outflow threads off the body, the fine mist / shadow shed, a lit floor + lens flash (moderate: gameplay skill, no slow-mo)
  miniBurst(center, g, red, player) {
    const gp = this.fx.gp; const g0 = g + 0.95;
    const fc = themeColor(0xff3020, this._fc || (this._fc = new THREE.Color()), red), lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    const lk = Math.min(1, lum(new THREE.Color(0xff3020)) / Math.max(1e-3, lum(fc)));
    this.fx.flashLight(center.clone().setY(g0 + 0.5), 0xff3020, 18 * lk, 10, 0.4);
    this.fx.post.flash = Math.max(this.fx.post.flash || 0, 0.12); this.fx.post.burst = { p: center.clone().setY(g0), I: Math.max(this.fx.post.burst ? this.fx.post.burst.I : 0, 0.45) };
    this.fx.post.ca = Math.max(this.fx.post.ca, 0.35); this.fx.post.pulse = Math.max(this.fx.post.pulse, 0.45);
    if (!gp) return;
    this.flameBurst(center, g, 0.4); if (window.GAME && window.GAME.radialBurst) window.GAME.radialBurst(0.3, 0.4);   // shockwave refraction (compiled at load)   // (nova3: no spokes / thread lines - 'hair') a soft burst of flame thrown out off the body
  }
  // (nova3) a nova's launch: soft flame thrown out off the body in every direction - curling fine-point tongues + a few flipbook licks,
  // random angles / speeds / heights (no radial lines), in the live element (gp.forceRed / ELEMENT.force set by the caller). P: scale
  flameBurst(center, g, P) {   // (nova3 23:36) the launch: a soft radial blast of energy streaks off the body at chest height (field pass, no dots)
    const gp = this.fx.gp; if (!gp) return; const g0 = g + 0.95;
    for (let i = 0, N = Math.round(900 * P + 250); i < N; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.2 + Math.random() * 0.4, sx = Math.sin(a), sz = Math.cos(a), dy = (Math.random() + Math.random() - 1) * 0.5, sp = (9 + Math.random() * 9) * (0.7 + 0.3 * P);
      gp.emit(_w.set(center.x + sx * r, g0 + dy, center.z + sz * r), _u.set(sx * sp, dy * 2.0, sz * sp), 0.22 + Math.random() * 0.2, 6, 0.005 + Math.random() * 0.004);
    }
  }

  // the small (X) nova striking something: a tight burst of fine crackle points in its element, nothing round or soft
  miniHitFx(pos, red, fade) {   // (nova3) a lick of fine flame, no crackle lines
    const gp = this.fx.gp; if (!gp) return; const ef = ELEMENT.force; ELEMENT.force = red;
    try { gp.flowBurst(pos, Math.round(300 + 400 * fade), 1.2 + 1.0 * fade, 0.3, { radius: 0.12, size: 0.005, kind: 6, per: 8 }); } finally { ELEMENT.force = ef; }
  }
  // ---- leaving Berserk: the beast's power is expelled as a blood-red NOVA - one continuous ring of energy expanding
  // in every direction at chest height and fading out with distance (per-sector collision: it detonates on walls and
  // dummies like the projectile slashes, and only the part that struck is consumed), and the gathered energy pours OUT of the body - the reverse of the blade inflow:
  // curving threads streaming away from the torso, an expanding ring of crackling filament mass, dark shadow shed.
  nova(center, player) {
    const gp = this.fx.gp; const g = player.world ? player.world.groundAt(center.x, center.z, center.y).y : center.y - 1.1;
    this.novaRing(new THREE.Vector3(center.x, g + 0.95, center.z), player, g);
    if (this.scorchField) this.scorchField.addBurst(new THREE.Vector3(center.x, g, center.z), { radius: 3.4, frost: !this.novaS.red, heat: 1.0, life: 0.7, speed: 17 });   // a radial cracked burst
    this.release(center, 1.0, player);
    this.fx.post.flash = 0.3;   // not the transformation white-out: the nova itself is the event
    this.fx.post.burst = { p: center.clone(), I: 1.0 };
    this.fx.addShake(0.35); this.fx.hitstop = Math.max(this.fx.hitstop, 0.1);
    if (!gp) return;
    this.flameBurst(center, g, 1.0); if (window.GAME && window.GAME.radialBurst) window.GAME.radialBurst(0.5, 0.55);   // (nova3 22:54: the radial spokes / thread lines / crackle ring read as 'hair') a soft burst of flame thrown out off the body
  }
  // ---- energy drawn onto the blades: coherent streams launched from around the weapon, each aimed so it lands on a
  // point along a blade at the end of its life (they converge and clump as they travel), plus a dense shroud of motes
  // bound tight along the blade edges so the energy wraps the blade's shape
  gatherToBlades(weapons, intensity, dt) {
    const gp = this.fx.gp; if (!gp || dt <= 0) return;
    const blades = weapons.bladeSamples(9); gp.setBlades(blades);
    // inflow threads: each is a curving path from a point out in the air to a point on a blade edge; particles are laid
    // along a short stretch of it with velocity along the path. Cohesion keeps each thread bound as it streams in.
    this.threads = this.threads || [];
    while (this.threads.length < Math.round(9 * intensity)) {
      const b = blades[(Math.random() * blades.length) | 0]; const ti = 2 + ((Math.random() * (b.pts.length - 2)) | 0);
      const d = new THREE.Vector3(rnd(), rnd() * 0.8, rnd()).normalize();
      this.threads.push({ blade: b.key, ti, d, R: 1.6 + Math.random() * 1.8, bend: new THREE.Vector3(rnd(), rnd(), rnd()).multiplyScalar(0.9), u: 0, sp: 0.9 + Math.random() * 0.8 });
    }
    for (const th of this.threads) {
      const b = blades.find((x) => x.key === th.blade) || blades[0]; const tgt = b.pts[Math.min(th.ti, b.pts.length - 1)];
      const p0 = tgt.clone().addScaledVector(th.d, th.R), mid = p0.clone().lerp(tgt, 0.5).add(th.bend);
      const at = (u) => { const a = p0.clone().lerp(mid, u), c = mid.clone().lerp(tgt, u); return a.lerp(c, u); };   // quadratic bezier
      for (let i = 0; i < 14; i++) {
        const u = Math.min(0.97, th.u + Math.random() * 0.12); const p = at(u), q = at(Math.min(1, u + 0.05));
        const v = q.sub(p).normalize().multiplyScalar(th.R * th.sp * 1.6);
        gp.emit(p.add(new THREE.Vector3(rnd(0.03), rnd(0.03), rnd(0.03))), v, 0.5 + Math.random() * 0.35, 9, 0.0022 + Math.random() * 0.0014);
      }
      th.u += dt * th.sp * 0.9;
    }
    this.threads = this.threads.filter((th) => th.u < 0.85);
    this.fx.post.pulse = Math.max(this.fx.post.pulse, intensity * 0.4);
  }
  // ---- energy EXPELLED: a ring blast + pillar of sparks, shockwave, light, aberration, slow-mo
  release(center, power = 1, player = null) {
    const gp = this.fx.gp; const P = power;
    this.markBurst(center, 0.8 + 0.6 * P, { heat: 0.8 + 0.2 * P, life: 0.5 + 0.2 * P, speed: 18 });   // the blade's ground impact
    if (false) for (let i = 0; i < 36 * P; i++) {   // (removed)
      const ang = (i / (36 * P)) * Math.PI * 2 + rnd(0.1);
      const v = new THREE.Vector3(Math.cos(ang), 0.1 + Math.random() * 0.25, Math.sin(ang)).multiplyScalar((4 + Math.random() * 3) * P);
      gp.emit(center.clone().add(new THREE.Vector3(Math.cos(ang) * 0.3, rnd(0.3), Math.sin(ang) * 0.3)), v, 1.4 + Math.random() * 0.8, 5, 0.35 + Math.random() * 0.25);
    }
    // bright light flash; re-lit cyan it is ~2.4x the luminance of the red one (washed the whole arena cyan at the ghostflame
    // nova, PC 15:25), so a ghost flash is scaled back to the Berserk flash's luminance
    const fc = themeColor(0xff3020, this._fc || (this._fc = new THREE.Color()), gp && gp.forceRed != null ? gp.forceRed : null), lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    const lk = Math.min(1, lum(new THREE.Color(0xff3020)) / Math.max(1e-3, lum(fc)));
    this.fx.flashLight(center.clone().setY(center.y + 0.8), 0xff3020, Math.min(160 * P, 40) * lk, 22 * P, 0.6);   // (flashLight caps at 40: scale after the cap)
    this.fx.post.flash = Math.max(this.fx.post.flash || 0, 0.35);   // a punch, not a white-out (1.0 washed the screen ~75 % white for ~0.3 s and hid the cut opening under the blade)
    this.fx.addShake(0.4 * P); this.fx.hitstop = Math.max(this.fx.hitstop, 0.1);
    this.fx.post.ca = Math.max(this.fx.post.ca, 1.0 * P); this.fx.post.pulse = Math.max(this.fx.post.pulse, 1.0);
    this.fx.post.slow = 0.35;   // brief slow-motion
    if (player) {
      player.input.rumble(1, 1, 450);
      for (const d of player.world.dummies) { const dist = d.pos.distanceTo(center); const R = 7 * P; if (dist < R) { player.world.hitTarget(d, 120 * P * (1 - dist / R), d.pos, 'release'); const k = (1 - dist / R) * 14 * P; d.wobV.x += (d.pos.x - center.x) / (dist + 0.1) * k; d.wobV.y += (d.pos.z - center.z) / (dist + 0.1) * k; d.flash = 1.5; d.corrupt = 1.5; } }
    }
  }
  // ---- damage marks (scorchfield.js): the element a mark is made in (the wave being updated stamps gp.forceRed)
  markRed() { const gp = this.fx.gp; return gp && gp.forceRed != null ? !!gp.forceRed : THEME_RED(); }
  // a cracked crater where an impact lands: on the ground under it when it is low, else on the surface it struck
  markBurst(pos, radius, opts = {}) {
    const S = this.scorchField; if (!S) return;
    const g = S.world ? S.world.groundAt(pos.x, pos.z, pos.y + 0.5).y : pos.y;
    const c = pos.y - g < 1.0 + radius * 0.5 ? new THREE.Vector3(pos.x, g, pos.z) : pos.clone();
    S.addBurst(c, { radius, frost: !this.markRed(), ...opts });
  }
  // ---- explosion of corruption energy
  explode(pos, power = 1, player = null, normal = null) {
    const P = Math.min(2.5, power);
    this.markBurst(pos, 0.45 + 0.3 * P, { heat: 0.55 + 0.2 * P, life: 0.3 + 0.1 * P });   // scorched / frozen crater
    // detonation: blinding flash, a violent short fireball torn into jets, a refracting force ring, and a tight
    // crackle sizzling around the core
    const red = elementRed();
    if (this.fx.blast) this.fx.blast.shockOnly(pos, red ? SHOCK_RED : SHOCK_FROST);   // force: refraction shock (no volumetric fireball); its instant flash in the element's colour, never a white core
    this.impactBurst(pos, normal, P, true);   // the element's own explosion: red energy (Berserk) / an icy blast (bone form)
    if (this.fx.gp) {   // crackling abyssal energy: a dense fizzling core of deep red energy that clusters and threads
      const gp = this.fx.gp; const n = (normal ? normal.clone() : new THREE.Vector3(0, 1, 0)).normalize();
      gp.flowBurst(pos, Math.round(3200 * P), 1.2 * P, 0.55, { radius: 0.12, size: 0.0022, kind: 7, per: 12, tail: 1.6 });   // (held near the core: a fast wide spray read as specks over the wall)                       // crackle mass
      gp.flowBurst(pos, Math.round(1500 * P), 0.6, 0.45, { radius: 0.08, size: 0.003, kind: 7, per: 8 });                                         // hot dense core
      gp.flowBurst(pos.clone().addScaledVector(n, 0.15), Math.round(1400 * P), 1.6 * P, 1.3, { dir: n, spread: 0.7, radius: 0.2, size: 0.018, kind: 10, per: 20, tail: 2.0, delay: 0.04 });   // abyssal energy coiling out
    }
    for (let i = 0; i < 10 * P; i++) {   // arcs lashing outward
      const e = pos.clone().add(new THREE.Vector3(rnd(), Math.random() * 0.8, rnd()).normalize().multiplyScalar((1 + Math.random() * 1.5) * P));
      this.bolts.add(pos, e, { jitter: 0.6, life: 0.12 + Math.random() * 0.2, width: 0.05, branch: 0.5 });
    }
    this.fx.addShake(0.22 + 0.1 * P);
    if (player) player.input.rumble(0.8, 1, 220);
    if (player) for (const d of player.world.dummies) {   // blast pushes dummies
      const dist = d.pos.distanceTo(pos); const R = 2.6 * P;
      if (dist < R) { player.world.hitTarget(d, 50 * P * (1 - dist / R), d.pos, 'explode'); const k = (1 - dist / R) * 9 * P; d.wobV.x += (d.pos.x - pos.x) / (dist + 0.1) * k; d.wobV.y += (d.pos.z - pos.z) / (dist + 0.1) * k; d.flash = 1.4; d.corrupt = Math.min(1.5, (d.corrupt || 0) + 0.8); }
    }
  }

  // ---- an energy impact's own explosion, by element (soft accumulated particle fields; no sprites, no white core):
  //  Berserk  - red energy: a hot crimson knot of fizzling crackle, glowing filament threads flung out and curling, dark
  //             red smoke with a dying ember glint rolling off it
  //  bone     - ice: frost filaments burst out in curling strands (white-cyan cooling to glacial cyan), freezing vapour
  //             rolling off the struck face, rime glitter thrown out and settling
  // big: a whole wave detonating (else a single section cutting in)
  impactBurst(pos, normal, P, big) {
    // soft accumulated fields held close to the impact: a dense knot of energy that blooms out ~0.5-1 m and fades fast,
    // a haze rolling off the struck face; only a handful of slow embers / glints (never a spray of specks)
    const gp = this.fx.gp; if (!gp) return;
    const n = (normal ? normal.clone() : new THREE.Vector3(0, 1, 0)); n.y = Math.max(n.y, 0.2); n.normalize();
    const k = big ? 1.25 : 0.3;
    if (elementRed()) {
      gp.flowBurst(pos, Math.round(2600 * P * k), 1.3 * P, 0.45, { radius: 0.12, size: 0.0026, kind: 6, per: 14, tail: 1.6 });                                  // a knot of glowing threads
      if (big) gp.flowBurst(pos, Math.round(900 * P * k), 0.5, 0.3, { radius: 0.08, size: 0.003, kind: 7, per: 10 });                                                    // its fizzling crimson heart
      gp.flowBurst(pos.clone().addScaledVector(n, 0.1), Math.round(320 * P * k), 0.8, 1.1, { dir: n, spread: 0.9, radius: 0.22, size: 0.034, kind: 20.25, per: 10, tail: 1.3, delay: 0.02 });   // dark red smoke haze
      if (big) for (let i = 0; i < Math.round(8 * P); i++) gp.emit(pos.clone().add(_w.set(rnd(0.15), rnd(0.15), rnd(0.15))), _u.set(rnd(), Math.random() * 0.6 + 0.3, rnd()).normalize().multiplyScalar(0.4 + Math.random() * 0.8).addScaledVector(n, 0.4), 0.4 + Math.random() * 0.4, 11.25, 0.004 + Math.random() * 0.003);   // a few slow embers
    } else {
      gp.flowBurst(pos, Math.round(2800 * P * k), 1.6 * P, 0.45, { radius: 0.12, size: 0.0026, kind: 19.25, per: 14, tail: 1.6 });                              // frost filaments curling out
      gp.flowBurst(pos.clone().addScaledVector(n, 0.08), Math.round(700 * P * k), 1.0, 0.4, { dir: n, spread: 0.6, radius: 0.12, size: 0.0026, kind: 19.25, per: 12, tail: 1.4 });   // ghostflame filaments off the struck face
      gp.flowBurst(pos.clone().addScaledVector(n, 0.1), Math.round(1400 * P * k), 0.7, 1.2, { dir: n, spread: 0.9, radius: 0.22, size: 0.032, kind: 20.4, per: 10, tail: 1.3, delay: 0.02 });   // ghostflame tongues licking up (fine points, 18:27)
      if (big) for (let i = 0; i < Math.round(10 * P); i++) gp.emit(pos.clone().add(_w.set(rnd(0.15), rnd(0.15), rnd(0.15))), _u.set(rnd(), Math.random() * 0.5, rnd()).normalize().multiplyScalar(0.3 + Math.random() * 0.6).addScaledVector(n, 0.3), 0.5 + Math.random() * 0.5, 21, 0.003 + Math.random() * 0.002);   // a few rime glints
    }
  }

  // ---- sword impact on a target: oriented sparks, corruption splash, arcs, slash mark
  hit(pos, swingDir, power = 1, target = null) {
    const dir = swingDir.clone().normalize();
    // (no particle spray on sword hits)
    this.shells.spawn(pos, 0.05, 0.55 * power, 0.22, 0);
    this.flares.spawn(pos, 0.5 * power, 1.3 * power, 0.18);
    this.fx.flashLight(pos, 0xff3018, 10 + 6 * power, 4.5, 0.2);
    // slash mark: a thin crescent across the target, aligned with the swing
    const mk = this.marks.reduce((a, b) => (a.t / a.dur > b.t / b.dur ? a : b));
    const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const n = new THREE.Vector3().crossVectors(dir, up).normalize(); const al = new THREE.Vector3().crossVectors(n, dir).normalize();
    mk.m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(dir, al, n)); mk.m.position.copy(pos).addScaledVector(dir, -0.3);
    mk.m.scale.set(0.55, 0.12, 1).multiplyScalar(1 + power * 0.4); mk.t = 0; mk.dur = 0.22; mk.m.visible = true;
    if (target) target.corrupt = Math.min(1.5, (target.corrupt || 0) + 0.5 * power);
    if (this.fx.blood && target && !target.training) for (let i = 0; i < 3; i++) this.fx.blood.splat(target.pos.x + dir.x * (0.3 + i * 0.25) + rnd(0.15), target.pos.z + dir.z * (0.3 + i * 0.25) + rnd(0.15), 0.06 + Math.random() * 0.07, 0.05, dir.x, dir.z, 1.2);   // corrupted blood spatters below the target
  }

  // ---- ambient corruption crackle on the blade (skills / charging)
  bladeCrackle(weapons, intensity, dt) {
    return;   // removed: sprayed streaked particles off the blade on every swing (the 'confetti')
    this.crackle += dt * intensity * 22;
    const blades = weapons.bladeSamples(7);
    while (this.crackle > 1) {
      this.crackle -= 1;
      const b = blades[Math.floor(Math.random() * blades.length)];
      const i = 2 + Math.floor(Math.random() * (b.pts.length - 3));
      const p = b.pts[i], q = b.pts[Math.min(b.pts.length - 1, i + 1 + Math.floor(Math.random() * 2))];
      const off = new THREE.Vector3(rnd(0.15), rnd(0.15), rnd(0.15));
      this.bolts.add(p, q.clone().add(off), { jitter: 0.8, life: 0.05 + Math.random() * 0.06, width: 0.018 + intensity * 0.01, branch: 0.35 });
    }
  }

  update(dt, world) {
    if (world) this.world = world;   // (the wall hazards need it: wallHazard)
    this.updateNova(dt, world);
    this.gfWave.update(dt); this.gfNova.update(dt); this.gfMini.update(dt);
    this.time += dt;
    const gpF = this.fx.gp;
    for (const w of [...this.waves]) {
      if (gpF) gpF.forceRed = w.red;   // everything this wave sheds keeps the element it was launched in
      w.t += dt; const m = w.slot.m; const k = w.t / w.life;
      m.position.addScaledVector(w.vel, dt);
      const sc = w.s * (1 + Math.min(1, w.t / 0.8) * 0.6); m.scale.setScalar(sc);
      const fade = Math.min(1, w.t / 0.05) * (k > 0.9 ? (1 - k) / 0.1 : 1);
      m.material.uniforms.uFade.value = fade; m.material.uniforms.uTime.value = this.time;
      w.slot.glow.material.uniforms.uFade.value = fade * 0.35; w.slot.glow.material.uniforms.uTime.value = this.time + 3.1;
      themeColor(0xff1a08, w.slot.light.color, w.red); w.slot.light.position.copy(m.position); w.slot.light.intensity = (8 + Math.random() * 1.5) * w.power * fade; w.slot.light.distance = Math.min(9, 4.5 * sc);   // a contained glow round the blade (was 22-32 over 10 x scale m: lit / fogged the whole view)
      if (Math.random() < (w.gf ? 0.25 : 0.8)) this.boltAlong(w);
      if (w.gf) {   // GHOSTFLAME ribbons streaming off the crescent's leading edge + the dense caustic stream layer (distance LOD)
        const si = this.wavePool.indexOf(w.slot);
        // (00:19) no even columns: each of the 7 ribbons lives a random while at a random spot on the crescent, then is cut and
        // reborn elsewhere; while alive its root wanders and circles (its own frequencies), so the trails it leaves wave and
        // curl, cross and part, at uneven spacing and length
        // (01:14) arcing trails, not columns: each ribbon's root SWEEPS along the crescent while it lives (its own speed and
        // direction), so the trail it leaves curves round the blade's arc; and every laid sample keeps drifting OUTWARD from the
        // arc and on along it (flung off a spinning blade), so the trails fan out and curl as they fall behind
        if (!w.gfR) w.gfR = Array.from({ length: 7 }, () => ({ until: -1 }));
        if (false) for (let j = 0; j < 7; j++) {   // (01:16: ribbons read as jet contrails - retired on the travelling blades; the torn rim particles below carry the trail) const R = w.gfR[j];
          if (w.t > R.until) { if (R.until >= 0) this.gfWave.cut(si * 7 + j); R.t0 = w.t; R.a = gss(0.9); R.r = 0.62 + Math.random() * 0.3; R.until = w.t + 0.22 + Math.random() * 0.4;
            R.da = (Math.random() < 0.5 ? -1 : 1) * (1.4 + Math.random() * 2.2); if (R.a * R.da > 0.4) R.da = -R.da;   // sweep toward the middle / across, not straight off a tip
            R.vr = 0.7 + Math.random() * 1.1; R.vt = 0.3 + Math.random() * 0.6; R.f = 5 + Math.random() * 6; R.ph = Math.random() * 6.3; }
          const tt = w.t - R.t0, a = R.a + R.da * tt + Math.sin(w.t * R.f + R.ph) * 0.06, r0 = R.r + Math.sin(w.t * R.f * 0.7 + R.ph) * 0.05;
          const p = _v.set(Math.cos(a) * r0, Math.sin(a), 0).applyQuaternion(m.quaternion).multiplyScalar(sc).add(m.position);
          const sg = Math.sign(R.da), dr = _u.set(Math.cos(a) * R.vr - Math.sin(a) * R.vt * sg, Math.sin(a) * R.vr + Math.cos(a) * R.vt * sg, 0).applyQuaternion(m.quaternion).multiplyScalar(sc);
          const life = Math.min(1, (R.until - w.t) / 0.08) * Math.min(1, tt / 0.05 + 0.15);   // ease in / out: no hard ribbon ends
          this.gfWave.push(si * 7 + j, p, fade * Math.max(0, life) * Math.pow(Math.max(0, Math.cos(a * 1.1)), 0.5), dr); }
        const gp = this.fx.gp, lod = 1 - THREE.MathUtils.smoothstep(this.camera.position.distanceTo(m.position), 6, 22);
        if (gp && lod > 0.01) for (let i = 0, n = Math.min(2600, Math.floor(dt * 85000 * lod * fade + Math.random())); i < n; i++) {
          // (01:16) TORN OFF THE RIM: the points are shed from the crescent's own edge band, each keeping a random share of the
          // blade's speed (the slow ones fall behind first), so the trail is the blade's arc echoing behind it and stretching;
          // tears (gaps) open in drifting bands along the arc and each point is flung outward / along the arc at its own rate
          let a = gss(1.3); for (let r = 0; r < 5; r++) { const tear = 0.5 + 0.5 * Math.sin(a * 6.3 + w.t * 11.0 + w.s * 3.0) * Math.sin(a * 2.9 - w.t * 5.7 + 1.3); if (Math.random() < 0.08 + 0.92 * tear * tear) break; a = gss(1.3); }
          const r0 = 0.93 + gss(0.09), zz = gss(0.05);
          const p = _v.set(Math.cos(a) * r0, Math.sin(a), zz).applyQuaternion(m.quaternion).multiplyScalar(sc).add(m.position).addScaledVector(w.vel, -dt * Math.random());
          const vr = 0.15 + Math.random() * 0.8, vt = gss(0.5); const out = _u.set(Math.cos(a) * vr - Math.sin(a) * vt, Math.sin(a) * vr + Math.cos(a) * vt, zz * 6 + gss(0.25)).applyQuaternion(m.quaternion).multiplyScalar(sc);
          const keep = Math.pow(Math.random(), 1.6) * 0.55;   // share of the blade's velocity it keeps
          gp.emit(p, _w.copy(w.vel).multiplyScalar(keep).add(out), 0.35 + Math.random() * 0.55, 20.85, 0.0011 + Math.random() * 0.0008);
        }
      }
      if (w.gf && this.fx.gp) {   // GHOSTFLAME: licks torn off the burning crescent - coherent strands from the leading edge, left
        // behind as it flies and rising (kind 20.6), embers flicking out of it
        for (let i = 0, n = Math.floor(dt * 900 * fade + Math.random()); i < n; i++) {
          const a = gss(1.3), r0 = 0.9 + gss(0.12); const p = _v.set(Math.cos(a) * r0, Math.sin(a), gss(0.08)).applyQuaternion(m.quaternion).multiplyScalar(sc).add(m.position).addScaledVector(w.vel, -dt * Math.random());
          const v = _w.copy(w.vel).multiplyScalar(Math.pow(Math.random(), 1.5) * 0.45).add(_u.set(Math.cos(a) * (0.2 + Math.random() * 0.6), Math.sin(a) * (0.2 + Math.random() * 0.6), 0).applyQuaternion(m.quaternion).multiplyScalar(sc)).add(_u.set(rnd(0.2), 0.3 + Math.random() * 0.5, rnd(0.2)));   // (01:16) torn off the rim, lagging at its own rate
          GF.tongue(this.fx.gp, p, v, { n: 8, len: 0.08, life: 0.35 + Math.random() * 0.3, size: 0.0022 + Math.random() * 0.0012 });
        }
        for (let i = 0, n = Math.floor(dt * 160 * fade + Math.random()); i < n; i++) {
          const a = rnd(1.15); const p = _v.set(Math.cos(a), Math.sin(a), rnd(0.1)).applyQuaternion(m.quaternion).multiplyScalar(sc).add(m.position);
          GF.ember(this.fx.gp, p, _w.copy(w.vel).multiplyScalar(0.1).add(_u.set(rnd(1.2), 0.5 + Math.random() * 1.5, rnd(1.2))), 0.9, 0.0016);
        }
      }
      if (this.fx.gp && !w.gf) for (let i = 0, nS = Math.floor(dt * 1500 + Math.random()); i < nS; i++) {   // the blade sheds a soft stream right behind it that dissipates within ~0.3 s (per second, not per frame: 70 a frame at 110 fps hung thousands of specks along the whole flight path)
        const a = gss(1.25); const p = _v.set(Math.cos(a) * (0.9 + gss(0.15)), Math.sin(a), gss(0.1)).applyQuaternion(m.quaternion).multiplyScalar(sc).add(m.position).clone();
        const v = w.vel.clone().multiplyScalar(0.05 + Math.random() * 0.08).add(new THREE.Vector3(rnd(0.3), rnd(0.3) + 0.15, rnd(0.3)));
        this.fx.gp.emit(p, v, 0.15 + Math.random() * 0.2, 6, 0.004 + Math.random() * 0.003);
      }
      if (this.fx.gp && w.player) for (let i = 0, nW = Math.floor(dt * 650 + Math.random()); i < nW; i++) {   // (per second, not per frame) abyssal shadow wake (both forms: shadow is the bone form's element too)
        const a = gss(1.3); const p = _v.set(Math.cos(a) * (0.82 + gss(0.25)), Math.sin(a), gss(0.2)).applyQuaternion(m.quaternion).multiplyScalar(sc).add(m.position).clone();
        this.fx.gp.emit(p, w.vel.clone().multiplyScalar(0.04).add(new THREE.Vector3(rnd(0.3), Math.random() * 0.3, rnd(0.3))), 0.8 + Math.random() * 0.7, 10, 0.014 + Math.random() * 0.012);
      }
      { const R = w.red ? 0.5 : THEME.uReady.value;   // Berserk ready (bone wave) / Berserk (half density): the red fine-point blood streams shed behind the travelling arc (as the swings')
        if (this.fx.gp && R > 0.01) for (let i = 0, n = Math.min(2000, Math.floor(R * dt * 60000 + Math.random())); i < n; i++) {
          // (00:24) no rectangle: the envelope along the arc breathes in drifting bands (gaps open and close in time, so the
          // trail's top / bottom edges are ragged, not a constant height), points sit bell-shaped about the edge, and each one
          // drifts out of the sheet at its own rate (radially + off the plane), so the trail swells, frays and tapers
          let a = gss(1.3); for (let r = 0; r < 4; r++) { const env = 0.5 + 0.5 * Math.sin(a * 4.1 + w.t * 7.3 + 1.1) * Math.sin(a * 1.7 - w.t * 3.1); if (Math.random() < 0.15 + 0.85 * env * env) break; a = gss(1.3); }
          const r0 = 0.84 + gss(0.22), zz = gss(0.08);
          const p = _v.set(Math.cos(a) * r0, Math.sin(a), zz).applyQuaternion(m.quaternion).multiplyScalar(sc).add(m.position).addScaledVector(w.vel, -dt * Math.random()).clone();
          const out = new THREE.Vector3(Math.cos(a) * gss(0.7) + 0.1, Math.sin(a) * gss(0.7), zz * 5 + gss(0.4)).applyQuaternion(m.quaternion);
          this.fx.gp.emit(p, w.vel.clone().multiplyScalar(Math.pow(Math.random(), 1.6) * 0.5).add(out), 0.4 + Math.random() * 0.6, 23.4, 0.0011 + Math.random() * 0.0008);
        } }
      if (w.rend) { this.rendUpdate(w, sc, dt, world); continue; }   // full-charge splitter: grinds through everything
      if (w.groundRun && w.cut) this.cutFront(w, sc, world.groundAt(m.position.x, m.position.z, m.position.y + 0.5).y);   // a ground-running wave (lower-tier splitter) carves its furrow as it goes
      // collision, per section: each of the 12 sections of the crescent is consumed where IT cuts into something
      // (wall, block, dummy, or the floor for flying waves) and detonates there; the rest of the wave keeps going
      let lastHit = null, coreHit = null;
      for (let i = 0; i < 12; i++) {
        if (w.alive[i] <= 0) continue;
        const a = -1.2 + 2.4 * (i + 0.5) / 12; const p = _v.set(Math.cos(a), Math.sin(a), 0).applyQuaternion(m.quaternion).multiplyScalar(sc).add(m.position);
        const g = world.groundAt(p.x, p.z, p.y + 0.3);
        let hit = false, onFloor = false;
        if (w.t > 0.04 && world.hitSolid(p)) hit = true;
        else if (!w.groundRun && w.t > 0.12 && p.y < g.y + 0.04) { hit = true; onFloor = true; p.y = g.y + 0.05;
          if (!w.floorMark && this.scorchField) { w.floorMark = true;   // the blade slices into the ground: a short glowing slice
            this.scorchField.addLine(new THREE.Vector3(p.x, g.y, p.z).addScaledVector(w.fwd, -0.3), g.y, w.fwd, { speed: 40, halfWidth: 0.1 + 0.08 * w.s, height: 1.2, frost: !w.red, heat: 0.75, life: 0.3, length: 1.0 + 1.1 * w.s }); } }
        else for (const d of world.dummies) {
          const dx = d.pos.x - p.x, dz = d.pos.z - p.z;
          if (Math.hypot(dx, dz) < 0.45 + (d.extra || 0) && p.y > d.pos.y - 1.2 && p.y < d.pos.y + 1.0 + (d.extraH || 0)) {
            hit = true;
            if (!w.hit.has(d)) { w.hit.add(d); world.hitTarget(d, 75 * w.power, p, 'slash'); d.flash = 1.5; d.corrupt = Math.min(1.5, (d.corrupt || 0) + 0.8); d.wobV.x += w.fwd.x * 6 * w.power; d.wobV.y += w.fwd.z * 6 * w.power; this.fx.hitstop = Math.max(this.fx.hitstop, 0.05); if (w.player) w.player.input.rumble(0.6, 0.8, 120); }
            break;
          }
        }
        if (hit) {
          if (i >= 4 && i <= 7) { coreHit = p.clone(); break; }   // the core struck: the whole blade detonates here and stops
          w.alive[i] = 0; lastHit = p.clone(); this.sectionBurst(w, lastHit, onFloor);   // an edge/tip: only that part is consumed
        }
      }
      if (coreHit) { this.endWave(w, true, coreHit); continue; }
      for (let i = 0; i < 12; i++) w.vis[i] += (w.alive[i] - w.vis[i]) * Math.min(1, dt * 14);
      const dead = w.alive.filter((x) => x <= 0).length;
      if (dead >= 10) this.endWave(w, true, lastHit || m.position.clone());   // essentially all of it has struck: final detonation
      else if (w.t >= w.life) this.endWave(w, false);   // flew out of the arena: fades away, no phantom explosion
    }
    if (gpF) gpF.forceRed = null;
    for (const mk of this.marks) {
      if (!mk.m.visible) continue; mk.t += dt; const k = mk.t / mk.dur;
      mk.m.material.uniforms.uFade.value = (1 - k) ** 2 * 2.0; mk.m.material.uniforms.uTime.value = this.time;
      mk.m.scale.x *= 1 + dt * 3; if (k >= 1) mk.m.visible = false;
    }
    this.updateWall(dt);
    if (this.splitFx) this.splitFx.update(dt, this.time);
    if (this.novaFx) for (const NF of this.novaFx) NF.update(dt, this.time);
    this.shells.update(dt); this.flares.update(dt);
    this.bolts.update(dt, this.camera);
  }
}
