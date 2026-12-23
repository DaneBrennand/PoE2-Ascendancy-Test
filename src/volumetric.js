// Volumetric lighting: a raymarched in-scattering pass (half resolution, jittered, depth-aware blur + upsample).
// Every pixel marches through a thin, slowly drifting haze (denser near the floor) from the camera to the scene
// surface and gathers the light scattered toward the eye from:
//   - the key spotlight, through its real shadow map (characters cast volumetric shadow shafts), with the same soft
//     gaussian cone as the surface lighting and Henyey-Greenstein forward scattering
//   - the pooled point lights (beam ends, flashes, braziers, eyes)
//   - the Divine Ire beam as a line light (the beam glows volumetrically in the air around it)
// The result is added over the frame - no geometry, so there are no edges, bands or squares to see.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CLOUD_GLSL, CLOUD_U } from './sky.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const MARCH = /* glsl */`
  #include <packing>
  ${CLOUD_GLSL}
  uniform sampler2D tSunShadow; uniform mat4 uSunMat; uniform vec3 uSunL, uSunCol; uniform float uSunOn, uShaftG;
  uniform sampler2D tDepth, tSpotShadow;
  uniform mat4 uInvPV, uSpotMat; uniform vec3 uCam;
  uniform vec3 uSpotPos, uSpotDir, uSpotCol; uniform float uSpotCos, uSpotRange, uSpotOn;
  uniform vec4 uPL[6]; uniform vec3 uPLc[6]; uniform int uNPL;
  uniform vec3 uBeamA, uBeamB, uBeamC; uniform float uBeamR;
  uniform float uDensity, uFloorY, uTime, uMaxD; uniform int uSteps; uniform vec4 uTerr; uniform vec2 uTerrZ;
  varying vec2 vUv;
  float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float hg(float c, float g){ float g2 = g * g; return (1.0 - g2) / (12.566 * pow(max(1e-4, 1.0 + g2 - 2.0 * g * c), 1.5)); }
  float spotAtt(float cosA){ float t = clamp((1.0 - cosA) / max(1.0 - uSpotCos, 1e-4), 0.0, 1.0); return exp(-t * 4.6) * (1.0 - smoothstep(0.7, 1.0, t)); }
  void main(){
    float d = textureLod(tDepth, vUv, 0.0).r;
    vec4 wp = uInvPV * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); wp /= wp.w;
    vec3 ro = uCam, rv = wp.xyz - ro; float tEnd = min(length(rv), uMaxD); vec3 rd = rv / max(length(rv), 1e-4);
    int N = uSteps; float dt = tEnd / float(N); float j = ign(gl_FragCoord.xy + fract(uTime * 7.0) * 61.0);
    vec3 acc = vec3(0.0); float svis = 1.0;
    float cvis = 1.0;
    for (int i = 0; i < N; i++) {
      vec3 p = ro + rd * (float(i) + j) * dt;
      // the haze lies on the ground, which is fixed in space (terrace -> staircase -> temple level): never tied to
      // where the player or camera is, so it never shifts as you walk between areas
      float fy = mix(uTerr.x, uTerr.y, (1.0 - smoothstep(uTerrZ.y, uTerrZ.x, p.z)) * (1.0 - smoothstep(uTerr.w - 2.0, uTerr.w + 2.0, abs(p.x - uTerr.z))));
      float hgt = max(p.y - fy, 0.0);
      float dens = uDensity * (0.35 + 0.65 * exp(-hgt * 0.35)) * (0.6 + 0.8 * n3(p * 0.45 + vec3(uTime * 0.05, -uTime * 0.03, uTime * 0.04)));
      vec3 L = vec3(0.0);
      if (uSpotOn > 0.5) {
        vec3 tl = uSpotPos - p; float dl = length(tl); vec3 l = tl / dl;
        float ca = dot(-l, uSpotDir);
        float a = spotAtt(ca) * clamp(1.0 - pow(dl / uSpotRange, 4.0), 0.0, 1.0) / max(dl * dl, 0.5);
        if (a > 1e-4) {
          vec4 sc = uSpotMat * vec4(p, 1.0); sc.xyz /= sc.w;
          float vis = 1.0;
          if (sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0) vis = step(sc.z - 0.002, unpackRGBAToDepth(textureLod(tSpotShadow, sc.xy, 0.0)));
          L += uSpotCol * a * vis * hg(dot(rd, -l), 0.45);
        }
      }
      // (user 13:05) god rays: the moon / sun through the shadow map (columns, walls, the temple) and through the
      // cloud layer's breaks (sky.js), forward-scattered (strongest looking toward the light)
      if (uSunOn > 0.5) {
        if ((i & 1) == 0) {   // (perf) the 8192 shadow map is read every other step (the march is jittered + blurred)
          vec4 sc = uSunMat * vec4(p, 1.0); sc.xyz /= sc.w; svis = 1.0;
          if (sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0) svis = step(sc.z - 0.0008, unpackRGBAToDepth(textureLod(tSunShadow, sc.xy, 0.0))); }
        // (user 14:01) the cloud breaks too: the cloud shadow every 4th step, so shafts stream down where the
        // clouds open and fade where they pass over (crepuscular rays)
        if ((i & 3) == 0) cvis = cloudShadow(p, uSunL);
        float ct = dot(rd, uSunL);
        // moonlit air reaches well above the ground haze (tall shafts between the columns), not only the floor mist
        // (user 18:06 / 18:10) a little more falloff (an in-between): the moonlit air thins somewhat faster with height and
        // gently with distance, a little less uniform glow - the volumetrics stay, the haze over the scene eases
        float mdens = uDensity * (0.35 + 0.65 * exp(-hgt * 0.18)) * exp(-(float(i) + j) * dt * 0.012) / max(dens, 1e-5);
        L += uSunCol * svis * cvis * mdens * (mix(hg(ct, uShaftG), 0.0796, 0.38));
      }
      for (int k = 0; k < uNPL; k++) {
        vec3 tl = uPL[k].xyz - p; float dl2 = dot(tl, tl); float R = uPL[k].w;
        float fall = clamp(1.0 - dl2 / (R * R), 0.0, 1.0); L += uPLc[k] * fall * fall / max(dl2, 0.25) * 0.08;
      }
      if (uBeamR > 0.0) {   // the beam as a line light: scattering falls off with distance to the segment
        vec3 ab = uBeamB - uBeamA; float tt = clamp(dot(p - uBeamA, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
        float db = length(uBeamA + ab * tt - p);
        L += uBeamC * (exp(-db * db / (uBeamR * uBeamR)) * 0.6 + 0.05 / max(db * db, 0.04));
      }
      acc += L * dens * dt;
    }
    gl_FragColor = vec4(acc, 1.0);
  }`;
const BLUR = /* glsl */`
  #include <packing>
  uniform sampler2D tIn, tDepth; uniform vec2 uDir, uTexel; uniform float uNear, uFar; varying vec2 vUv;
  float lz(vec2 uv){ return perspectiveDepthToViewZ(textureLod(tDepth, uv, 0.0).r, uNear, uFar); }
  void main(){ float z0 = lz(vUv); vec3 a = vec3(0.0); float ws = 0.0;
    for (int i = -4; i <= 4; i++) { vec2 uv = vUv + uDir * uTexel * float(i) * 1.5; float w = exp(-float(i * i) / 8.0) * exp(-abs(lz(uv) - z0) * 0.6);
      a += textureLod(tIn, uv, 0.0).rgb * w; ws += w; }
    gl_FragColor = vec4(a / max(ws, 1e-4), 1.0); }`;
const COMP = /* glsl */`
  uniform sampler2D tDiffuse, tVol; uniform float uStrength; varying vec2 vUv;
  void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 v = texture2D(tVol, vUv).rgb * uStrength; gl_FragColor = vec4(c.rgb + v, c.a); }`;

export class VolumetricLightPass extends Pass {
  constructor(camera, depthTexture, { spot, poolLights, sun }) {
    super(); this.camera = camera; this.spot = spot; this.sun = sun; this.shaft = 2.2;   // (user 14:01) real moonlight god rays (was 0.1: barely visible) this.poolLights = poolLights; this.needsSwap = true;
    this.rtA = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rtB = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.U = { tDepth: { value: depthTexture }, tSpotShadow: { value: null }, uInvPV: { value: new THREE.Matrix4() }, uSpotMat: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() },
      uSpotPos: { value: new THREE.Vector3() }, uSpotDir: { value: new THREE.Vector3() }, uSpotCol: { value: new THREE.Color() }, uSpotCos: { value: 0.8 }, uSpotRange: { value: 18 }, uSpotOn: { value: 1 },
      uPL: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, uPLc: { value: Array.from({ length: 6 }, () => new THREE.Color()) }, uNPL: { value: 0 },
      uBeamA: { value: new THREE.Vector3() }, uBeamB: { value: new THREE.Vector3() }, uBeamC: { value: new THREE.Color() }, uBeamR: { value: 0 },
      ...CLOUD_U, tSunShadow: { value: null }, uSunMat: { value: new THREE.Matrix4() }, uSunL: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uSunOn: { value: 0 }, uShaftG: { value: 0.72 },
      uDensity: { value: 0.03 }, uFloorY: { value: 0 }, uTerr: { value: new THREE.Vector4(0, 0, 0, 0) }, uTerrZ: { value: new THREE.Vector2(1, 0) }, uTime: { value: 0 }, uMaxD: { value: 50 }, uSteps: { value: 28 } };
    this.march = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: VS, fragmentShader: MARCH }));
    this.blur = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tIn: { value: null }, tDepth: { value: depthTexture }, uDir: { value: new THREE.Vector2() }, uTexel: { value: new THREE.Vector2() }, uNear: { value: 0.1 }, uFar: { value: 600 } }, vertexShader: VS, fragmentShader: BLUR }));
    this.comp = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, tVol: { value: null }, uStrength: { value: 1 } }, vertexShader: VS, fragmentShader: COMP }));
    this.beam = null; this.time = 0; this.density = 0.03; this.floorY = 0;
  }
  setSize(w, h) { const hw = Math.max(4, w >> 1), hh = Math.max(4, h >> 1); this.rtA.setSize(hw, hh); this.rtB.setSize(hw, hh); }
  render(renderer, writeBuffer, readBuffer) {
    if (readBuffer && (this.rtA.width !== Math.max(4, readBuffer.width >> 1))) this.setSize(readBuffer.width, readBuffer.height);
    const cam = this.camera, U = this.U; this.time += 1 / 60;
    U.uInvPV.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); U.uCam.value.setFromMatrixPosition(cam.matrixWorld);
    const S = this.spot; U.uSpotOn.value = S.intensity > 0.01 && S.shadow.map ? 1 : 0;
    if (U.uSpotOn.value) {
      U.uSpotPos.value.setFromMatrixPosition(S.matrixWorld); U.uSpotDir.value.setFromMatrixPosition(S.target.matrixWorld).sub(U.uSpotPos.value).normalize();
      U.uSpotCol.value.copy(S.color).multiplyScalar(S.intensity * 0.012); U.uSpotCos.value = Math.cos(S.angle); U.uSpotRange.value = S.distance || 40;
      U.tSpotShadow.value = S.shadow.map.texture; U.uSpotMat.value.copy(S.shadow.matrix);
    }
    { const Sn = this.sun; U.uSunOn.value = Sn && Sn.intensity > 0.005 && Sn.shadow.map && this.shaft > 0 ? 1 : 0;
      if (U.uSunOn.value) { U.tSunShadow.value = Sn.shadow.map.texture; U.uSunMat.value.copy(Sn.shadow.matrix); U.uSunL.value.subVectors(Sn.position, Sn.target.position).normalize();
        U.uSunCol.value.copy(Sn.color).multiplyScalar(Sn.intensity * this.shaft); } }
    let n = 0; for (const L of this.poolLights) { if (L.intensity <= 0.01 || n >= 6) continue; U.uPL.value[n].set(L.position.x, L.position.y, L.position.z, L.distance || 10); U.uPLc.value[n].copy(L.color).multiplyScalar(L.intensity); n++; }
    U.uNPL.value = n;
    const B = (this.beams || [this.beam]).filter((b) => b && b.mesh.visible).sort((a, b) => b.U.uI.value - a.U.uI.value)[0]; U.uBeamR.value = 0;
    if (B && B.mesh.visible && B.U.uI.value > 0.01) { U.uBeamA.value.copy(B.U.uA.value); U.uBeamB.value.copy(B.U.uB.value); U.uBeamR.value = Math.max(0.2, B.U.uW.value * 0.8); U.uBeamC.value.fromArray(B.pal ? B.pal.vol : [1.0, 0.78, 0.42]).multiplyScalar(B.U.uI.value * 1.6); }
    U.uDensity.value = this.density; U.uFloorY.value = this.floorY;
    const T = this.terrain; if (T) { U.uTerr.value.set(T.F, T.top, T.x0, T.hw); U.uTerrZ.value.set(T.z0, T.z1); } else { U.uTerr.value.set(this.floorY, this.floorY, 0, 1e6); U.uTerrZ.value.set(1, 0); } U.uTime.value = this.time;
    renderer.setRenderTarget(this.rtA); this.march.render(renderer);
    const BU = this.blur.material.uniforms; BU.uNear.value = cam.near; BU.uFar.value = cam.far; BU.uTexel.value.set(1 / this.rtA.width, 1 / this.rtA.height);
    BU.tIn.value = this.rtA.texture; BU.uDir.value.set(1, 0); renderer.setRenderTarget(this.rtB); this.blur.render(renderer);
    BU.tIn.value = this.rtB.texture; BU.uDir.value.set(0, 1); renderer.setRenderTarget(this.rtA); this.blur.render(renderer);
    const CU = this.comp.material.uniforms; CU.tDiffuse.value = readBuffer.texture; CU.tVol.value = this.rtA.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.comp.render(renderer);
  }
}
