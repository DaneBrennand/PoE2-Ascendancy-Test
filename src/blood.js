// GPU blood on the ground: a simulated thickness field (ping-pong half-float targets) covering the arena, fed by
// drips / footsteps / smears, that spreads like a viscous fluid (only where thick enough to flow), creeps with
// organic noise, and slowly dries. Ground materials sample it: wet blood darkens and saturates the albedo,
// drops roughness to a glossy film, gets its own normal from the thickness gradient (meniscus edges), and shows
// a planar reflection of the scene (rendered at half resolution each frame while blood exists).
import * as THREE from 'three';
// (A/B: the whole mirror every frame)
const REFL_FULL = typeof location !== 'undefined' && /[?&]reflfull\b/.test(location.search);
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const SIZE = 2048, EXTENT = 64;   // 64 m square that travels with the player (re-centred in whole texels) -> ~3 cm per texel
const MAXSPLAT = 48;
const QUAD_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export const BLOOD = {
  tBlood: { value: null }, uExtent: { value: EXTENT }, uBOrigin: { value: new THREE.Vector2() }, uTexel: { value: 1 / SIZE },
  tReflect: { value: null }, uReflMat: { value: new THREE.Matrix4() }, uReflOn: { value: 0 }, uBTime2: { value: 0 },
};

// injected into ground/world materials
// gate 0: the material shares the blood-floor PROGRAM but never shows blood (perf3: the sanctum's stone then compiles
// as the same program as the temple's, one big D3D compile fewer on a first launch - its look is unchanged)
export function applyBloodToMaterial(mat, gate = 1) {
  const prev = mat.onBeforeCompile; const G = { value: gate };
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, BLOOD); sh.uniforms.uBloodGate = G;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBloodW;')
      .replace('#include <project_vertex>', 'vBloodW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#include <project_vertex>');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tBlood; uniform float uExtent; uniform vec2 uBOrigin; uniform float uTexel; uniform sampler2D tReflect; uniform mat4 uReflMat; uniform float uReflOn; uniform float uBTime2; uniform float uBloodGate;
      varying vec3 vBloodW;
      vec2 bloodUv(vec3 w){ return (w.xz - uBOrigin) / uExtent + 0.5; }
      float bloodIn(vec2 uv){ vec2 e = min(uv, 1.0 - uv); return smoothstep(0.0, 0.01, min(e.x, e.y)); }   // outside the field: no blood (never the clamped edge texels stretched into lines)
      float bloodH(vec2 uv){ return texture2D(tBlood, uv).r * bloodIn(uv); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      vec2 buv = bloodUv(vBloodW);
      float bH = bloodH(buv);
      float upFacing = smoothstep(0.6, 0.9, normalize(cross(dFdx(vBloodW), dFdy(vBloodW))).y);
      // thin film: translucent stain at the feathered edges (the floor shows through, tinted), opaque deep red
      // only where it actually pools
      float bWet = smoothstep(0.0015, 0.05, bH) * upFacing * uBloodGate;
      float bThick = smoothstep(0.03, 0.16, bH);
      float bDry = texture2D(tBlood, buv).g;   // 0 fresh -> 1 dried
      vec3 tinted = diffuseColor.rgb * vec3(0.42, 0.03, 0.03);
      vec3 pooled = mix(vec3(0.06, 0.0, 0.002), vec3(0.03, 0.002, 0.002), bDry);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(tinted, pooled, bThick), bWet);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, mix(mix(0.5, 0.08, bThick), 0.65, bDry), bWet);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (bWet > 0.001) {
        float hx = bloodH(buv + vec2(uTexel * 2.5, 0.0)) - bloodH(buv - vec2(uTexel * 2.5, 0.0));
        float hz = bloodH(buv + vec2(0.0, uTexel * 2.5)) - bloodH(buv - vec2(0.0, uTexel * 2.5));
        vec3 bn = normalize(vec3(-hx * 1.6, 1.0, -hz * 1.6));            // very shallow film normal: soft meniscus, no bevel
        vec3 bnv = normalize((viewMatrix * vec4(bn, 0.0)).xyz);
        normal = normalize(mix(normal, bnv, bWet));
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (uReflOn > 0.5 && bWet > 0.01) {      // planar reflection in the wet film, distorted by the film normal
        vec4 rc = uReflMat * vec4(vBloodW, 1.0);
        vec2 ruv = rc.xy / rc.w + normal.xz * 0.02;
        vec3 refl = texture2D(tReflect, ruv).rgb;
        float NoV = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
        float fr = 0.04 + 0.96 * pow(1.0 - NoV, 5.0);
        totalEmissiveRadiance += refl * mix(0.12, 0.9, fr) * bWet * (0.35 + 0.65 * bThick) * (1.0 - bDry * 0.8) * vec3(1.0, 0.4, 0.4);
      }`);
  };
  mat.customProgramCacheKey = () => 'blood_' + (mat.map ? 'm' : '');
  mat.needsUpdate = true;
}

export class BloodField {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    const opt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping };
    this.rt = [new THREE.WebGLRenderTarget(SIZE, SIZE, opt), new THREE.WebGLRenderTarget(SIZE, SIZE, opt)]; this.cur = 0;
    const prev = renderer.getRenderTarget();
    for (const t of this.rt) { renderer.setRenderTarget(t); renderer.setClearColor(0x000000, 0); renderer.clear(); }
    renderer.setRenderTarget(prev);
    this.splats = []; this.any = false; this.time = 0; this.cells = new Map(); this._fr = new THREE.Frustum(); this._fm = new THREE.Matrix4(); this._fb = new THREE.Box3();
    this.sim = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: QUAD_VS,
      uniforms: { tPrev: { value: null }, uDt: { value: 0 }, uTime: { value: 0 }, uTexel: { value: 1 / SIZE }, uExtent: { value: EXTENT }, uOrigin: { value: new THREE.Vector2() }, uShift: { value: new THREE.Vector2() },
        uSplat: { value: Array.from({ length: MAXSPLAT }, () => new THREE.Vector4()) }, uSplatDir: { value: Array.from({ length: MAXSPLAT }, () => new THREE.Vector4()) }, uN: { value: 0 } },
      fragmentShader: `uniform sampler2D tPrev; uniform float uDt, uTime, uTexel, uExtent; uniform vec2 uOrigin, uShift; uniform vec4 uSplat[${MAXSPLAT}]; uniform vec4 uSplatDir[${MAXSPLAT}]; uniform int uN; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){
          // the field scrolls with the player: uShift (uv) = how far the origin moved this frame; texels that come in
          // from outside the old field start empty
          vec2 pv = vUv + uShift; vec2 e = min(pv, 1.0 - pv); float inside = step(0.0, min(e.x, e.y));
          vec4 c = texture2D(tPrev, pv) * inside;
          float H = c.r;
          // viscous spreading: a film only flows where it is thick enough; flow follows a slowly-varying noise
          // "terrain" so pools creep out in organic fingers instead of perfect circles
          vec2 o = vec2(uTexel);
          float acc = 0.0, wsum = 0.0;
          // mass-conserving flux between neighbours; only liquid above a film threshold moves, and only while fresh
          // (blood flows for a few seconds, then sticks and stains)
          float th = 0.022;
          float mobile = 1.0 - smoothstep(0.02, 0.09, c.g);
          for (int k = 0; k < 4; k++) {
            vec2 d = k == 0 ? vec2(o.x, 0.0) : k == 1 ? vec2(-o.x, 0.0) : k == 2 ? vec2(0.0, o.y) : vec2(0.0, -o.y);
            vec2 nuv = pv + d; vec2 ne = min(nuv, 1.0 - nuv); vec4 nb = texture2D(tPrev, nuv) * step(0.0, min(ne.x, ne.y));
            float mob = min(mobile, 1.0 - smoothstep(0.02, 0.09, nb.g));
            float rough = 0.55 + 0.9 * n2((vUv + d * 0.5) * 260.0);          // floor micro-roughness: uneven, fingered spread
            acc += (max(0.0, nb.r - th) - max(0.0, H - th)) * rough * mob; wsum += 1.0;
          }
          H += acc / wsum * min(1.0, uDt * 6.0);
          // new blood
          vec2 w = (vUv - 0.5) * uExtent + uOrigin;
          for (int i = 0; i < uN; i++) {   // uniform bound: compiled as a real loop, not unrolled
            vec4 s = uSplat[i]; vec4 sd = uSplatDir[i];
            vec2 d = w - s.xy;
            vec2 dir = length(sd.xy) > 0.5 ? normalize(sd.xy) : vec2(1.0, 0.0); float str = sd.z;                  // smear: stretch along movement
            float along = dot(d, dir), across = dot(d, vec2(-dir.y, dir.x));
            float r2 = (along * along) / (1.0 + str * 3.0) + across * across;
            float edge = s.z * (0.8 + 0.4 * n2(d * 18.0 / max(s.z, 0.01) + s.xy));
            H += s.w * exp(-r2 / (edge * edge));
            c.g = mix(c.g, 0.0, exp(-r2 / (edge * edge)));   // fresh blood re-wets dried patches
          }
          H = min(H, 0.35);
          H *= exp(-uDt * 0.004);                                // very slow loss
          float dry = clamp(c.g + uDt * 0.012, 0.0, 1.0);          // c.g = age: stops flowing ~5 s, dried in ~80 s
          if (H < 0.0008) { H = 0.0; dry = 0.0; }
          gl_FragColor = vec4(H, dry, 0.0, 1.0);
        }` }));
    // planar reflection (half res)
    this.reflRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2 });
    this.reflCam = new THREE.PerspectiveCamera();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.002);
    this.bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    BLOOD.tReflect.value = this.reflRT.texture;
    BLOOD.tBlood.value = this.rt[0].texture;
  }
  setSize(w, h) { this.reflRT.setSize(Math.max(4, Math.floor(w / 2)), Math.max(4, Math.floor(h / 2))); }
  // x,z world position, radius (m), amount (thickness), optional movement dir for smears
  splat(x, z, r, amount, dx = 0, dz = 0, stretch = 0) {
    if (this.splats.length >= MAXSPLAT) this.splats.shift();
    const l = Math.hypot(dx, dz);
    if (l < 1e-4) { dx = 1; dz = 0; stretch = 0; } else { dx /= l; dz /= l; }
    this.splats.push([x, z, r, amount, dx, dz, stretch]); this.any = true;
    // (perf3) where blood has ever been laid, in 2 m cells (with its splat radius): the mirror is only rendered while one is
    // inside the view (it is only ever seen IN the blood film)
    const cs = 2, k = Math.floor(x / cs) + ',' + Math.floor(z / cs), c = this.cells.get(k), rr = r + Math.hypot(dx, dz) * stretch;
    if (!c) this.cells.set(k, [Math.floor(x / cs) * cs, Math.floor(z / cs) * cs, rr]); else if (rr > c[2]) c[2] = rr;
  }
  // keep the field centred on the player: re-centre in whole texels once they are 12 m off-centre
  follow(x, z) {
    const o = BLOOD.uBOrigin.value, tx = EXTENT / SIZE;
    if (Math.abs(x - o.x) < 12 && Math.abs(z - o.y) < 12 && this._placed) return;
    const nx = Math.round(x / tx) * tx, nz = Math.round(z / tx) * tx;
    if (this.any && this._placed) this._shift = [(nx - o.x) / EXTENT, (nz - o.y) / EXTENT];
    o.set(nx, nz); this._placed = true;
    for (const [k, c] of this.cells) if (Math.abs(c[0] + 1 - nx) > EXTENT / 2 + c[2] + 2 || Math.abs(c[1] + 1 - nz) > EXTENT / 2 + c[2] + 2) this.cells.delete(k);   // (perf3) scrolled out of the field
    if (this.any && this._shift) this.update(0);   // apply the scroll right away (same frame as the new origin)
  }
  // load warm-up: run the simulation pass once (into the idle buffer, no splats, nothing swapped) so its program is
  // compiled behind the loading screen - otherwise it compiled at the first blood of the session (a hitch on the first hit)
  warm() {
    const r = this.renderer, prev = r.getRenderTarget(), u = this.sim.material.uniforms;
    u.tPrev.value = this.rt[this.cur].texture; u.uN.value = 0; u.uDt.value = 0;
    r.setRenderTarget(this.rt[1 - this.cur]); this.sim.render(r); r.setRenderTarget(prev);
  }
  update(dt) {
    if (!this.any) return;
    this.time += dt;
    const r = this.renderer; const prev = r.getRenderTarget();
    const u = this.sim.material.uniforms;
    u.tPrev.value = this.rt[this.cur].texture; u.uDt.value = Math.min(dt, 1 / 30); u.uTime.value = this.time; u.uN.value = this.splats.length;
    u.uOrigin.value.copy(BLOOD.uBOrigin.value); if (this._shift) { u.uShift.value.set(this._shift[0], this._shift[1]); this._shift = null; } else u.uShift.value.set(0, 0);
    this.splats.forEach((s, i) => { u.uSplat.value[i].set(s[0], s[1], s[2], s[3]); u.uSplatDir.value[i].set(s[4], s[5], s[6], 0); });
    this.splats.length = 0;
    this.cur = 1 - this.cur; r.setRenderTarget(this.rt[this.cur]); this.sim.render(r);
    r.setRenderTarget(prev);
    BLOOD.tBlood.value = this.rt[this.cur].texture; BLOOD.uBTime2.value = this.time;
  }
  // (perf3) any blood cell inside the camera frustum? Cells are padded by the splat radius + 2 m of spreading (the field flows
  // ~5 s, a few cm a second) and 0.6 m of height - conservative: a false 'visible' only costs the render it always did
  bloodInView() {
    if (!this.cells.size) return true;   // no record (load warm-up forces .any): behave as before
    const cam = this.camera, py = this.planeY || 0, F = this._fr, B = this._fb;
    cam.updateMatrixWorld(); F.setFromProjectionMatrix(this._fm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const c of this.cells.values()) { const pad = c[2] + 2;
      B.min.set(c[0] - pad, py - 0.3, c[1] - pad); B.max.set(c[0] + 2 + pad, py + 0.6, c[1] + 2 + pad);
      if (F.intersectsBox(B)) return true; }
    return false;
  }
  // (perf) the screen rectangle (mirror camera NDC, [x0, y0, x1, y1]) covered by the blood cells in view, with a margin;
  // null when it would be (nearly) the whole screen anyway
  _reflRect(rc, py) {
    const V = this._rv || (this._rv = new THREE.Vector3()), F = this._fr, B = this._fb, cam = this.camera;
    F.setFromProjectionMatrix(this._fm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, any = false;
    for (const c of this.cells.values()) { const pad = c[2] + 2;
      B.min.set(c[0] - pad, py - 0.3, c[1] - pad); B.max.set(c[0] + 2 + pad, py + 0.6, c[1] + 2 + pad);
      if (!F.intersectsBox(B)) continue;
      for (let k = 0; k < 8; k++) {
        V.set(k & 1 ? B.max.x : B.min.x, py, k & 2 ? B.max.z : B.min.z).applyMatrix4(rc.matrixWorldInverse);
        // a cell reaches behind the mirror camera: render it all
        if (V.z > -0.05) return null;
        V.applyMatrix4(rc.projectionMatrix); any = true;
        x0 = Math.min(x0, V.x); x1 = Math.max(x1, V.x); y0 = Math.min(y0, V.y); y1 = Math.max(y1, V.y); }
    }
    if (!any) return null;
    const m = 0.12; x0 = Math.max(-1, x0 - m); y0 = Math.max(-1, y0 - m); x1 = Math.min(1, x1 + m); y1 = Math.min(1, y1 + m);
    if (x1 <= x0 || y1 <= y0 || (x1 - x0) * (y1 - y0) > 3.4) return null;
    return [x0, y0, x1, y1];
  }
  // render the mirrored scene for reflections in the blood (call before the main render)
  renderReflection(hide = []) {
    if (!this.any) { BLOOD.uReflOn.value = 0; this._reflAge = 0; return; }
    if (!this.reflAlways && !this.bloodInView()) { BLOOD.uReflOn.value = 0; this._reflAge = 0; return; }   // (perf3) nothing of the film on screen
    // (dev A/B only, main.js ?refl2) refresh the mirror every other frame. Off by default: measured gain within run-to-run noise
    // on the user's PC, and it halves the reflection rate at 60 Hz.
    if (this._reflAge === 1 && !this.reflEveryFrame) { this._reflAge = 2; BLOOD.uReflOn.value = 1; return; }
    this._reflAge = 1;
    const r = this.renderer, cam = this.camera, rc = this.reflCam;
    cam.updateMatrixWorld();
    // mirrored virtual camera (same approach as three's Reflector), with an oblique near plane = the ground plane
    const T = this._rt || (this._rt = { v: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], q: new THREE.Quaternion(), pl: new THREE.Plane(), c: new THREE.Vector4(), k: new THREE.Vector4(), vis: [] });   // (perf2: no per-frame allocations)
    const camPos = T.v[0].setFromMatrixPosition(cam.matrixWorld);
    const look = T.v[1].set(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(T.q)).add(camPos);
    const up = T.v[2].set(0, 1, 0).applyQuaternion(T.q);
    const py = this.planeY || 0;   // the floor the blood lies on (temple level / sanctum level)
    rc.position.set(camPos.x, 2 * py - camPos.y, camPos.z);
    rc.up.set(up.x, -up.y, up.z);
    rc.lookAt(look.x, 2 * py - look.y, look.z);
    rc.near = cam.near; rc.far = cam.far; rc.fov = cam.fov; rc.aspect = cam.aspect; rc.updateProjectionMatrix();
    rc.updateMatrixWorld(); rc.matrixWorldInverse.copy(rc.matrixWorld).invert();
    BLOOD.uReflMat.value.copy(this.bias).multiply(rc.projectionMatrix).multiply(rc.matrixWorldInverse);
    const cp = T.pl.set(T.v[3].set(0, 1, 0), -py - 0.002).applyMatrix4(rc.matrixWorldInverse);
    const clip = T.c.set(cp.normal.x, cp.normal.y, cp.normal.z, cp.constant);
    const P = rc.projectionMatrix.elements; const q = T.k.set(
      (Math.sign(clip.x) + P[8]) / P[0], (Math.sign(clip.y) + P[9]) / P[5], -1.0, (1.0 + P[10]) / P[14]);
    clip.multiplyScalar(2.0 / clip.dot(q));
    P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1.0; P[14] = clip.w;
    const vis = T.vis; vis.length = 0; for (const o of hide) { vis.push(o.visible); o.visible = false; }
    const prevRT = r.getRenderTarget(), prevAuto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    BLOOD.uReflOn.value = 0;                     // no recursive reflections
    // (perf 18:24) the mirror is only ever read where blood lies: project the visible blood cells through the mirror
    // camera, keep that screen rectangle (+ a margin for the ripple offset), leave out every object whose bounds are
    // outside its sub-frustum and scissor the render to it. Pixels outside are never sampled: identical result.
    const cut = !REFL_FULL && this.cells.size ? this._reflRect(rc, py) : null;
    const hid = T.hid || (T.hid = []); hid.length = 0;
    if (cut) {
      const F = T.sf || (T.sf = new THREE.Frustum()), M = T.sm || (T.sm = new THREE.Matrix4()), S = T.ss || (T.ss = new THREE.Sphere());
      const hx = (cut[2] - cut[0]) / 2, hy = (cut[3] - cut[1]) / 2, cx = (cut[0] + cut[2]) / 2, cy = (cut[1] + cut[3]) / 2;
      // sub-rectangle of clip space: x' = (x - cx w) / hx, y' = (y - cy w) / hy
      M.set(1 / hx, 0, 0, 0, 0, 1 / hy, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1); const O = T.so || (T.so = new THREE.Matrix4());
      O.set(1, 0, 0, -cx, 0, 1, 0, -cy, 0, 0, 1, 0, 0, 0, 0, 1); M.multiply(O).multiply(rc.projectionMatrix).multiply(rc.matrixWorldInverse);
      F.setFromProjectionMatrix(M);
      this.scene.traverseVisible((o) => {
        if (!(o.isMesh || o.isPoints) || o.frustumCulled === false || !o.geometry) return;
        const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); if (!g.boundingSphere) return;
        S.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
        if (!F.intersectsSphere(S)) hid.push(o);
      });
      for (const o of hid) o.visible = false;
      const W = this.reflRT.width, H = this.reflRT.height;
      const x0 = Math.floor((cut[0] * 0.5 + 0.5) * W), y0 = Math.floor((cut[1] * 0.5 + 0.5) * H), x1 = Math.ceil((cut[2] * 0.5 + 0.5) * W), y1 = Math.ceil((cut[3] * 0.5 + 0.5) * H);
      this.reflRT.scissor.set(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)); this.reflRT.scissorTest = true;
    }
    r.setRenderTarget(this.reflRT); r.clear(); r.render(this.scene, rc);
    this.reflRT.scissorTest = false; for (const o of hid) o.visible = true;
    r.setRenderTarget(prevRT); r.shadowMap.autoUpdate = prevAuto;
    for (let i = 0; i < hide.length; i++) hide[i].visible = vis[i];
    BLOOD.uReflOn.value = 1;
  }
}
