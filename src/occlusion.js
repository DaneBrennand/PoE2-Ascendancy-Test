// (user 14:31-14:41) isometric camera "magical sight": the world stone between the camera and the player crumbles out
// (limestone.js OCC - the cut itself, in every stone material and its prepasses). This drives it each frame and adds
// the shimmer: along the broken edge (where the stone meets the clearance plane) the frame wavers with a slow swirling
// refraction, as if the camera sees through the stone by magic (drawn into the distortion pass's offset field, fx.js
// DISTORT_SCENE - the same refraction the sword trails use). It eases in while tall stone stands in the camera's way.
import * as THREE from 'three';
import { OCC, OCC_H, OCC_GLSL } from './limestone.js';

const LENS_VS = 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const LENS_FS = /* glsl */`
  #include <packing>
  uniform sampler2D tDepth; uniform vec2 uScreen; uniform float uNear, uFar;
  uniform vec3 uOccCam, uOccTgt; uniform float uK, uT; varying vec3 vW;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  void main(){
    // the same reach as the cut (limestone.js occCut): the camera's side of the player, across the view
    vec2 d = uOccTgt.xz - uOccCam.xz; float L2 = max(dot(d, d), 1e-3);
    float t = dot(vW.xz - uOccCam.xz, d) / L2, r = length((vW.xz - uOccCam.xz) - d * t);
    float reach = (1.0 - smoothstep(0.92, 1.1, t)) * (1.0 - smoothstep(10.0, 17.0, r));
    // where the stone's broken top meets this clearance plane: the scene surface lies within ~0.8 m of the plane here
    float sd = texture2D(tDepth, gl_FragCoord.xy / uScreen).r;
    float sceneZ = perspectiveDepthToViewZ(sd, uNear, uFar), myZ = perspectiveDepthToViewZ(gl_FragCoord.z, uNear, uFar);
    float band = exp(-abs(sceneZ - myZ) / 0.7) * step(sd, 0.99999);
    // a slow glamour: drifting, swirling refraction (the stone at the edge of the sight wavers as if seen through magic)
    vec2 q = vW.xz * 0.9;
    vec2 nz = vec2(vn(q + vec2(uT * 0.4, -uT * 0.25)), vn(q * 1.3 + vec2(5.2 - uT * 0.3, 1.3 + uT * 0.35))) - 0.5;
    vec2 sw = vec2(sin(vW.x * 1.7 + uT * 1.1), cos(vW.z * 1.9 - uT * 0.9)) * 0.35;
    gl_FragColor = vec4((nz * 4.0 + sw) * band * reach * uK, 0.0, 0.0); }`;


// ---- the cap (user 14:50, after the Unreal ViewFade's grid cap): a 48 m grid of 25 cm cells around the player, its
// vertices lifted to the cut's height field (limestone.js occHeight, recessed 1 cm under the cut so it meets the stone),
// fragments kept only inside the solid shapes near the cut (exact boxes / fluted shafts from world.js occShapes). Real
// geometry with real depth: the cut stone reads as solid, sliced through.
const MAXS = 48;
const CAP_PARS = OCC_GLSL + /* glsl */`
  uniform vec4 uOS[${MAXS}], uOR[${MAXS}]; uniform int uOccN;
  varying vec3 vCapW;
  bool occInside(vec3 p){
    for (int i = 0; i < ${MAXS}; i++) { if (i >= uOccN) break; vec4 a = uOS[i], b = uOR[i];
      if (p.y < b.z || p.y > b.w) continue;
      vec2 q = p.xz - a.xy;
      if (a.z < 0.0) {   // fluted, tapering shaft (world.js flutedShaft)
        float r = mix(-a.z, a.w, clamp((p.y - b.z) / max(b.w - b.z, 1e-3), 0.0, 1.0));
        r *= 1.0 - 0.045 * pow(abs(sin(atan(q.y, q.x) * 10.0)), 0.7);
        if (dot(q, q) < r * r) return true;
      } else { vec2 l = vec2(q.x * b.x - q.y * b.y, q.x * b.y + q.y * b.x); if (abs(l.x) <= a.z && abs(l.y) <= a.w) return true; }
    }
    return false; }`;
function capMaterial(shapes) {
  const m = new THREE.MeshStandardMaterial({ color: 0x3a3835, roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, OCC, shapes);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + CAP_PARS)
      .replace('#include <beginnormal_vertex>', `vec3 occWp = (modelMatrix * vec4(position, 1.0)).xyz;
        float hC = occHeight(occWp.xz), hX = occHeight(occWp.xz + vec2(0.25, 0.0)), hZ = occHeight(occWp.xz + vec2(0.0, 0.25));
        vec3 objectNormal = normalize(vec3(-(hX - hC) / 0.25, 1.0, -(hZ - hC) / 0.25));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, hC - 0.01 - modelMatrix[3].y, position.z); vCapW = vec3(occWp.x, hC, occWp.z);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + CAP_PARS)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (uOccK < 0.001 || !occInside(vCapW)) discard;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= 0.7 + 0.6 * (occN2(vCapW.xz * 2.2) * 0.7 + occN2(vCapW.xz * 7.0) * 0.3);')
      // the cut face: near-black stone with sparse spectral flowing ridges (after ViewFadeCapSpectral)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec2 q = vCapW.xz * 1.4; float drift = uOccT * 0.065;
          float warp = sin(q.y * 0.61 - q.x * 0.37 + drift) * 1.8, phase = q.x * 0.8 + q.y * 0.65 + warp;
          float folds = sin(phase * 3.1 + sin(q.y * 0.7 - drift * 0.6)), ridge = clamp(1.0 - abs(folds) * 3.5, 0.0, 1.0); ridge *= ridge;
          float wash = 0.5 + 0.5 * sin(phase * 0.43 + q.y * 0.23 + drift * 0.3);
          totalEmissiveRadiance += mix(vec3(0.48, 0.65, 0.85), vec3(0.74, 0.6, 0.83), wash) * (0.12 + 0.28 * wash + 0.9 * ridge * wash) * 0.022 * uOccK; }`);
  };
  m.customProgramCacheKey = () => 'occcap';
  return m;
}

export class OccLens {
  constructor(world, camera, distortScene, distDepth, scene) {
    this.world = world; this.camera = camera; this.k = 0; this.t = 0;
    this.U = { uK: { value: 0 }, uT: { value: 0 }, uOccCam: OCC.uOccCam, uOccTgt: OCC.uOccTgt, ...distDepth };
    const g = new THREE.PlaneGeometry(60, 60); g.rotateX(-Math.PI / 2);   // the clearance plane (follows the player)
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: LENS_VS, fragmentShader: LENS_FS, uniforms: this.U,
      transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    this.mesh.frustumCulled = false; this.mesh.userData.noVelocity = true; this.mesh.visible = false;
    distortScene.add(this.mesh);
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._p = new THREE.Vector3();
    // the cap grid + the shapes it is kept inside (refreshed each frame: the nearest ones the cut passes through)
    this.SU = { uOS: { value: Array.from({ length: MAXS }, () => new THREE.Vector4()) }, uOR: { value: Array.from({ length: MAXS }, () => new THREE.Vector4()) }, uOccN: { value: 0 } };
    const cg = new THREE.PlaneGeometry(48, 48, 192, 192); cg.rotateX(-Math.PI / 2);
    this.cap = new THREE.Mesh(cg, capMaterial(this.SU)); this.cap.frustumCulled = false; this.cap.castShadow = false; this.cap.receiveShadow = true;
    this.cap.userData.noPrepass = true; this.cap.userData.noVelocity = true; this.cap.visible = false;
    if (scene) scene.add(this.cap);
    this._cand = [];
  }
  // is anything tall standing on the camera's side of the player, above the clearance line? (colliders whose top rises
  // past it within the view's reach) - the shimmer only shows while there is stone being cut
  blocked(cam, tgt) {
    const S = this.world.solids, cy = tgt.y + 3.65, dx = tgt.x - cam.x, dz = tgt.z - cam.z, L2 = Math.max(dx * dx + dz * dz, 1e-3);
    let hit = 0;
    for (const s of S) {
      if (s.dummy || s.top < cy + 0.3) continue;
      const t = ((s.x - cam.x) * dx + (s.z - cam.z) * dz) / L2; if (t < 0 || t > 1.0) continue;
      const r = Math.abs((s.x - cam.x) * dz - (s.z - cam.z) * dx) / Math.sqrt(L2); if (r > 12) continue;
      hit++; if (hit >= 3) break;
    }
    return hit / 3;
  }
  update(dt, player, isoBlend) {
    this.t += dt; const cam = this.camera.position, P = player.pos;
    const isoK = THREE.MathUtils.smoothstep(isoBlend || 0, 0.15, 0.95);
    OCC.uOccCam.value.copy(cam); OCC.uOccTgt.value.set(P.x, P.y + 0.25, P.z); OCC.uOccK.value = isoK; OCC.uOccT.value = this.t;
    const want = isoK > 0.01 ? Math.min(1, this.blocked(cam, P) * 4) * isoK : 0;
    this.k += (want - this.k) * Math.min(1, dt * (want > this.k ? 5 : 2.5));
    // the cap: on while the isometric cut is in, over the player (snapped to its cells so the grid never swims)
    this.cap.visible = isoK > 0.001;
    if (this.cap.visible) {
      this.cap.position.set(Math.round(P.x * 4) / 4, 0, Math.round(P.z * 4) / 4);
      const cy = P.y + 0.25 + OCC_H, C = this._cand; C.length = 0;
      for (const sh of this.world.occShapes) {
        if (sh.y1 < cy - 1.2 || sh.y0 > cy + 1.2) continue;   // the cut (with its +-0.45 m undulation) never crosses it
        const dd = (sh.x - P.x) ** 2 + (sh.z - P.z) ** 2; if (dd > 26 * 26) continue;
        C.push(dd, sh);
      }
      const n = Math.min(MAXS, C.length / 2), idx = []; for (let i = 0; i < C.length; i += 2) idx.push(i);
      idx.sort((a, b) => C[a] - C[b]);
      for (let k = 0; k < n; k++) { const sh = C[idx[k] + 1];
        if (sh.cyl) { this.SU.uOS.value[k].set(sh.x, sh.z, -sh.r0, sh.r1); this.SU.uOR.value[k].set(1, 0, sh.y0, sh.y1); }
        else { this.SU.uOS.value[k].set(sh.x, sh.z, sh.hw, sh.hd); this.SU.uOR.value[k].set(sh.c, sh.s, sh.y0, sh.y1); } }
      this.SU.uOccN.value = n;
    }
    const U = this.U; this.mesh.visible = this.k > 0.01; U.uK.value = this.k; U.uT.value = this.t;
    if (!this.mesh.visible) return;
    this.mesh.position.set(P.x, P.y + 0.25 + OCC_H, P.z);   // = the cut's mean height (limestone.js occHeight)
  }
}
