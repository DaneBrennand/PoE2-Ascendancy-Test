// Motion blur modelled on the UE / Frostbite / McGuire pipeline:
//  1. Velocity pass: every moving object (skinned meshes with previous-frame bones, objects whose world matrix changed)
//     writes its true screen-space velocity (previous model + previous camera reprojection) and a "dynamic" flag.
//  2. Camera velocity for static geometry and the sky is reconstructed from the depth buffer and the previous
//     view-projection (every distance alike; what the camera tracks moves little on screen and so stays sharp).
//  3. Tile max (max velocity per NxN tile) -> neighbour max (3x3 tiles), so blur can spread past object silhouettes.
//  4. Reconstruction filter (McGuire 2012 + Jimenez 2014 additions): jittered samples along the dominant
//     neighbourhood velocity, with soft depth comparison so foreground blurs over background, never the reverse.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { TR } from './trmask.js';
import { OCC, OCC_GLSL } from './limestone.js';

const VEL_VS = /* glsl */`
  #include <common>
  #include <skinning_pars_vertex>
  uniform mat4 uPrevModel; uniform mat4 uPrevViewProj; uniform mat4 uCurViewProj;
  #ifdef USE_SKINNING
    uniform highp sampler2D prevBoneTexture;
    mat4 getPrevBoneMatrix( const in float i ) {
      int size = textureSize( prevBoneTexture, 0 ).x; int j = int( i ) * 4; int x = j % size; int y = j / size;
      vec4 v1 = texelFetch( prevBoneTexture, ivec2( x, y ), 0 ); vec4 v2 = texelFetch( prevBoneTexture, ivec2( x + 1, y ), 0 );
      vec4 v3 = texelFetch( prevBoneTexture, ivec2( x + 2, y ), 0 ); vec4 v4 = texelFetch( prevBoneTexture, ivec2( x + 3, y ), 0 );
      return mat4( v1, v2, v3, v4 );
    }
  #endif
  varying vec4 vCur; varying vec4 vPrev; varying vec2 vUv;
  void main(){
    vUv = uv;
    vec3 transformed = vec3( position );
    vec3 prevT = vec3( position );
    #ifdef USE_SKINNING
      #include <skinbase_vertex>
      #include <skinning_vertex>
      mat4 pX = getPrevBoneMatrix( skinIndex.x ); mat4 pY = getPrevBoneMatrix( skinIndex.y );
      mat4 pZ = getPrevBoneMatrix( skinIndex.z ); mat4 pW = getPrevBoneMatrix( skinIndex.w );
      vec4 sp = bindMatrix * vec4( position, 1.0 ); vec4 ps = vec4( 0.0 );
      ps += pX * sp * skinWeight.x; ps += pY * sp * skinWeight.y; ps += pZ * sp * skinWeight.z; ps += pW * sp * skinWeight.w;
      prevT = ( bindMatrixInverse * ps ).xyz;
    #endif
    #ifdef USE_INSTANCING
      transformed = ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz; prevT = ( instanceMatrix * vec4( prevT, 1.0 ) ).xyz;
    #endif
    vCur = uCurViewProj * modelMatrix * vec4( transformed, 1.0 );
    vPrev = uPrevViewProj * uPrevModel * vec4( prevT, 1.0 );
    gl_Position = projectionMatrix * modelViewMatrix * vec4( transformed, 1.0 );
  }`;
// Shutter model: plain velocity blur. Streak = velocity (normalised to 1/60 s) x shutter fraction - linear, with no speed
// thresholds or fast-action weighting, so slow things are crisp only because they move little. Object motion and camera
// motion have their own shutter (cameraStrength is lower). MAX_* are the streak clamps in pixels at 1440p.
const MAX_BLUR = 128, MAX_CAM_BLUR = 80, TILE_MAX = 64;
const VEL_FS = /* glsl */`
  uniform sampler2D uAlphaMap; uniform float uAlphaTest; uniform float uDynamic;
  varying vec4 vCur; varying vec4 vPrev; varying vec2 vUv;
  void main(){
    if ( uAlphaTest > 0.0 && texture2D( uAlphaMap, vUv ).a < uAlphaTest ) discard;
    vec2 v = vec2( 0.0 );
    if ( vCur.w > 1e-3 && vPrev.w > 1e-3 ) v = ( vCur.xy / vCur.w - vPrev.xy / vPrev.w ) * 0.5;   // uv units
    if ( !( abs( v.x ) < 0.35 ) || !( abs( v.y ) < 0.35 ) ) v = vec2( 0.0 );                      // NaN / teleport guard
    gl_FragColor = vec4( v, uDynamic, 1.0 );
  }`;

function makeVelMat(skinned) {
  const m = new THREE.ShaderMaterial({ vertexShader: VEL_VS, fragmentShader: VEL_FS,
    uniforms: { uPrevModel: { value: new THREE.Matrix4() }, uPrevViewProj: { value: new THREE.Matrix4() }, uCurViewProj: { value: new THREE.Matrix4() },
      prevBoneTexture: { value: null }, uAlphaMap: { value: null }, uAlphaTest: { value: 0 }, uDynamic: { value: 0 } } });
  if (skinned) m.defines = { USE_SKINNING: '' };
  m.side = THREE.DoubleSide;
  return m;
}

// (user 15:12) a velocity material with patched source + extra uniforms: the isometric cut-away's stone (same cut as
// the shaded pass, limestone.js OCC) and its cap (occlusion.js, displaced grid) - without them the cut-away stone was
// still drawn here at full height and the camera blur smeared the frame with the motion of invisible pillars
export function velVariant(vs, fs, uniforms) { const m = makeVelMat(false); m.vertexShader = vs(m.vertexShader); m.fragmentShader = fs(m.fragmentShader); Object.assign(m.uniforms, uniforms); return m; }
const QUAD_VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';

export class MotionBlurPass extends Pass {
  constructor(scene, camera, renderer, { tile = 36, samples = 32, strength = 1.2, cameraStrength = 0.6 } = {}) {
    super();
    this.scene = scene; this.camera = camera; this.renderer = renderer;
    this.tile = tile; this.samples = samples; this.strength = strength; this.cameraStrength = cameraStrength;
    this.enabled = true; this.needsSwap = true;
    const opt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.velRT = new THREE.WebGLRenderTarget(4, 4, { ...opt, depthBuffer: true });
    this.velRT.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.velC = new THREE.WebGLRenderTarget(4, 4, { ...opt, depthBuffer: false });   // xy = pixel velocity, z = view distance
    this.tileRT = new THREE.WebGLRenderTarget(4, 4, { ...opt, depthBuffer: false });
    this.nbRT = new THREE.WebGLRenderTarget(4, 4, { ...opt, depthBuffer: false });
    this.matStatic = makeVelMat(false); this.matSkinned = new Map();
    this.matOcc = velVariant(
      (v) => v.replace('varying vec4 vCur;', 'varying vec3 vOccW; varying vec4 vCur;').replace('    gl_Position = projectionMatrix * modelViewMatrix', '    vOccW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\n    gl_Position = projectionMatrix * modelViewMatrix'),
      (f) => f.replace('varying vec4 vCur;', OCC_GLSL + '\n  varying vec3 vOccW; varying vec4 vCur;').replace('  void main(){', '  void main(){\n    { float occIn; float occE = occCut( vOccW, occIn, gl_FrontFacing ? 1.0 : 0.0 ); if ( occE > 0.0 || ( !gl_FrontFacing && occIn < 0.5 ) ) discard; }'),
      OCC);
    this.prevVP = new THREE.Matrix4(); this.curVP = new THREE.Matrix4(); this.invCurVP = new THREE.Matrix4(); this.first = true;
    this.prevModel = new WeakMap(); this.prevBones = new Map();
    this.scale = 1;

    // ---- combine: object velocity where dynamic, depth-weighted camera velocity elsewhere; output in pixels + view distance
    this.combQuad = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: QUAD_VS,
      uniforms: { tVel: { value: null }, tDepth: { value: null }, tScene: { value: null }, uUseScene: { value: 0 }, uInvVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() }, uRes: { value: new THREE.Vector2() }, uCamScale: { value: 1 }, uShutter: { value: 1 }, uStrength: { value: strength }, uMaxPx: { value: 48 }, uObjMaxPx: { value: MAX_BLUR } },
      fragmentShader: `uniform sampler2D tVel, tDepth, tScene; uniform float uUseScene; uniform mat4 uInvVP, uPrevVP; uniform vec3 uCamPos; uniform vec2 uRes; uniform float uCamScale, uShutter, uStrength, uMaxPx, uObjMaxPx; varying vec2 vUv;
        void main(){
          vec4 vo = texture2D(tVel, vUv);
          float d = texture2D(tDepth, vUv).r;
          // (perf 18:24) the velocity pass draws only what MOVED this frame; the still world's depth comes from the
          // frame's shared opaque prepass (the same depth). A mover's velocity counts only where it is in front.
          if (uUseScene > 0.5) { float ds = texture2D(tScene, vUv).r;
            vec4 wd = uInvVP * vec4(vUv * 2.0 - 1.0, min(d, 0.99995) * 2.0 - 1.0, 1.0); wd /= wd.w;
            vec4 ws = uInvVP * vec4(vUv * 2.0 - 1.0, min(ds, 0.99995) * 2.0 - 1.0, 1.0); ws /= ws.w;
            if (vo.z > 0.5 && (d >= 1.0 || distance(wd.xyz, uCamPos) > distance(ws.xyz, uCamPos) + 0.05)) vo = vec4(0.0);
            d = ds; }
          float dd = min(d, 0.99995);                                   // sky: reproject as a far plane (rotation dominates)
          vec4 wp = uInvVP * vec4(vUv * 2.0 - 1.0, dd * 2.0 - 1.0, 1.0); wp /= wp.w;
          float dist = distance(wp.xyz, uCamPos);
          vec4 pp = uPrevVP * vec4(wp.xyz, 1.0);
          vec2 vCam = pp.w > 1e-4 ? (vUv - (pp.xy / pp.w * 0.5 + 0.5)) : vec2(0.0);
          // camera motion of this surface, pixels per 1/60 s (rotation and translation alike, at every distance)
          vec2 cp = vCam * uRes * uShutter;
          vec2 vPix = cp * uCamScale; float maxPx = uMaxPx;
          if (vo.z > 0.5) {
            // skinned / moved meshes: true screen-space velocity. A surface at rest in the world (planted foot, idle foe) moves only
            // because of the camera and gets the camera's shutter like the floor under it; own motion gets the object shutter
            vec2 v = vo.xy * uRes * uShutter;
            float own = length(v - cp), a = own / (own + length(cp) + 1e-3);
            vPix = v * mix(uCamScale, uStrength, a);
            maxPx = uObjMaxPx;
          }
          float l = length(vPix); if (!(l < 1e4)) vPix = vec2(0.0); else if (l > maxPx) vPix *= maxPx / l;
          gl_FragColor = vec4(vPix, d >= 1.0 ? 1e4 : dist, 1.0);
        }` }));
    this.tileQuad = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: QUAD_VS, uniforms: { tVel: { value: null }, uTile: { value: tile }, uRes: { value: new THREE.Vector2() } },
      fragmentShader: `uniform sampler2D tVel; uniform float uTile; uniform vec2 uRes; varying vec2 vUv;
        void main(){ vec2 base = floor(gl_FragCoord.xy) * uTile; vec2 best = vec2(0.0); float bl = 0.0;
          for (float y = 0.0; y < ${TILE_MAX}.0; y += 2.0) { if (y >= uTile) break; for (float x = 0.0; x < ${TILE_MAX}.0; x += 2.0) { if (x >= uTile) break;
            vec2 v = texture2D(tVel, (base + vec2(x, y) + 0.5) / uRes).xy; float l = dot(v, v); if (l > bl) { bl = l; best = v; } } }
          gl_FragColor = vec4(best, 0.0, 1.0); }` }));
    this.nbQuad = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: QUAD_VS, uniforms: { tTile: { value: null }, uTiles: { value: new THREE.Vector2() } },
      fragmentShader: `uniform sampler2D tTile; uniform vec2 uTiles; varying vec2 vUv;
        void main(){ vec2 best = vec2(0.0); float bl = 0.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 v = texture2D(tTile, vUv + vec2(x, y) / uTiles).xy; float l = dot(v, v); if (l > bl) { bl = l; best = v; } }
          gl_FragColor = vec4(best, 0.0, 1.0); }` }));
    this.blurQuad = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: QUAD_VS,
      uniforms: { tColor: { value: null }, tVel: { value: null }, tNb: { value: null }, uRes: { value: new THREE.Vector2() }, uSamples: { value: samples } },
      fragmentShader: `uniform sampler2D tColor, tVel, tNb; uniform vec2 uRes; uniform int uSamples; varying vec2 vUv;
        float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }   // interleaved gradient noise
        float cone(float d, float l){ return clamp(1.0 - d / l, 0.0, 1.0); }
        float cyl(float d, float l){ return 1.0 - smoothstep(0.95 * l, 1.05 * l, d); }
        float softZ(float za, float zb){ return clamp(1.0 - (za - zb) / max(0.15, 0.03 * zb), 0.0, 1.0); }   // 1 when a is in front of / level with b
        // (perf) the output repair the separate NaN-kill pass after this one did (it is skipped while motion blur runs):
        // negatives to 0, an overflowing highlight kept bright but finite. (A NaN never gets here: c0 is repaired below.)
        vec4 fin(vec4 c){ bool nn = any(bvec4(c.r != c.r, c.g != c.g, c.b != c.b, c.a != c.a));
          if (!nn && !any(greaterThan(abs(c.rgb), vec3(6e4)))) return max(c, vec4(0.0));
          return nn ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(clamp(c.rgb, vec3(0.0), vec3(3e4)), 1.0); }
        void main(){
          vec4 c0 = texture2D(tColor, vUv);
          // never let a NaN reach bloom
          if (any(isnan(c0)) || any(isinf(c0))) c0 = vec4(0.0, 0.0, 0.0, 1.0);
          vec2 vn = texture2D(tNb, vUv).xy;
          if (length(vn) < 0.75) { gl_FragColor = fin(c0); return; }
          vec3 cX = texture2D(tVel, vUv).xyz; float zX = cX.z; float lX = max(length(cX.xy), 0.5);
          float j = ign(gl_FragCoord.xy) - 0.5;
          float n = clamp(ceil(length(vn) * 0.45), 10.0, float(uSamples));   // taps follow the blur length
          float wsum = n / (lX * 2.0 + 1.0);   // centre weight (Jimenez): stays sharp when this pixel is still
          vec4 acc = c0 * wsum;
          for (int i = 0; i < uSamples; i++) {
            if (float(i) >= n) break;
            float t = mix(-1.0, 1.0, (float(i) + j + 1.0) / (n + 1.0));
            vec2 off = vn * t * 0.5; float d = length(off);
            vec2 uv = vUv + off / uRes;
            vec3 cY = textureLod(tVel, uv, 0.0).xyz; float lY = max(length(cY.xy), 0.5); float zY = cY.z;
            float f = softZ(zY, zX);   // sample in front of this pixel: its blur spreads over us
            float b = softZ(zX, zY);   // this pixel in front: our own blur gathers what's behind
            float w = f * cone(d, lY) + b * cone(d, lX) + cyl(d, lY) * cyl(d, lX) * 2.0;
            acc += textureLod(tColor, uv, 0.0) * w; wsum += w;
          }
          vec4 o = acc / wsum; if (any(isnan(o))) o = c0;
          gl_FragColor = fin(o);
        }` }));
  }
  setSize(w, h) {
    const ref = h / 1440;   // every pixel figure is quoted at 1440p
    this.tile = Math.max(16, Math.min(TILE_MAX, Math.ceil(MAX_BLUR * 0.5 * ref)));   // a tile covers half the longest streak
    const cu = this.combQuad.material.uniforms; cu.uObjMaxPx.value = Math.min(2 * this.tile, MAX_BLUR * ref); cu.uMaxPx.value = Math.min(2 * this.tile, MAX_CAM_BLUR * ref);
    this.velRT.setSize(w, h); this.velC.setSize(w, h);
    const tw = Math.ceil(w / this.tile), th = Math.ceil(h / this.tile);
    this.tileRT.setSize(tw, th); this.nbRT.setSize(tw, th);
    this.tileQuad.material.uniforms.uRes.value.set(w, h); this.tileQuad.material.uniforms.uTile.value = this.tile;
    this.nbQuad.material.uniforms.uTiles.value.set(tw, th); this.blurQuad.material.uniforms.uRes.value.set(w, h);
    this.combQuad.material.uniforms.uRes.value.set(w, h);
  }
  velMaterialFor(o) {
    if (o.userData.velMat) return o.userData.velMat;   // (its own: the cut-away cap)
    if (o.material && o.material.userData && o.material.userData.occ) return this.matOcc;
    if (!o.isSkinnedMesh) return this.matStatic;
    let m = this.matSkinned.get(o.skeleton);
    if (!m) { m = makeVelMat(true); this.matSkinned.set(o.skeleton, m); }
    return m;
  }
  // call once per frame after all game updates, before composer.render()
  prepare(dt) {
    this.camera.updateMatrixWorld();
    this.curVP.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    if (this.first) this.prevVP.copy(this.curVP);
    this.scale = Math.min(3, (1 / 60) / Math.max(dt, 1e-4));   // shutter normalised to 60 fps (up to 180 fps displays)
  }
  prevUniforms(R) {
    const o = R.o, vm = R.vm, mat = R.mat;
    const pm = this.prevModel.get(o) || o.matrixWorld;
    // attached skinning: the previous bone matrices are already in world space, and bindMatrixInverse is the inverse
    // of the CURRENT model matrix, so the current model matrix must undo it (the previous one counted the root's
    // motion a second time)
    vm.uniforms.uPrevModel.value.copy(o.isSkinnedMesh && o.bindMode === 'attached' ? o.matrixWorld : pm);
    vm.uniforms.uPrevViewProj.value.copy(this.prevVP);
    vm.uniforms.uCurViewProj.value.copy(this.curVP);
    vm.uniforms.uDynamic.value = (o.isSkinnedMesh || !pm.equals(o.matrixWorld)) ? 1 : 0;
    vm.uniforms.uAlphaMap.value = mat.map || null; vm.uniforms.uAlphaTest.value = mat.alphaTest && mat.map ? mat.alphaTest : 0;
    if (o.isSkinnedMesh) {
      let pb = this.prevBones.get(o.skeleton);
      if (!pb) { const t = o.skeleton.boneTexture; pb = new THREE.DataTexture(new Float32Array(t.image.data), t.image.width, t.image.height, THREE.RGBAFormat, THREE.FloatType); pb.needsUpdate = true; this.prevBones.set(o.skeleton, pb); }
      vm.uniforms.prevBoneTexture.value = pb;
    }
    vm.uniformsNeedUpdate = true;
  }
  render(renderer, writeBuffer, readBuffer) {
    const scene = this.scene;
    // ---- 1. velocity + depth (opaque / alpha-tested meshes)
    // (perf3) allocation-free: one pooled record + one bound callback per object, reused every frame (was ~10 MB/s of
    // per-frame arrays and closures -> GC hitches)
    const swapped = this._sw || (this._sw = []); swapped.length = 0;
    const recs = this._recs || (this._recs = new WeakMap());
    const bg = scene.background, fog = scene.fog; scene.background = null; scene.fog = null;
    if (this._fr === undefined) this._fr = 0;
    const useScene = !!(this.sceneDepth && this.sceneDepth());
    this._useScene = useScene;
    const visit = this._visit || (this._visit = (o) => {
      if (!(o.isPoints || o.isLine || o.isSprite || o.isMesh)) return;
      let R = recs.get(o); if (!R) { R = { o, mat: null, vm: null, obr: null, fn: null, seen: -9 }; R.fn = () => this.prevUniforms(R); recs.set(o, R); }
      R.mat = null;
      // (perf) last-frame matrices are kept for the meshes drawn last frame only; one that was hidden (or new) starts from
      // its current matrix (as an object first shown always did)
      if (o.isMesh && R.seen !== this._fr - 1) { const pm = this.prevModel.get(o); if (pm) pm.copy(o.matrixWorld); }
      R.seen = this._fr;
      if (o.isMesh) {
        const mat = o.material;
        // masked surfaces (weapon dissolve / grip->tip materialise, the Ascension burn / reveal) would write their FULL
        // silhouette here (the velocity material has no mask) and smear it into the frame: left out while a mask is active
        const ud = mat && mat.userData, F = TR.uTrFront.value;
        const masked = ud && ((ud.rev && (ud.rev.value < 50 || (ud.dissolve && ud.dissolve.value > 0.001))) || (ud.trLayer !== undefined && (F.x > -0.5 || F.y > -0.5 || F.z > -0.5 || F.w < 8.0 || TR.uTrRig.value > -0.5)));
        // (perf 18:24) with the shared depth prepass, a mesh that did not move this frame is left out (its motion is the
        // camera's, reconstructed from that depth in the combine pass)
        let still = false; if (this._useScene && !o.isSkinnedMesh && !o.userData.velMat) { const pm = this.prevModel.get(o); still = !!pm && pm.equals(o.matrixWorld); }
        if (!still && (o.userData.velMat || !(!mat || Array.isArray(mat) || masked || (mat.transparent && !mat.alphaTest) || mat.isShaderMaterial || mat.blending === THREE.AdditiveBlending || o.userData.noVelocity))) {
          R.mat = mat; R.vm = this.velMaterialFor(o); R.obr = Object.prototype.hasOwnProperty.call(o, 'onBeforeRender') ? o.onBeforeRender : undefined;
          o.material = R.vm; o.onBeforeRender = R.fn;
        }
      }
      swapped.push(R);
    });
    scene.traverseVisible(visit);
    for (const R of swapped) if (!R.mat) R.o.visible = false;
    const oldClear = renderer.getClearColor(this._cc || (this._cc = new THREE.Color())), oldAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.velRT); renderer.setClearColor(0x000000, 0); renderer.clear();
    renderer.render(scene, this.camera);
    renderer.setClearColor(oldClear, oldAlpha);
    for (const R of swapped) { const o = R.o; if (R.mat) { o.material = R.mat; if (R.obr === undefined) delete o.onBeforeRender; else o.onBeforeRender = R.obr; } else o.visible = true; }
    scene.background = bg; scene.fog = fog;
    // ---- 2. combine with depth-weighted camera velocity
    const cu = this.combQuad.material.uniforms;
    cu.tVel.value = this.velRT.texture; cu.tDepth.value = this.velRT.depthTexture;
    cu.uUseScene.value = useScene ? 1 : 0; cu.tScene.value = useScene ? this.sceneDepth() : null;
    this.invCurVP.copy(this.curVP).invert(); cu.uInvVP.value.copy(this.invCurVP); cu.uPrevVP.value.copy(this.prevVP);
    cu.uCamPos.value.setFromMatrixPosition(this.camera.matrixWorld);
    cu.uStrength.value = this.strength; cu.uShutter.value = this.scale; cu.uCamScale.value = this.cameraStrength;
    renderer.setRenderTarget(this.velC); this.combQuad.render(renderer);
    // ---- 3. tile max + neighbour max
    this.tileQuad.material.uniforms.tVel.value = this.velC.texture; renderer.setRenderTarget(this.tileRT); this.tileQuad.render(renderer);
    this.nbQuad.material.uniforms.tTile.value = this.tileRT.texture; renderer.setRenderTarget(this.nbRT); this.nbQuad.render(renderer);
    // ---- 4. reconstruction
    const u = this.blurQuad.material.uniforms; u.tColor.value = readBuffer.texture; u.tVel.value = this.velC.texture; u.tNb.value = this.nbRT.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.blurQuad.render(renderer);
    // ---- remember this frame
    this.prevVP.copy(this.curVP); this.first = false;
    for (const R of swapped) { const o = R.o; if (!o.isMesh) continue; let m = this.prevModel.get(o); if (!m) { m = new THREE.Matrix4(); this.prevModel.set(o, m); } m.copy(o.matrixWorld); }
    this._fr = (this._fr || 0) + 1;
    for (const [sk, tex] of this.prevBones) { tex.image.data.set(sk.boneTexture.image.data); tex.needsUpdate = true; }
  }
  reset() { this.first = true; }   // camera cut / teleport: no blur this frame
}
