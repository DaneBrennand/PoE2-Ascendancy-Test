// Bone-form World Splitter: the fissure becomes a long WALL OF GHOSTFLAME (user 18:52, atlas cell 6 paint-over).
//  - flame sheets: every burning point the rend lays on the rift (corruption.js wall) carries three crossed vertical
//    sheets (one along the line, two yawed +-55 deg so the wall keeps its body when seen down its length). Their shader
//    is a domain-warped fbm flame field in WORLD coordinates (along-the-line x height), so neighbouring sheets are one
//    continuous field: dense licking tongues rising off the crack, ridged filaments, hot mint-white roots, emerald crests.
//    One instanced draw, additive, no depth write.
//  - fine-point flame tongues (gpuparticles kind 20.4) clumped by moving noise + ghost embers (kind 21).
//  - ghost arms (ghostarms.js) clawing up out of the wall, staggered along the first ~20 m, then burning away.
// Colours: the locked ghostflame palette (theme.js GHOST). Everything is allocated + compiled at load.
import * as THREE from 'three';
import { GHOST } from './theme.js';
import { GhostArms } from './ghostarms.js';

const v3 = (c, k = 1) => `vec3(${c.map((x) => (x * k).toFixed(4)).join(', ')})`;
const MAXP = 440, LAYERS = 3, MAXI = MAXP * LAYERS;
const LAYER = [[0, 1.0, 1.0, 0.0], [0.96, 0.75, 0.8, 0.6], [-0.96, 0.75, 0.72, 0.6]];   // yaw (rad), width (m), height scale, seed offset

const VS = /* glsl */`
  attribute vec4 iA; attribute vec4 iB; attribute vec4 iC;   // iA: pos, birth; iB: dir.xz, life, seed; iC: yaw, width, height, layer
  uniform float uTime, uH;
  varying vec3 vW, vN; varying vec2 vQ; varying float vSeed, vEnv, vH, vS, vX;
  void main(){
    vec2 d0 = iB.xy; float cy = cos(iC.x), sy = sin(iC.x);
    vec3 dir = vec3(d0.x * cy - d0.y * sy, 0.0, d0.x * sy + d0.y * cy);
    float H = uH * iC.z;
    vec3 p = iA.xyz + dir * (position.x * iC.y) + vec3(0.0, position.y * H - 0.06, 0.0);
    float age = uTime - iA.w, life = iB.z;
    vEnv = clamp(age / 0.12, 0.0, 1.0) * (1.0 - clamp((age - (life - 2.4)) / 2.4, 0.0, 1.0));
    vS = dot(p.xz, d0); vX = position.x; vH = H; vSeed = iB.w + iC.w * 13.0;
    vQ = vec2(position.y * H, age);
    vN = vec3(-dir.z, 0.0, dir.x); vW = p;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;

const FS = /* glsl */`
  uniform float uTime, uInt;
  varying vec3 vW, vN; varying vec2 vQ; varying float vSeed, vEnv, vH, vS, vX;
  vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0; }
  float gn(vec3 p){ vec3 i = floor(p), f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(dot(h33(i), f), dot(h33(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x),
                   mix(dot(h33(i + vec3(0,1,0)), f - vec3(0,1,0)), dot(h33(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
               mix(mix(dot(h33(i + vec3(0,0,1)), f - vec3(0,0,1)), dot(h33(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x),
                   mix(dot(h33(i + vec3(0,1,1)), f - vec3(0,1,1)), dot(h33(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z) * 0.5 + 0.5; }
  float fbm(vec3 p){ return gn(p) * 0.5 + gn(p * 2.07 + 5.3) * 0.3 + gn(p * 4.13 - 2.1) * 0.2; }
  void main(){
    if (vEnv <= 0.003) discard;
    float y = vQ.x, t = uTime, s = vS;
    float win = 0.5 - 0.5 * cos(6.28318 * (vX + 0.5));   // sheets overlap: Hann windows sum smoothly along the line
    // edge-on sheets fade (never a hard line)
    vec3 V = normalize(cameraPosition - vW); float ndv = abs(dot(V, vN)); float eo = smoothstep(0.03, 0.3, ndv) * pow(min(1.0, ndv * 1.3), 1.5);   // (x ndv: a sheet seen obliquely covers less screen, so the wall seen down its length doesn't pile up to white)
    // the wall's crest: tongue heights wander along the line and over time, guttering unevenly as it dies
    float hN = fbm(vec3(s * 0.42, t * 0.33, vSeed * 0.1));
    float gut = smoothstep(0.0, 0.5, vEnv * 1.35 - 0.35 * gn(vec3(s * 1.3, t * 0.9, 3.0)));
    float hN2 = fbm(vec3(s * 1.1 + 7.0, t * 0.7, vSeed * 0.05));
    float hc = smoothstep(0.28, 0.72, hN);
    float Hl = vH * (0.12 + 0.95 * hc * (0.5 + 0.8 * hN2)) * gut;   // clustered tongues with low gaps between them
    // domain-warped flame field, rising
    vec3 q = vec3(s * 2.3, y * 1.45 - t * 2.4, vSeed * 0.37 + t * 0.15);
    vec3 w = vec3(fbm(q * 0.55 + vec3(0.0, -t * 0.4, 1.7)), fbm(q * 0.55 + vec3(4.1, -t * 0.5, 8.3)), 0.0) - 0.5;
    q.xy += w.xy * (1.2 + 1.6 * clamp(y / max(vH, 0.1), 0.0, 1.0));   // more curl and lick higher up
    float n = fbm(q);
    float rg = 1.0 - abs(2.0 * gn(q * vec3(1.4, 0.7, 1.0) + w * 2.0) - 1.0);   // thin bright licking filaments
    float yn = y / max(Hl, 0.06);
    float shape = n * 1.05 + rg * rg * 0.32 - yn * 0.95 + 0.08;
    if (shape <= 0.0) discard;
    float dens = smoothstep(0.0, 0.09, shape), body = smoothstep(0.1, 0.42, shape), heart = smoothstep(0.45, 0.95, shape);
    vec3 deep = ${v3(GHOST.deep)}, mid = ${v3(GHOST.mid)}, hot = ${v3(GHOST.hot)}, core = ${v3(GHOST.core)};
    vec3 c = deep * dens * 1.1 + mid * body * 0.42 + hot * heart * 0.22 + core * rg * rg * rg * heart * 0.25;
    c *= smoothstep(0.0, 0.1, y + 0.02);   // (the crack's own glow is the root line: no bright band where the sheets meet the floor)
    c *= win * 0.36 * eo * vEnv * uInt;
    gl_FragColor = vec4(c, 1.0);
  }`;

const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export class SplitterFlame {
  constructor(scene, gp, camera, char) {
    this.scene = scene; this.gp = gp; this.camera = camera; this.time = 0; this.pts = [];
    const g = new THREE.InstancedBufferGeometry(); const base = new THREE.PlaneGeometry(1, 1, 1, 4); base.translate(0, 0.5, 0);
    g.index = base.index; g.setAttribute('position', base.attributes.position);
    this.iA = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 4), 4); this.iB = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 4), 4); this.iC = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 4), 4);
    for (const a of [this.iA, this.iB, this.iC]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iA', this.iA); g.setAttribute('iB', this.iB); g.setAttribute('iC', this.iC);
    g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
      uniforms: { uTime: { value: 0 }, uH: { value: 2.5 }, uInt: { value: 1 } } });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.userData.noVelocity = true; this.mesh.visible = false;
    scene.add(this.mesh);
    this.arms = new GhostArms(scene, gp); if (char && char.root) this.arms.build(char.root);
  }
  // a burning point laid on the rift (corruption.js rendUpdate): q = { p, t, life, seed, side }, u = metres from the first touch
  lay(q, w, u) {
    q.dir = w.fwd; this.pts.push(q);
    // ghost arms claw up out of the wall, staggered along its first stretch
    const A = w.gsArms || (w.gsArms = { n: 0, next: 0.9 + Math.random() * 0.8, side: Math.random() < 0.5 ? 1 : -1 });
    if (u >= A.next && u < 24 && A.n < 9) {
      A.next = u + 1.5 + Math.random() * 1.4; A.n++; A.side = -A.side;
      const off = A.side * (0.18 + Math.random() * 0.3);
      const p = q.p.clone().addScaledVector(q.side, off);
      // claws outward from its side of the wall, yawed a little at random
      const yw = rnd(0.7); const f = q.side.clone().multiplyScalar(A.side); const c = Math.cos(yw), s = Math.sin(yw);
      const face = new THREE.Vector3(f.x * c - f.z * s, 0, f.x * s + f.z * c);
      this.arms.spawn(p, face, { scale: 3.2 + Math.random() * 1.2, mirror: Math.random() < 0.5, delay: 0.05 + Math.random() * 0.45 + u * 0.012, life: 2.6 + Math.random() * 0.8 });
    }
  }
  // per-frame particle emission for one burning point (called from corruption.updateWall's bone branch)
  emit(q, env, clump, near, big, dt, budget) {
    const gp = this.gp; if (!gp || budget <= 0) return 0;
    q.acc += dt * 520 * env * (0.25 + clump) * near;
    let n = Math.floor(q.acc); q.acc -= n; n = Math.min(n, budget);
    for (let k = 0; k < n; k++) {
      const s = rnd(0.22), a = rnd(0.17);
      const p = _v.copy(q.p).addScaledVector(q.side, s).addScaledVector(q.dir, a); p.y += 0.02 + Math.random() * 0.12;
      const up = (0.9 + Math.random() * 1.9) * (0.5 + 0.7 * clump);
      gp.emit(p.clone(), _w.set(rnd(0.25), up, rnd(0.25)).addScaledVector(q.side, -s * 0.8).clone(), (0.45 + Math.random() * 0.55) * (0.7 + 0.4 * clump), 20.4, (0.022 + Math.random() * 0.014) * big);
    }
    if (Math.random() < dt * 14 * env * near) gp.emit(q.p.clone().add(_w.set(rnd(0.25), 0.2 + Math.random() * 1.0, rnd(0.25))), new THREE.Vector3(rnd(0.5), 1.0 + Math.random() * 1.8, rnd(0.5)), 0.8 + Math.random() * 0.9, 21, 0.002 + Math.random() * 0.0025);
    return n;
  }
  update(dt, T) {
    this.time = T; this.mat.uniforms.uTime.value = T;
    const P = this.pts;
    for (let i = P.length - 1; i >= 0; i--) if (T - P[i].t > P[i].life) P.splice(i, 1);
    const n = Math.min(P.length, MAXP), A = this.iA.array, B = this.iB.array, C = this.iC.array;
    let k = 0;
    for (let i = P.length - n; i < P.length; i++) {
      const q = P[i];
      for (let l = 0; l < LAYERS; l++, k++) {
        const L = LAYER[l], o = k * 4;
        A[o] = q.p.x; A[o + 1] = q.p.y; A[o + 2] = q.p.z; A[o + 3] = q.t;
        B[o] = q.dir.x; B[o + 1] = q.dir.z; B[o + 2] = q.life; B[o + 3] = q.seed;
        C[o] = L[0] + (q.seed % 1 - 0.5) * 0.3; C[o + 1] = L[1]; C[o + 2] = L[2] * (0.85 + 0.3 * ((q.seed * 7.3) % 1)); C[o + 3] = l;
      }
    }
    this.mesh.geometry.instanceCount = k; this.mesh.visible = k > 0;
    if (k) { for (const a of [this.iA, this.iB, this.iC]) { a.clearUpdateRanges(); a.addUpdateRange(0, k * 4); a.needsUpdate = true; } }
    this.arms.update(dt, this.camera);
  }
}
