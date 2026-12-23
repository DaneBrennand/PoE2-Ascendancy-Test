// Berserk transformation: helmet/gorget swap to the beast set, blood-red bleeding armour and weapons (shader driven:
// marrow-red tint, wet gloss, fresh blood flowing down through the bone plates), an enraged crimson flame aura
// (GPU particles), blood dripping off the armour onto the ground where it splats and spreads, and smeared bloody
// footprints / drag streaks that trail behind you and slowly dry.
import * as THREE from 'three';
import { HeadAnchor } from './headanchor.js';
import { THEME, themeColor } from './theme.js';

// shared uniforms injected into every character / weapon material (see character.js addSSS chain)
export const BERSERK = { uBerserk: { value: 0 }, uBTime: { value: 0 }, uBzTint: { value: 1 } };   // uBzTint 0 = clean preview (no red stain)

export const BERSERK_GLSL = {
  vertPars: 'varying vec3 vBWorld;',
  vertMain: 'vBWorld = position;',   // bind-pose (surface-attached) coords: the blood runs ON the armour, it doesn\'t slide over it
  fragPars: /* glsl */`
    uniform float uBerserk; uniform float uBTime; uniform float uBzTint; varying vec3 vBWorld;
    float bh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    float bn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(bh(i),bh(i+vec2(1,0)),f.x),mix(bh(i+vec2(0,1)),bh(i+vec2(1,1)),f.x),f.y); }
    float bleedMask(){
      // vertical runnels of blood creeping down the armour: thin streams that flow (time) and pool in lower areas
      vec3 w = vBWorld;
      float col = bn(vec2(w.x * 26.0 + w.z * 19.0, 0.0));
      float flow = bn(vec2(w.x * 26.0 + w.z * 19.0, w.y * 3.5 + uBTime * 0.9));
      float streams = smoothstep(0.55, 0.85, col) * smoothstep(0.25, 0.75, flow);
      float blotch = smoothstep(0.5, 0.8, bn(w.xy * 7.0 + w.z * 3.0) * 0.6 + bn(w.zy * 13.0) * 0.4);
      return clamp(streams + blotch * 0.6, 0.0, 1.0);
    }`,
  // after <map_fragment>: tint albedo toward marrow red, with flowing fresh blood on top
  albedo: /* glsl */`
    float bk = uBerserk;
    float bleed = 0.0;
    if (bk > 0.001) {
      bleed = 0.0;   // runnel/blotch bands removed by request: the stain is a clean, even multiply
      // multiply / overlay style: keeps every detail of the bone texture, stains it deep arterial red
      float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
      vec3 stained = diffuseColor.rgb * vec3(0.95, 0.06, 0.05) + vec3(lum * 0.25, 0.0, 0.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, stained, bk * uBzTint);
    }`,
  // skirt materialises with Berserk: noise dissolve with a burning crimson edge
  skirt: `{ float dn = bn(vBWorld.xz * 11.0 + vBWorld.y * 6.0) * 0.6 + bn(vBWorld.xy * 27.0) * 0.4;
      float th = uBerserk * 1.15 - 0.05;
      if (dn > th) discard;
      float e = 1.0 - smoothstep(0.0, 0.08, th - dn);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.02, 0.02), e); }`,
  // after <roughnessmap_fragment> / <metalnessmap_fragment>: wet blood is glossy and non-metallic
  rough: 'if (uBerserk > 0.001) { roughnessFactor = mix(roughnessFactor, 0.12, bleed * 0.9); }',
  metal: 'if (uBerserk > 0.001) { metalnessFactor = mix(metalnessFactor, 0.0, bleed); }',
  // after <emissivemap_fragment>: faint pulsing glow seeping from the marrow
  emissive: 'if (uBerserk > 0.001) { totalEmissiveRadiance += vec3(0.22, 0.0, 0.004) * uBzTint * bleed * (0.25 + 0.2 * sin(uBTime * 3.0 + vBWorld.y * 4.0)); }',
};

// ---------------------------------------------------------------- blood on the ground (pooled decals that spread and dry)
class BloodDecals {
  constructor(scene, max = 320) {
    this.max = max; this.i = 0; this.items = [];
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      uniforms: {},
      vertexShader: `attribute vec4 aData; attribute vec2 aStretch; varying vec2 vUv; varying vec4 vData;
        void main(){ vUv = uv * 2.0 - 1.0; vData = aData; vec3 p = position; p.x *= aStretch.x; p.z *= aStretch.y;
          gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(p, 1.0); }`,
      fragmentShader: `varying vec2 vUv; varying vec4 vData;   // data: spread(0..1), dry(0..1), seed, kind(0 splat 1 smear)
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){
          float seed = vData.z * 37.0; vec2 uv = vUv;
          float ang = atan(uv.y, uv.x); float r = length(uv);
          // fluid splat: lobed edge (noise in angle) + satellite droplets, radius grows with spread
          float edge = 0.55 + 0.25 * n2(vec2(ang * 2.2 + seed, seed)) + 0.12 * n2(vec2(ang * 7.0 - seed, seed * 2.0));
          float R = edge * vData.x;
          float pool = 1.0 - smoothstep(R - 0.06, R, r);
          float sat = 0.0;
          for (int k = 0; k < 5; k++) { float a = h(vec2(seed, float(k))) * 6.283; float d = (0.65 + 0.3 * h(vec2(float(k), seed))) * vData.x;
            vec2 c = vec2(cos(a), sin(a)) * d; float rr = 0.05 + 0.06 * h(vec2(seed + 1.0, float(k)));
            sat = max(sat, 1.0 - smoothstep(rr * 0.7, rr, length(uv - c))); }
          if (vData.w > 0.5) { pool *= smoothstep(1.0, 0.2, abs(uv.y)) * (0.6 + 0.4 * n2(uv * vec2(3.0, 12.0) + seed)); }   // drag smear streaks
          float a = max(pool, sat);
          if (a < 0.01) discard;
          float thick = smoothstep(R, R * 0.3, r);
          vec3 fresh = mix(vec3(0.16, 0.0, 0.006), vec3(0.32, 0.01, 0.012), thick);
          vec3 dried = vec3(0.07, 0.012, 0.01);
          vec3 c = mix(fresh, dried, vData.y);
          float gloss = (1.0 - vData.y) * pow(max(0.0, 1.0 - abs(r - R * 0.55) * 4.0), 6.0) * 0.4;   // wet sheen ring
          gl_FragColor = vec4(c + gloss, a * (0.92 - vData.y * 0.35));
        }` });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, max); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.userData.noVelocity = true; this.mesh.renderOrder = 1;
    this.data = new Float32Array(max * 4); this.stretch = new Float32Array(max * 2).fill(1);
    geo.setAttribute('aData', new THREE.InstancedBufferAttribute(this.data, 4)); geo.setAttribute('aStretch', new THREE.InstancedBufferAttribute(this.stretch, 2));
    scene.add(this.mesh); this.m4 = new THREE.Matrix4();
  }
  add(pos, size, yaw = Math.random() * 6.28, kind = 0, stretchX = 1, stretchZ = 1) {
    const i = this.i; this.i = (this.i + 1) % this.max; this.mesh.count = Math.min(this.max, Math.max(this.mesh.count, i + 1));
    this.m4.compose(new THREE.Vector3(pos.x, pos.y + 0.004 + (i % 7) * 0.0004, pos.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(size, 1, size));
    this.mesh.setMatrixAt(i, this.m4); this.mesh.instanceMatrix.needsUpdate = true;
    this.items[i] = { t: 0, grow: 0.25 + Math.random() * 0.3 };
    this.data.set([0.05, 0, Math.random(), kind], i * 4); this.stretch.set([stretchX, stretchZ], i * 2);
    this.mesh.geometry.attributes.aStretch.needsUpdate = true;
  }
  update(dt) {
    let dirty = false;
    for (let i = 0; i < this.mesh.count; i++) {
      const it = this.items[i]; if (!it) continue; it.t += dt;
      const spread = Math.min(1, 0.15 + it.t / it.grow * 0.85); const dry = Math.min(1, Math.max(0, (it.t - 6) / 30));
      if (this.data[i * 4] !== spread || this.data[i * 4 + 1] !== dry) { this.data[i * 4] = spread; this.data[i * 4 + 1] = dry; dirty = true; }
    }
    if (dirty) this.mesh.geometry.attributes.aData.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- flame shell: skinned fresnel aura hugging the silhouette
const SHELL_VS = /* glsl */`
  #include <common>
  #include <uv_pars_vertex>
  #include <skinning_pars_vertex>
  uniform float uTime; uniform float uK; uniform float uInflate;
  varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec2 vUv2;
  float h3(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float n3(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
    return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
  void main(){
    vUv2 = uv;
    #include <skinbase_vertex>
    #include <beginnormal_vertex>
    #include <skinnormal_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    vec3 n = normalize(objectNormal);
    vec4 w0 = modelMatrix * vec4(transformed, 1.0);
    float lick = n3(vec3(w0.x * 9.0, w0.y * 6.0 - uTime * 4.0, w0.z * 9.0));
    vec3 wn = normalize(mat3(modelMatrix) * n);
    vec3 wp = w0.xyz + wn * uInflate * (0.6 + lick * 0.8) * uK + vec3(0.0, 1.0, 0.0) * uInflate * lick * lick * 1.5 * uK * max(0.0, wn.y + 0.3);
    vW = wp; vN = wn; vV = cameraPosition - wp;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }`;
const SHELL_FS = /* glsl */`
  uniform float uTime; uniform float uK; uniform float uLayer; uniform sampler2D uAlphaMap; uniform float uUseAlpha;
  varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec2 vUv2;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
  float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ return n2(p)*0.5 + n2(p*2.1+3.3)*0.3 + n2(p*4.7+7.7)*0.2; }
  void main(){
    if (uUseAlpha > 0.5 && texture2D(uAlphaMap, vUv2).a < 0.4) discard;
    vec3 N = normalize(vN), V = normalize(vV);
    float fres = pow(1.0 - abs(dot(N, V)), 2.2);
    // rising flame field in world space (moves with the body because it's evaluated on the skinned surface)
    vec2 q = vec2((vW.x + vW.z) * 4.0 + uLayer * 3.1, vW.y * 3.2 - uTime * (2.6 + uLayer));
    float f = fbm(q + vec2(fbm(q * 1.3 + uTime * 0.5) * 1.5, 0.0));
    float tongues = smoothstep(0.42 - fres * 0.35, 0.85, f);
    float a = tongues * mix(fres, fres * 0.6 + 0.08, uLayer) * uK;
    vec3 hot = vec3(1.25, 0.1, 0.04), deep = vec3(0.55, 0.0, 0.012), abyss = vec3(0.03, 0.0, 0.004);
    vec3 c = mix(deep, hot, smoothstep(0.6, 0.95, f)) ;
    c = mix(c, abyss, smoothstep(0.55, 0.2, f) * uLayer);   // the outer layer carries dark smoky tongues
    gl_FragColor = vec4(c * a * (1.6 - uLayer * 0.7), a * (0.35 + uLayer * 0.4));
  }`;

// ---------------------------------------------------------------- soft flame tongues (procedural flame shader on body-anchored, camera-facing sheets)
const FLAME_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const FLAME_FS = /* glsl */`
  uniform float uTime, uSeed, uK, uLean; varying vec2 vUv;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
  float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float a = 0.5, r = 0.0; for (int i = 0; i < 5; i++) { r += a * n2(p); p = p * 2.03 + 3.1; a *= 0.5; } return r; }
  void main(){
    vec2 uv = vUv; float y = uv.y;
    // licking motion: the sheet's columns are displaced by rising turbulence, more toward the tip, and lean back with motion
    float t = uTime * 1.0 + uSeed * 7.0;
    float warp = (fbm(vec2(uv.x * 2.0 + uSeed, y * 2.5 - t * 1.8)) - 0.5) * 0.55 * y;
    float x = uv.x - 0.5 + warp + uLean * y * y;
    // tongue silhouette: wide soft base narrowing to licking tips
    float width = 0.42 * pow(1.0 - y, 0.55) + 0.02;
    float shape = 1.0 - smoothstep(width * 0.35, width, abs(x));
    // rising turbulent density: splits into several flickering tongues
    float d = fbm(vec2(x * 5.0 + uSeed * 3.0, y * 3.2 - t * 3.2));
    float tongues = smoothstep(0.3, 0.75, d + (1.0 - y) * 0.45);
    float flame = shape * tongues * smoothstep(0.0, 0.12, y) * (1.0 - smoothstep(0.55, 1.0, y));
    // colour: hot crimson core low and inside, deep blood red body, darkening to smoke at the tips
    float heat = clamp((1.0 - y) * 1.3 * smoothstep(0.35, 0.9, d) * (1.0 - abs(x) / width), 0.0, 1.0);
    vec3 col = mix(vec3(0.55, 0.0, 0.012), vec3(1.25, 0.07, 0.02), heat);
    col = mix(col, vec3(0.05, 0.0, 0.004), smoothstep(0.45, 0.95, y));
    float a = flame * uK;
    gl_FragColor = vec4(col * a, a * (0.45 + 0.3 * smoothstep(0.5, 1.0, y)));   // premultiplied: glow low, smoky occlusion at tips
  }`;

// Real blood droplets: glossy beads with the same wet material as the floor blood. A drop swells while hanging from a
// point on the armour or blade (following it as it moves), lets go, falls ballistically (stretching with speed) and
// splats into the floor blood field exactly where it lands.
export class BloodDrops {   // (opts.geo / opts.mat: other wet bits, e.g. the ascension's gore - transform.js)
  constructor(scene, max = 96, opts = {}) {
    this.max = max; this.list = [];
    const mat = opts.mat || new THREE.MeshPhysicalMaterial({ color: 0x2a0002, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, ior: 1.36, specularIntensity: 1, sheen: 0 });
    this.mesh = new THREE.InstancedMesh(opts.geo || new THREE.SphereGeometry(1, 12, 9), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.count = 0;
    this.mesh.userData.noVelocity = true; scene.add(this.mesh);
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.sc = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
  }
  hang(source, size, hold) { if (this.list.length < this.max) this.list.push({ src: source, p: source().clone(), v: new THREE.Vector3(), size, hold, t: 0, state: 0 }); }
  fling(p, v, size) { if (this.list.length < this.max) this.list.push({ p: p.clone(), v: v.clone(), size, t: 0, state: 1 }); }
  update(dt, world, blood) {
    let n = 0;
    for (const d of this.list) {
      d.t += dt;
      if (d.state === 0) {   // hanging: follows the surface, swelling; lets go when heavy enough (inherits the surface motion)
        const np = d.src(); if (!np) { d.state = 1; continue; }   // its blade is gone (weapon swap): it simply falls
        d.v.copy(np).sub(d.p).divideScalar(Math.max(dt, 1e-3)).multiplyScalar(0.6); d.p.copy(np); d.p.y -= d.size * 0.8 * Math.min(1, d.t / d.hold);
        if (d.t >= d.hold) { d.state = 1; d.v.y = Math.min(d.v.y, 0); }
      } else {
        d.v.y -= 9.8 * dt; d.v.multiplyScalar(Math.exp(-0.15 * dt)); d.p.addScaledVector(d.v, dt);
        const g = world.groundAt(d.p.x, d.p.z, d.p.y + 0.3).y;
        if (d.p.y <= g + 0.005) { d.dead = true; if (blood) { const hs = Math.hypot(d.v.x, d.v.z); blood.splat(d.p.x, d.p.z, 0.012 + d.size * 1.6, 0.06 + d.size * 1.5, d.v.x, d.v.z, Math.min(5, 0.6 + hs * 2)); } continue; }
      }
      // shape: a bead while hanging (slightly teardrop), stretched along velocity while falling
      const sp = d.v.length(), grow = d.state === 0 ? 0.35 + 0.65 * Math.min(1, d.t / d.hold) : 1;
      const r = d.size * grow;
      if (sp > 0.2) this.q.setFromUnitVectors(this.up, this.sc.copy(d.v).divideScalar(sp)); else this.q.identity();
      this.sc.set(r * 0.85, r * (1.15 + Math.min(1.8, sp * 0.18)), r * 0.85);
      this.m4.compose(d.p, this.q, this.sc); this.mesh.setMatrixAt(n++, this.m4);
    }
    this.list = this.list.filter((d) => !d.dead && d.t < 6);
    // (perf) the live drops only
    this.mesh.count = n; { const a = this.mesh.instanceMatrix; a.clearUpdateRanges(); if (n) { a.addUpdateRange(0, n * 16); a.needsUpdate = true; } }
  }
}

export class Berserk {
  constructor(scene, char, fx, world) {
    this.char = char; this.fx = fx; this.world = world; this.active = false; this.k = 0; this.t = 0;
    // unlock mechanic (demo tuning): swings in bone form build the rage; at SWINGS_NEEDED Berserk is unlocked (red eye
    // flare + red tracer threads), and Berserk itself burns for DURATION seconds then dissipates on its own
    this.START = 0; this.SWINGS_NEEDED = 10; this.NOTCHES = 12;   // (user 10:41) (12:23: now starts empty)
    this.DURATION = 12; this.pauseT = 0; this.BREAK = 0.3; this.meter = this.START; this.hurt = 0; this.broken = false;   // (user 23 Dec 10:25) the meter is 12 notches (the HUD bar's 12 segments); while Berserk burns it drains a notch a second
    this.swings = 0; this.ready = false; this.flashT = 9; this.eyeFlash = 0; this.eyeLin = 0; this.eyeK = 0; this.formK = 1; this.timer = 0; this.onReady = null;
    this.blood = null;   // BloodField (set by main)
    this.light = new THREE.PointLight(0xff1208, 0, 6, 2); scene.add(this.light);
    this.drips = [];   // (legacy)
    this.drops = new BloodDrops(scene);
    const J = (n) => char.bones[char.meta.joints.indexOf(n)];
    this.emitBones = ['spine_1_jntBnd', 'spine_2_jntBnd', 'chest_jntBnd', 'neck_jntBnd', 'L_shoulder_jntBnd', 'R_shoulder_jntBnd', 'L_elbow_jntBnd', 'R_elbow_jntBnd',
      'L_wrist_jntBnd', 'R_wrist_jntBnd', 'hip_jntBnd', 'L_thigh_jntBnd', 'R_thigh_jntBnd', 'L_knee_jntBnd', 'R_knee_jntBnd', 'head_jntBnd'].map(J).filter(Boolean);
    this.v = new THREE.Vector3(); this.lastStep = { L: null, R: null };
    // flame tongues anchored to the body
    const A = (n, ox, oy, oz, w, h) => ({ b: J(n), off: new THREE.Vector3(ox, oy, oz), w, h });
    this.flameDefs = [
      A('chest_jntBnd', 0, 0.05, -0.12, 0.9, 1.5), A('chest_jntBnd', 0.15, 0.0, -0.1, 0.6, 1.1), A('chest_jntBnd', -0.15, 0.0, -0.1, 0.6, 1.1),
      A('L_shoulder_jntBnd', 0, 0.05, 0, 0.45, 0.9), A('R_shoulder_jntBnd', 0, 0.05, 0, 0.45, 0.9),
      A('L_elbow_jntBnd', 0, 0, 0, 0.32, 0.65), A('R_elbow_jntBnd', 0, 0, 0, 0.32, 0.65),
      A('L_wrist_jntBnd', 0, 0, 0, 0.26, 0.5), A('R_wrist_jntBnd', 0, 0, 0, 0.26, 0.5),
      A('head_jntBnd', 0, 0.05, 0, 0.5, 0.95), A('spine_2_jntBnd', 0, 0, -0.1, 0.8, 1.2), A('hip_jntBnd', 0, -0.05, -0.08, 0.8, 1.1),
      A('L_thigh_jntBnd', 0, -0.1, 0, 0.42, 0.8), A('R_thigh_jntBnd', 0, -0.1, 0, 0.42, 0.8),
      A('L_knee_jntBnd', 0, -0.1, 0, 0.36, 0.65), A('R_knee_jntBnd', 0, -0.1, 0, 0.36, 0.65),
      A('L_ankle_jntBnd', 0, 0, 0, 0.32, 0.55), A('R_ankle_jntBnd', 0, 0, 0, 0.32, 0.55),
    ].filter((f) => f.b);
    const fgeo = new THREE.PlaneGeometry(1, 1); fgeo.translate(0, 0.5, 0);
    const fmat = new THREE.ShaderMaterial({ vertexShader: FLAME_VS, fragmentShader: FLAME_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { uTime: { value: 0 }, uSeed: { value: 0 }, uK: { value: 0 }, uLean: { value: 0 } } });
    this.flames = this.flameDefs.map((f, i) => {
      const m = new THREE.Mesh(fgeo, fmat.clone()); m.material.uniforms.uSeed.value = i * 1.37 + Math.random();
      m.frustumCulled = false; m.visible = false; m.userData.noVelocity = true; m.renderOrder = 7; scene.add(m);
      return { ...f, m, phase: Math.random() * 6.28 };
    });
    // glowing-eye lens flares (Berserk only): anamorphic streak + star + hot core, camera-facing, at the visor eyes
    this.head = J('head_jntBnd');
    // the visor's two glowing eye points (bind pose, found from the visor glow-map texels) carried into head-bone space,
    // so the flares are locked to the glowing points themselves through every head motion (not to the body)
    {
      const vis = char.root.getObjectByName('BerserkVisor');
      const vm = vis && (vis.isSkinnedMesh ? vis : vis.children.find((c) => c.isSkinnedMesh));
      const hi = vm ? vm.skeleton.bones.indexOf(this.head) : -1;
      const toHead = hi >= 0 ? new THREE.Matrix4().multiplyMatrices(vm.skeleton.boneInverses[hi], vm.bindMatrix) : null;
      this.visorEyes = [-1, 1].map((sd) => { const p = new THREE.Vector3(0.0564 * sd, 1.7815, 0.112); return toHead ? p.applyMatrix4(toHead) : null; });
      this.visorFwd = toHead ? new THREE.Vector3(0, 0, 1).transformDirection(toHead) : null;   // the face's forward, in head space
      this.visorAnchor = [-1, 1].map((sd) => (vm ? new HeadAnchor(vm, new THREE.Vector3(0.0564 * sd, 1.7815, 0.112).applyMatrix4(vm.bindMatrix), this.head, 12, 0.03) : null));   // (00:34) on the visor's skinned surface
    }
    const fl = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
      uniforms: { uI: { value: 0 }, uT: { value: 0 }, uAspect: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uI, uT; varying vec2 vUv;
        void main(){ vec2 p = vUv; float r = length(p);
          float core = exp(-r * r * 260.0) * 3.0 + exp(-r * r * 40.0) * 0.8;
          float streak = exp(-p.y * p.y * 9000.0) * exp(-abs(p.x) * 2.2) * 1.6;          // long horizontal anamorphic streak
          float ang = atan(p.y, p.x); float rays = pow(abs(cos(ang * 4.0 + uT * 0.6)), 40.0) * exp(-r * 7.0) * 0.8;
          float halo = exp(-r * r * 9.0) * 0.25;
          float f = (core + streak + rays + halo) * uI;
          gl_FragColor = vec4(vec3(1.0, 0.08, 0.06) * f + vec3(1.0, 0.7, 0.6) * exp(-r * r * 900.0) * uI * 2.0, 1.0); }` });
    this.eyes = [-1, 1].map((side) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fl.clone()); m.frustumCulled = false; m.renderOrder = 20; m.visible = false; m.userData.noVelocity = true; scene.add(m); return { m, side }; });
    this.eyeBurst = 0;
    this.shellU = { uTime: { value: 0 }, uK: { value: 0 } };
    this.shells = [];
    const mkMat = (layer, inflate, alphaMap) => new THREE.ShaderMaterial({ vertexShader: SHELL_VS, fragmentShader: SHELL_FS, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { uTime: this.shellU.uTime, uK: this.shellU.uK, uInflate: { value: inflate }, uLayer: { value: layer }, uAlphaMap: { value: alphaMap || null }, uUseAlpha: { value: alphaMap ? 1 : 0 } } });
    // surface emitters: random vertices on the armour meshes (skinned each frame) -> flames rise off the real silhouette
    this.surf = [];
    char.root.traverse((o) => {
      if (!o.isSkinnedMesh || !/Body|Helmet|Gloves|Boots|Gorget|Pants/.test(o.name)) return;
      const n = o.geometry.attributes.position.count;
      for (let i = 0; i < 260; i++) this.surf.push({ mesh: o, i: Math.floor(Math.random() * n) });
    });
    char.root.traverse((o) => {
      return;   // (fresnel shell removed by request: flames are particles only)
      if (!o.isSkinnedMesh || o.userData.berserkShell) return;
      const src = o.material; const alpha = src && src.alphaTest ? src.map : null;
      for (const [layer, inflate] of [[0, 0.012], [1, 0.045]]) {
        const m = new THREE.SkinnedMesh(o.geometry, mkMat(layer, inflate, alpha));
        m.bind(o.skeleton, o.bindMatrix); m.bindMode = o.bindMode; m.frustumCulled = false; m.userData.berserkShell = true; m.userData.noVelocity = true; m.renderOrder = 4 + layer;
        m.visible = false; o.parent.add(m); m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale);
        this.shells.push({ src: o, m });
      }
    });
  }
  // Berserk rules (user 23 Dec 10:25). The meter is NOTCHES notches.
  //  - Built by attacking: test area (hub) every swing, hit or miss (SWINGS_NEEDED swings fill it); the Sanctum
  //    (arenaRules) only blows that land.
  //  - Bone form: every hit you take (after the energy shield) costs ONE notch, a 1-damage poke or a 11-million-damage
  //    blow alike, instead of health; with no notches left, hits hurt health again (takeHit).
  //  - Full: Berserk can be entered. It then drains a notch a second; attacking / landing blows slows the decline
  //    (and a landed blow puts a sliver back) but it always runs down; each hit taken still costs a notch; empty =
  //    you are thrown back to the bone form (main.js).
  addSwing(k = 1) {
    // (user 10:50) while Berserk burns: in the test area an empty swing counts as a landed hit (the decline pauses);
    //   in the boss arena a swing that misses only slows it (to 40%) - a landed blow pauses it
    if (this.active) { if (this.arenaRules) this.slowT = Math.max(this.slowT || 0, 0.6); else this.pauseT = Math.max(this.pauseT, 0.75); return; }
    if (this.arenaRules) return;
    if (this.ready) return;
    this.meter = Math.min(1, (this.meter || 0) + k / this.SWINGS_NEEDED);
    this.swings = this.meter * this.SWINGS_NEEDED;
    if (this.meter >= 1 - 1e-6) { this.meter = Math.max(this.meter, 1); this.ready = true; this.flashT = 0; if (this.onReady) this.onReady(); }
  }
  addHit(power = 1) {
    if (!this.arenaRules) return;
    if (this.active) { this.pauseT = Math.max(this.pauseT, 0.9); this.timer = Math.min(this.DURATION, this.timer + 0.06 * power); return; }   // (10:50) a landed blow pauses the decline and puts a sliver back
    if (this.ready) return;
    this.meter = Math.min(1, (this.meter || 0) + 0.085 * power);
    this.swings = this.meter * this.SWINGS_NEEDED;
    if (this.meter >= 1 - 1e-6) { this.meter = Math.max(this.meter, 1); this.ready = true; this.flashT = 0; if (this.onReady) this.onReady(); }
  }
  // a hit taken in bone form / Berserk: one notch, whatever the damage. true = the meter took it (no health damage)
  takeHit() {
    const n = 1 / this.NOTCHES;
    if (this.active) { this.timer = Math.max(0, this.timer - this.DURATION * n); this.notchFlash = 1; return true; }
    if ((this.meter || 0) <= 1e-4) return false;
    this.meter = Math.max(0, this.meter - n); this.swings = this.meter * this.SWINGS_NEEDED; this.notchFlash = 1;
    if (this.ready && this.meter < 1) this.ready = false;
    return true;
  }
  // death / reset: no effects, straight back to bone form; the meter back to its starting half (10:41)
  reset() {
    this.active = false; this.ready = false; this.meter = this.START; this.swings = this.meter * this.SWINGS_NEEDED; this.timer = 0; this.pauseT = 0; this.slowT = 0; this.hurt = 0; this.broken = false; this.redHold = 0; this.eyeLin = 0; this.eyeK = 0; this.flashT = 9; this.eyeFlash = 0;
    THEME.uThemeRed.value = 0; this.k = 0;
    const show = (n, v) => { const o = this.char.root.getObjectByName(n); if (o) o.visible = v; };
    for (const n of ['BerserkHelmet', 'BerserkGorget', 'BerserkVisor']) show(n, false);
    for (const n of ['Helmet', 'Gorget']) show(n, true);
  }
  toggle(player) {
    this.active = !this.active;
    if (this.active) { THEME.uThemeRed.value = 1; this.timer = this.DURATION; this.ready = false; this.swings = 0; this.meter = 0; this.hurt = 0; this.broken = false; }   // the transform burst is already red
    const show = (n, v) => { const o = this.char.root.getObjectByName(n); if (o) o.visible = v; };
    for (const n of ['BerserkHelmet', 'BerserkGorget', 'BerserkVisor']) show(n, this.active);
    for (const n of ['Helmet', 'Gorget']) show(n, !this.active);
    // transformation burst
    const c = new THREE.Vector3(); this.char.bones[this.char.meta.joints.indexOf('chest_jntBnd')].getWorldPosition(c);
    // RELEASE: the gathered power is expelled - spark ring + pillar, volumetric fire eruption, shockwave, aberration
    if (this.active) { this.fx.cx.nova(c, player); this.eruptT = 0.8; this.eyeBurst = 1.4; }   // entering: eruption + the same nova as leaving + a huge red eye flare
    else { this.fx.cx.nova(c, player); this.redHold = 1.6; }   // leaving: the red nova (held red until it has flown)
    const gp = this.fx.gp;
    if (false) for (let i = 0; i < 260; i++) {
      const sm = this.surf[Math.floor(Math.random() * this.surf.length)]; if (!sm.mesh.visible) continue;
      sm.mesh.getVertexPosition(sm.i, this.v); sm.mesh.localToWorld(this.v);
      const out = this.v.clone().sub(c).setY(0).normalize().multiplyScalar(1 + Math.random() * 2.5); out.y = 2.5 + Math.random() * 4;
      gp.stream(this.v, out, 2, 0.5 + Math.random() * 0.5, 4, 0.04, 0.4);
    }
    for (let i = 0; i < 14; i++) this.fx.cx.bolts.add(c, c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2.5, (Math.random() - 0.5) * 3)), { jitter: 0.6, life: 0.2 + Math.random() * 0.2, width: 0.04, branch: 0.5 });
    this.fx.flashLight(c, 0xff1a08, 30, 9, 0.5); this.fx.addShake(this.active ? 0.8 : 0.3); this.fx.hitstop = Math.max(this.fx.hitstop, 0.08);
    if (this.active) for (let i = 0; i < 10; i++) this.bloodBurst(c);
    player.input.rumble(1, 1, 350);
    return this.active;
  }
  bloodBurst(at) {
    const v = new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4);
    this.drip(at.clone(), v, 0.08 + Math.random() * 0.06);
  }
  drip(p, v, size) {
    this.drops.fling(p, v, Math.min(0.012, 0.004 + size * 0.05)); return;
    // predict landing (ballistic) and schedule a splat there
    const g = this.world.groundAt(p.x, p.z, p.y).y; const h = p.y - g;
    const t = (v.y + Math.sqrt(v.y * v.y + 2 * 9.8 * Math.max(0, h))) / 9.8;
    this.drips.push({ t, at: new THREE.Vector3(p.x + v.x * t * 0.9, 0, p.z + v.z * t * 0.9), size, vel: Math.hypot(v.x, v.z), dx: v.x, dz: v.z });
  }
  // called after the pose is evaluated
  update(dt, player) {
    this.t += dt; this.k += ((this.active ? 1 : 0) - this.k) * Math.min(1, dt * (this.active ? 2.5 : 14));   // exit: effects cut out fast
    BERSERK.uBerserk.value = this.k; BERSERK.uBTime.value = this.t;
    this.redHold = Math.max(0, (this.redHold || 0) - dt);
    if (!this.active && this.redHold <= 0) THEME.uThemeRed.value = Math.max(0, THEME.uThemeRed.value - dt * 3.0);   // back to ghost cyan as the beast recedes (after the exit nova)
    // the transformation build-up is already the beast's: blood red and black, not ghost cyan (so the darkening, the
    // pulse and the inflowing streams are red from the first moment of the cast)
    { const a = player.action; if (a && /\/berserk$/.test(a.key) && a.mv.transformAt) THEME.uThemeRed.value = Math.max(THEME.uThemeRed.value, 0.35 * THREE.MathUtils.smoothstep(a.t, a.mv.transformAt * 0.55, a.mv.transformAt)); }   // a red undertone builds into the thrust; full red lands with the transform
    if (this.active) { this.pauseT = Math.max(0, this.pauseT - dt); this.slowT = Math.max(0, (this.slowT || 0) - dt); this.timer = Math.max(0, this.timer - dt * (this.pauseT > 0 ? 0 : this.slowT > 0 ? 0.4 : 1)); }   // a notch a second; (10:50) a landed hit pauses it, a whiff slows it; stop attacking and it runs down
    if (this.chainRed > 0) { THEME.uThemeRed.value = Math.max(THEME.uThemeRed.value, this.chainRed); if (this.active) this.chainRed = 0; }   // (11:46) human -> Berserk: the red builds through the ascension
    this.notchFlash = Math.max(0, (this.notchFlash || 0) - dt * 3);
    // the "Berserk is ready" flash: a one-shot envelope, 65 ms attack, ~0.6 s decay
    this.flashT += dt; const ft = this.flashT;
    this.eyeFlash = !this.ready || this.active ? 0 : ft < 0.065 ? ft / 0.065 : Math.pow(Math.max(0, 1 - (ft - 0.065) / 0.6), 2);
    // eye colour: cyan <-> ready red, a 0.4 s ease. Consumed by activating: held red until the beast has taken over the
    // eyes (no cyan blink in between), then dropped, so leaving Berserk returns straight to cyan.
    const eyeTo = this.active ? (this.k < 0.7 ? this.eyeLin : 0) : (this.ready ? 1 : 0);
    this.eyeLin = this.active && this.k >= 0.7 ? 0 : this.eyeLin + THREE.MathUtils.clamp(eyeTo - this.eyeLin, -dt / 0.4, dt / 0.4);
    this.eyeK = Math.max(THREE.MathUtils.smoothstep(this.eyeLin, 0, 1), Math.min(1, this.eyeFlash * 3));   // the flash snaps the eyes red under its cover
    THEME.uReady.value = this.active ? 0 : this.eyeK;   // red accents in the attacks (bone and, 11:31, human): the same ease
    THEME.uIrisRed.value = this.active ? 0 : this.eyeK * (1 - this.formK);   // (11:31) human form: the irises glow red
    this.drops.update(dt, this.world, this.blood);   // always: falling drops finish even after Berserk ends
    for (const d of this.drips) {
      d.t -= dt;
      if (d.t <= 0 && this.blood) this.blood.splat(d.at.x, d.at.z, 0.02 + d.size * 0.3, 0.07, d.dx || 0, d.dz || 0, Math.min(6, 0.5 + d.vel * 2.5));   // small drop; streaks when it lands moving
    }
    this.drips = this.drips.filter((d) => d.t > 0);
    this.shellU.uTime.value = this.t; this.shellU.uK.value = this.k;
    // body glow and the skirt exist only in Berserk
    if (!this.glowMats) { this.glowMats = new Set(); this.char.root.traverse((o) => { if (o.material && o.material.userData && o.material.userData.glowBase !== undefined) this.glowMats.add(o.material); if (o.name === 'BodyDouble') this.skirtMesh = o; }); }
    for (const m of this.glowMats) m.emissiveIntensity = m.userData.glowBase * this.k;
    if (this.skirtMesh) this.skirtMesh.visible = this.k > 0.01;
    // eye flares: track the visor eyes, flare wide on the transformation burst, then settle into a pulsing glare
    this.eyeBurst = Math.max(0, this.eyeBurst - dt * 1.8);
    if (this.head) {
      const hp = this.head.getWorldPosition(new THREE.Vector3()); const hq = this.head.getWorldQuaternion(new THREE.Quaternion());
      const fwd = player.facingVec(new THREE.Vector3()); const right = new THREE.Vector3(fwd.z, 0, -fwd.x);
      const cam = this.fx.camera; const toCam = cam.position.clone().sub(hp).normalize();
      const hf = new THREE.Vector3(0, 0, 1).applyQuaternion(this.headFwdQ ? hq.clone().multiply(this.headFwdQ) : hq);
      let facing = Math.max(0, fwd.dot(toCam.clone().setY(0).normalize()));
      this.head.updateWorldMatrix(true, true);
      if (this.visorFwd) { const f = this.visorFwd.clone().transformDirection(this.head.matrixWorld); facing = Math.max(0, f.dot(toCam)); }   // the eyes' own facing
      this.eyeData = [];
      for (const e of this.eyes) {
        // screen-space lens flare per eye (main.js grade pass): occlusion comes from the depth buffer, so the head hides it
        const vis = THREE.MathUtils.smoothstep(facing, 0.05, 0.4);   // the glow is emitted forward: it narrows as the eyes turn away
        let I = this.k < 0.02 ? 0 : (this.k * (0.5 + 0.18 * Math.sin(this.t * 6 + e.side * 1.7)) + this.eyeBurst * 2.2) * vis;
        // bone form, Berserk ready: the skull's eyes turn red and throw a short lens glint (a slow breathing pulse; a
        // brighter beat as it unlocks). formK: nothing in the human base form
        const Ir = (1 - this.k) * this.formK * (this.eyeK * (0.82 + 0.12 * Math.sin(this.t * 3.2)) * vis + this.eyeFlash * 0.6 * Math.max(vis, 0.5));   // the flash keeps the eye uniforms alive from behind too: the grade pass occludes it per pixel
        I += Ir;
        e.m.visible = false;
        e.m.position.copy(hp).addScaledVector(fwd, 0.12).addScaledVector(right, 0.034 * e.side).add(new THREE.Vector3(0, 0.035, 0));
        const ve = this.visorEyes[e.side < 0 ? 0 : 1];
        if (ve) e.m.position.copy(ve).applyMatrix4(this.head.matrixWorld);   // locked to the visor's glowing eye points
        { const va = this.visorAnchor && this.visorAnchor[e.side < 0 ? 0 : 1]; if (va) va.get(e.m.position); }   // (00:34) on the skinned visor itself
        if (this.boneEyes && this.k < 0.5) e.m.position.copy(this.boneEyes[e.side < 0 ? 0 : 1]);   // skull sockets (spirit.js)
        this.eyeData.push({ p: e.m.position.clone(), I });
        e.m.quaternion.copy(cam.quaternion);
        const sz = 0.5 + this.eyeBurst * 2.5; e.m.scale.set(sz * 2.2, sz, 1);
        e.m.material.uniforms.uI.value = I; e.m.material.uniforms.uT.value = this.t;
      }
    }
    {   // flame tongues: follow their bone, face the camera around the vertical axis, lean back against motion
      const cam = this.fx.camera; const vel = player.vel; const sp = Math.hypot(vel.x, vel.z);
      for (const f of this.flames) {
        f.m.visible = false;   // flame sheets retired: fire is now a real volumetric simulation (volume.js)
        continue;
        f.b.getWorldPosition(f.m.position); f.m.position.add(f.off.clone().applyQuaternion(player.group.quaternion));
        const yaw = Math.atan2(cam.position.x - f.m.position.x, cam.position.z - f.m.position.z);
        f.m.rotation.set(0, yaw, 0);
        const flick = 0.85 + 0.15 * Math.sin(this.t * 7 + f.phase) + 0.1 * Math.sin(this.t * 13.7 + f.phase * 2);
        f.m.scale.set(f.w * (0.9 + 0.1 * this.k), f.h * flick * (0.4 + 0.6 * this.k) * (1 + Math.min(0.4, sp * 0.06)), 1);
        // lean: motion relative to the sheet's right axis pushes the tips back
        const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        const u = f.m.material.uniforms; u.uTime.value = this.t; u.uK.value = this.k; u.uLean.value = -vel.dot(right) * 0.09;
        f.m.position.y -= 0.12 * f.h;   // root the tongue slightly into the body so it emerges from it
      }
    }
    for (const sh of this.shells) sh.m.visible = this.k > 0.02 && sh.src.visible;
    // volumetric fire: feed the fluid sim from points on the armour surface, moving with the body
    if (this.vol) {
      if (this.k > 0.02) for (let i = 0; i < (this.eruptT > 0 ? 64 : 60); i++) {
        const sm = this.surf[Math.floor(Math.random() * this.surf.length)]; if (!sm.mesh.visible) continue;
        sm.mesh.getVertexPosition(sm.i, this.v); sm.mesh.localToWorld(this.v);
        if (this.v.y < player.pos.y + 0.35) continue;   // fire rises from the body, not the feet
        this.vol.addEmitter(this.v, player.vel, 0.045 + Math.random() * 0.03);
      }
      this.eruptT = Math.max(0, (this.eruptT || 0) - dt);
      this.vol.update(dt, player.pos, this.k * (1 + this.eruptT * 2.5));
    }
    const chest = this.char.bones[this.char.meta.joints.indexOf('chest_jntBnd')];
    if (this.k < 0.02) { this.light.intensity = 0; return; }
    chest.getWorldPosition(this.light.position);
    this.light.intensity = this.k * (0.6 + 0.3 * Math.sin(this.t * 9));
    const gp = this.fx.gp; if (!gp || dt <= 0) return;
    // rage flames: dense fine filaments streaming up off the armour surface, inheriting the body's motion
    const calls = 0;   // flame particles disabled (did not meet the bar); to be replaced with a proper fluid flame renderer
    for (let c = 0; c < calls; c++) {
      const sm = this.surf[Math.floor(Math.random() * this.surf.length)];
      if (!sm.mesh.visible) continue;
      sm.mesh.getVertexPosition(sm.i, this.v); sm.mesh.localToWorld(this.v);
      const up = new THREE.Vector3((Math.random() - 0.5) * 0.35 + player.vel.x * 0.9, 1.2 + Math.random() * 1.6, (Math.random() - 0.5) * 0.35 + player.vel.z * 0.9);
      gp.stream(this.v, up, 2, 0.22 + Math.random() * 0.25, 4, 0.03, 0.15);
      if (Math.random() < 0.08) gp.stream(this.v, up.multiplyScalar(0.7), 1, 0.8, 1, 0.03, 0.15);   // dark smoke threads at the tips
    }
    // blood dripping from the armour
    // subtle: a few drops form on the armour and on the blades, swell, and fall
    if (this.k > 0.5 && Math.random() < dt * (1.6 + Math.hypot(player.vel.x, player.vel.z) * 0.6)) {
      const size = 0.004 + Math.random() * 0.005, hold = 0.35 + Math.random() * 0.7;
      if (Math.random() < 0.4 && player.weapons) {   // off a blade, near its tip
        const bl = player.weapons.bladeSamples(7); const bi = Math.floor(Math.random() * bl.length), pi = 3 + Math.floor(Math.random() * 3);
        this.drops.hang(() => { const B = player.weapons.bladeSamples(7)[bi]; return B ? B.pts[pi] : null; }, size, hold);
      } else {
        const sm = this.surf[Math.floor(Math.random() * this.surf.length)];
        if (sm.mesh.visible) { const vtx = new THREE.Vector3(); this.drops.hang(() => { sm.mesh.getVertexPosition(sm.i, vtx); return sm.mesh.localToWorld(vtx); }, size, hold); }
      }
    }
    // blood running off the armour as you move: fine streaks smeared along your path (barely any when standing)
    const spd = Math.hypot(player.vel.x, player.vel.z);
    for (let q = 0; q < 2; q++) if (this.blood && Math.random() < dt * this.k * (2 + spd * 7)) {
      const off = new THREE.Vector3((Math.random() - 0.5) * 0.45, 0, (Math.random() - 0.5) * 0.45);
      this.blood.splat(player.pos.x + off.x - player.vel.x * 0.1, player.pos.z + off.z - player.vel.z * 0.1, 0.02 + Math.random() * 0.022, 0.07, player.vel.x, player.vel.z, 1 + Math.min(8, spd * 2.5));
    }
    // bloody footprints / drag smears where feet plant
    for (const s of ['L', 'R']) {
      const F = player.feet[s];
      if (F.lock && F.w > 0.5 && !this.lastStep[s]) {
        this.lastStep[s] = true;
        const sp = Math.hypot(player.vel.x, player.vel.z);
        const yaw = Math.atan2(player.vel.x, player.vel.z) + Math.PI / 2;
        if (this.blood) if (sp > 0.3) this.blood.splat(F.pos.x, F.pos.z, 0.05, 0.05, player.vel.x, player.vel.z, Math.min(3, sp * 0.8));   // smeared print (only when moving)   // bloody footprint, smeared when moving
      } else if (!F.lock) this.lastStep[s] = false;
    }
  }
}
