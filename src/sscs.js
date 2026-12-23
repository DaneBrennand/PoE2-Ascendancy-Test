// Screen-space contact ("micro") shadows, after Bend Studio's approach (Days Gone): every pixel marches through the
// depth buffer toward the light and is shadowed if the ray passes behind nearby geometry. It recovers the fine
// shadowing a shadow map can't resolve - armour plates on the body, fingers on the hilt, feet on the floor, every
// crease and overlap - and it is fed into the LIGHT'S shadow term inside the material lighting (sun and the overhead
// key spotlight), so only direct light is occluded, never ambient.
//   1. depth prepass (full res, alpha cutouts respected) before the main render
//   2. trace: view-space march toward each light (sun: direction; key spot: toward its position), 20 steps over a
//      short distance, per-pixel jittered start (interleaved gradient noise), depth-proportional thickness test,
//      fades with march distance and at the screen edge; R = sun, G = key spot
//   3. small edge-aware blur (depth-weighted), then every lit material multiplies its light by the mask
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { cutoutFor } from './character.js';
import { CLOUD_GLSL, CLOUD_U } from './sky.js';

export const SSCS = { tSSCS: { value: null }, uSSCSInv: { value: new THREE.Vector2(1, 1) }, uSSCSOn: { value: 1 } };

const QUAD_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const TRACE_FS = /* glsl */`
  #include <packing>
  ${CLOUD_GLSL}
  uniform mat4 uViewInv; uniform vec3 uSunW; uniform float uCloudShadow;
  uniform sampler2D tDepth; uniform mat4 uProj, uProjInv; uniform vec3 uSunV, uSpotV; uniform float uNear, uFar, uLen, uSpotOn, uLift, uBias, uNdl; uniform int uSteps; uniform vec2 uRes; uniform float uFrame;
  varying vec2 vUv;
  vec3 viewPos(vec2 uv){ float d = textureLod(tDepth, uv, 0.0).r; vec4 c = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); vec4 v = uProjInv * c; return v.xyz / v.w; }
  float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  float march(vec3 P, vec3 Nv, vec3 L, float len, float j, float slope){
    if (dot(Nv, L) < uNdl) return 0.0;                                 // facing away: the light term is already zero
    P += Nv * uLift * (1.0 + 0.4 * -P.z);                                  // lift off the surface (kills grazing self-occlusion)
    int N = uSteps; float occ = 0.0;
    for (int i = 0; i < N; i++) {
      float t = (float(i) + j) / float(N); t *= t;                     // denser near the surface
      vec3 S = P + L * (len * t + 0.004);
      vec4 c = uProj * vec4(S, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5;
      if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
      float sceneZ = viewPos(uv).z;                                     // (view z is negative)
      float dz = sceneZ - S.z;                                          // > 0: the scene surface is in front of the ray sample
      float thick = 0.03 + 0.06 * (-S.z) * 0.05;                        // thickness grows with distance (depth precision)
      // slope-aware bias: the half-res depth is point-sampled, so a sample landing anywhere inside a texel reads the
      // depth at the texel's centre - on a floor seen at a grazing angle one texel spans many cm of depth, and the march
      // toward a low moon read its OWN floor as an occluder (speckled false shadow that re-rolled with the per-frame
      // jitter: the moonlit limestone flickered). The receiver's own depth step per texel (scaled to the sample's
      // distance) is added to the bias, so only real occluders - which stand well in front of the ray - count
      float sb = slope * (S.z * S.z) / max(P.z * P.z, 1e-4);
      if (dz > uBias * (1.0 + 0.4 * -S.z) + sb && dz < thick + sb) { float edge = smoothstep(0.0, 0.08, min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)));
        occ = max(occ, (1.0 - t * 0.85) * edge); }
    }
    return occ;
  }
  void main(){
    float d = texture2D(tDepth, vUv).r; if (d >= 0.99999) { gl_FragColor = vec4(1.0); return; }
    vec3 P = viewPos(vUv);
    vec2 px = 1.0 / uRes;
    vec3 Px = viewPos(vUv + vec2(px.x, 0.0)) - P, Px2 = P - viewPos(vUv - vec2(px.x, 0.0));
    vec3 Py = viewPos(vUv + vec2(0.0, px.y)) - P, Py2 = P - viewPos(vUv - vec2(0.0, px.y));
    vec3 Nc = cross(abs(Px.z) < abs(Px2.z) ? Px : Px2, abs(Py.z) < abs(Py2.z) ? Py : Py2);   // least-discontinuity derivative
    vec3 Nv = dot(Nc, Nc) > 1e-12 ? normalize(Nc) : vec3(0.0, 0.0, 1.0);
    // per-pixel jitter, fixed in time: without a temporal accumulation behind it, a per-frame re-roll only adds flicker
    float j = ign(gl_FragCoord.xy);
    // view-depth change across ~one texel around this pixel (least-discontinuity side, so silhouettes don't inflate it)
    float slope = 0.6 * (min(abs(Px.z), abs(Px2.z)) + min(abs(Py.z), abs(Py2.z)));
    float len = uLen * clamp(-P.z * 0.08, 0.6, 2.0);                   // a little longer far away (pixels shrink)
    float sun = 1.0 - march(P, Nv, normalize(uSunV), len, j, slope);
    // (12:51) the cloud layer's shadow (sky.js): where the moon / sun ray from this point meets the clouds
    if (uCloudShadow > 0.0 && d < 1.0) sun *= mix(1.0, cloudShadow((uViewInv * vec4(P, 1.0)).xyz, uSunW), uCloudShadow);
    float spot = uSpotOn > 0.5 ? 1.0 - march(P, Nv, normalize(uSpotV - P), len, j, slope) : 1.0;
    gl_FragColor = vec4(clamp(sun, 0.0, 1.0), clamp(spot, 0.0, 1.0), 1.0, 1.0);
  }`;
const BLUR_FS = /* glsl */`
  #include <packing>
  uniform sampler2D tIn, tDepth; uniform vec2 uDir, uRes; uniform float uNear, uFar; varying vec2 vUv;
  float lz(vec2 uv){ return perspectiveDepthToViewZ(texture2D(tDepth, uv).r, uNear, uFar); }
  void main(){ float z0 = lz(vUv); vec2 acc = vec2(0.0); float ws = 0.0;
    for (int i = -3; i <= 3; i++) { vec2 uv = vUv + uDir * float(i) / uRes; float w = exp(-float(i * i) / 6.0) * exp(-abs(lz(uv) - z0) * 30.0); acc += texture2D(tIn, uv).rg * w; ws += w; }
    gl_FragColor = vec4(ws > 1e-5 ? acc / ws : vec2(1.0), 1.0, 1.0); }`;

export class ContactShadowPass extends Pass {
  constructor(scene, camera, { sun, spot }) {
    super(); this.scene = scene; this.camera = camera; this.sun = sun; this.spot = spot; this.needsSwap = false; this.clear = false;
    this.dRT = new THREE.WebGLRenderTarget(4, 4); this.dRT.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.mRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.bRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.depthMat = new THREE.MeshDepthMaterial(); this.cut = new Map();
    const U = { tDepth: { value: this.dRT.depthTexture }, uProj: { value: new THREE.Matrix4() }, uProjInv: { value: new THREE.Matrix4() }, uSunV: { value: new THREE.Vector3() }, uSpotV: { value: new THREE.Vector3() },
      uNear: { value: 0.05 }, uFar: { value: 600 }, uLen: { value: 0.22 }, uSpotOn: { value: 1 }, uLift: { value: 0.0 }, uBias: { value: 0.002 }, uNdl: { value: 0.0 }, uSteps: { value: 20 }, uRes: { value: new THREE.Vector2() }, uFrame: { value: 0 } };
    Object.assign(U, CLOUD_U, { uViewInv: { value: new THREE.Matrix4() }, uSunW: { value: new THREE.Vector3(0, 1, 0) } });   // cloud shadows (sky.js)
    this.trace = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: U, vertexShader: QUAD_VS, fragmentShader: TRACE_FS }));
    this.blur = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tIn: { value: null }, tDepth: { value: this.dRT.depthTexture }, uDir: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2() }, uNear: { value: 0.05 }, uFar: { value: 600 } }, vertexShader: QUAD_VS, fragmentShader: BLUR_FS }));
    this._swap = []; this.frame = 0;
    SSCS.tSSCS.value = this.mRT.texture;
  }
  setSize(w, h) { this.dRT.setSize(w, h); this.mRT.setSize(w, h); this.bRT.setSize(w, h); }
  depthFor(m) {
    if (m.userData && (m.userData.trLayer !== undefined || m.userData.rev || m.userData.occ)) return cutoutFor(this.depthMat, m);   // ascension mask (trmask.js) / weapon dissolve + materialise mask
    if (!(m.alphaTest > 0 && m.map)) return this.depthMat;
    let d = this.cut.get(m); if (!d) { d = new THREE.MeshDepthMaterial({ map: m.map, alphaTest: m.alphaTest, side: m.side }); this.cut.set(m, d); }
    return d;
  }
  render(renderer, writeBuffer, readBuffer) {
    if (!this.enabled) return;
    // the mask must be pixel-for-pixel the frame the materials are shading (materials index it with gl_FragCoord):
    // size it from the composer's buffer every frame, never from a separately computed window size
    const fb = readBuffer || writeBuffer;
    // half resolution (the depth prepass + trace are per pixel); materials index the mask with normalised screen
    // coordinates (gl_FragCoord / full frame size), so it lines up with the full-res frame regardless of its size
    if (fb) { const hw = Math.max(4, fb.width >> 1), hh = Math.max(4, fb.height >> 1); if (hw !== this.mRT.width || hh !== this.mRT.height) this.setSize(hw, hh); SSCS.uSSCSInv.value.set(1 / fb.width, 1 / fb.height); }
    const cam = this.camera, S = this._swap; S.length = 0;
    // 1. depth prepass (opaque surfaces only). (perf) With a shared prepass hook (main.js: the GTAO normal/depth prepass,
    // rendered here instead of later, then reused by GTAO) this saves a whole scene render (~0.5-1 ms CPU) per frame;
    // the half-res trace reads the full-res depth (same surfaces, cutouts included).
    const shared = this.prepass ? this.prepass(renderer) : null;
    const dTex = shared || this.dRT.depthTexture; this.trace.material.uniforms.tDepth.value = dTex; this.blur.material.uniforms.tDepth.value = dTex;
    if (!shared) this.scene.traverseVisible((o) => {
      const m = o.material; if (!m || Array.isArray(m)) return;
      if (o.isPoints || o.userData.noPrepass || o.isLine || o.isSprite || m.transparent || m.depthWrite === false || m.colorWrite === false || m.blending === THREE.AdditiveBlending) { S.push(o, m, 1); o.visible = false; return; }
      if (!o.isMesh) return; S.push(o, m, 0); o.material = this.depthFor(m);
    });
    if (!shared) { const bg = this.scene.background; this.scene.background = null;
      const sAuto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(this.dRT); renderer.clear(); renderer.render(this.scene, cam);
      renderer.shadowMap.autoUpdate = sAuto; this.scene.background = bg; }
    for (let i = 0; i < S.length; i += 3) { const o = S[i]; if (S[i + 2]) o.visible = true; else o.material = S[i + 1]; }
    // 2. trace
    const U = this.trace.material.uniforms;
    U.uProj.value.copy(cam.projectionMatrix); U.uProjInv.value.copy(cam.projectionMatrixInverse); U.uNear.value = cam.near; U.uFar.value = cam.far;
    U.uRes.value.set(this.mRT.width, this.mRT.height); U.uFrame.value = (this.frame++) % 64;
    const sd = new THREE.Vector3().subVectors(this.sun.position, this.sun.target.position).normalize().transformDirection(cam.matrixWorldInverse);
    U.uSunV.value.copy(sd);
    U.uViewInv.value.copy(cam.matrixWorld); U.uSunW.value.subVectors(this.sun.position, this.sun.target.position).normalize();
    U.uSpotV.value.copy(this.spot.position).applyMatrix4(cam.matrixWorldInverse); U.uSpotOn.value = this.spot.intensity > 0.01 ? 1 : 0;
    renderer.setRenderTarget(this.bRT); this.trace.render(renderer);
    // 3. depth-aware blur (H then V)
    const B = this.blur.material.uniforms; B.uRes.value.set(this.mRT.width, this.mRT.height); B.uNear.value = cam.near; B.uFar.value = cam.far;
    B.tIn.value = this.bRT.texture; B.uDir.value.set(1, 0); renderer.setRenderTarget(this.mRT); this.blur.render(renderer);
    B.tIn.value = this.mRT.texture; B.uDir.value.set(0, 1); renderer.setRenderTarget(this.bRT); this.blur.render(renderer);
    SSCS.tSSCS.value = this.bRT.texture;
    renderer.setRenderTarget(null);
  }
}

// inject into a lit material: the sun (directional shadow 0) and the key spot (spot shadow 0) are multiplied by the mask
export function applyContactShadows(mat) {
  if (!mat || mat.userData.sscs || !(mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial)) return;
  mat.userData.sscs = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, SSCS);
    let chunk = THREE.ShaderChunk.lights_fragment_begin;
    chunk = chunk.replace(/(directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \][^;]*;)/,
      '$1\n\t\tdirectLight.color *= mix(1.0, texture2D( tSSCS, gl_FragCoord.xy * uSSCSInv ).r, uSSCSOn);');
    chunk = chunk.replace(/(directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( spotShadowMap\[ i \][^;]*;)/,
      '$1\n\t\tdirectLight.color *= mix(1.0, texture2D( tSSCS, gl_FragCoord.xy * uSSCSInv ).g, uSSCSOn);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tSSCS; uniform vec2 uSSCSInv; uniform float uSSCSOn;')
      .replace('#include <lights_fragment_begin>', chunk)
      // geometric specular anti-aliasing (Tokuyoshi/Kaplanyan): where the shading normal (incl. normal map) varies
      // faster than a pixel can resolve, widen the roughness by that variance - removes highlight shimmer/sparkle
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        { vec3 dnx = dFdx(normal), dny = dFdy(normal); float sv = 0.25 * (dot(dnx, dnx) + dot(dny, dny));
          float k = min(2.0 * sv, 0.2); material.roughness = min(1.0, sqrt(material.roughness * material.roughness + k)); }`);
  };
  const pk = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
  mat.customProgramCacheKey = () => pk() + '_sscs';
  mat.needsUpdate = true;
}
