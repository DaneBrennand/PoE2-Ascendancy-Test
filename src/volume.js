// Real-time volumetric fire & smoke (EmberGen-style, on the GPU): a 48^3 voxel fluid simulation stored in a 2D
// atlas, solved every frame (semi-Lagrangian advection, buoyancy, vorticity confinement, Jacobi pressure projection,
// temperature / smoke transport with combustion), fed by emitters on the character's armour, and rendered by
// ray-marching the volume as a post pass (occluded by scene depth, jittered sampling, emission + absorption).
// The grid is a box that follows the character, but the fluid lives in world space (the box offset is advected),
// so flames trail and curl behind you naturally when you move.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const N = 48, TX = 8, TY = 6, AW = N * TX, AH = N * TY;   // 48 slices tiled 8 x 6
const BOX = new THREE.Vector3(2.6, 3.2, 2.6);             // world size of the grid (m)
const MAXE = 64;
const QUAD_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const COMMON = /* glsl */`
  #define NN ${N}.0
  #define TXF ${TX}.0
  const ivec2 ATL = ivec2(${AW}, ${AH});
  uniform float uDt; uniform vec3 uShift; uniform vec3 uBox;
  // voxel index of this fragment
  ivec3 vox(){ ivec2 fc = ivec2(gl_FragCoord.xy); ivec2 t = fc / ${N}; ivec2 l = fc - t * ${N}; return ivec3(l, t.y * ${TX} + t.x); }
  ivec2 atl(ivec3 v){ v = clamp(v, ivec3(0), ivec3(${N - 1})); return ivec2((v.z % ${TX}) * ${N} + v.x, (v.z / ${TX}) * ${N} + v.y); }
  vec4 fetch(sampler2D t, ivec3 v){ return texelFetch(t, atl(v), 0); }
  // trilinear sample at continuous voxel coordinates (cell centres at i + 0.5)
  vec4 sampleV(sampler2D t, vec3 g){
    g = clamp(g - 0.5, vec3(0.0), vec3(NN - 1.001));
    ivec3 i = ivec3(floor(g)); vec3 f = g - vec3(i);
    vec4 a = mix(mix(fetch(t, i), fetch(t, i + ivec3(1,0,0)), f.x), mix(fetch(t, i + ivec3(0,1,0)), fetch(t, i + ivec3(1,1,0)), f.x), f.y);
    vec4 b = mix(mix(fetch(t, i + ivec3(0,0,1)), fetch(t, i + ivec3(1,0,1)), f.x), mix(fetch(t, i + ivec3(0,1,1)), fetch(t, i + ivec3(1,1,1)), f.x), f.y);
    return mix(a, b, f.z);
  }
  bool edge(ivec3 v){ return any(lessThan(v, ivec3(1))) || any(greaterThan(v, ivec3(${N - 2}))); }`;

function quad(frag, uniforms) {
  return new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: QUAD_VS, fragmentShader: COMMON + frag,
    uniforms: Object.assign({ uDt: { value: 0 }, uShift: { value: new THREE.Vector3() }, uBox: { value: BOX.clone() } }, uniforms) }));
}

export class VolumeFire {
  constructor(renderer, box = BOX, { emitLift = 1.8, cool = 3.6 } = {}) {
    this.cool = cool;
    this.renderer = renderer; this.k = 0; this.time = 0; this.box = box.clone(); this.emitLift = emitLift; this.burstT = 0; this.shock = 0;
    const opt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false };
    const rt = () => new THREE.WebGLRenderTarget(AW, AH, opt);
    this.vel = [rt(), rt()]; this.scal = [rt(), rt()]; this.prs = [rt(), rt()]; this.div = rt(); this.curl = rt();
    const r = renderer, prev = r.getRenderTarget();
    for (const t of [...this.vel, ...this.scal, ...this.prs, this.div, this.curl]) { r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(); }
    r.setRenderTarget(prev);
    this.center = new THREE.Vector3(); this.prevCenter = null;
    this.emit = Array.from({ length: MAXE }, () => new THREE.Vector4()); this.emitV = Array.from({ length: MAXE }, () => new THREE.Vector4()); this.ne = 0;
    const T = (n) => ({ [n]: { value: null } });
    this.qAdvV = quad(`uniform sampler2D tVel; void main(){ ivec3 v = vox(); if (edge(v)) { gl_FragColor = vec4(0.0); return; }
        vec3 u = fetch(tVel, v).xyz; vec3 g = vec3(v) + 0.5 - (u * uDt - uShift) / uBox * NN;
        gl_FragColor = vec4(sampleV(tVel, g).xyz * exp(-uDt * 0.4), 0.0); }`, T('tVel'));
    this.qCurl = quad(`uniform sampler2D tVel; void main(){ ivec3 v = vox();
        vec3 L = fetch(tVel, v - ivec3(1,0,0)).xyz, R = fetch(tVel, v + ivec3(1,0,0)).xyz, D = fetch(tVel, v - ivec3(0,1,0)).xyz, U = fetch(tVel, v + ivec3(0,1,0)).xyz, B = fetch(tVel, v - ivec3(0,0,1)).xyz, F = fetch(tVel, v + ivec3(0,0,1)).xyz;
        vec3 w = 0.5 * vec3((U.z - D.z) - (F.y - B.y), (F.x - B.x) - (R.z - L.z), (R.y - L.y) - (U.x - D.x));
        gl_FragColor = vec4(w, length(w)); }`, T('tVel'));
    this.qForce = quad(`uniform sampler2D tVel, tScal, tCurl; uniform vec4 uE[${MAXE}]; uniform vec4 uEV[${MAXE}]; uniform int uNE; uniform float uTime;
        void main(){ ivec3 v = vox(); if (edge(v)) { gl_FragColor = vec4(0.0); return; }
          vec3 u = fetch(tVel, v).xyz; vec4 s = fetch(tScal, v);
          // buoyancy: hot gas rises, smoke weighs it down slightly
          u.y += (s.g * 4.0 - s.r * 0.4) * uDt;
          // vorticity confinement: keeps the curling, licking detail alive
          float cl = fetch(tCurl, v - ivec3(1,0,0)).w, cr = fetch(tCurl, v + ivec3(1,0,0)).w, cd = fetch(tCurl, v - ivec3(0,1,0)).w, cu = fetch(tCurl, v + ivec3(0,1,0)).w, cb = fetch(tCurl, v - ivec3(0,0,1)).w, cf = fetch(tCurl, v + ivec3(0,0,1)).w;
          vec3 eta = vec3(cr - cl, cu - cd, cf - cb); float el = length(eta);
          if (el > 1e-5) u += cross(eta / el, fetch(tCurl, v).xyz) * 7.0 * uDt;
          // emitters (armour surface): drag the gas along with the body + an upward lick
          vec3 wp = (vec3(v) + 0.5) / NN * uBox;
          for (int i = 0; i < uNE; i++) { float d = length(wp - uE[i].xyz); float m = exp(-d * d / (uE[i].w * uE[i].w));
            u = mix(u, uEV[i].xyz, clamp(m * 0.3, 0.0, 1.0)); }
          gl_FragColor = vec4(u, 0.0); }`, { tVel: { value: null }, tScal: { value: null }, tCurl: { value: null }, uE: { value: this.emit }, uEV: { value: this.emitV }, uNE: { value: 0 }, uTime: { value: 0 } });
    this.qDiv = quad(`uniform sampler2D tVel; void main(){ ivec3 v = vox();
        float d = 0.5 * ((fetch(tVel, v + ivec3(1,0,0)).x - fetch(tVel, v - ivec3(1,0,0)).x) + (fetch(tVel, v + ivec3(0,1,0)).y - fetch(tVel, v - ivec3(0,1,0)).y) + (fetch(tVel, v + ivec3(0,0,1)).z - fetch(tVel, v - ivec3(0,0,1)).z));
        gl_FragColor = vec4(d, 0.0, 0.0, 0.0); }`, T('tVel'));
    this.qJac = quad(`uniform sampler2D tP, tDiv; void main(){ ivec3 v = vox();
        float s = fetch(tP, v + ivec3(1,0,0)).x + fetch(tP, v - ivec3(1,0,0)).x + fetch(tP, v + ivec3(0,1,0)).x + fetch(tP, v - ivec3(0,1,0)).x + fetch(tP, v + ivec3(0,0,1)).x + fetch(tP, v - ivec3(0,0,1)).x;
        gl_FragColor = vec4((s - fetch(tDiv, v).x) / 6.0, 0.0, 0.0, 0.0); }`, { tP: { value: null }, tDiv: { value: null } });
    this.qProj = quad(`uniform sampler2D tP, tVel; void main(){ ivec3 v = vox(); if (edge(v)) { gl_FragColor = vec4(0.0); return; }
        vec3 g = 0.5 * vec3(fetch(tP, v + ivec3(1,0,0)).x - fetch(tP, v - ivec3(1,0,0)).x, fetch(tP, v + ivec3(0,1,0)).x - fetch(tP, v - ivec3(0,1,0)).x, fetch(tP, v + ivec3(0,0,1)).x - fetch(tP, v - ivec3(0,0,1)).x);
        gl_FragColor = vec4(fetch(tVel, v).xyz - g, 0.0); }`, { tP: { value: null }, tVel: { value: null } });
    this.qAdvS = quad(`uniform sampler2D tVel, tScal; uniform vec4 uE[${MAXE}]; uniform int uNE; uniform float uFuel, uCool;
        void main(){ ivec3 v = vox(); if (edge(v)) { gl_FragColor = vec4(0.0); return; }
          vec3 u = fetch(tVel, v).xyz; vec3 g = vec3(v) + 0.5 - (u * uDt - uShift) / uBox * NN;
          vec4 s = sampleV(tScal, g);
          float T = s.g * exp(-uDt * uCool);                 // fire cools fast -> short licking flames
          float D = 0.0;   // fire only, no smoke
          vec3 wp = (vec3(v) + 0.5) / NN * uBox;
          for (int i = 0; i < uNE; i++) { float d = length(wp - uE[i].xyz); T += exp(-d * d / (uE[i].w * uE[i].w)) * uFuel * uDt * 11.0; }
          gl_FragColor = vec4(min(D, 4.0), min(T, 3.0), 0.0, 0.0); }`, { tVel: { value: null }, tScal: { value: null }, uE: { value: this.emit }, uNE: { value: 0 }, uFuel: { value: 1 }, uCool: { value: 3.6 } });
  }
  // world-space emitter (armour surface point) with the body's velocity
  addEmitter(p, v, r = 0.07) {
    if (this.ne >= MAXE) return;
    const B = this.box; const o = p.clone().sub(this.center).add(B.clone().multiplyScalar(0.5));
    if (o.x < 0.1 || o.y < 0.1 || o.z < 0.1 || o.x > B.x - 0.1 || o.y > B.y - 0.1 || o.z > B.z - 0.1) return;
    this.emit[this.ne].set(o.x, o.y, o.z, r); this.emitV[this.ne].set(v.x, v.y + this.emitLift, v.z, 0); this.ne++;
  }
  shockOnly(pos, tint = null) { this.burstPos = pos.clone(); this.shock = 1; this.noFire = true; this.shockTint = tint; }   // tint: the instant flash colour (default warm white)
  // explosion: re-centre the grid on the blast and inject a radial fireball for a few frames
  burst(pos, power = 1) {
    this.noFire = false; this.shockTint = null;
    this.burstPos = pos.clone(); this.burstP = power; this.burstT = 0.12; this.shock = 1; this.anchor = pos.clone().setY(pos.y - 0.6); this.prevCenter = null; this.fade = 0;
  }
  update(dt, center, k) {
    if (this.anchor) { center = this.anchor; }
    if (this.burstT > 0) {
      this.burstT -= dt; k = Math.max(k, 2.6 * this.burstP);
      const P = this.burstP;
      // many thin, fast jets rather than a few fat spheres: the solver tears them into curling flame tongues
      for (let i = 0; i < 70; i++) {
        const d = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 - 0.25, Math.random() - 0.5).normalize();
        const p = this.burstPos.clone().addScaledVector(d, 0.15 * P * Math.random());
        this.ne < MAXE && (this.addEmitter(p, d.clone().multiplyScalar((8 + Math.random() * 8) * P), (0.07 + Math.random() * 0.07) * P));
      }
    }
    this.shock = Math.max(0, this.shock - dt * 1.6);
    this.k = k; if (k < 0.01 && !this.alive) return; this.alive = k > 0.01 || (this.fade = (this.fade || 0) + dt) < 6;
    if (k > 0.01) this.fade = 0;
    dt = Math.min(dt, 1 / 30); this.time += dt;
    const box = new THREE.Vector3(center.x, center.y + this.box.y * 0.5 - 0.25, center.z);
    const shift = this.prevCenter ? box.clone().sub(this.prevCenter) : new THREE.Vector3(); this.prevCenter = box.clone(); this.center.copy(box);
    const r = this.renderer, prev = r.getRenderTarget();
    const run = (q, out, set) => { const u = q.material.uniforms; u.uDt.value = dt; u.uShift.value.copy(shift); u.uBox.value.copy(this.box); set(u); r.setRenderTarget(out); q.render(r); };
    let vi = 0, si = 0, pi = 0;
    run(this.qAdvV, this.vel[1], (u) => { u.tVel.value = this.vel[0].texture; }); vi = 1;
    run(this.qCurl, this.curl, (u) => { u.tVel.value = this.vel[vi].texture; });
    run(this.qForce, this.vel[1 - vi], (u) => { u.tVel.value = this.vel[vi].texture; u.tScal.value = this.scal[si].texture; u.tCurl.value = this.curl.texture; u.uNE.value = this.ne; u.uTime.value = this.time; u.uShift.value.set(0, 0, 0); }); vi = 1 - vi;
    run(this.qDiv, this.div, (u) => { u.tVel.value = this.vel[vi].texture; });
    for (let i = 0; i < 16; i++) { run(this.qJac, this.prs[1 - pi], (u) => { u.tP.value = this.prs[pi].texture; u.tDiv.value = this.div.texture; }); pi = 1 - pi; }
    run(this.qProj, this.vel[1 - vi], (u) => { u.tP.value = this.prs[pi].texture; u.tVel.value = this.vel[vi].texture; u.uShift.value.set(0, 0, 0); }); vi = 1 - vi;
    run(this.qAdvS, this.scal[1 - si], (u) => { u.tVel.value = this.vel[vi].texture; u.tScal.value = this.scal[si].texture; u.uNE.value = this.ne; u.uFuel.value = k; u.uCool.value = this.cool; }); si = 1 - si;
    // keep canonical buffers at index 0
    if (vi === 1) this.vel.reverse(); if (si === 1) this.scal.reverse(); if (pi === 1) this.prs.reverse();
    r.setRenderTarget(prev); this.ne = 0;
  }
}

// ray-march composite pass (after GTAO so we can use its scene depth; before motion blur / bloom)
export class VolumePass extends Pass {
  constructor(fire, camera, depthTexture) {
    super(); this.fire = fire; this.camera = camera; this.needsSwap = true;
    this.vRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.q = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: QUAD_VS,
      uniforms: { tColor: { value: null }, tDepth: { value: depthTexture }, tScal: { value: null }, uInvPV: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() },
        uMin: { value: new THREE.Vector3() }, uBox: { value: BOX.clone() }, uRes: { value: new THREE.Vector2() }, uTime: { value: 0 }, uK: { value: 0 }, uShockC: { value: new THREE.Vector2() }, uShock: { value: 0 }, uShockTint: { value: new THREE.Vector3(3.0, 1.6, 1.2) }, uSteps: { value: 72 }, uMode: { value: 0 }, tVol: { value: null }, uHalf: { value: new THREE.Vector2(4, 4) }, uNF: { value: new THREE.Vector2(0.05, 600) } },
      fragmentShader: COMMON.replace('uniform float uDt; uniform vec3 uShift; uniform vec3 uBox;', 'uniform vec3 uBox;') + `
        uniform sampler2D tColor, tDepth, tScal; uniform mat4 uInvPV; uniform vec3 uCam, uMin; uniform vec2 uRes, uShockC; uniform float uTime, uK, uShock; uniform vec3 uShockTint; uniform int uSteps; varying vec2 vUv;
        float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
        float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float vn(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float detail(vec3 p){ vec3 q = p * 5.0 + vec3(0.0, -uTime * 2.2, 0.0); return vn(q) * 0.55 + vn(q * 2.3 + 7.0) * 0.3 + vn(q * 5.1 + 3.0) * 0.15; }
        // (perf) the ray-march runs at HALF resolution into an (emission, transmittance) buffer (the march was ~2.7 ms at
        // 1440p in Berserk); the full-res composite upsamples it joint-bilaterally against the full-res depth, so the fire
        // stays crisp against the body / ground silhouettes. uMode 1 = march (half res), 0 = composite (full res).
        uniform int uMode; uniform sampler2D tVol; uniform vec2 uHalf, uNF;
        float lz(vec2 uv){ float z = texture2D(tDepth, uv).r * 2.0 - 1.0; return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - z * (uNF.y - uNF.x)); }
        vec4 march(vec2 uv){
          vec4 wp = uInvPV * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).r * 2.0 - 1.0, 1.0); wp /= wp.w;
          vec3 ro = uCam, rd = normalize(wp.xyz - uCam); float sceneT = length(wp.xyz - uCam);
          vec3 inv = 1.0 / rd; vec3 t0 = (uMin - ro) * inv, t1 = (uMin + uBox - ro) * inv;
          vec3 tmin = min(t0, t1), tmax = max(t0, t1);
          float tn = max(max(tmin.x, tmin.y), max(tmin.z, 0.0)), tf = min(min(tmax.x, tmax.y), tmax.z);
          tf = min(tf, sceneT);
          if (tf <= tn || uK <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
          int STEPS = uSteps; float dtS = (tf - tn) / float(STEPS);
          float t = tn + dtS * ign(gl_FragCoord.xy);
          vec3 emit = vec3(0.0); float trans = 1.0;
          for (int i = 0; i < STEPS; i++) {
            vec3 p = ro + rd * t; vec3 g = (p - uMin) / uBox * NN;
            vec4 s = sampleV(tScal, g);
            vec3 q = (p - uMin) / uBox; float bf = smoothstep(0.0, 0.12, min(min(q.x, 1.0 - q.x), min(q.z, 1.0 - q.z))) * smoothstep(0.0, 0.25, 1.0 - q.y);
            float T = s.g * bf, D = s.r * bf;
            // sub-voxel turbulence: breaks the sim into licking wisps and ragged edges (EmberGen-style detail)
            float dn = detail(p);
            T *= smoothstep(0.25, 0.75, dn * 0.8 + min(T, 1.5) * 0.25);
            float sigma = T * 1.1;
            // corruption fire palette: deep blood red embers, crimson body, a hot core that never goes white or pink
            vec3 fire = mix(vec3(0.22, 0.0, 0.004), vec3(0.85, 0.012, 0.008), smoothstep(0.05, 0.6, T));
            fire = mix(fire, vec3(1.3, 0.1, 0.025), smoothstep(0.8, 2.0, T));
            emit += trans * fire * min(T, 1.6) * 0.55 * dtS * uK;
            trans *= exp(-sigma * dtS * 3.0);
            if (trans < 0.02) break;
            t += dtS; if (t > tf) break;
          }
          return vec4(emit, trans);
        }
        void main(){
          if (uMode == 1) { gl_FragColor = march(vUv); return; }
          // heat / shockwave distortion: an expanding refraction ring plus shimmer around the blast
          vec2 suv = vUv; vec4 base;
          if (uShock > 0.0) {
            vec2 d = (vUv - uShockC) * vec2(uRes.x / uRes.y, 1.0); float r = length(d);
            // force: an expanding refraction shock ring tears outward from the impact (no implosion, no dark disc)
            vec2 dir = r > 1e-4 ? d / r : vec2(0.0);
            float R = (1.0 - uShock) * 0.32; float ring = exp(-pow((r - R) / (0.01 + 0.025 * (1.0 - uShock)), 2.0)) * uShock * uShock;
            suv += dir * ring * 0.035 * vec2(uRes.y / uRes.x, 1.0);   // invisible except as a heat-haze bend in the world
            vec4 bc = texture2D(tColor, suv);
            float core = exp(-r * r / 0.0025) * smoothstep(0.8, 1.0, uShock);       // blinding flash at the instant of impact
            bc.rgb += uShockTint * core;
            base = bc;
          } else base = texture2D(tColor, suv);
          if (uK <= 0.0) { gl_FragColor = base; return; }
          // joint-bilateral upsample of the half-res volume
          vec2 hp = vUv * uHalf - 0.5, b = floor(hp), f = hp - b; float dc = lz(vUv);
          vec4 acc = vec4(0.0); float ws = 0.0;
          for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i - (i / 2) * 2), float(i / 2)); vec2 uv = (b + o + 0.5) / uHalf;
            float bw = (o.x > 0.5 ? f.x : 1.0 - f.x) * (o.y > 0.5 ? f.y : 1.0 - f.y);
            float w = bw / (1e-3 + abs(lz(uv) - dc) / dc * 40.0) + 1e-5 * bw;
            acc += texture2D(tVol, uv) * w; ws += w; }
          vec4 v = acc / ws;
          gl_FragColor = vec4(base.rgb * v.a + v.rgb, base.a);
        }` }));
  }
  render(renderer, writeBuffer, readBuffer) {
    const u = this.q.material.uniforms, cam = this.camera;
    u.tColor.value = readBuffer.texture; u.tScal.value = this.fire.scal[0].texture;
    u.uInvPV.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); u.uCam.value.setFromMatrixPosition(cam.matrixWorld);
    u.uBox.value.copy(this.fire.box); u.uMin.value.copy(this.fire.center).sub(this.fire.box.clone().multiplyScalar(0.5));
    u.uK.value = this.fire.noFire ? 0 : (this.fire.alive ? Math.max(Math.min(this.fire.k, 1), this.fire.burstPos ? 1 : 0.001) : 0);
    u.uShock.value = this.fire.shock; u.uTime.value = this.fire.time; if (this.fire.shockTint) u.uShockTint.value.copy(this.fire.shockTint); else u.uShockTint.value.set(3.0, 1.6, 1.2);
    if (this.fire.shock > 0 && this.fire.burstPos) { const sp = this.fire.burstPos.clone().project(cam); u.uShockC.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5); }
    u.uRes.value.set(readBuffer.width, readBuffer.height); u.uNF.value.set(cam.near, cam.far);
    if (u.uK.value > 0) {   // half-res march (skipped entirely while only the shock ring plays)
      const hw = Math.max(4, Math.ceil(readBuffer.width / 2)), hh = Math.max(4, Math.ceil(readBuffer.height / 2));
      if (this.vRT.width !== hw || this.vRT.height !== hh) this.vRT.setSize(hw, hh);
      u.uHalf.value.set(hw, hh); u.uMode.value = 1; u.tVol.value = null; renderer.setRenderTarget(this.vRT);   /* (tVol unbound while vRT is the target: no feedback loop) */ this.q.render(renderer); u.uMode.value = 0; u.tVol.value = this.vRT.texture;
    }
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.q.render(renderer);
  }
}
