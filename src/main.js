import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { LungeBeam } from './lunge.js';
import { DebugViews, DEBUG_VIEW_MODES } from './debugview.js';
import { VolumetricLightPass } from './volumetric.js';
import { loadCharacter, SSS, cutoutFor, needsCut } from './character.js';
import { SplitterFlame } from './splitterflame.js';
import { loadHuman } from './human.js';
import { setTextureUploader, texturesSettled } from './texload.js';
import { discoverFrame, compileRecords, programsReady } from './prewarm.js';
import { PhotoMode } from './photomode.js';
import { Combat, READY } from './combat.js';
import { Arena, ARENA_C, ARENA_R } from './arena.js';
import { BossModel } from './boss.js';
import { Arbiter } from './bossai.js';
import { THEME, GHOST_GLSL, gv } from './theme.js';
import { Spirit } from './spirit.js';
import { SSSPass } from './sss.js';
import { MOBILE } from './platform.js';
import { TouchControls } from './touch.js';
import { ContactShadowPass, applyContactShadows, SSCS } from './sscs.js';
import { GPUParticles } from './gpuparticles.js';
import { Berserk } from './berserk.js';
import { Ascension, loadAscendClips } from './transform.js';
import { Afterimages } from './afterimage.js';
import { BladeBuff } from './bladebuff.js';
import { ScorchField, applyScorchToMaterial, loadCharTextures, CHAR_TEX } from './scorchfield.js';
import { BladeContact } from './contact.js';
import { VolumeFire, VolumePass } from './volume.js';
import { Music } from './music.js';
import { FogWallPass } from './fogwall.js';
import { TempleBraziers } from './braziers.js';
import { OccLens } from './occlusion.js';
import { FIRE_T } from './brazierfx.js';
import { BladeFire } from './bladefire.js';
import { BloodField, applyBloodToMaterial } from './blood.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { loadAnimLib, Clip } from './anim.js';
import { loadJumpClips } from './moves.js';
import { Input } from './input.js';
import { World, MAP } from './world.js';
import { Player } from './player.js';
import { Skirt } from './skirt.js';
import { Weapons } from './weapons.js';
import { DeathDrop } from './deathdrop.js';
import { DISTORT_SCENE, DIST_DEPTH, TRAIL_DEPTH } from './fx.js';
import { FX } from './fx.js';
import { CameraRig } from './camera.js';
import { HUD } from './hud.js';
import { MotionBlurPass } from './motionblur.js';
import { RadialBurstPass } from './radialburst.js';
import { FilmGrade, filmUniforms, FILM_GLSL } from './filmgrade.js';
import { AudioEngine } from './audio.js';
import { installAudioHooks } from './audiohooks.js';
import { XSkill } from './xskill.js';
import { Sky, SkyPrePass } from './sky.js';

// Spotlights with no visible edge: three's falloff is a smoothstep across the penumbra, which still reads as a disc on
// the floor. Raising it to ~2.2 gives a gaussian-like pool - flat in the middle, a long soft tail, no ring.
THREE.ShaderChunk.lights_pars_begin = THREE.ShaderChunk.lights_pars_begin.replace(
  'return smoothstep( coneCosine, penumbraCosine, angleCosine );',
  'float t = clamp( ( 1.0 - angleCosine ) / max( 1.0 - coneCosine, 1e-4 ), 0.0, 1.0 ); return exp( -t * 4.6 ) * ( 1.0 - smoothstep( 0.7, 1.0, t ) );');
// ^ gaussian over the cone (t ~ normalised angle squared): peak only at the very centre, ~50% a third of the way out,
//   ~5% two thirds out, reaching zero smoothly at the edge - no flat top, no shoulder, no visible circle
// Effect lights as small sphere lights: closer than ~0.35 m the falloff stops growing. A punctual light a few cm from a
// polished surface (hit sparks and spell flashes spawned ON the boss's chest armour) otherwise gives values in the
// hundreds of thousands - past half-float range, so a block of pixels stored as Inf and came out as a black square.
THREE.ShaderChunk.lights_pars_begin = THREE.ShaderChunk.lights_pars_begin.replace(
  'float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );',
  'float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.12 );');
// and every lit surface writes a finite colour inside half-float range (NaN -> 0, overflow -> bright but finite)
THREE.ShaderChunk.opaque_fragment = THREE.ShaderChunk.opaque_fragment.replace(
  'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
  'outgoingLight = min( max( outgoingLight, vec3( 0.0 ) ), vec3( 30000.0 ) ); gl_FragColor = vec4( outgoingLight, diffuseColor.a );');

const params = new URLSearchParams(location.search);
// (24 Dec 13:03) the phone profile (platform.js): no GTAO, volumetric light, motion blur or contact shadows, a 2048
// shadow map, no MSAA, CSS-pixel resolution with dynamic scaling aimed at 30 fps, touch controls (touch.js)
if (MOBILE) for (const [k, v] of [['noao', ''], ['novol', ''], ['nomb', ''], ['nosscs', ''], ['drs', '']]) if (!params.has(k)) params.set(k, v);
if (MOBILE && !params.has('shadowres')) params.set('shadowres', '2048');
const loading = document.getElementById('loading');
window.__loadT = {}; const __t0 = performance.now();
// what the load is doing now, shown under the loading bar (each mark = a stage finished -> name the next one)
const LOAD_NEXT = { character: 'loading animation library + clips', anims: 'building world, blood field, fx, player', 'pre-boss': 'loading boss model + ai',
  boss: 'compiling shaders (scene materials)', 'warm-start': 'decoding + uploading textures', textures: 'linking shader programs (gpu driver)', compiled: 'rendering warm-up frames (post passes, shadows)',
  rendered: 'baking foot-placement tables', feet: 'decoding audio atlases', audio: 'waiting for stable frame times', done: 'ready' };
const setDetail = (s) => { const e = document.getElementById('load-detail'); if (e) e.textContent = s; };
const mark = (k) => { window.__loadT[k] = Math.round(performance.now() - __t0); if (LOAD_NEXT[k]) { let t = LOAD_NEXT[k]; try { const i = renderer.info; if (['boss', 'warm-start', 'textures', 'compiled'].includes(k)) t += ` · ${i.programs.length} programs · ${i.memory.textures} textures`; } catch (e) {} setDetail(t); } };
// any failure during load is shown on the loading screen (never a silent hang)
addEventListener('error', (e) => { const el = document.getElementById('load-status'); if (el && document.getElementById('loading')) { el.style.textTransform = 'none'; el.textContent = 'Error: ' + (e.message || e.error); } });
addEventListener('unhandledrejection', (e) => { const el = document.getElementById('load-status'); if (el && document.getElementById('loading')) { el.style.textTransform = 'none'; el.textContent = 'Error: ' + (e.reason && e.reason.message || e.reason); } });
const setStatus = (s) => { const e = document.getElementById('load-status'); if (e) e.textContent = s; };

// ---------------------------------------------------------------- renderer
// the canvas itself is not multisampled: the scene renders into the composer's 4x MSAA target and the frame ends with SMAA
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
// Render resolution: never more than ~1440p worth of pixels however big the window / DPI (the full-res passes scale
// with pixel count), times a dynamic scale that drops when frames run long and recovers when there is headroom.
const PIX_BUDGET = 3.7e6; let renderScale = 1;
// native resolution: one rendered pixel per screen pixel (4K renders 4K). ?lowres = 1 css px; ?drs = dynamic resolution
// (off by default - it upscaled and blurred the image); ?pr=<x> forces a pixel ratio for tests
function targetPR() { if (params.has('pr')) return +params.get('pr'); const base = params.has('lowres') || MOBILE ? 1 : devicePixelRatio; return Math.max(0.4, base * renderScale); }
renderer.setPixelRatio(targetPR());
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
setTextureUploader(renderer);   // every texture is uploaded the moment its off-thread decode finishes (texload.js)

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07090d);
scene.fog = new THREE.FogExp2(0x0a0d12, 0.011);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.09;
// (user 23 Dec 12:51) the flat gradient dome is replaced by the physically based sky (sky.js: atmosphere, moon, stars,
// volumetric clouds, time of day), created below once the lights exist

const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.05, 600);
const sun = new THREE.DirectionalLight(0xa8bcdc, 1.35);   // cool midnight moonlight
sun.castShadow = true; { const M = Math.min(+(params.get('shadowres') || 8192), renderer.capabilities.maxTextureSize || 4096); /* ?shadowres=: dev/headless memory only */ sun.shadow.mapSize.set(M, M); } sun.shadow.bias = -0.00015; sun.shadow.normalBias = 0.012;
// The moon's shadow camera: 128 m square around the player (texel-snapped, below), placed 220 m up-light so every
// caster on the map (the 22 m temple walls throw ~60 m shadows under the low hub moon) is always inside its depth range:
// nothing pops in or out as you walk. Bias is in depth-buffer units, scaled to keep ~2.5 cm in metres.
const SUN_DIST = 220; const SC = sun.shadow.camera; SC.left = -64; SC.right = 64; SC.top = 64; SC.bottom = -64; SC.near = 1; SC.far = SUN_DIST + 150;
sun.shadow.bias = -0.025 / (SC.far - SC.near); sun.shadow.normalBias = 0.017;
scene.add(sun, sun.target);
// the whole map's bounds (x0, y0, z0, x1, y1, z1): terrace + temple + sanctum, incl. the outer ground's visible ring
const MAP_BOX = [MAP.X0 - 92, -8, ARENA_C.z - 64, MAP.X0 + 92, 32, 98];
const hemi = new THREE.HemisphereLight(0x4a5a7a, 0x0c0d10, 0.12); scene.add(hemi);
const rim = new THREE.DirectionalLight(0x8a9ab8, 0.55); rim.position.set(-20, 10, -25); scene.add(rim);
// focus light: a soft overhead spot that follows the character and pulls the eye to them
const focus = new THREE.SpotLight(0xffffff, 120, 18, 0.95, 1.0, 2)   // wide cone, full penumbra: a soft pool with no visible edge;
focus.castShadow = true; focus.shadow.mapSize.set(1024, 1024); focus.shadow.bias = -0.0004; focus.shadow.normalBias = 0.02; focus.shadow.radius = 4;
scene.add(focus, focus.target);

const _pr = renderer.getPixelRatio();
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth * _pr, innerHeight * _pr, { type: THREE.HalfFloatType, samples: MOBILE ? 0 : 4 }));   // MSAA scene buffer (alpha-to-coverage on cutouts)
const sscsPass = new ContactShadowPass(scene, camera, { sun, spot: focus }); sscsPass.enabled = !params.has('nosscs'); SSCS.uSSCSOn.value = sscsPass.enabled ? 1 : 0;
sscsPass.setSize(innerWidth * _pr, innerHeight * _pr); composer.addPass(sscsPass);   // screen-space contact shadows (feeds the material lighting)
composer.addPass(new RenderPass(scene, camera));
const sssPass = new SSSPass(scene, camera); composer.addPass(sssPass);   // screen-space subsurface scattering (world-space profile)
const _skinDist = new THREE.Vector3(0.0032, 0.0013, 0.0008), _skinTint = new THREE.Color(1.0, 0.36, 0.22);   // human skin scatter profile (m) + transmitted tint
const gtao = new GTAOPass(scene, camera, innerWidth, innerHeight);
gtao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 16, distanceFallOff: 1.0 });
gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
gtao.blendIntensity = 0.85; gtao.enabled = !params.has('noao');
// (perf) the AO itself (16-sample GTAO + 16-tap Poisson denoise) runs at HALF resolution - it was the single most
// expensive pass (~6 ms at 1440p). The normal/depth prepass stays full resolution (it is the depth buffer every later
// effect reads), the denoise radius is halved in texels (same footprint on screen), and the blend does a joint-bilateral
// upsample against the full-res depth, so contact edges stay crisp (no AO halo across silhouettes). ?aofull: old path.
const AO_HALF = !params.has('aofull');
if (AO_HALF) {
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 3, rings: 2, samples: 16 });
  const gSet = gtao.setSize.bind(gtao);
  gtao.setSize = (w, h) => { gSet(w, h); const hw = Math.max(4, Math.ceil(w / 2)), hh = Math.max(4, Math.ceil(h / 2));
    gtao.gtaoRenderTarget.setSize(hw, hh); gtao.pdRenderTarget.setSize(hw, hh); gtao.gtaoMaterial.uniforms.resolution.value.set(hw, hh); gtao.pdMaterial.uniforms.resolution.value.set(hw, hh);
    gtao.blendMaterial.uniforms.uHalf.value.set(hw, hh); };
  const BU = gtao.blendMaterial.uniforms; BU.tDepth = { value: null }; BU.uHalf = { value: new THREE.Vector2(4, 4) }; BU.uNF = { value: new THREE.Vector2(0.05, 600) };
  gtao.blendMaterial.fragmentShader = `uniform float intensity; uniform sampler2D tDiffuse, tDepth; uniform vec2 uHalf, uNF; varying vec2 vUv;
    float lz(vec2 uv){ float z = texture2D(tDepth, uv).r * 2.0 - 1.0; return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - z * (uNF.y - uNF.x)); }
    void main(){
      vec2 hp = vUv * uHalf - 0.5, b = floor(hp), f = hp - b; float dc = lz(vUv);
      vec4 acc = vec4(0.0); float ws = 0.0;
      for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i - (i / 2) * 2), float(i / 2)); vec2 uv = (b + o + 0.5) / uHalf;
        float bw = (o.x > 0.5 ? f.x : 1.0 - f.x) * (o.y > 0.5 ? f.y : 1.0 - f.y);
        float w = bw / (1e-3 + abs(lz(uv) - dc) / dc * 40.0) + 1e-5 * bw;
        acc += texture2D(tDiffuse, uv) * w; ws += w; }
      vec4 texel = acc / ws;
      gl_FragColor = vec4(mix(vec3(1.), texel.rgb, intensity), texel.a); }`;
  gtao.blendMaterial.needsUpdate = true;
  const gR = gtao.render.bind(gtao);
  gtao.render = (r, w, rb, dt, m) => { BU.tDepth.value = gtao.depthTexture; BU.uNF.value.set(camera.near, camera.far); return gR(r, w, rb, dt, m); };
}
composer.addPass(gtao);
// volumetric lighting: the key spotlight (with its shadows), pooled lights and the holy beam scattering in the haze
const volLight = new VolumetricLightPass(camera, gtao.depthTexture, { spot: focus, poolLights: [], sun }); volLight.enabled = !params.has('novol'); composer.addPass(volLight);
// GTAO's depth/normal prepass is the depth buffer every later effect reads (AO, soft particles, volumes, distortion, flare
// occlusion). A global override material would draw cutout surfaces as solid sheets, so the gaps between the skirt strands
// would occlude what is behind them (the AO / contact-shadow halo). Render it per object instead: cutout materials get a
// variant that discards exactly like the shaded pass, and translucent effects (afterimages, trails, particles) are left out entirely.
{
  const _swap = [];
  gtao.renderOverride = function (renderer, overrideMaterial, renderTarget, clearColor, clearAlpha) {
    renderer.getClearColor(this.originalClearColor);
    const oa = renderer.getClearAlpha(), oac = renderer.autoClear;
    renderer.setRenderTarget(renderTarget); renderer.autoClear = false;
    clearColor = overrideMaterial.clearColor || clearColor; clearAlpha = overrideMaterial.clearAlpha || clearAlpha;
    if (clearColor !== undefined && clearColor !== null) { renderer.setClearColor(clearColor); renderer.setClearAlpha(clearAlpha || 0.0); renderer.clear(); }
    _swap.length = 0;
    this.scene.traverseVisible((o) => {
      const m = o.material; if (!m || Array.isArray(m) || !(o.isMesh || o.isPoints || o.isLine)) return;
      if (m.transparent || o.userData.noPrepass || m.colorWrite === false || m.depthWrite === false || o.isPoints || o.isLine) { _swap.push(o, m, 1); o.visible = false; return; }
      _swap.push(o, m, 0);
      o.material = needsCut(m) ? cutoutFor(overrideMaterial, m) : overrideMaterial;
    });
    renderer.render(this.scene, this.camera);
    for (let i = 0; i < _swap.length; i += 3) { const o = _swap[i]; if (_swap[i + 2]) o.visible = true; else o.material = _swap[i + 1]; }
    renderer.autoClear = oac; renderer.setClearColor(this.originalClearColor); renderer.setClearAlpha(oa);
  };
}
// (perf) GTAO's own overrideVisibility()/restoreVisibility() walk the WHOLE scene (every bone, hidden or not) twice a
// frame through a Map just to hide points/lines - renderOverride above already leaves those out: no-ops
gtao.overrideVisibility = gtao.restoreVisibility = () => {};
// (perf) one opaque depth prepass per frame instead of two: the contact-shadow pass (first in the chain) renders the
// GTAO normal/depth prepass and traces against its depth; GTAO then skips its own. ?sscsold: separate half-res prepass.
if (!params.has('sscsold')) {
  let gbufDone = false;
  sscsPass.prepass = (r) => { if (!gtao.enabled) return null;
    gtao.renderOverride(r, gtao.normalMaterial, gtao.normalRenderTarget, 0x7777ff, 1.0); gbufDone = true; return gtao.depthTexture; };
  const gR3 = gtao.render.bind(gtao);
  gtao.render = (...a) => { gtao._renderGBuffer = !gbufDone; gbufDone = false; try { return gR3(...a); } finally { gtao._renderGBuffer = true; } };
}
const fire = new VolumeFire(renderer, undefined, { emitLift: 0.9 });
// heat-haze refraction from sword trails: trails write a height field at half resolution, and the frame is
// refracted through its gradient with a slight chromatic split (like modern action-RPG slash distortion)
const distRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
const distortPass = new (class extends Pass {
  constructor() { super(); this.q = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { tColor: { value: null }, tH: { value: distRT.texture }, uTexel: { value: new THREE.Vector2() }, uAmt: { value: 0.0035 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tColor, tH; uniform vec2 uTexel; uniform float uAmt; varying vec2 vUv;
      void main(){
        vec2 g = texture2D(tH, vUv).rg;
        vec2 off = g * uAmt;
        gl_FragColor = texture2D(tColor, vUv - off); }` })); }
  render(r, w, rb) {
    if (!DISTORT_SCENE.children.some((m) => m.geometry.drawRange.count > 0)) { this.q.material.uniforms.uAmt.value = 0; }
    else this.q.material.uniforms.uAmt.value = 0.0035;
    const W = Math.max(4, rb.width >> 1), H = Math.max(4, rb.height >> 1);
    if (distRT.width !== W || distRT.height !== H) distRT.setSize(W, H);
    const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
    DIST_DEPTH.tDepth.value = gtao.depthTexture; DIST_DEPTH.uScreen.value.set(W, H); DIST_DEPTH.uNear.value = camera.near; DIST_DEPTH.uFar.value = camera.far;
    r.setRenderTarget(distRT); r.setClearColor(0x000000, 0); r.clear(true, false, false);
    r.render(DISTORT_SCENE, camera); r.setClearColor(cc, ca);
    const u = this.q.material.uniforms; u.tColor.value = rb.texture; u.uTexel.value.set(1 / W, 1 / H);
    r.setRenderTarget(this.renderToScreen ? null : w); this.q.render(r);
  }
})();
composer.addPass(distortPass);
const volPass = new VolumePass(fire, camera, gtao.depthTexture); composer.addPass(volPass);
const blast = new VolumeFire(renderer, new THREE.Vector3(6, 5, 6), { emitLift: 0.3, cool: 4.0 });   // fast, violent flame bursts   // explosion volume
const blastPass = new VolumePass(blast, camera, gtao.depthTexture); composer.addPass(blastPass);
// soft particles: GPU particles live in their own scene and are composited after the depth pre-pass, fading against geometry
const fxScene = new THREE.Scene();
// accumulated-field particles: every particle renders into an HDR density buffer at half resolution, which is diffused
// with a multi-scale blur and composited as one continuous luminous field - dense regions build into glowing mass,
// thin regions dissipate into haze, and no individual particle ever reads as a stick or a dot
const pOpt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
const pSharp = new THREE.WebGLRenderTarget(4, 4, pOpt), pAcc = new THREE.WebGLRenderTarget(4, 4, pOpt), pB1 = new THREE.WebGLRenderTarget(4, 4, pOpt), pB2 = new THREE.WebGLRenderTarget(4, 4, pOpt), pQ1 = new THREE.WebGLRenderTarget(4, 4, pOpt), pQ2 = new THREE.WebGLRenderTarget(4, 4, pOpt), pFlame = new THREE.WebGLRenderTarget(4, 4, pOpt);   // pFlame: crisp full-res flipbook fire
const blurMat = new THREE.ShaderMaterial({ uniforms: { tIn: { value: null }, uDir: { value: new THREE.Vector2() } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D tIn; uniform vec2 uDir; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tIn, vUv) * 0.2270270270;
      c += (texture2D(tIn, vUv + uDir * 1.3846153846) + texture2D(tIn, vUv - uDir * 1.3846153846)) * 0.3162162162;
      c += (texture2D(tIn, vUv + uDir * 3.2307692308) + texture2D(tIn, vUv - uDir * 3.2307692308)) * 0.0702702703;
      gl_FragColor = c; }` });
const compMat = new THREE.ShaderMaterial({ uniforms: { tScene: { value: null }, tA: { value: null }, tB: { value: null }, tC: { value: null }, tS: { value: null }, tF: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D tScene, tA, tB, tC, tS, tF; varying vec2 vUv;
    void main(){
      vec4 base = texture2D(tScene, vUv);
      // density field: a little of the raw accumulation for definition, mostly the diffused field for soft mass
      vec4 a = texture2D(tA, vUv), b = texture2D(tB, vUv), c = texture2D(tC, vUv);
      vec4 sh = texture2D(tS, vUv);   // crisp streaks (kind 8): sharp, with only a faint halo from the field
      vec3 f = a.rgb * 0.45 + b.rgb * 0.8 + c.rgb * 0.55 + sh.rgb * 1.3;
      float cov = clamp(a.a * 0.45 + b.a * 0.6 + c.a * 0.2, 0.0, 0.95);   // premultiplied coverage: dark streaks darken the scene
      // soft-saturating response: thin haze stays faint, dense streams build to a hot glow without clipping
      vec3 g = f / (1.0 + dot(f, vec3(0.1)));
      vec4 fl = texture2D(tF, vUv);   // flipbook fire: crisp, premultiplied (emission + a little smoke coverage), over the field
      gl_FragColor = vec4((base.rgb * (1.0 - cov) + g) * (1.0 - clamp(fl.a, 0.0, 0.9)) + fl.rgb, base.a); }` });
const pQuad = new FullScreenQuad(blurMat), cQuad = new FullScreenQuad(compMat);
const particlePass = new (class extends Pass { constructor(){ super(); this.needsSwap = true; }
  render(r, w, rb) {
    const W = Math.max(4, rb.width >> 1), H = Math.max(4, rb.height >> 1);
    if (pAcc.width !== W || pAcc.height !== H) { pAcc.setSize(W, H); pSharp.setSize(rb.width, rb.height); pFlame.setSize(rb.width, rb.height); pB1.setSize(W >> 1, H >> 1); pB2.setSize(W >> 1, H >> 1); pQ1.setSize(W >> 2, H >> 2); pQ2.setSize(W >> 2, H >> 2); }
    const m = fx.gp.mat.uniforms; m.tDepth.value = gtao.depthTexture; m.uScreen.value.set(W, H); m.uNear.value = camera.near; m.uFar.value = camera.far;
    TRAIL_DEPTH.tTDepth.value = gtao.depthTexture; TRAIL_DEPTH.uTScreen.value.set(W, H); TRAIL_DEPTH.uTNear.value = camera.near; TRAIL_DEPTH.uTFar.value = camera.far;
    const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
    const FL = fx.gp.flames, fm = fx.gp.flameMat.uniforms; FL.visible = false;
    const BF = fx.bladeFire && fx.bladeFire.enabled !== false ? fx.bladeFire : null; if (fx.bladeFire && !BF) { fx.bladeFire.body.mesh.visible = fx.bladeFire.licks.mesh.visible = false; } if (BF) { BF.prepare(); BF.body.mesh.visible = true; BF.licks.mesh.visible = false; }   // blade fire: soft body in the field, sharp licks in the flame pass
    r.setClearColor(0x000000, 0); r.setRenderTarget(pAcc); r.clear(true, false, false); m.uSharp.value = 0; r.render(fxScene, camera);
    if (BF) BF.body.mesh.visible = false;
    // crisp pass at full resolution: motion-stretched streaks stay sharp lines instead of diffusing into haze
    m.uScreen.value.set(rb.width, rb.height); r.setRenderTarget(pSharp); r.clear(true, false, false); m.uSharp.value = 1; r.render(fxScene, camera); m.uSharp.value = 0; m.uScreen.value.set(W, H);
    // flipbook fire alone, crisp at full resolution
    fm.tDepth.value = gtao.depthTexture; fm.uScreen.value.set(rb.width, rb.height); fm.uNear.value = camera.near; fm.uFar.value = camera.far;
    if (BF) BF.licks.mesh.visible = true;
    FL.visible = true; fx.gp.points.visible = false; r.setRenderTarget(pFlame); r.clear(true, false, false); r.render(fxScene, camera); fx.gp.points.visible = true;
    if (BF) BF.body.mesh.visible = true;
    r.setClearColor(cc, ca);
    const blur = (src, tmp, dst, px) => {
      pQuad.material = blurMat; blurMat.uniforms.tIn.value = src.texture; blurMat.uniforms.uDir.value.set(px / src.width, 0); r.setRenderTarget(tmp); pQuad.render(r);
      blurMat.uniforms.tIn.value = tmp.texture; blurMat.uniforms.uDir.value.set(0, px / tmp.height); r.setRenderTarget(dst); pQuad.render(r);
    };
    blur(pAcc, pB2, pB1, 1.0);   // quarter res: soft body
    blur(pB1, pQ2, pQ1, 1.5);    // eighth res: wide luminous haze
    compMat.uniforms.tScene.value = rb.texture; compMat.uniforms.tA.value = pAcc.texture; compMat.uniforms.tB.value = pB1.texture; compMat.uniforms.tC.value = pQ1.texture; compMat.uniforms.tS.value = pSharp.texture; compMat.uniforms.tF.value = pFlame.texture;
    r.setRenderTarget(this.renderToScreen ? null : w); cQuad.render(r);
  } })();
composer.addPass(particlePass);
const mblur = new MotionBlurPass(scene, camera, renderer, { strength: 1.2, cameraStrength: 0.6 });
mblur.enabled = !params.has('nomb');
// (perf 18:24) the still world's depth for the velocity pass: the frame's shared opaque prepass (?mbold: draw everything)
if (!params.has('mbold')) mblur.sceneDepth = () => (gtao.enabled && sscsPass.enabled ? gtao.depthTexture : null);
composer.addPass(mblur);
// NaN / Inf kill before bloom: one bad pixel otherwise spreads through the bloom mip chain into a white square
const NANKILL = { uniforms: { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2(1 / (innerWidth * renderer.getPixelRatio()), 1 / (innerHeight * renderer.getPixelRatio())) } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  // a non-finite / overflowing pixel is repaired from its finite neighbours (not painted black), so nothing downstream
  // (SSS / AO blurs, bloom mips) can ever grow it into a square
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uTexel; varying vec2 vUv;
    bool isnan4(vec4 c){ return any(bvec4(c.r != c.r, c.g != c.g, c.b != c.b, c.a != c.a)); }
    bool bad(vec4 c){ return isnan4(c) || any(greaterThan(abs(c.rgb), vec3(6e4))); }
    void main(){ vec4 c = texture2D(tDiffuse, vUv); if (!bad(c)) { gl_FragColor = max(c, vec4(0.0)); return; }
      // overflow (Inf / huge, no NaN): it is a hot highlight - keep it bright and finite, never black
      if (!isnan4(c)) { gl_FragColor = vec4(clamp(c.rgb, vec3(0.0), vec3(3e4)), 1.0); return; }
      // NaN: average the finite neighbours, searching wider rings (1.5, 4, 10, 24 px) before giving up
      vec4 acc = vec4(0.0); float n = 0.0;
      for (int r = 0; r < 4; r++) { float rad = r == 0 ? 1.5 : r == 1 ? 4.0 : r == 2 ? 10.0 : 24.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { if (x == 0 && y == 0) continue;
          vec4 q = textureLod(tDiffuse, vUv + vec2(float(x), float(y)) * uTexel * rad, 0.0); if (!isnan4(q)) { acc += clamp(q, vec4(0.0), vec4(3e4)); n += 1.0; } }
        if (n > 0.0) break; }
      gl_FragColor = n > 0.0 ? acc / n : vec4(0.0, 0.0, 0.0, 1.0); }` };
const nanKill = new ShaderPass(NANKILL);
const nanKillEarly = new ShaderPass(NANKILL);   // right after the scene render, before SSS / AO / blur passes
composer.addPass(nanKill);
composer.insertPass(nanKillEarly, composer.passes.findIndex((q) => q instanceof RenderPass) + 1);
// (perf) the SSS composite right after the scene render is the first reader of the scene colour: it does the same
// repair on its fetch, so the separate full-res early pass (~0.35 ms at 1440p) is dropped. ?nanold: the separate pass.
if (!params.has('nanold') && composer.passes.indexOf(sssPass) === composer.passes.indexOf(nanKillEarly) + 1) {
  nanKillEarly.enabled = false; sssPass.comp.material.defines = { NANFIX: '' }; sssPass.comp.material.needsUpdate = true; }
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.36, 0.62, 0.72); composer.addPass(bloom);
// (user 15:24) round bloom: the composite read its small mips with plain bilinear filtering, so the widest glows
// (fires, the moon) came out as soft SQUARES. Each mip is now read with a 4-tap cubic B-spline (smooth, round).
{ const cm = bloom.compositeMaterial;
  cm.fragmentShader = cm.fragmentShader.replace('float lerpBloomFactor', `vec4 bsp(sampler2D t, vec2 uv){
      vec2 sz = vec2(textureSize(t, 0)), p = uv * sz - 0.5, f = fract(p), i = floor(p);
      vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
      vec2 g0 = w0 + w1, g1 = w2 + w3, h0 = (w1 / g0) - 1.0 + i + 0.5, h1 = (w3 / g1) + 1.0 + i + 0.5;
      return (texture2D(t, vec2(h0.x, h0.y) / sz) * g0.x + texture2D(t, vec2(h1.x, h0.y) / sz) * g1.x) * g0.y
           + (texture2D(t, vec2(h0.x, h1.y) / sz) * g0.x + texture2D(t, vec2(h1.x, h1.y) / sz) * g1.x) * g1.y; }
    float lerpBloomFactor`);
  for (let k = 1; k <= 5; k++) cm.fragmentShader = cm.fragmentShader.replace('texture2D(blurTexture' + k + ', vUv)', 'bsp(blurTexture' + k + ', vUv)');
  cm.needsUpdate = true; }   // (12:51) a little softer and wider than before (the moon, fires, effects)
// (user 15:37) still square: three's separable blur stops its Gaussian at ONE sigma (the edge tap still weighs 60 %),
// so each mip's glow has a hard box support - a hot point (the stair braziers' fire) shows it as a soft square.
// Same sigma (a touch tighter), taps out to ~2.6 sigma: the tails fall off to nothing and the glow is round.
{ const radii = [3, 5, 7, 9, 11];
  bloom.separableBlurMaterials.forEach((old, i) => {
    const sg = radii[i] * 0.85, R = Math.ceil(sg * 2.6) + 1, m = bloom.getSeperableBlurMaterial(R);
    m.uniforms.gaussianCoefficients.value = Array.from({ length: R }, (_, k) => Math.exp(-0.5 * k * k / (sg * sg)));
    m.uniforms.invSize = old.uniforms.invSize;   // same uniform object, so setSize keeps updating it
    bloom.separableBlurMaterials[i] = m; old.dispose(); }); }
const outputPass = new OutputPass(); composer.addPass(outputPass);
// (perf) the tone map + sRGB encode (OutputPass) is folded into the grade below (one full-res HalfFloat read + write less,
// ~0.35 ms at 1440p): the grade tone-maps each of its three chromatic-aberration taps itself, exactly as OutputPass would
// have. ?outold: the separate OutputPass.
// final grade: film-print look (filmgrade.js), very slight lateral chromatic aberration, slight aspect-correct vignette,
// fine grain + dither (no visible ring / banding)
const film = new FilmGrade(renderer, params);
const gradePass = new ShaderPass({ uniforms: { ...filmUniforms, uThemeRed: { value: 0 }, uGlow0: { value: new THREE.Vector4() }, uGlow1: { value: new THREE.Vector4() }, tDiffuse: { value: null }, uStrength: { value: 0.3 }, uCA: { value: 0.0018 }, uTime: { value: 0 }, uPulse: { value: 0 }, uFlash: { value: 0 },
    tDepth: { value: null }, uNear: { value: 0.05 }, uFar: { value: 600 }, uAspect: { value: 1 }, uEye0: { value: new THREE.Vector4() }, uEye1: { value: new THREE.Vector4() }, uEyeBurst: { value: 0 }, uEyeCore: { value: 1 }, uEyeLen: { value: 1 }, uEyeCyan: { value: 0 }, uEyeReady: { value: 0 }, uEyeFlash: { value: 0 }, uEyeSize: { value: 0.06 }, uDark: { value: 0 }, uBurst: { value: new THREE.Vector4() } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `#include <packing>
    ${FILM_GLSL}
    #ifndef TONE_MAPPING
    #include <tonemapping_pars_fragment>
    #endif
    // OutputShader's tone map + transfer (defines mirrored from OutputPass in main.js); identity without FUSED_OUTPUT
    vec4 outp(vec4 c){
      #ifdef FUSED_OUTPUT
        #ifdef AGX_TONE_MAPPING
          c.rgb = AgXToneMapping(c.rgb);
        #elif defined( ACES_FILMIC_TONE_MAPPING )
          c.rgb = ACESFilmicToneMapping(c.rgb);
        #elif defined( NEUTRAL_TONE_MAPPING )
          c.rgb = NeutralToneMapping(c.rgb);
        #elif defined( LINEAR_TONE_MAPPING )
          c.rgb = LinearToneMapping(c.rgb);
        #elif defined( REINHARD_TONE_MAPPING )
          c.rgb = ReinhardToneMapping(c.rgb);
        #elif defined( CINEON_TONE_MAPPING )
          c.rgb = CineonToneMapping(c.rgb);
        #endif
        #ifdef SRGB_TRANSFER
          c = sRGBTransferOETF(c);
        #endif
      #endif
      return c; }
    uniform sampler2D tDiffuse; uniform float uStrength; uniform float uCA; uniform float uTime; uniform float uPulse; uniform float uFlash; varying vec2 vUv;
    uniform sampler2D tDepth; uniform float uNear, uFar, uAspect, uEyeBurst, uEyeCore, uEyeLen, uEyeCyan, uEyeReady, uEyeSize, uEyeFlash, uDark; uniform vec4 uBurst; uniform vec4 uEye0, uEye1;   // eye: xy = screen uv, z = view distance, w = intensity
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    // per-eye occlusion: the eye is visible only where nothing in the depth buffer sits in front of it (soft, 13 taps)
    float eyeVis(vec4 e){
      if (e.w <= 0.0 || e.x < -0.1 || e.x > 1.1 || e.y < -0.1 || e.y > 1.1) return 0.0;
      float v = 0.0;
      for (int i = 0; i < 13; i++) { float a = float(i) * 2.39996; float r = sqrt(float(i) / 13.0) * 0.006;
        vec2 uv = e.xy + vec2(cos(a), sin(a)) * r * vec2(1.0 / uAspect, 1.0);
        float sz = -perspectiveDepthToViewZ(texture2D(tDepth, clamp(uv, 0.001, 0.999)).r, uNear, uFar);
        v += smoothstep(e.z - 0.05, e.z - 0.01, sz); }
      return v / 13.0; }
    // physical-ish anamorphic lens response for one bright point: hot core, bloom halo, long horizontal streak, ghosts
    uniform float uThemeRed;
    ${GHOST_GLSL}
    uniform vec4 uGlow0, uGlow1;
    // bone form eyes: a soft glowing light in each skull socket - bright core, soft halo spilling over the socket rim,
    // sized in world units (scales with distance), occluded by the depth buffer. No streaks, no ghosts: not a lens flare.
    vec3 eyeGlow(vec4 e, float vis){
      if (vis <= 0.001) return vec3(0.0);
      vec2 d = (vUv - e.xy) * vec2(uAspect, 1.0); float r = length(d) * e.z / 3.0; float I = e.w * vis;
      float a = (1.0 - uEyeReady) * (1.0 - uEyeReady), b = uEyeReady * uEyeReady;   // cyan -> red without passing through white
      return (${gv(0.2, 1.9, 2.05)} * a + vec3(1.5, 0.025, 0.012) * b) * (exp(-r * r / 0.0000022) * 1.3 + exp(-r / 0.0042) * 0.65 + exp(-r / 0.015) * 0.12) * I; }
    // glowing-eye flare (Berserk visor / bone-form 'ready'): a red-hot core (Berserk only: uEyeCore = Berserk k; in bone
    // form the cyan socket glow is the core and the red sits AROUND it, so the two never add up to white), a soft red halo
    // and a short, soft horizontal glare. The long thin anamorphic line and the white-gold heat exist only on the
    // transformation burst (uEyeBurst): a steady razor-thin line over the head bloomed into flickery white slashes.
    vec3 eyeFlare(vec4 e, float vis){
      if (vis <= 0.001) return vec3(0.0);
      vec2 d = (vUv - e.xy) * vec2(uAspect, 1.0); float r = length(d); float I = e.w * vis;
      float B = clamp(uEyeBurst, 0.0, 1.5);
      float L = (0.07 + uEyeBurst * 1.85) * uEyeLen;                                        // steady: a short glare; the burst: a long filmic streak
      float core = exp(-r * r / 0.000009) * (0.9 + 1.6 * B) * max(uEyeCore, min(B, 1.0));
      float halo = exp(-r / 0.010) * 0.42 + exp(-r / 0.045) * 0.09 + uEyeBurst * (exp(-r / 0.06) * 0.45 + exp(-r / 0.2) * 0.12);
      float rays = uEyeBurst * exp(-abs(d.y) / 0.0045) * exp(-abs(d.x) / (0.9 * uEyeLen)) * 0.9;   // transform: a long filmic anamorphic streak across the frame
      float streak = exp(-abs(d.y) / (0.0042 + 0.003 * uEyeBurst)) * exp(-pow(abs(d.x) / L, 0.8) * 3.0) * (0.45 + 1.15 * min(B, 1.0));
      float streak2 = exp(-abs(d.y) / 0.008) * exp(-abs(d.x) / (L * 0.35)) * 0.2;   // soft wider sheath
      vec2 c = vec2(0.5); vec2 g1 = c - (e.xy - c) * 0.55, g2 = c - (e.xy - c) * 1.15;
      float ghost = (smoothstep(0.03, 0.02, length((vUv - g1) * vec2(uAspect, 1.0))) * 0.05 + exp(-length((vUv - g2) * vec2(uAspect, 1.0)) / 0.04) * 0.04) * min(B, 1.0);
      vec3 hot = mix(vec3(1.0, 0.16, 0.08), vec3(1.0, 0.5, 0.36), min(B, 1.0)), red = vec3(1.0, 0.04, 0.02), deep = vec3(0.55, 0.0, 0.01);
      return (hot * core + red * (halo + streak + rays) + deep * (streak2 + ghost)) * I; }
    // Berserk ready (bone eyes): a red glint, sized by the head on screen (uEyeSize, fraction of the frame height), with
    // a faint cyan copy of the streak shifted a few px (a lens' chromatic split). The cyan is held back wherever the red
    // already is, so the two never add up to white.
    float readyLine(vec2 d, float L, float t){ return exp(-abs(d.y) / t) * exp(-pow(abs(d.x) / L, 0.9) * 3.0); }
    vec3 eyeReady(vec4 e, float vis){
      if (vis <= 0.001) return vec3(0.0);
      vec2 d = (vUv - e.xy) * vec2(uAspect, 1.0); float r = length(d), s = uEyeSize;
      float L = clamp(s * 1.5, 0.05, 0.3), t = clamp(s * 0.012, 0.0014, 0.0032);
      float red = readyLine(d, L, t) * 0.9 + exp(-r / clamp(s * 0.09, 0.005, 0.016)) * 0.3 + exp(-r / clamp(s * 0.35, 0.02, 0.07)) * 0.06;
      vec2 off = vec2(1.0, -0.55) * clamp(s * 0.07, 0.0055, 0.01);
      float fr = readyLine(d - off, L * 0.8, t) * 0.6 + readyLine(d + off * vec2(1.6, 0.8), L * 0.45, t) * 0.22;
      fr *= 1.0 - smoothstep(0.04, 0.4, red);
      return (vec3(0.78, 0.006, 0.018) * red + ${gv(0.0, 0.62, 0.95)} * fr) * e.w * vis; }   // (17:10: deeper crimson, as the tracers)
    vec3 eyeLens(vec4 e){ float vis = eyeVis(e); return uEyeReady > 0.001 ? mix(eyeFlare(e, vis), eyeReady(e, vis), uEyeReady) : eyeFlare(e, vis); }
    // the moment Berserk becomes ready: a big anamorphic streak from the eyes (3-5x the glint), then gone. It is laid
    // OVER the frame (not added), so it can never sum with the cyan into white. Occlusion: a visible eye throws the whole
    // flare; a hidden one (seen from behind) only lights the pixels the depth buffer shows to be past whatever hides it.
    // Returns x = red coverage, y = hot core right at the eye.
    float flashPast(vec2 uv, float z){ return smoothstep(z - 0.045, z - 0.005, -perspectiveDepthToViewZ(texture2D(tDepth, uv).r, uNear, uFar)); }
    vec2 eyeFlashA(vec4 e){
      if (e.w <= 0.0 || e.z <= 0.0) return vec2(0.0);
      float ev = eyeVis(e), f = uEyeFlash, s = uEyeSize;
      vec2 px = vec2(0.0009 / uAspect, 0.0009);   // 5 taps: a soft silhouette edge
      float past = (flashPast(vUv, e.z) * 2.0 + flashPast(vUv + px, e.z) + flashPast(vUv - px, e.z) + flashPast(vUv + px * vec2(1.0, -1.0), e.z) + flashPast(vUv - px * vec2(1.0, -1.0), e.z)) / 6.0;
      float m = mix(past, 1.0, smoothstep(0.05, 0.6, ev));
      vec2 d = (vUv - e.xy) * vec2(uAspect, 1.0); float r = length(d);
      float L = clamp(s * 1.5, 0.08, 0.3) * (1.0 + 3.0 * f), t = clamp(s * 0.012, 0.0016, 0.0032) * (1.0 + 1.4 * f);
      float a = exp(-abs(d.y) / t) * exp(-pow(abs(d.x) / L, 0.9) * 2.6) + exp(-abs(d.y) / (t * 5.0)) * exp(-abs(d.x) / (L * 0.45)) * 0.25
        + exp(-r / clamp(s * 0.14, 0.009, 0.024)) * 0.45;
      float c = clamp(s * 0.035, 0.0035, 0.009);
      float core = exp(-dot(d * vec2(0.7, 1.0), d * vec2(0.7, 1.0)) / (c * c)) + exp(-abs(d.y) / (t * 0.6)) * exp(-abs(d.x) / (c * 3.0)) * 0.45;
      return vec2(a, core) * f * m; }
    void main(){ vec2 d = (vUv - 0.5) * vec2(1.0, 0.82);
      // lateral CA: red out / blue in along the radius, ~uCAPx px at the corners at 1440p (r^2: zero at the centre),
      // plus the hit-reactive kick (uCA, from fx.post.ca). Sub-pixel, bilinear: a fringe, never a doubled image.
      vec2 res = vec2(textureSize(tDiffuse, 0)), q = (vUv - 0.5) * vec2(res.x / res.y, 1.0); float rn2 = dot(q, q) / dot(vec2(res.x / res.y, 1.0) * 0.5, vec2(res.x / res.y, 1.0) * 0.5);
      vec2 off = (vUv - 0.5) * rn2 * uCAPx * (res.y / 1440.0) / length(res * 0.5) + (vUv - 0.5) * dot(d, d) * uCA * 8.0;
      vec4 c = outp(texture2D(tDiffuse, vUv)); c.r = outp(texture2D(tDiffuse, vUv + off)).r; c.b = outp(texture2D(tDiffuse, vUv - off)).b;
      { float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)); c.rgb = max(mix(vec3(l), c.rgb, 1.18), 0.0); }   // gentle saturation after AgX
      c.rgb = filmLook(c.rgb);   // film print emulation (Off = the AgX look as before)
      c.rgb += (h(gl_FragCoord.xy + uTime) - 0.5) * 0.018 * (1.0 - dot(c.rgb, vec3(0.33)));
      // slight vignette: round (aspect-correct), uVig darkening at the corners, ~2/3 of it at the side edges' middle;
      // applied before the dither below, so no banding. uPulse (power pulse) still deepens the edges as before.
      float v = (1.0 - uVig * pow(rn2, 1.25)) * (1.0 - uPulse * 0.45 * smoothstep(0.0, 1.0, pow(dot(d, d) * 2.2, 1.35)));
      c.rgb *= v;
      { float L = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)); vec3 hc = max((c.rgb - 0.22) * (1.0 + 0.45 * uDark) + 0.22, 0.0); c.rgb = mix(c.rgb, hc * (1.0 - 0.3 * uDark * (1.0 - smoothstep(0.3, 1.0, L))), uDark); }   // charge: the world dims a little and the contrast hardens as power builds
      // power pulse: the world drains toward blood red at the edges while energy gathers / releases
      float edge = smoothstep(0.05, 0.6, dot(d, d) * 2.2) * uPulse; float lum = dot(c.rgb, vec3(0.3, 0.55, 0.15));
      c.rgb = mix(c.rgb, ghostify(vec3(lum * 1.1, lum * 0.08, lum * 0.08), 1.0 - uThemeRed), edge * 0.7);
      c.rgb = mix(c.rgb, vec3(1.0, 0.82, 0.8), uFlash * 0.75) + vec3(0.6, 0.02, 0.02) * uFlash * 0.4;   // transformation flash
      c.rgb += ghostify(eyeLens(uEye0) + eyeLens(uEye1), uEyeCyan);   // uEyeCyan: the ascension's burst (transform.js) - the same flare, ghostly cyan
      c.rgb += eyeGlow(uGlow0, eyeVis(uGlow0)) + eyeGlow(uGlow1, eyeVis(uGlow1));
      if (uEyeFlash > 0.001) { vec2 fa = eyeFlashA(uEye0) + eyeFlashA(uEye1); float hot = clamp(fa.y, 0.0, 1.0);
        vec3 fc = mix(vec3(0.62, 0.0, 0.004), vec3(1.0, 0.05, 0.02), clamp(fa.x * 1.2, 0.0, 1.0));   // deep red far out, bright near the eyes
        c.rgb = mix(c.rgb, mix(fc, vec3(1.0, 0.66, 0.52), hot), clamp(fa.x + fa.y, 0.0, 0.95)); }
      if (uBurst.w > 0.001) {   // impact lens flash: blinding core, wide anamorphic streak, ghosts, exposure bloom
        float bv = eyeVis(vec4(uBurst.xyz, 1.0)); vec2 bd = (vUv - uBurst.xy) * vec2(uAspect, 1.0); float br = length(bd); float I = uBurst.w * bv;
        float core = exp(-br * br / 0.0012) * 4.0 + exp(-br / 0.05) * 0.9 + exp(-br / 0.22) * 0.25;
        float streak = exp(-abs(bd.y) / 0.004) * exp(-abs(bd.x) / 0.55) * 1.6 + exp(-abs(bd.y) / 0.02) * exp(-abs(bd.x) / 0.25) * 0.35;
        vec2 cc = vec2(0.5); float gh = exp(-length((vUv - (cc - (uBurst.xy - cc) * 0.7)) * vec2(uAspect, 1.0)) / 0.05) * 0.25 + exp(-length((vUv - (cc - (uBurst.xy - cc) * 1.3)) * vec2(uAspect, 1.0)) / 0.09) * 0.12;
        c.rgb += ghostify((vec3(0.9, 0.2, 0.12) * core * 0.55 + vec3(1.0, 0.12, 0.05) * streak + vec3(0.9, 0.05, 0.03) * gh) * I + vec3(0.35, 0.06, 0.04) * I * 0.6 * bv, 1.0 - uThemeRed);   // + exposure flash; bone form: ghost cyan
      }   // lens response happens in the lens: after the scene, unaffected by vignette
      c.rgb += (h(gl_FragCoord.xy) - 0.5) / 255.0; gl_FragColor = c; }` });
composer.addPass(gradePass);
if (!params.has('outold')) {   // fold the OutputPass into the grade (same defines OutputPass would build, set once: the renderer's tone mapping is fixed)
  outputPass.enabled = false;
  const D = gradePass.material.defines || (gradePass.material.defines = {}); D.FUSED_OUTPUT = '';
  if (THREE.ColorManagement.getTransfer(renderer.outputColorSpace) === THREE.SRGBTransfer) D.SRGB_TRANSFER = '';
  D[{ [THREE.AgXToneMapping]: 'AGX_TONE_MAPPING', [THREE.ACESFilmicToneMapping]: 'ACES_FILMIC_TONE_MAPPING', [THREE.NeutralToneMapping]: 'NEUTRAL_TONE_MAPPING', [THREE.LinearToneMapping]: 'LINEAR_TONE_MAPPING',
    [THREE.ReinhardToneMapping]: 'REINHARD_TONE_MAPPING', [THREE.CineonToneMapping]: 'CINEON_TONE_MAPPING' }[renderer.toneMapping] || 'NO_TONE_MAPPING_'] = '';
  gradePass.uniforms.toneMappingExposure = { value: renderer.toneMappingExposure };
  gradePass.material.needsUpdate = true;
}
const radialPass = new RadialBurstPass(); composer.addPass(radialPass);   // Berserk ignition: radial blur burst over the whole graded frame (skipped at rest)
const _radialFocus = new THREE.Vector3();
// final edge anti-aliasing on the graded image (the scene itself is already 4x MSAA; this catches post / thin-edge aliasing)
const smaaPass = new SMAAPass(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio()); composer.addPass(smaaPass);

const _sunV = new THREE.Vector3();
addEventListener('resize', () => {
  const pr = targetPR(); renderer.setPixelRatio(pr); composer.setPixelRatio(pr);
  if (typeof blood !== 'undefined') blood.setSize(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio());
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);   /* (composer.setSize already sizes every pass, gtao included, at the pixel ratio: the old gtao.setSize(css px) here dropped AO + the shared depth buffer to CSS resolution after any resize) */ sscsPass.setSize(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio()); for (const q of [nanKill, nanKillEarly]) q.uniforms.uTexel.value.set(1 / (innerWidth * renderer.getPixelRatio()), 1 / (innerHeight * renderer.getPixelRatio()));
});

// ---------------------------------------------------------------- game
setStatus('Loading'); setDetail('loading character meshes + skinning (beastshell, human)');
const audio = new AudioEngine(); audio.music = new Music(audio); const audioReady = audio.load().catch((e) => console.warn('audio load failed', e));   // decoded alongside the rest of the load
// every download starts now and overlaps: the animation library and the Arbiter stream in while the characters build
const libReady = loadAnimLib(); const bossModelReady = BossModel.load(renderer); bossModelReady.catch(() => {});
const char = await loadCharacter(renderer); await loadHuman(char, renderer); mark('character');   // BeastShell (the Ascendancy) + the human base form on the same skeleton
setStatus('Loading');
const lib = await libReady; await Promise.all([loadAscendClips(lib), loadJumpClips(lib, Clip)]); mark('anims');
const feetBaked = fetch('assets/foot_tables.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);   // baked foot-matching tables
setStatus('Loading');
const world = new World(scene);
const blood = new BloodField(renderer, scene, camera); blood.setSize(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio()); blood.reflEveryFrame = !params.has('refl2');   // mirror every frame (every-other-frame measured ~0.4 ms in Berserk, within noise, and would halve the reflection rate at 60 Hz); dev A/B: ?refl2
for (const m of world.limeMats) applyBloodToMaterial(m);
const input = new Input(renderer.domElement);
const touch = MOBILE ? new TouchControls(input) : null;   // (phone build: a virtual pad + drag-to-look)
const fx = new FX(scene, camera);
fx.gp = new GPUParticles(renderer, scene); scene.remove(fx.gp.points); fxScene.add(fx.gp.points, fx.gp.flames); fx.fieldScene = fxScene;
if (world.dummyFx) world.dummyFx.fx = fx;   // training-dummy chaff dust (GPU dust field)

const weapons = new Weapons(char, scene);
const hud = new HUD(document.getElementById('hud'));
const player = new Player({ char, lib, world, input, fx, weapons, scene, hud });
// (01:34) element hit effects: any blow that lands in bone / Berserk form bursts ghostflame / red flame at the impact
world.hitListeners.push((d, dmg, pos, kind) => { if (player.human || !fx.cx || !fx.cx.elementHit) return; fx.cx.elementHit((pos || d.pos).clone(), dmg, kind, !!player.berserk); });
weapons.initHumanStow(lib, char.meta);   // human weapon stow sockets (hips / back) from the swap clips' first frames
const photo = new PhotoMode({ camera, dom: renderer.domElement, player, char, weapons, input });
film.attach(gradePass, photo.ui);   // film look + lens controls: the 'Look' panel in photo mode (Esc)
const skirt = new Skirt(char, world);
const rig = new CameraRig(camera, world); rig.rayOld = params.has('rayold');
let _focusT = 0, _focusP = null, _focusGoal = null, _focusOff = null;   // (15:15 / 16:01) the key light's search timer, eased position, found spot, its offset from the head
const occLens = new OccLens(world, camera, DISTORT_SCENE, DIST_DEPTH, scene, fx.gp);   // (14:41-15:12) the isometric camera's cut-away (occlusion.js)
player.human = true; char.setHuman(true);   // the game starts in the human base form; the Ascendancy (transformation) reveals the BeastShell
player.pos.copy(MAP.spawn); player.yaw = Math.PI;   // Temple Grounds spawn, facing the temple and its great staircase
// hide alt helmet set (Berserk) for now
for (const n of ['BerserkHelmet', 'BerserkGorget', 'BerserkVisor']) { const o = char.root.getObjectByName(n); if (o) o.visible = false; }
const bz = new Berserk(scene, char, fx, world); bz.blood = blood; fx.blood = blood; bz.vol = fire; fx.blast = blast;
player.onTransform = () => { const on = bz.toggle(player); if (on) { rig.boom(2.0, 14); fx.addShake(0.9); fx.hitstop = Math.max(fx.hitstop, 0.1); input.rumble(1, 1, 320); radialPass.burst(1, 0.65); } else rig.boom(0.6, 4); };   // one punchy beat at the blade apex
fx.surf = bz.surf; fx.bz = bz;
const bladeFire = new BladeFire(weapons, fx.gp); fx.bladeFire = bladeFire; fxScene.add(...bladeFire.meshes);   // fire bound to the blades (forms' own fire + Blade Buff API)
const spirit = new Spirit(scene, char, fx, weapons, bz);   // bone form: ghostfire eyes, spirit wisps, blade ghostfire
const ascend = new Ascension({ scene, char, player, fx, blood, bz, spirit, world, input, rig, params });   // human base form -> the bone Ascendancy (D↑ / V while human)
player.onSwing = () => { bz.addSwing(player.human ? 1.3 : 1); }; /* (10:28) the human form builds Berserk too, a little faster */ hud.bz = bz; hud.rig = rig;
bz.onReady = () => { player.input.rumble(0.8, 0.5, 260); };   // no banner: the eyes, embers and red tracers say it
let _aim = null;   // (cursor-mode ground pick scratch)
const ghosts = new Afterimages(char, scene, skirt.layering);   // (static authored positions: the live ones are re-solved per frame)
fx.cx.splitFx = new SplitterFlame(scene, fxScene, fx.gp, camera, char);   // bone World Splitter: ghostflame wall + ghost arms
const scorch = new ScorchField(); fx.cx.scorchField = scorch; loadCharTextures(); scorch.gp = fx.gp; scorch.world = world; scorch.cam = camera;   // rising embers / smoke off a fresh burn
const bladeBuff = new BladeBuff(fx, weapons); bladeBuff.scorch = scorch; player.bladeBuff = bladeBuff;   // (old Blade Buff: kept, never started - X is xskill.js now)
const xskill = new XSkill(fx); fx.xskill = xskill; player.xSkill = xskill;   // X (pad X / key R): human War Cry / bone + Berserk small nova
const contact = new BladeContact({ scene, world, weapons, fx, player, audio });   // blade striking / scraping stone (contact.js)
for (const m of world.limeMats) applyScorchToMaterial(m);   // body surface samples (used by the dash streak)
// ---- the Sanctum of the Arbiter (boss arena), combat (health / stamina / death), the boss
const arena = new Arena(scene, world, fx.gp);
// (user 16:15) every pillar, wall and roof registered for the cut-away (world + arena), duplicates of exact shapes dropped
console.log('[occ] cut-away shapes', world.finalizeOcc());
const templeBraziers = new TempleBraziers(scene, world, fx.gp);   // (user 14:20) torch braziers on the grand staircase outside the boss room
const fogPass = new FogWallPass(arena.fog, camera, gtao.depthTexture); composer.insertPass(fogPass, composer.passes.indexOf(volLight) + 1);   // the gate's fog wall (needs this frame's depth)
applyScorchToMaterial(arena.floorMat); for (const m of arena.stoneMats) { if (!params.has('limevariants')) applyBloodToMaterial(m, 0); applyScorchToMaterial(m); }   // (perf3) blood layer gated OFF: same program as the temple stone (?limevariants: the old separate program)   // (pillars / walls / plinths take blade scuffs)
// ---- ONE lighting setup for the whole map (test area, temple, Sanctum): the moon, the fill, the rim, the key light,
// fog, sky, environment and exposure are set once here and NEVER change with where you stand or where the camera
// looks (there used to be a per-zone profile blended across the doorway: the moon swung overhead and dimmed as you
// walked in). The moody Sanctum look is the reference: near-black fill, sky and fog; the moon is the only broad light
// and the follow key light keeps the character readable. Fires / braziers / effects are local point lights (pool below).
// (user 18:06 / 18:10) a little darker - an in-between: moon 0.55 -> 0.48, environment 0.012 -> 0.010, rim 0.04 -> 0.034, ground haze 0.022 -> 0.019
const LIGHTING = { sun: { color: 0xa8bcdc, intensity: 0.48, dir: new THREE.Vector3(22, 9, 10) }, hemi: { sky: 0x2a303c, ground: 0x030304, intensity: 0.01 }, rim: { color: 0x9aa4b8, intensity: 0.034 },
// (13:55) the player light is pure white (it was 0xf2eee8, slightly warm)
  focus: { color: 0xffffff, intensity: 100 }, fog: { color: 0x030405, density: 0.013 }, bg: 0x020304, sky: { a: [0.002, 0.0025, 0.004], b: [0.006, 0.008, 0.012], c: [0.014, 0.017, 0.023] }, envI: 0.010, haze: 0.019 };
{
  const Lt = LIGHTING;
  sun.color.set(Lt.sun.color); sun.intensity = Lt.sun.intensity;
  hemi.color.set(Lt.hemi.sky); hemi.groundColor.set(Lt.hemi.ground); hemi.intensity = Lt.hemi.intensity;
  rim.color.set(Lt.rim.color); rim.intensity = Lt.rim.intensity;
  focus.color.set(Lt.focus.color); focus.intensity = Lt.focus.intensity;
  scene.fog.color.set(Lt.fog.color); scene.fog.density = Lt.fog.density; scene.background.set(Lt.bg);
  scene.environmentIntensity = Lt.envI;
  volLight.density = Lt.haze; volLight.terrain = { F: MAP.F, top: 0, x0: MAP.X0, hw: 42, z0: 8.5, z1: -8.2 };   // haze hugs the ground: terrace, staircase, temple level (fixed in space)
}
const sky = new Sky(renderer, scene, camera, { sun, hemi, focus, rim, focusBase: LIGHTING.focus.intensity, defaultMoonDir: LIGHTING.sun.dir, fogBase: LIGHTING.fog.density });
composer.insertPass(new SkyPrePass(sky, () => (sscsPass.enabled ? sscsPass.trace.material.uniforms.tDepth.value : null)), composer.passes.indexOf(sscsPass) + 1);   // the sky-view LUT + the cloud march, after the depth prepass (skips covered texels), before the scene render
sky.update(0); sky.renderPre(renderer);   // first light + environment map now (compiles its programs at load)
const _sF = new THREE.Vector3(), _sR = new THREE.Vector3(), _sU = new THREE.Vector3(), _sP = new THREE.Vector3(), _sUp = new THREE.Vector3(0, 1, 0), _sX = new THREE.Vector3(1, 0, 0);
const _fc = new THREE.Vector3(), _fcAt = new THREE.Vector3(); let _fcInit = false, _fcR = 6;
let lunge = null, _lungeT = 0; let zone = 'hub'; let _ftAvg = 1 / 60, _drsT = 0, _drsUp = 0; const _lockW = new THREE.Vector3(); let _lockFor = null, _lockS = null; let _duT = 0, _duFired = true;   // D-up / V hold timer (Revert)
let _bzWas = false; const sunDir = LIGHTING.sun.dir.clone().normalize().multiplyScalar(SUN_DIST);
// ---- zones on one continuous map: the rules (test area vs boss fight) switch at the great doors' threshold
// (applyZone). Lighting is NOT part of a zone (see LIGHTING above).
function applyZone(z) {
  zone = z;
  arena.active = z === 'arena'; hud.inArena = arena.active;
  if (window.__lightTest && window.__lightTest.saved) window.__lightTest.saved = null;
}
// The key light follows the player, so any shadow it casts moves with you. Static architecture must not cast into it
// (in the temple the columns' and walls' shadows swung and reshaped as you walked): only characters (player, boss,
// dummies) cast into the follow light's shadow map (shadow camera layer 2); the fixed moonlight shadows the world.
const SPOT_CASTERS = 2; focus.shadow.camera.layers.set(SPOT_CASTERS);
function markSpotCasters() {
  const mark = (o) => { if (o) o.traverse((c) => c.layers.enable(SPOT_CASTERS)); };
  mark(player.group); if (boss && boss.model) mark(boss.model.root); for (const d of world.dummies) mark(d.group);
}
// where the player stands decides the zone: inside the temple enclosure, past the door threshold (hysteresis +-0.3 m)
const DOOR_Z = MAP.doorZ;
// (perf) the moon's 8192 shadow map sits at a fixed placement over the whole map, so the static world rasterises into
// it identically every frame: only the texels under something that moved (characters, weapons, debris - where they
// are now and where they were last frame) are cleared and redrawn, scissored. Everything that renders into the map is
// still drawn, so the redrawn texels are exactly what a full render gives; the rest already holds it. A full render
// whenever the light's placement changes. ?shadowfull: the whole map every frame (A/B).
// (OFF: the interleaved A/B (perf_shadow3) showed no net win - the shadow pass drops ~0.4 ms but the scene pass that
// samples the partially redrawn map rises by the same; ?shadowrect turns it on)
const _sdFull = params.has('shadowfull') || !params.has('shadowrect');
const _sd = window.__sunShadow = { recs: new Map(), seen: 0, mat: new THREE.Matrix4(), ok: false, v: new THREE.Vector3(), sk: new Map(), r: [0, 0, 0, 0] };
function _sdRect(o, out) {   // the object's footprint in shadow-map uv (x0, y0, x1, y1), from a world bounding sphere
  const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); let cx, cy, cz, r;
  if (o.isSkinnedMesh && o.skeleton) {   // posed: the bones' bounds, padded by the mesh's own size
    let b = _sd.sk.get(o.skeleton);
    if (!b || b.f !== _sd.seen) { if (!b) _sd.sk.set(o.skeleton, b = { f: 0, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0 }); b.f = _sd.seen; b.x0 = b.y0 = b.z0 = 1e9; b.x1 = b.y1 = b.z1 = -1e9;
      for (const bn of o.skeleton.bones) { const e = bn.matrixWorld.elements; b.x0 = Math.min(b.x0, e[12]); b.x1 = Math.max(b.x1, e[12]); b.y0 = Math.min(b.y0, e[13]); b.y1 = Math.max(b.y1, e[13]); b.z0 = Math.min(b.z0, e[14]); b.z1 = Math.max(b.z1, e[14]); } }
    cx = (b.x0 + b.x1) / 2; cy = (b.y0 + b.y1) / 2; cz = (b.z0 + b.z1) / 2; r = Math.hypot(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0) / 2 + 2 * g.boundingSphere.radius + 0.5;
  } else {
    if (o.isInstancedMesh) { if (!o.boundingSphere || o._sdV !== o.instanceMatrix.version) { o.computeBoundingSphere(); o._sdV = o.instanceMatrix.version; } }
    const bs = o.isInstancedMesh ? o.boundingSphere : g.boundingSphere, e = o.matrixWorld.elements;
    _sd.v.copy(bs.center).applyMatrix4(o.matrixWorld); cx = _sd.v.x; cy = _sd.v.y; cz = _sd.v.z;
    r = bs.radius * Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10])) + 0.05;
  }
  const m = sun.shadow.matrix.elements, u = m[0] * cx + m[4] * cy + m[8] * cz + m[12], v = m[1] * cx + m[5] * cy + m[9] * cz + m[13];
  const ru = r * Math.hypot(m[0], m[4], m[8]), rv = r * Math.hypot(m[1], m[5], m[9]);
  out[0] = u - ru; out[1] = v - rv; out[2] = u + ru; out[3] = v + rv; return out;
}
function sunShadowDirty() {
  const S = sun.shadow, map = S.map;
  S.autoUpdate = true; if (!map) return; map.scissorTest = false;
  if (_sdFull || _sd.forceFull || !renderer.shadowMap.needsUpdate) return;
  S.updateMatrices(sun);
  const full = !_sd.ok || !_sd.mat.equals(S.matrix); _sd.mat.copy(S.matrix); _sd.seen++;
  const R = _sd.r; R[0] = R[1] = 1e9; R[2] = R[3] = -1e9; let dirty = false;
  const add = (q) => { if (q[0] < R[0]) R[0] = q[0]; if (q[1] < R[1]) R[1] = q[1]; if (q[2] > R[2]) R[2] = q[2]; if (q[3] > R[3]) R[3] = q[3]; dirty = true; };
  const L = S.camera.layers, f = _sd.seen;
  const visit = (o) => {
    if (!o.visible || !o.layers.test(L)) { if (o.visible) for (const c of o.children) visit(c); return; }
    if ((o.isMesh || o.isLine || o.isPoints) && o.castShadow) {
      let rec = _sd.recs.get(o); const fresh = !rec;
      if (fresh) _sd.recs.set(o, rec = { m: new Float64Array(16), r: [0, 0, 0, 0], mv: -1, gv: -1, f: 0 });
      const mat = Array.isArray(o.material) ? null : o.material, pos = o.geometry.attributes.position;
      const always = o.isSkinnedMesh || !!o.customDepthMaterial || !!o.morphTargetInfluences || o.isInstancedMesh;
      const e = o.matrixWorld.elements; let moved = fresh || rec.f !== f - 1 || always || (mat ? mat.version : 0) !== rec.mv || (pos ? pos.version : 0) !== rec.gv;
      if (!moved) for (let i = 0; i < 16; i++) if (e[i] !== rec.m[i]) { moved = true; break; }
      if (moved) { if (!fresh && rec.f === f - 1) add(rec.r); rec.m.set(e); rec.mv = mat ? mat.version : 0; rec.gv = pos ? pos.version : 0; add(_sdRect(o, rec.r)); }
      rec.f = f;
    }
    for (const c of o.children) visit(c);
  };
  visit(scene);
  // something drawn last frame and not now (hidden / removed): its old footprint
  for (const [o, rec] of _sd.recs) if (rec.f !== f) { if (rec.f === f - 1) add(rec.r); if (f - rec.f > 2) _sd.recs.delete(o); }
  _sd.area = 1; if (full) { _sd.ok = true; return; }
  if (!dirty) { S.autoUpdate = false; S.needsUpdate = false; _sd.area = 0; return; }
  const W = map.width, H = map.height, x0 = Math.max(0, Math.floor(R[0] * W) - 2), y0 = Math.max(0, Math.floor(R[1] * H) - 2), x1 = Math.min(W, Math.ceil(R[2] * W) + 2), y1 = Math.min(H, Math.ceil(R[3] * H) + 2);
  if (x1 <= x0 || y1 <= y0) { S.autoUpdate = false; S.needsUpdate = false; return; }
  map.scissor.set(x0, y0, x1 - x0, y1 - y0); map.scissorTest = true; _sd.area = (x1 - x0) * (y1 - y0) / (W * H);
}
function updateZone(dt, snap = false) {
  const p = player.pos;
  const inside = zone === 'arena' ? MAP.inTemple(p, 0.3) : MAP.inTemple(p, -0.3);
  if (inside && zone !== 'arena') { applyZone('arena'); combat.refill(); }
  else if (!inside && zone === 'arena') { applyZone('hub'); if (boss) { boss.reset(); combat.boss = null; } combat.refill(); }   // walking back out: the fight resets
  blood.planeY = p.y > -3.2 ? ARENA_C.y : MAP.F;   // the level the blood lies on (reflection plane): terrace or sanctum level
  arena.awake = zone === 'arena' || (p.z < DOOR_Z + 30 && p.y > -4.5 && Math.abs(p.x - MAP.X0) < MAP.stylo.hw + 4);   // the sanctum's fires burn once it can be seen (from the upper staircase / portico on)
}
function teleport(p, yaw) {
  // hard cut (under the black veil / at load): the camera's follow state jumps with the player - no drift across the map
  // (rig.lockAim is an OFFSET from the pivot, not a world point: it used to get the teleport delta added - at load that
  // was the whole spawn position, so the camera swung ~140 degrees and pitched down while it decayed. snap() zeroes it)
  player.pos.copy(p); player.vel.set(0, 0, 0); player.yaw = yaw; player.action = null; player.lock = null;
  player.group.position.copy(p); skirt.inited = false; weapons.resetSheaths(); rig.snap(player, yaw + Math.PI, 0.2);
  rig.update(0, player, input, fx);   // place the camera itself at the rest pose now (dt 0: no smoothing step)
  if (mblur.reset) mblur.reset();
}
const ARENA_SPAWN = ARENA_C.clone().add(new THREE.Vector3(0, 0, ARENA_R - 4)), HUB_SPAWN = MAP.spawn.clone();
let boss = null;
const combat = new Combat({ player, bz, hud, fx, world, input, scene, onReset: () => {
  if (zone === 'arena') { teleport(ARENA_SPAWN, Math.PI); if (boss) boss.reset(); } else teleport(HUB_SPAWN, Math.PI);
} });
// mana (user 23 Dec): a magic wave in bone form is paid for from the mana pool - without enough, no wave (the orb flickers)
{ const ws = fx.waveSlash.bind(fx); fx.waveSlash = (pl, ...a) => (pl === player && !combat.payProjectile() ? null : ws(pl, ...a)); }
combat.bloodHit = (p, dir, dmg) => { if (!bz.drops) return; for (let i = 0; i < 4 + dmg / 60; i++) bz.drops.fling(p.clone(), dir.clone().multiplyScalar(1.5 + Math.random() * 2).add(new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 2, (Math.random() - 0.5) * 2)), 0.006); };
const deathDrop = new DeathDrop({ weapons, world, combat, scene, audio });   // weapons fall from the hands on death
let warp = null;   // DEBUG shortcut only (B / D-left): fade through black between the temple spawn and the sanctum entrance - the real route is on foot
function startWarp() { if (warp || combat.dead) return; warp = { t: 0, to: zone === 'arena' ? 'hub' : 'arena', done: false }; if (audio.music) audio.music.stop(2.5, 'warp'); }   // the boss music fades out through the warp (the fight ends at the cut: boss.reset drops the fog wall)
function updateWarp(dt) {
  if (!warp) return;
  warp.t += dt; const v = document.getElementById('veil');
  if (!warp.done) { v.style.opacity = Math.min(1, warp.t / 0.6); if (warp.t >= 0.65) {
    warp.done = true; warp.t = 0;
    if (warp.to === 'arena') { teleport(ARENA_SPAWN, Math.PI); if (boss) boss.reset(); } else { teleport(HUB_SPAWN, Math.PI); if (boss) { boss.reset(); combat.boss = null; } }
    updateZone(0, true);   // the doorway trigger + light profile follow the new position at once (under the veil)
    combat.refill();
  } } else { v.style.opacity = Math.max(0, 1 - Math.max(0, warp.t - 0.25) / 0.8); if (warp.t > 1.05) warp = null; }   // hold black a beat after the cut, then fade in
}
const bossReady = bossModelReady.then((m) => {
  boss = new Arbiter({ model: m, scene, camera, world, fx, combat, player, arena, rig, hud });
  boss.onDefeat = () => { combat.felled(); };
  window.GAME.boss = boss; window.GAME.fogWall = arena.fog; volLight.beam = boss.beam;
  lunge = new LungeBeam(scene, fx.gp, fxScene); volLight.beams = [boss.beam, lunge.beam]; window.GAME.lunge = lunge;   // Lunging Strike's frost lance (bone form)
}).catch((e) => console.error('boss load failed', e));
// ---- point-light pool: every effect keeps its own PointLight (position / colour / intensity), but those are
// "virtual" (never rendered); a fixed set of POOL_N real lights carries the most significant ones. Every lit shader is
// therefore compiled for exactly POOL_N point lights and the light count never changes (no recompiles in play).
// Significance is measured from the PLAYER, never the camera or the view (turning the camera must not change which
// lights are on - that made distant areas pop lit / unlit as you looked around), with hysteresis, and every slot
// fades its light in / out over ~0.1 s, so a hand-over between two lights is never a pop.
const POOL_N = 6; const _plVirtual = [], _plReal = [], _plSlot = [], _plTmp = new THREE.Vector3(), _plLive = [];
function setupLightPool() {
  scene.traverse((o) => { if (o.isPointLight && !o.userData.pool) { o.visible = false; _plVirtual.push(o); } });
  for (let i = 0; i < POOL_N; i++) { const L = new THREE.PointLight(0xffffff, 0, 1, 2); L.userData.pool = true; scene.add(L); _plReal.push(L); _plSlot.push({ v: null, w: 0 }); }
  volLight.poolLights = _plReal;
}
function updateLightPool(dt) {
  const P = player.pos, live = _plLive; live.length = 0;
  for (const v of _plVirtual) { if (v.intensity <= 0.01) continue; let vis = true; for (let o = v.parent; o; o = o.parent) if (!o.visible) { vis = false; break; } if (!vis) continue;
    v.getWorldPosition(_plTmp); const R = v.distance > 0 ? v.distance : 10, d2 = _plTmp.distanceToSquared(P);
    let sc = v.intensity * R * R / Math.max(d2, R * R);   // ~ how much it lights the player's surroundings
    if (_plSlot.some((s) => s.v === v && s.w > 0)) sc *= 1.6;   // hysteresis: a light that holds a slot keeps it
    live.push(sc, v); }
  // top POOL_N by score (small n: selection without allocation)
  const want = [];
  for (let n = 0; n < POOL_N; n++) { let bi = -1, bs = 0; for (let i = 0; i < live.length; i += 2) if (live[i] > bs && !want.includes(live[i + 1])) { bs = live[i]; bi = i; } if (bi < 0) break; want.push(live[bi + 1]); }
  const k = 1 - Math.exp(-14 * Math.min(dt, 0.1));
  for (const S of _plSlot) { const keep = S.v && want.includes(S.v); S.w += ((keep ? 1 : 0) - S.w) * k; if (!keep && S.w < 0.02) { S.v = null; S.w = 0; } }
  for (const v of want) if (!_plSlot.some((s) => s.v === v)) { const S = _plSlot.find((s) => !s.v); if (S) { S.v = v; S.w = 0; } }
  for (let i = 0; i < POOL_N; i++) { const R = _plReal[i], S = _plSlot[i];
    if (!S.v || S.w <= 0) { R.intensity = 0; continue; }
    const v = S.v; v.getWorldPosition(R.position); R.color.copy(v.color); R.intensity = v.intensity * S.w; R.distance = v.distance; R.decay = v.decay; }
}
// every lit material gets the contact-shadow term (new materials - boss, arena, weapons - are picked up as they appear)
let _sscsScan = 0;
function scanContactShadows() { scene.traverse((o) => { if (o.isMesh && o.material && !Array.isArray(o.material) && o.receiveShadow !== false) applyContactShadows(o.material); }); }
const debugView = new DebugViews(renderer, scene, camera);
player.pos.set(0, 0, 0); teleport(HUB_SPAWN, Math.PI); updateZone(0, true);   // start in the temple (facing the great staircase): test rules, temple light
const sfx = installAudioHooks(audio, { player, fx, combat, bz, world, hud, photo, arena, MAP, getLunge: () => lunge, getZone: () => zone, getBoss: () => boss });   // sound: observes the systems, no gameplay changes
ascend.audio = audio; ascend.ownsAudio = true;   // the ascension plays its own sound beats on its own timeline (transform.js)
window.GAME = { sky, volLight, radialPass, radialBurst: (strength, duration) => radialPass.burst(strength, duration), deathDrop, ascend, transform: ascend, contact, bladeFire, hud, spirit, MAP, updateZone, get zone() { return zone; }, debugView, sscsPass, SSCS, photo, combat, arena, applyZone, startWarp, sssPass, fire, blood, bz, mblur, player, skirt, world, weapons, fx, rig, lib, char, renderer, scene, camera, input, composer, gradePass, film, blast, audio, sfx, bladeBuff, xskill };
window.GAME.setHumanFx = (v) => { player.human = !!v; };
char.onHuman = (on) => window.GAME.setHumanFx(on);   // one switch: char.setHuman drives the meshes, weapons and the vanilla FX gate
if (params.has('bone')) char.setHuman(false);   // dev hook: ?bone starts in the BeastShell (Ascendancy) form; the game starts human

let slow = 1; let paused = false;
const debugInfo = () => {
  const a = player.action;
  const t = (k, v) => `<label><input type="checkbox" data-k="${k}" ${v ? 'checked' : ''}> ${k}</label>`;
  return `<b>DEBUG</b><br>state: ${a ? a.key + ' t=' + a.t.toFixed(2) : 'locomotion'}<br>speed: ${player.speed.toFixed(2)} m/s · stride ${player.strideK.toFixed(2)}<br>
    planter ${player.planterW.toFixed(2)} · hipDrop ${player.hipDrop.toFixed(3)}<br>stance ${player.stance} · tier ${weapons.tier}<br>fps ${fps.toFixed(0)}<br>
    <div class="toggles">${t('ik', player.debug.ik)}${t('planter', player.debug.planter)}${t('lean', player.debug.lean)}${t('warp', player.debug.warp)}${t('cloth', skirt.enabled)}</div>
    <div>view (F4): <select data-view>${DEBUG_VIEW_MODES.map((m) => `<option ${m === debugView.mode ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
    <div>motion blur: M · slow-mo: P / View (Create) · Ascend (human) / Berserk: V / D↑ · camera: C / D↓ · warp: B / D← · this panel: ~ (the key left of 1) / D→</div>`;
};
document.getElementById('hud').addEventListener('change', (e) => {
  if (e.target.dataset && 'view' in e.target.dataset) { debugView.set(e.target.value); return; }
  const k = e.target.dataset && e.target.dataset.k; if (!k) return;
  if (k === 'cloth') { skirt.enabled = e.target.checked; skirt.inited = false; } else player.debug[k] = e.target.checked;
});

let last = performance.now(), fps = 60, berserk = false;
const lockScreen = new THREE.Vector3();
// (perf) the composer renders the main scene ~5 times a frame (contact-shadow/AO prepass, main pass, SSS diffuse, motion-blur
// velocity, ...). three recomputes every world matrix (~1200 objects) and re-skins + re-uploads every visible skeleton
// (bone texture) in EACH of them, though nothing moves between the passes. During composer.render the scene's world
// matrices are updated once up front and each skeleton once (the first pass that draws it). Identical output.
// ?mwold: the per-render updates.
const _mwOnce = !params.has('mwold'); const _hidOld = params.has('hidold'); const _nanOld = params.has('nanold'); let _skelLock = 0, _skelFrame = 0;
{ const su = THREE.Skeleton.prototype.update;
  THREE.Skeleton.prototype.update = function () { if (_skelLock) { if (this._lk === _skelLock) return; this._lk = _skelLock; } return su.call(this); }; }
function frame(now) {
  requestAnimationFrame(frame);
  const rawFt = (now - last) / 1000; frame.count++; frame.raw = rawFt;
  { // dynamic resolution: watch the smoothed frame time; step the render scale down when frames run long, back up with headroom
    _ftAvg = _ftAvg * 0.95 + Math.min(0.1, Math.max(0, rawFt)) * 0.05; _drsT += Math.max(0, rawFt);
    if (_drsT > 2.0 && params.has('drs') && !document.getElementById('loading')) {
      const [hi, lo, mn] = MOBILE ? [0.036, 0.027, 0.5] : [0.0205, 0.0175, 0.6];   // (phone: aims at 30 fps, down to half resolution)
      let ns = renderScale; if (_ftAvg > hi && renderScale > mn) ns = renderScale - 0.1; else if (_ftAvg < lo && renderScale < 1) { _drsUp += _drsT; if (_drsUp > 6) { ns = renderScale + 0.1; _drsUp = 0; } } else _drsUp = 0;
      _drsT = 0; if (Math.abs(ns - renderScale) > 0.01) { renderScale = Math.round(ns * 10) / 10; dispatchEvent(new Event('resize')); }
    }
  }
  let dt = window.__fixedDt ?? Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;   // __fixedDt: dev hook (frame-exact captures)   // (the first rAF timestamp can predate the startup clock: never a negative step) fps = fps * 0.95 + (1 / Math.max(dt, 1e-4)) * 0.05;
  input.update(dt);
  if (touch) { touch.apply(input); touch.show(!photo.on); }
  const PH = photo.on; let gdt = 0;   // photo mode: the whole game is frozen, only the free camera moves
  // camera button: TAP switches third-person / isometric; HOLD (0.35 s) in isometric toggles the close zoom (keyboard and pad; R3 stays lock-on)
  if (!PH && input.holdTime('camMode') > 0.35 && !rig._camHoldUsed) { rig._camHoldUsed = true; if (rig.mode === 'iso') { rig.toggleIsoZoom(); hud.toast(rig.isoZoom ? 'Camera: close' : 'Camera: wide'); } }
  if (!PH && input.released('camMode')) { if (!rig._camHoldUsed) { const m = rig.toggleMode(); hud.notice(m === 'iso' ? 'Isometric camera' : 'Third-person camera'); } rig._camHoldUsed = false; }
  // (00:37) cursor mode: keyboard + mouse in the isometric camera plays like PoE2's WASD - a free arrow cursor, the
  // character always faces the point on the ground under it (player.aim) and WASD walks / strafes relative to it
  input.setCursorMode(rig.mode === 'iso' && input.device === 'kbm' && !PH);
  const padIsoNow = rig.mode === 'iso' && input.device === 'pad' && !PH; input.padIso = padIsoNow;
  if (input.cursorMode && player.lock) player.lock = null;   // (01:07) no target lock in cursor mode
  if (input.cursorMode && input.cursorSeen && !combat.dead) {
    const r = renderer.domElement.getBoundingClientRect(), A = _aim || (_aim = { ray: new THREE.Raycaster(), v: new THREE.Vector2(), p: new THREE.Vector3() });
    A.v.set(((input.cx - r.left) / r.width) * 2 - 1, -((input.cy - r.top) / r.height) * 2 + 1); A.ray.setFromCamera(A.v, camera);
    const o = A.ray.ray.origin, d = A.ray.ray.direction, gy = player.pos.y, t = d.y < -1e-3 ? (gy - o.y) / d.y : -1;
    player.aim = t > 0 ? A.p.set(o.x + d.x * t, gy, o.z + d.z * t) : null;
  } else if (padIsoNow && !input.padPan && !combat.dead) {
    // (01:58) the pad in the isometric camera plays twin-stick: the right stick is the cursor direction (camera-relative,
    // like the left stick's movement) - the character faces / strafes / attacks along it; let go and the aim holds a
    // moment, then the character faces its travel again. R3 toggles the right stick over to moving the camera.
    const A = _aim || (_aim = { ray: new THREE.Raycaster(), v: new THREE.Vector2(), p: new THREE.Vector3() });
    const rx = input.rs.x, ry = input.rs.y, m = Math.hypot(rx, ry), now = performance.now() / 1000;
    if (m > 0.3) {
      const f = A.f || (A.f = new THREE.Vector3()); camera.getWorldDirection(f); f.y = 0; f.normalize();
      const dx = -f.z * rx + f.x * -ry, dz = f.x * rx + f.z * -ry, l = Math.hypot(dx, dz) || 1;   // right = (-f.z, f.x)
      (A.pd || (A.pd = new THREE.Vector3())).set(dx / l, 0, dz / l); A.pt = now;
    }
    player.aim = A.pd && now - (A.pt ?? -9) < 0.35 ? A.p.set(player.pos.x + A.pd.x * 4, player.pos.y, player.pos.z + A.pd.z * 4) : null;
  } else player.aim = null;
  if (padIsoNow) {
    if (input.pressed('camPan')) { input.padPan = !input.padPan; hud.notice(input.padPan ? 'Camera - Control' : 'Camera - Aiming'); }
    if (!input.padPan) { input.look.x = 0; input.look.y = 0; }   // aiming: the stick doesn't turn the camera
    if (player.lock) player.lock = null;   // no lock-on in the twin-stick isometric
  } else input.padPan = false;
  if (!PH && input.pressed('mblur')) { mblur.enabled = !mblur.enabled; hud.toast(mblur.enabled ? 'Motion blur on' : 'Motion blur off'); }
  if (!PH && input.pressed('slow')) { slow = slow === 1 ? 0.25 : 1; hud.toast(slow < 1 ? 'Slow motion' : 'Normal speed'); }
  const canStart = () => !player.action || (player.action.mv.cancel && player.action.t >= (player.action.mv.cancel.attack ?? 9));
  // Berserk: entering it restores you to full health; while it burns it drains you (enemies can't touch your health,
  // only your notches - combat.js). (user 23 Dec 10:25) If it burns you down you are thrown out of everything: back
  // to the human form with 1 HP - back out (D-up) before that.
  if (bz.active && !_bzWas) { combat.hp = combat.maxHp; combat.hpChip = combat.maxHp; }
  if (bz.active && !combat.dead && !PH) {
    combat.hp -= combat.maxHp * 0.015 * dt * slow;
    if (combat.hp <= 0) {
      const c = player.pos.clone(); c.y += 1.0;
      // (10:27) thrown out through the same re-forming as bone -> human (transform.js revert: the blood drawn up from the
      // floor and woven back into skin, outfit and steel); an instant swap only if the revert can't play
      fx.cx.nova(c, player);   // (red: still the beast's)
      bz.reset(); bz.meter = 0; bz.swings = 0; player.berserk = false; player.action = null;   // burnt out: an empty meter
      combat.hp = 1; combat.hpChip = 1; combat.es = 0; combat.hurtT = 0;
      fx.addShake(0.6); fx.hitstop = Math.max(fx.hitstop, 0.12); input.rumble(1, 1, 400); radialPass.burst(0.8, 0.5);
      if (!ascend.revert()) ascend.reset();
    }
  }
  _bzWas = bz.active;
  bz.arenaRules = arena.active; world.readyMul = bz.ready && !bz.active ? READY.DMG : 1;   // hit-based Berserk only in the Sanctum; swing-based in the test area
  if (!PH && input.pressed('warp')) startWarp();
  // A: Jump · X: Blade Buff (player actions from the moves branch; inert until player.jump / player.buff exist)
  if (!PH && input.pressed('jump') && typeof player.jump === 'function') player.jump();
  if (!PH && input.pressed('buff') && typeof player.buff === 'function') player.buff();
  // D-up / V. Human: tap = Ascend. Bone form: tap = Berserk (fires on release when ready; calms at once while active),
  // HOLD 0.5 s = Revert to human (transform.js; not during Berserk). The HUD D-up slot shows the hold as a filling ring.
  if (!PH && !ascend.active && !ascend.reverting) {
    const held = !!input.state.berserk;
    // (user 11:42) human form with Berserk ready: tap = Ascend (on release), HOLD 0.5 s = straight on into Berserk
    // (the ascension plays, then the Berserk transformation chains on as soon as the bone form is up)
    const hReady = player.human && bz.ready && !bz.active;
    if (input.pressed('berserk')) { _duT = 0; _duFired = false;
      if (player.human && !hReady) { _duFired = true; if (canStart()) ascend.start(); }   // human form: Ascend (transform.js)
      else if (bz.active) { _duFired = true; if (canStart()) player.startAction(player.stance + '/calm', { blendIn: 0.15 }); } }
    if (held && !_duFired && player.human) { _duT += dt; if (_duT >= 0.5) { _duFired = true; if (hReady && canStart() && ascend.start() !== false) { ascend.chainBz = true; ascend.onChainThrust = () => { if (player.action && /\/ascend$/.test(player.action.key) && bz.ready) player.startAction(player.stance + '/berserk', { blendIn: 0.35 }); }; } } }
    else if (!held && input.prev.berserk && !_duFired && player.human) { _duFired = true; if (canStart()) ascend.start(); }
    if (held && !_duFired && !player.human) { _duT += dt; if (_duT >= 0.5) { _duFired = true; ascend.revert(); } }
    else if (!held && input.prev.berserk && !_duFired && !player.human) { _duFired = true; if (bz.ready && canStart()) player.startAction(player.stance + '/berserk', { blendIn: 0.15 }); }
    player.revertHold = held && !_duFired && (!player.human || hReady) && !bz.active && _duT > 0.08 ? (_duT - 0.08) / 0.42 : 0;
  } else player.revertHold = 0;
  // Berserk runs on a timer: when it burns out, the beast recedes by itself (power-down as soon as you're free to)
  if (!PH && bz.active && (bz.timer <= 0 || bz.broken) && (canStart() || bz.broken) && !combat.dead && !(player.action && /\/(calm|berserk)$/.test(player.action.key))) player.startAction(player.stance + '/calm', { blendIn: 0.2 });
  if (!PH) {
  fx.post.slow = Math.max(0, fx.post.slow - dt);
  gdt = dt * slow * (window.__timeScale ?? 1) * (fx.post.slow > 0 ? 0.3 : 1);   // release slow-mo   // __timeScale: dev hook for capturing frames
  if (fx.hitstop > 0) { fx.hitstop -= dt; gdt *= 0.05; }
  player.berserk = bz.active;
  weapons.setBaseTier(bz.active || (player.morphEarly && player.action && player.action.mv.transformAt !== undefined && player.action.mv.clip !== 'calm') ? 1 : 0);   // Berserk: the greatsword rests in its 2nd phase
  fx.gp.setGridCenter(player.pos); fx.gp.floorY = player.ground ? player.ground.y : MAP.F;
  if (!combat.dead) { player.update(gdt * (bz.active ? 1.15 : 1), camera); combat.postPose(); contact.update(gdt * (bz.active ? 1.15 : 1), dt); }   // blade vs world: sparks, scuffs, recoil
  ascend.update(gdt);
  if (lunge) { _lungeT += gdt; lunge.update(player, gdt, _lungeT); }
  world.artsMul = bz.active ? 1.5 : 1;   // Berserk: everything about you runs ~15% faster
  combat.update(gdt, dt);
  updateZone(dt);
  if (boss) boss.update(gdt); arena.update(gdt, performance.now() / 1000, player.pos); templeBraziers.update(gdt);
  ghosts.update(gdt, player, bz.active);
  // the BeastShell skirt / plate cloth (and its per-vertex layering) only while the BeastShell is shown: in the human form it
  // is hidden and its sim cost ~7 ms CPU a frame for nothing; on reveal it restarts from the authored pose (reset)
  if (!char.beastSet || char.beastSet.visible) skirt.update(gdt); else skirt.inited = false;
  if (char.hair) char.hair.update(gdt);   // human hair strand physics (hair.js)
  weapons.update(gdt);
  deathDrop.update(gdt);
  world.update(gdt);
  fx.shakeMul = player.berserk ? 0.75 : 1;   // (user 17:08) Berserk shake at 75 %
  fx.update(gdt, player, weapons);
  spirit.update(gdt, player); bz.update(gdt, player);
  bladeFire.update(gdt, player, bz);
  blood.follow(player.group.position.x, player.group.position.z); blood.update(gdt);
  if (blast.burstPos) { if (blast.noFire) { blast.shock = Math.max(0, blast.shock - gdt * 1.6); blast.time += gdt; } else blast.update(gdt, blast.anchor, 0); }
  fx.gp.update(gdt, renderer.getPixelRatio(), innerHeight);
  rig.update(dt, player, input, fx);
  } else { input.mouseDX = input.mouseDY = 0; input.wheel = 0; photo.updateCamera(); }
  // (14:31-14:41) isometric camera: tall stone in the camera's way crumbles out above the clearance line (occlusion.js)
  occLens.update(dt, player, rig.modeBlend);
  FIRE_T.value += dt;   // (brazierfx.js) the coal beds' breathing heat
  updateWarp(dt); sky.update(dt); sky.dome.position.copy(camera.position); gradePass.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
  const gdtF = PH ? 0 : gdt;
  sfx.update(dt, gdtF, camera);   // before player.events are cleared below
  for (const ev of player.events) {
    // (tier changes are shown by the charge pips and the blade itself - no banner)
  }
  player.events.length = 0;
  // shadow follows player
  const p = player.group.position;
  {   // the moon's shadow covers the WHOLE map from a fixed placement (no window following the player, so no shadow
      // edge ever sweeps across the distance): the map's bounding box is fitted in light space (the moon
      // never moves, so this is constant); static geometry rasterises identically every frame while the light holds
    // (12:51) the key light's direction comes from the sky (sky.js: the moon)
    _sF.copy(sky.keyDir).normalize().negate(); _sR.crossVectors(_sF, Math.abs(_sF.y) > 0.99 ? _sX : _sUp).normalize(); _sU.crossVectors(_sR, _sF);
    let r0 = 1e9, r1 = -1e9, u0 = 1e9, u1 = -1e9, f0 = 1e9, f1 = -1e9;
    for (let i = 0; i < 8; i++) { _sP.set(i & 1 ? MAP_BOX[3] : MAP_BOX[0], i & 2 ? MAP_BOX[4] : MAP_BOX[1], i & 4 ? MAP_BOX[5] : MAP_BOX[2]);
      const r = _sP.dot(_sR), u = _sP.dot(_sU), f = _sP.dot(_sF); r0 = Math.min(r0, r); r1 = Math.max(r1, r); u0 = Math.min(u0, u); u1 = Math.max(u1, u); f0 = Math.min(f0, f); f1 = Math.max(f1, f); }
    const rc = (r0 + r1) / 2, uc = (u0 + u1) / 2, hr = (r1 - r0) / 2 + 2, hu = (u1 - u0) / 2 + 2;
    _sP.copy(_sR).multiplyScalar(rc).addScaledVector(_sU, uc).addScaledVector(_sF, f0 - 10);   // the camera sits 10 m before the nearest corner
    sun.position.copy(_sP); sun.target.position.copy(_sP).add(_sF);
    const far = (f1 - f0) + 20;
    if (SC.right !== hr || SC.top !== hu || SC.far !== far) { SC.left = -hr; SC.right = hr; SC.bottom = -hu; SC.top = hu; SC.near = 1; SC.far = far; SC.updateProjectionMatrix(); sun.shadow.bias = -0.025 / (far - 1); }
  }
  if (window.__lightTest) {   // DEV ONLY (tests): a strong light straight behind the character, opposite the camera, others dimmed
    const t = window.__lightTest; if (!t.saved) t.saved = { s: sun.intensity, f: focus.intensity, r: rim.intensity };
    const dx = p.x - camera.position.x, dz = p.z - camera.position.z, l = Math.hypot(dx, dz) || 1;
    sun.position.set(p.x + dx / l * 40, p.y + (t.h ?? 6), p.z + dz / l * 40); sun.intensity = t.I ?? 8; focus.intensity = t.f ?? 0; rim.intensity = 0;
  } else if (window.__lightTestOff) { const t = window.__lightTestOff; sun.intensity = t.s; focus.intensity = t.f; rim.intensity = t.r; window.__lightTestOff = null; }
  // one key-light behaviour everywhere (the hub's, which reads right): a soft gaussian pool riding just above the
  // player, brightest at the centre; in the Sanctum its volumetric beam and dust hang in the same cone
  focus.angle = 0.72; focus.penumbra = 1.0; focus.distance = 18;
  // (user 15:15) the light floating above the player never sits inside stone. (user 16:01) it keeps its height and
  // SLIDES AWAY from a pillar / wall (the nearest clear spot around its usual one, with a clear line down to the head)
  // rather than dropping toward the player; only under a roof, where no spot at that height is clear, does it come down.
  // Searched ~10 times a second, eased in between.
  { const hx = p.x, hy = p.y + 1.7, hz = p.z, ox = 0.8, oy = 7.5 - 1.7, oz = 1.2;
    const clear = (x, y, z) => { if (world.inStone(x, y, z, 0.6)) return false;
      for (let i = 1; i < 10; i++) { const t = i / 10; if (world.inStone(hx + (x - hx) * t, hy + (y - hy) * t, hz + (z - hz) * t, 0.25)) return false; } return true; };
    _focusT = (_focusT || 0) - dt;
    if (_focusT <= 0 || !_focusP) {
      _focusT = 0.1; const x0 = hx + ox, y0 = hy + oy, z0 = hz + oz; let best = null;
      if (clear(x0, y0, z0)) best = [x0, y0, z0];
      else for (let ri = 1; ri <= 10 && !best; ri++) { const rr = ri * 0.5;
        for (let ai = 0; ai < 16; ai++) { const a = ai / 16 * Math.PI * 2, x = x0 + Math.cos(a) * rr, z = z0 + Math.sin(a) * rr;
          if (clear(x, y0, z)) { best = [x, y0, z]; break; } } }
      if (!best) {   // under a roof: come down along the usual path, stopping short of the stone
        let k = 1; for (let i = 1; i <= 24; i++) { const t = i / 24; if (world.inStone(hx + ox * t, hy + oy * t, hz + oz * t, 0.3)) { k = (i - 1) / 24; break; } }
        best = [hx + ox * k, hy + oy * k, hz + oz * k]; }
      _focusGoal = best; }
    // the goal follows the player between searches (its offset from the head is what was found)
    if (!_focusOff || _focusT === 0.1) _focusOff = [_focusGoal[0] - hx, _focusGoal[1] - hy, _focusGoal[2] - hz];
    const gx = hx + _focusOff[0], gy = hy + _focusOff[1], gz = hz + _focusOff[2];
    if (!_focusP) _focusP = new THREE.Vector3(gx, gy, gz);
    const e = Math.min(1, dt * 6); _focusP.x += (gx - _focusP.x) * e; _focusP.y += (gy - _focusP.y) * e; _focusP.z += (gz - _focusP.z) * e;
    focus.position.copy(_focusP); }
  focus.target.position.set(p.x, p.y + 0.6, p.z);
  arena.setShaft(p.x + 0.4, p.z + 0.6, Math.tan(focus.angle) * 7.5 * 0.7, 1, 7.5);

  _sunV.copy(sun.position).sub(sun.target.position).normalize().transformDirection(camera.matrixWorldInverse); SSS.uSunDirView.value.copy(_sunV);
  {   // subsurface profile per form: bone = waxy white jade (near-white light spreading wide and soft); Berserk = blood and
      // flesh (red travels far, green/blue are absorbed quickly) - same physical model, different material
    const r = THEME.uThemeRed.value;
    sssPass.distance.set(0.028 + (0.036 - 0.028) * r, 0.026 + (0.0085 - 0.026) * r, 0.022 + (0.0045 - 0.022) * r);
    SSS.uSssDist.value.copy(sssPass.distance);
    SSS.uSssTint.value.setRGB(0.9 + 0.1 * r, 1.0 - 0.75 * r, 0.96 - 0.86 * r);   // bone: cool white-jade light; Berserk: blood red
    // human skin (Burley-like mean free paths: red ~3x green ~5x blue, a few mm - soft, warm terminators, red ears when
    // backlit, never waxy); char.humanK blends from the BeastShell profile (1 = human)
    const hk = char.humanK || 0;
    if (hk > 0) { sssPass.distance.lerp(_skinDist, hk); SSS.uSssDist.value.copy(sssPass.distance); SSS.uSssTint.value.lerp(_skinTint, hk); }
    SSS.uNBias.value.set(sun.shadow.normalBias, focus.shadow.normalBias);
    SSS.uSunRange.value = sun.shadow.camera.far - sun.shadow.camera.near; SSS.uSpotNF.value.set(focus.shadow.camera.near, focus.shadow.camera.far);
  } SSS.uSunColor.value.copy(sun.color).multiplyScalar(sun.intensity);
  // lock marker
  if (player.lock) {
    // steady reticle: a smoothed world anchor (no animation bob), projected with the final camera, eased on screen
    if (_lockFor !== player.lock) { _lockFor = player.lock; _lockW.copy(player.lock.pos); _lockS = null; }
    _lockW.lerp(player.lock.pos, 1 - Math.exp(-8 * dt)); camera.updateMatrixWorld();
    lockScreen.copy(_lockW).project(camera);
    if (lockScreen.z < 1) { const x = (lockScreen.x * 0.5 + 0.5) * innerWidth, y = (-lockScreen.y * 0.5 + 0.5) * innerHeight;
      if (!_lockS) _lockS = { x, y }; const k = 1 - Math.exp(-28 * dt); _lockS.x += (x - _lockS.x) * k; _lockS.y += (y - _lockS.y) * k; hud.lockMarker(_lockS); }
    else { hud.lockMarker(null); _lockFor = null; }
  }
  else hud.lockMarker(null);
  if (!PH) hud.update(dt, player, input, debugInfo);
  if (PH !== photo._mbWas) { if (PH) { photo._mb = mblur.enabled; mblur.enabled = false; } else mblur.enabled = photo._mb ?? mblur.enabled; photo._mbWas = PH; }
  mblur.prepare(dt);
  fx.post.pulse = Math.max(0, fx.post.pulse - dt * 1.6); fx.post.ca = Math.max(0, fx.post.ca - dt * 2.5);
  {   // eye lens flares: project the berserk eyes to the screen each frame
    const U = gradePass.uniforms; U.tDepth.value = gtao.depthTexture; U.uNear.value = camera.near; U.uFar.value = camera.far; U.uAspect.value = camera.aspect; U.uEyeBurst.value = bz.eyeBurst || 0; U.uEyeCore.value = bz.k || 0; U.uThemeRed.value = THEME.uThemeRed.value;
    const eyes = bz.eyeData || [];
    [U.uEye0, U.uEye1].forEach((u, i) => { const e = eyes[i]; if (!e || e.I <= 0.001) { u.value.set(0, 0, 0, 0); return; }
      const q = e.p.clone().project(camera); const dist = -e.p.clone().applyMatrix4(camera.matrixWorldInverse).z;
      u.value.set(q.x * 0.5 + 0.5, q.y * 0.5 + 0.5, q.z < 1 && dist > 0 ? dist : -1, q.z < 1 && dist > 0 ? e.I : 0); });
    // the ascension (transform.js) drives the same eye flare while its eyes burn: its eyes, its burst, a tighter streak, ghost cyan
    const asc = ascend.eyeData.some((e) => e.I > 0.001); U.uEyeLen.value = asc ? THREE.MathUtils.clamp(0.24 * camera.projectionMatrix.elements[5] / Math.max(0.3, camera.position.distanceTo(ascend.eyeData[0].p)), 0.05, 0.3) * (1 + 2.2 * Math.max(0, ascend.eyeBurst - 1.0)) : 1;   /* only the first instants of the burst throw the long streak */ U.uEyeCyan.value = asc ? 1 : 0;   // the streak scales with the head on screen: tight at gameplay distance
    if (asc) { U.uEyeBurst.value = ascend.eyeBurst; U.uEyeCore.value = 1;
      [U.uEye0, U.uEye1].forEach((u, i) => { const e = ascend.eyeData[i]; if (!e || e.I <= 0.001) { u.value.set(0, 0, 0, 0); return; }
        const q = e.p.clone().project(camera); const dist = -e.p.clone().applyMatrix4(camera.matrixWorldInverse).z;
        u.value.set(q.x * 0.5 + 0.5, q.y * 0.5 + 0.5, q.z < 1 && dist > 0 ? dist : -1, q.z < 1 && dist > 0 ? e.I : 0); }); }
    // Berserk ready: the eye glow and flare turn red (gone as the beast takes over; never during the ascension)
    U.uEyeReady.value = asc ? 0 : (bz.eyeK || 0) * (1 - THREE.MathUtils.smoothstep(bz.k, 0, 0.3)) * bz.formK;
    U.uEyeFlash.value = asc ? 0 : (bz.eyeFlash || 0) * (1 - THREE.MathUtils.smoothstep(bz.k, 0, 0.3)) * bz.formK;
    if (eyes[0]) U.uEyeSize.value = THREE.MathUtils.clamp(0.12 * camera.projectionMatrix.elements[5] / Math.max(0.3, camera.position.distanceTo(eyes[0].p)), 0.02, 0.35);
    const gl = spirit.glowData || [];
    [U.uGlow0, U.uGlow1].forEach((u, i) => { const e = gl[i]; if (!e || e.I <= 0.001) { u.value.set(0, 0, 0, 0); return; }
      const q = e.p.clone().project(camera); const dist = -e.p.clone().applyMatrix4(camera.matrixWorldInverse).z;
      u.value.set(q.x * 0.5 + 0.5, q.y * 0.5 + 0.5, q.z < 1 && dist > 0 ? dist : -1, q.z < 1 && dist > 0 ? e.I : 0); });
  }
  scorch.update(gdtF);
  bladeBuff.update(gdtF, player); xskill.update(gdtF, player);   // blade coat FX + rime/heat uniforms (after the pose: blades are where they are drawn)
  fx.post.dark = Math.max(0, (fx.post.dark || 0) - dt * 1.2); gradePass.uniforms.uDark.value = fx.post.dark;
  {   // impact lens flash: project and decay
    const B = fx.post.burst; const U = gradePass.uniforms.uBurst.value;
    if (B && B.I > 0.001) { const q = B.p.clone().project(camera); const dist = -B.p.clone().applyMatrix4(camera.matrixWorldInverse).z; U.set(q.x * 0.5 + 0.5, q.y * 0.5 + 0.5, dist, q.z < 1 && dist > 0 ? B.I : 0); B.I *= Math.exp(-dt * 9); }
    else U.w = 0;
  }
  gradePass.uniforms.uPulse.value = fx.post.pulse; fx.post.flash = Math.max(0, (fx.post.flash || 0) - dt * 3.5); gradePass.uniforms.uFlash.value = fx.post.flash; gradePass.uniforms.uCA.value = fx.post.ca * 0.006;   // halved by request
  if (radialPass.strength > 0) char.bones[char.meta.joints.indexOf('chest_jntBnd')].getWorldPosition(_radialFocus);
  radialPass.update(dt, camera, _radialFocus);
  // volume passes only run while there is something to draw (a full-screen ray-march is expensive)
  // only while a trail exists. (perf2) a HIDDEN distortion mesh draws nothing: the ghost arms' sheets are hidden with the default
  // (infinite) draw range, which kept this full-res pass + its half-res scene render on every frame of play. ?distold: old test
  distortPass.enabled = params.has('distold') ? DISTORT_SCENE.children.some((m) => m.geometry.drawRange.count > 0) : DISTORT_SCENE.children.some((m) => m.visible && m.geometry.drawRange.count > 0);
  volPass.enabled = (fire.alive && !fire.noFire) || fire.shock > 0.001;
  blastPass.enabled = (blast.alive && !blast.noFire) || blast.shock > 0.001;
  // (perf) shadow maps render ONCE per frame: three re-renders every shadow map (the 8192 moon + the key spot) inside
  // every renderer.render(scene) with autoUpdate on - the GTAO normal prepass and the motion-blur velocity pass each
  // redrew them. needsUpdate is cleared by three after the first scene render of the frame.
  if (!params.has('shadowall')) { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; }   // (?shadowall: old behaviour, A/B only)
  updateLightPool(dt);
  if (--_sscsScan <= 0) { _sscsScan = 90; scanContactShadows(); }
  // (perf2) the blood mirror renders inside the once-per-frame matrix/skinning lock below (it used to run before it: one
  // whole-scene world-matrix walk + every skeleton's bone texture upload extra per frame). ?reflold: before the lock.
  const reflIn = _mwOnce && !params.has('reflold') && !debugView.active; if (!reflIn) blood.renderReflection([fx.gp.points]);
  // (perf) the late NaN-kill's repair is folded into the motion-blur output: the pass runs only while motion blur is off
  nanKill.enabled = !mblur.enabled || _nanOld;
  if (debugView.active) debugView.render();
  else if (_mwOnce) {   // (perf) see _skelLock: world matrices + skinning matrices once for all the composer's scene renders
    // (perf) a hidden top-level group that opts in (the afterimage pool; the boss while the Sanctum is inactive: ~600
    // objects) draws nothing and nothing reads it, so its world matrices are not walked every frame; it is brought up to date the frame it is shown again
    if (!_hidOld) for (const c of scene.children) if (!c._mwHid && (c.userData.mwSkip || c.userData.mwSkipIf)) { c._mwHid = true; const f = c.updateMatrixWorld; c.updateMatrixWorld = function (force) { if (this.visible || (this.userData.mwSkipIf && !this.userData.mwSkipIf())) f.call(this, force); }; }
    scene.updateMatrixWorld(); scene.matrixWorldAutoUpdate = false; _skelLock = ++_skelFrame;
    sunShadowDirty();
    try { if (reflIn) blood.renderReflection([fx.gp.points]); composer.render(); } finally { scene.matrixWorldAutoUpdate = true; _skelLock = 0; }
  } else composer.render();
  if (window.__afterRender) window.__afterRender();   // autotest frame capture (inert otherwise)   // F4: material-ID / mesh-ID / normals / lighting / wireframe
}
// autotest mode (testing on the user's own GPU via tools/testsrv.py): inert unless ?autotest= is in the URL. Started
// before the warm-up so a test's optional boot() hook can watch the curtain lift (the test body still waits for the load)
if (params.get('autotest')) import('./autotest.js').then((m) => m.runAutotest(params.get('autotest'), params.get('run') || params.get('autotest')));
// warm-up behind the loading screen: every hidden mesh (berserk helmet/gorget/visor, skirt), the fluid fire and blast
// simulations, particles, blood and every post pass are compiled/allocated now, so toggling Berserk never hitches
mark('pre-boss'); await bossReady; mark('boss'); if (boss) sfx.attachBoss(boss);   // the boss is part of the load: nothing streams in (or compiles) after the curtain lifts
{
  // Every shader the session can ever need is compiled here, behind the loading screen, with the scene's final light
  // set (the light count is part of every program, so lights never appear/disappear later): the hub, the Sanctum,
  // the Arbiter and all his effects, every hidden mesh (berserk helmet, skirt, VFX), shadow-depth and contact-shadow
  // depth variants, particles and every post pass. KHR_parallel_shader_compile keeps the loading screen animating.
  for (const k of ['r', 'l', 'gs']) fx.trail(k);
  fx.cx.mkNova();   // the Berserk nova's blade exists before the compile below (it used to compile at the first transform)   // swing trails (and their distortion meshes) exist before the first swing
  scanContactShadows();
  setupLightPool();
  markSpotCasters();   // the follow key light shadows only the characters (see SPOT_CASTERS)
  const shown = [];
  scene.traverse((o) => { if (!o.isLight && !o.visible) { shown.push([o, o.frustumCulled]); o.visible = true; o.frustumCulled = false; } else if (o.isMesh || o.isPoints || o.isLine) { shown.push([o, o.frustumCulled, true]); o.frustumCulled = false; } });
  const c = player.pos.clone(), dt0 = 1 / 60;
  fire.update(dt0, c, 0.5); blast.update(dt0, c, 0.5);
  for (const kind of [0, 1, 3, 5]) fx.gp.emit(c.clone().setY(-50), new THREE.Vector3(), 0.02, kind, 0.01);
  blood.update(dt0); blood.warm();   // (the blood sim pass compiles now, not at the first blood)
  renderer.setRenderTarget(composer.renderTarget1);   // compile the variants actually used (linear HDR target), not canvas ones
  // load profiling (?loadprof): per-stage program / texture counts, the programs each warm-up render still had to create,
  // and each warm-up render's real cost (a 1-px readback waits for the GPU process). Inert otherwise.
  const LP = params.has('loadprof') ? (window.__loadInfo = { stages: {}, late: [] }) : null;
  const lpStage = (k) => { if (!LP) return; const i = renderer.info; LP.stages[k] = { t: Math.round(performance.now() - __t0), programs: i.programs.length, textures: i.memory.textures, geoms: i.memory.geometries }; };
  const lpSync = () => { const gl = renderer.getContext(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); };
  lpStage('warm-start');
  mark('warm-start');
  // 1) every scene material (also ones no camera layer draws), 2) every OTHER program the frame creates (shadow depth
  // variants, post passes, override materials) found by a draw-less discovery frame (prewarm.js) - all issued at once
  // so the driver links them in parallel, then 3) the file textures finish decoding and every texture uploads while it does
  for (const sc of [scene, fxScene, DISTORT_SCENE]) renderer.compile(sc, camera);
  lpStage('compile-scenes');
  // (perf2) the blood mirror's half-res MSAA target is allocated + drawn once here even with no blood yet: its lazy first
  // allocation was a ~150 ms hitch the first time blood touched the floor (the Ascension's blood streams). ?reflwarmold
  const warmFrame = () => { const a0 = blood.any; if (!params.has('reflwarmold')) blood.any = true; blood.renderReflection([fx.gp.points]); blood.any = a0; composer.render(); };
  renderer.setRenderTarget(null);
  fogPass.warm = true;   // the fog wall's volume program compiles with everything else (it is drawn only during the fight)
  const recs = discoverFrame(renderer, warmFrame, [scene, fxScene, DISTORT_SCENE]); const nrec = compileRecords(renderer, recs, LP ? (LP.made = []) : null);
  if (LP) LP.discovered = nrec;
  lpStage('compile-issued');
  await Promise.race([texturesSettled(), new Promise((r) => setTimeout(r, 15000))]); mark('textures'); lpStage('textures');   // every file texture decoded + resident
  { const texs = new Set(); for (const sc of [scene, fxScene, DISTORT_SCENE]) sc.traverse((o) => { for (const m of [].concat(o.material || [])) { for (const v of Object.values(m)) if (v && v.isTexture) texs.add(v); if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u && u.value && u.value.isTexture) texs.add(u.value); } });
    for (const t of texs) if (t.image && !t.isRenderTargetTexture) renderer.initTexture(t); }
  lpStage('tex-init');
  const notReady = await programsReady(renderer, +params.get('progwait') || 20000); if (notReady) console.warn('programs still linking after 20 s:', notReady);   // never wait forever on the driver
  renderer.setRenderTarget(null); mark('compiled'); lpStage('compiled');
  if (LP) lpSync(), lpStage('compiled-sync');
  let lpRBD = null; if (LP) { lpRBD = renderer.renderBufferDirect; const rbd = lpRBD; const rr = renderer.render; let inner = null;   // which draw still creates a program
    renderer.render = function (sc, cam) { const p = inner; inner = sc; try { return rr.call(this, sc, cam); } finally { inner = p; } };
    LP.slow = []; renderer.renderBufferDirect = function (cam, sc, g, m, o, gr) { const n = renderer.info.programs.length, tt = performance.now(), nt = renderer.info.memory.textures; const r = rbd.call(this, cam, sc, g, m, o, gr);
      const dt = performance.now() - tt; if (dt > 20) LP.slow.push([Math.round(dt), m.type, m.name, o.name, renderer.getRenderTarget() ? 'rt' : 'screen', renderer.info.memory.textures - nt, (renderer.properties.get(m).currentProgram || {}).cacheKey?.slice(0, 80)]);
      if (renderer.info.programs.length > n) LP.late.push([m.type, m.name, o.type, o.name, o.isSkinnedMesh, (inner && (inner.name || inner.type)), renderer.getRenderTarget() ? 'rt' : 'screen', m.side, renderer.info.programs[n].cacheKey].join('|')); return r; };
    LP.restore = () => { renderer.renderBufferDirect = rbd; renderer.render = rr; }; }
  for (let i = 0; i < 3; i++) { const n0 = renderer.info.programs.length; warmFrame();
    if (LP) { lpStage('r' + i + 'cpu'); lpSync(); lpStage('r' + i); } }
  if (LP) LP.restore();
  fogPass.warm = false;
  if (window.__bootHook) window.__bootHook('warm');   // autotest: the last warm-up frame (inert otherwise)
  mark('rendered');
  for (const [o, fc, keep] of shown) { if (!keep) o.visible = false; o.frustumCulled = fc; }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));   // let the GPU finish linking before the reveal
  try { player.precomputeFeet(await feetBaked); } catch (e) { console.warn(e); }
  window.__bakeFeet = () => JSON.stringify(player.bakeFeet());
  mark('feet');
  for (const v of [fire, blast]) { v.alive = false; v.k = 0; v.shock = 0; v.fade = 99; }   // warm-up done: volumes back to sleep
  mblur.reset();   // the warm-up renders left their camera as motion blur's 'previous frame': the first real frame starts clean
}
await audioReady; mark('audio');   // decoding overlapped the whole load (never blocks the shader warm-up)
// The game loop starts UNDER the curtain: the canvas still holds the last warm-up frame (every hidden mesh and effect
// forced visible, from the default camera - a white screen), and the first real frames are the slow ones (driver
// uploads / first use of every render target). Only once real frames are on screen and running at speed does the
// loading screen fade, so the fade always reveals a settled, correctly exposed view from the spawn camera.
frame.count = 0; frame.raw = 1;
requestAnimationFrame(frame);
{ const t0 = performance.now();
  while (performance.now() - t0 < 2500 && !(frame.count >= 8 && frame.raw < 0.034)) await new Promise((r) => requestAnimationFrame(r)); }
audio.music.prefetch();   // the boss music streams in the background now (never part of the load)
mark('done'); console.log('load timings', JSON.stringify(window.__loadT)); loading.classList.add('done');
// (the staggered fade: art out in 0.5 s, backdrop to black in 0.72 s, black to the game from 0.42 s to 1.22 s)
setTimeout(() => loading.remove(), 1500);


