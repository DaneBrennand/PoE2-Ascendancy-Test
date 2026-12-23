// Screen-space subsurface scattering (separable, Jimenez / Unreal "Subsurface Profile" style).
//
// Real subsurface light transport blurs ONLY the diffuse lighting that entered the material, over a physical
// distance, with each wavelength travelling a different distance (red furthest). Specular stays sharp. So:
//   1. Diffuse pass: the scene is re-rendered with the SSS materials outputting ALL their diffuse lighting (incl. the
//      backlit transmission term), alpha = how strongly the texel scatters (authored SSS map); everything
//      else renders as a black occluder, translucent effects are skipped. Shadow maps are reused, not re-rendered,
//      so this lighting matches the main frame exactly.
//   2. Two separable blur passes (H, V). The kernel is defined in WORLD units (metres), converted to pixels per
//      pixel by depth, so the scattering distance is the same close up and far away. Per channel it is a sum of
//      two Gaussians (a near peak and a long tail, which approximates the Burley diffusion profile). Samples follow
//      the surface: they are rejected across depth discontinuities and off the SSS mask, so light never leaks between
//      separate surfaces or onto the background.
//   3. Composite: scene += blurred - unblurred. That redistributes the subsurface light (energy conserving): lit
//      areas give some light to their shadowed neighbours, red reaches furthest, and the terminator softens and warms.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SSS_DIFFUSE, cutoutFor } from './character.js';

const QUAD_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const BLUR_FS = /* glsl */`
  #include <packing>
  uniform sampler2D tD, tDepth; uniform vec2 uDir, uRes; uniform float uNear, uFar, uProjY; uniform vec3 uDist; uniform float uTail;
  varying vec2 vUv;
  float vz(vec2 uv){ return -perspectiveDepthToViewZ(texture2D(tDepth, uv).r, uNear, uFar); }
  vec3 profile(float r){   // r in metres; per channel: near Gaussian + wide tail (Burley-like), unnormalised (weights are normalised)
    vec3 s = uDist; vec3 s2 = s * 3.0;
    return (1.0 - uTail) * exp(-r * r / (2.0 * s * s)) + uTail * exp(-r * r / (2.0 * s2 * s2)) * 0.33;
  }
  bool fin4(vec4 v){ return !any(bvec4(v.x != v.x, v.y != v.y, v.z != v.z, v.w != v.w)) && all(lessThan(abs(v), vec4(6e4))); }
  void main(){
    vec4 c = texture2D(tD, vUv);
    // a non-finite capture texel (degenerate skinned normal on a stretched triangle) must never enter the blur: one bad
    // tap spreads along the 25-tap H then V kernel into a black RECTANGLE on the composite
    if (!fin4(c)) { gl_FragColor = vec4(0.0); return; }
    if (abs(c.a) < 0.01) { gl_FragColor = c; return; }
    float z = vz(vUv);
    float pxPerM = uProjY * 0.5 * uRes.y / z;
    float rMax = uDist.r * 3.0 * 3.0;                         // reach of the red tail (m)
    float stepPx = min(rMax * pxPerM, 90.0) / 12.0;            // 25 taps across the profile, capped on screen
    vec3 acc = c.rgb, wsum = vec3(1.0);
    float zTol = max(uDist.r * 4.0, 0.004 * z);                // follow the surface: reject across depth steps
    for (int i = -12; i <= 12; i++) {
      if (i == 0) continue;
      float o = float(i) * stepPx;
      vec2 uv = vUv + uDir * o / uRes;
      vec4 s = texture2D(tD, uv);
      float dz = vz(uv) - z;
      float r = abs(o) / pxPerM;
      float r3 = sqrt(r * r + dz * dz);                         // true 3D distance along the surface
      vec3 w = profile(r3) * step(0.01, abs(s.a)) * exp(-dz * dz / (2.0 * zTol * zTol));
      if (!fin4(s) || dz != dz) continue;
      acc += s.rgb * w; wsum += w;
    }
    vec3 o = acc / wsum; gl_FragColor = fin4(vec4(o, c.a)) ? vec4(o, c.a) : vec4(c.rgb, c.a);
  }`;
const COMP_FS = /* glsl */`
  uniform sampler2D tScene, tD, tB; uniform float uStrength; uniform vec2 uTexel; varying vec2 vUv;
  bool fin4(vec4 v){ return !any(bvec4(v.x != v.x, v.y != v.y, v.z != v.z, v.w != v.w)) && all(lessThan(abs(v), vec4(6e4))); }
  #ifdef NANFIX
  // (perf) main.js's early NaN-kill pass folded in here (this composite is the first reader of the scene colour): the
  // exact same repair - finite pixels clamped >= 0, overflow kept bright, NaN rebuilt from finite neighbours
  bool isnan4(vec4 c){ return any(bvec4(c.r != c.r, c.g != c.g, c.b != c.b, c.a != c.a)); }
  vec4 sceneAt(vec2 uv){ vec4 c = texture2D(tScene, uv);
    if (!(isnan4(c) || any(greaterThan(abs(c.rgb), vec3(6e4))))) return max(c, vec4(0.0));
    if (!isnan4(c)) return vec4(clamp(c.rgb, vec3(0.0), vec3(3e4)), 1.0);
    vec4 acc = vec4(0.0); float n = 0.0;
    for (int r = 0; r < 4; r++) { float rad = r == 0 ? 1.5 : r == 1 ? 4.0 : r == 2 ? 10.0 : 24.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { if (x == 0 && y == 0) continue;
        vec4 q = textureLod(tScene, uv + vec2(float(x), float(y)) * uTexel * rad, 0.0); if (!isnan4(q)) { acc += clamp(q, vec4(0.0), vec4(3e4)); n += 1.0; } }
      if (n > 0.0) break; }
    return n > 0.0 ? acc / n : vec4(0.0, 0.0, 0.0, 1.0); }
  #else
  vec4 sceneAt(vec2 uv){ return texture2D(tScene, uv); }
  #endif
  void main(){
    vec4 s = sceneAt(vUv); vec4 d = texture2D(tD, vUv); vec3 b = texture2D(tB, vUv).rgb;
    if (!fin4(d) || !fin4(vec4(b, 1.0))) { gl_FragColor = s; return; }   // never composite an invalid scatter sample
    float amt = clamp((abs(d.a) - 0.02) / 0.98, 0.0, 1.0) * step(0.01, abs(d.a));
    vec3 add = b - d.rgb;
    // human skin (negative alpha): scatter may redistribute light but never paint a crevice brighter than ~2x its
    // own lit diffuse - nostril rims / eyelid creases / mouth corners otherwise glow as thin red lines, because the
    // half-res blur pulls bright neighbours into sub-pixel-thin dark geometry
    if (d.a < 0.0) add = min(add, vec3(dot(d.rgb, vec3(0.2126, 0.7152, 0.0722))) * 2.0 + 1e-5);
    s.rgb = max(s.rgb + add * amt * uStrength, 0.0);
    gl_FragColor = s;
  }`;

export class SSSPass extends Pass {
  constructor(scene, camera, { distance = new THREE.Vector3(0.018, 0.015, 0.012), tail = 0.45, strength = 1.0 } = {}) {
    super();
    this.scene = scene; this.camera = camera; this.needsSwap = true;
    const opt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat };
    this.dRT = new THREE.WebGLRenderTarget(4, 4, { ...opt });   // full resolution: the sharp diffuse it replaces must match the frame pixel for pixel
    this.dRT.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.hRT = new THREE.WebGLRenderTarget(4, 4, { ...opt, depthBuffer: false });
    this.vRT = new THREE.WebGLRenderTarget(4, 4, { ...opt, depthBuffer: false });
    // occluders write depth but alpha 0: they are not subsurface surfaces, so the blur never pulls their black into the
    // skin (dark seams around eyes / hair / weapons) and the composite never touches them (no skin light on the world)
    const zeroA = (m) => { m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor = vec4(0.0);'); };
      m.customProgramCacheKey = () => 'sssOccluder'; return m; };
    this.zeroA = zeroA;
    this.blackMat = zeroA(new THREE.MeshBasicMaterial({ color: 0x000000 }));
    this.blackCut = new Map();
    this.distance = distance; this.tail = tail; this.strength = strength;
    const bu = () => ({ tD: { value: null }, tDepth: { value: this.dRT.depthTexture }, uDir: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2() },
      uNear: { value: 0.05 }, uFar: { value: 600 }, uProjY: { value: 1 }, uDist: { value: this.distance }, uTail: { value: tail } });
    this.blur = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: bu(), vertexShader: QUAD_VS, fragmentShader: BLUR_FS }));
    this.comp = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tScene: { value: null }, tD: { value: null }, tB: { value: null }, uStrength: { value: strength }, uTexel: { value: new THREE.Vector2() } }, vertexShader: QUAD_VS, fragmentShader: COMP_FS }));
    this._swap = []; this._cc = new THREE.Color();
  }
  setSize(w, h) { this.dRT.setSize(Math.max(4, w), Math.max(4, h)); for (const rt of [this.hRT, this.vRT]) rt.setSize(Math.max(4, w >> 1), Math.max(4, h >> 1)); }   // blur at half res (it is a wide blur anyway)
  // occluder material that still respects alpha cutouts (so the D-pass silhouette matches the main frame)
  black(m) {
    if (m.userData && (m.userData.trLayer !== undefined || m.userData.rev || m.userData.occ)) return cutoutFor(this.blackMat, m);   // ascension mask (trmask.js) / weapon dissolve + materialise mask
    if (!(m.alphaTest > 0 && m.map)) return this.blackMat;
    let b = this.blackCut.get(m); if (!b) { b = this.zeroA(new THREE.MeshBasicMaterial({ color: 0x000000, map: m.map, alphaTest: m.alphaTest, side: m.side })); this.blackCut.set(m, b); }
    return b;
  }
  render(renderer, writeBuffer, readBuffer) {
    const cam = this.camera;
    // ---- 1. subsurface diffuse pass
    const S = this._swap; S.length = 0;
    this.scene.traverseVisible((o) => {
      const m = o.material; if (!m || Array.isArray(m)) return;
      if (o.isPoints || o.userData.noPrepass || o.isLine || o.isSprite || m.transparent || m.colorWrite === false || m.depthWrite === false) { S.push(o, m, 1); o.visible = false; return; }
      if (!o.isMesh) return;
      S.push(o, m, 0);
      o.material = SSS_DIFFUSE.get(m) || this.black(m);
    });
    const sAuto = renderer.shadowMap.autoUpdate, sNeed = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;   // reuse this frame's shadow maps
    renderer.getClearColor(this._cc); const ca = renderer.getClearAlpha(), ac = renderer.autoClear, bg = this.scene.background;
    this.scene.background = null;
    renderer.setRenderTarget(this.dRT); renderer.setClearColor(0x000000, 0); renderer.autoClear = true; renderer.clear();
    renderer.render(this.scene, cam);
    this.scene.background = bg;
    for (let i = 0; i < S.length; i += 3) { const o = S[i]; if (S[i + 2]) o.visible = true; else o.material = S[i + 1]; }
    renderer.shadowMap.autoUpdate = sAuto; renderer.shadowMap.needsUpdate = sNeed;
    renderer.setClearColor(this._cc, ca); renderer.autoClear = ac;
    // ---- 2. separable world-space blur
    const u = this.blur.material.uniforms;
    u.uRes.value.set(this.hRT.width, this.hRT.height); u.uNear.value = cam.near; u.uFar.value = cam.far; u.uProjY.value = cam.projectionMatrix.elements[5];
    u.uTail.value = this.tail;
    u.tD.value = this.dRT.texture; u.uDir.value.set(1, 0); renderer.setRenderTarget(this.hRT); this.blur.render(renderer);
    u.tD.value = this.hRT.texture; u.uDir.value.set(0, 1); renderer.setRenderTarget(this.vRT); this.blur.render(renderer);
    // ---- 3. composite: replace the sharp subsurface diffuse with the scattered one
    const c = this.comp.material.uniforms;
    c.tScene.value = readBuffer.texture; c.uTexel.value.set(1 / readBuffer.width, 1 / readBuffer.height); c.tD.value = this.dRT.texture; c.tB.value = this.vRT.texture; c.uStrength.value = this.strength;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.comp.render(renderer);
  }
}
