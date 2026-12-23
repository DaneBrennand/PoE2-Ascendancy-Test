// Character asset: loads the skinned BeastShell GLB, builds PBR materials from the packed texture sets,
// attaches the BeastEdge weapons and exposes the skeleton for the animation system.
import * as THREE from 'three';
import { BUFF } from './bladebuff.js';
import { BERSERK, BERSERK_GLSL } from './berserk.js';
import { THEME, GHOST_GLSL, gv } from './theme.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bitmapTexture } from './texload.js';
import { trCutChunks } from './trmask.js';
import { OCC, OCC_GLSL } from './limestone.js';

const TEX = 'assets/tex/';
const texCache = new Map();
function tex(name, srgb, renderer) {
  const key = name + srgb;
  if (texCache.has(key)) return texCache.get(key);
  const t = bitmapTexture(TEX + name, { srgb, flipY: false });   // decoded off the main thread (texload.js)
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = renderer ? renderer.capabilities.getMaxAnisotropy() : 8;
  texCache.set(key, t);
  return t;
}

// shared subsurface uniforms (sun direction in view space, updated per frame by main.js)
export const SSS_DIFFUSE = new WeakMap();
export const SSS = { uSunDirView: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(1, 0.85, 0.7) }, uSssStrength: { value: 1.0 },
  // per-form scatter profile (set each frame by main.js): mean free path per channel (m) and the scattered-light tint
  uSssDist: { value: new THREE.Vector3(0.018, 0.015, 0.012) }, uSssTint: { value: new THREE.Color(1, 0.95, 0.85) }, uTransmit: { value: 1.0 }, uTapN: { value: 12 },
  uSunRange: { value: 159 }, uSpotNF: { value: new THREE.Vector2(0.5, 18) }, uNBias: { value: new THREE.Vector2(0.012, 0.02) } };
// GLSL: how much this texel scatters (the authored SSS map drives the amount; the per-form profile drives colour/distance)
const SSS_AMOUNT = '#define sssAmount() (clamp(dot(texture2D(uSssMap, vMapUv).rgb, vec3(0.6, 0.35, 0.05)) * 4.0, 0.0, 1.0) * SSS_AMT_SCALE)';   // a macro: vMapUv is declared after <common>
export function addSSS(m, matName, renderer, opts = {}) {
  const bz = opts.berserk !== false;   // the player's materials carry the Berserk blood/bleed layer; other characters don't
  const sssTex = opts.sssTex || tex(matName + '_sss.webp', true, renderer);
  const sssU = { value: sssTex };
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uSssMap = sssU;
    if (bz) {
    sh.uniforms.uBerserk = BERSERK.uBerserk; sh.uniforms.uBTime = BERSERK.uBTime; sh.uniforms.uBzTint = BERSERK.uBzTint;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + BERSERK_GLSL.vertPars)
      .replace('#include <project_vertex>', BERSERK_GLSL.vertMain + '\n#include <project_vertex>');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + BERSERK_GLSL.fragPars)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + (m.userData.skirtDissolve ? BERSERK_GLSL.skirt : '') + BERSERK_GLSL.albedo)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + BERSERK_GLSL.rough)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + BERSERK_GLSL.metal)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + BERSERK_GLSL.emissive);
    }
    if (opts.extra) opts.extra(sh); for (const k of Object.keys(SSS)) sh.uniforms[k] = SSS[k];
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uSssMap; uniform vec3 uSunDirView; uniform vec3 uSunColor; uniform float uSssStrength; uniform vec3 uSssDist; uniform vec3 uSssTint; uniform float uTransmit, uSunRange; uniform int uTapN; uniform vec2 uSpotNF, uNBias;\n#define SSS_AMT_SCALE ' + (opts.amount ?? 1).toFixed(3) + '\n#define SSS_SIGN ' + (opts.skin ? '-1.0' : '1.0') + '\n' + SSS_AMOUNT)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n#define TRANS_WRAP ' + (opts.transmitWrap ?? 0.25).toFixed(3) + '\n' + TRANSMIT_GLSL)
      .replace('#include <opaque_fragment>', `
        #ifdef SSS_DIFFUSE_PASS
          // subsurface diffuse only (sss.js): the lit diffuse that enters the material, tinted/weighted by the SSS
          // colour map (metal never scatters); specular and emission are excluded - they stay sharp
          // rgb: ALL the diffuse light that entered the (non-metal) surface - the pass diffuses it like a real subsurface
          // profile; a: SSS surface mask (>0) + how strongly this texel scatters (authored SSS map)
          gl_FragColor = vec4(totalDiffuse * (1.0 - metalnessFactor), SSS_SIGN * (0.02 + 0.98 * sssAmount() * (1.0 - metalnessFactor)));   // negative alpha: human skin (sss.js limits its scatter gain)
        #else
          #include <opaque_fragment>
        #endif`);
  };
  m.customProgramCacheKey = () => 'sss_' + (bz ? '' : 'nb_' + (opts.key || '')) + (m.userData.skirtDissolve ? 'skirt' : '') + (m.userData.dissolve ? 'd' : '');
  // diffuse-only twin used by the screen-space SSS pass (same lighting code, same shared uniforms)
  const v = m.clone(); v.defines = Object.assign({}, m.defines, { SSS_DIFFUSE_PASS: '' });
  v.onBeforeCompile = m.onBeforeCompile; v.customProgramCacheKey = () => m.customProgramCacheKey() + '_sssD';
  SSS_DIFFUSE.set(m, v);   // (a WeakMap, never userData: userData is JSON-cloned)
}
// Transmission (Jimenez-style translucency): light arriving from BEHIND passes through thin geometry. The thickness is
// read from the light's shadow map (distance from the first surface the light hit to this point), and attenuated per
// channel by the form's scatter distances - horn tips, plate rims, fins and the skull glow when backlit, thick parts don't.
const TRANSMIT_GLSL = /* glsl */`
  const vec2 TRANS_DISC[12] = vec2[12](vec2(-0.326,-0.406), vec2(-0.840,-0.074), vec2(-0.696,0.457), vec2(-0.203,0.621), vec2(0.962,-0.195), vec2(0.473,-0.480),
    vec2(0.519,0.767), vec2(0.185,-0.893), vec2(0.507,0.064), vec2(0.896,0.412), vec2(-0.322,-0.933), vec2(-0.792,-0.598));
  {
    float sA = sssAmount() * (1.0 - metalnessFactor) * uTransmit;
    vec3 Tk = 1.0 / max(uSssDist * 1.2, vec3(1e-4));
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    {
      vec4 sc = vDirectionalShadowCoord[0]; sc.xyz /= sc.w;
      if (sA > 0.0 && sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0) {
        // 12-tap rotated Poisson disc over ~2 texels: transmittance averaged, so the thickness reads smoothly (no
        // shadow-map texel blocks) - light diffusing through the material is soft anyway
        vec2 tx = 2.0 / directionalLightShadows[0].shadowMapSize; float ang = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
        mat2 R = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)); vec3 T = vec3(0.0);
        for (int k = 0; k < uTapN; k++) {   // uniform bound (not unrolled)
          vec2 o = R * TRANS_DISC[k];
          float occ = unpackRGBAToDepth(textureLod(directionalShadowMap[0], sc.xy + o * tx, 0.0));
          float th = max(0.0, (sc.z - occ) * uSunRange - uNBias.x);   // minus the shadow normal-bias offset baked into the coord
          T += exp(-th * Tk);
        }
        T /= 12.0;
        float back = clamp(TRANS_WRAP - dot(normal, directionalLights[0].direction), 0.0, 1.0);
        reflectedLight.directDiffuse += directionalLights[0].color * T * back * BRDF_Lambert(material.diffuseColor) * uSssTint * sA;
      }
    }
    #endif
    #if defined(USE_SHADOWMAP) && NUM_SPOT_LIGHT_SHADOWS > 0 && NUM_SPOT_LIGHT_COORDS > 0
    {
      vec4 sc = vSpotLightCoord[0]; sc.xyz /= sc.w;
      if (sA > 0.0 && sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0) {
        vec2 tx = 1.5 / spotLightShadows[0].shadowMapSize; float ang = fract(sin(dot(gl_FragCoord.xy, vec2(39.346, 11.135))) * 43758.5453) * 6.2832;
        mat2 R = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)); vec3 T = vec3(0.0); float fz = perspectiveDepthToViewZ(sc.z, uSpotNF.x, uSpotNF.y);
        for (int k = 0; k < uTapN; k++) {   // uniform bound (not unrolled)
          float occ = unpackRGBAToDepth(textureLod(spotShadowMap[0], sc.xy + R * TRANS_DISC[k] * tx, 0.0));
          T += exp(-max(0.0, perspectiveDepthToViewZ(occ, uSpotNF.x, uSpotNF.y) - fz - uNBias.y) * Tk);
        }
        T /= 12.0;
        vec3 lv = spotLights[0].position + vViewPosition; float ld = length(lv); vec3 L = lv / ld;
        float att = getDistanceAttenuation(ld, spotLights[0].distance, spotLights[0].decay) * getSpotAttenuation(spotLights[0].coneCos, spotLights[0].penumbraCos, dot(L, spotLights[0].direction));
        float back = clamp(TRANS_WRAP - dot(normal, L), 0.0, 1.0);
        reflectedLight.directDiffuse += spotLights[0].color * att * T * back * BRDF_Lambert(material.diffuseColor) * uSssTint * sA;
      }
    }
    #endif
  }
`;
const HAS_GLOW = new Set(['BeastShellBody_Double', 'BeastShellBody_Opaque', 'BeastShellHelmet']);

// Shared uniforms used by dissolve/phase effects on weapons
export const dissolveChunk = {
  pars: /* glsl */`
    uniform float uDissolve; uniform vec3 uEdgeColor; uniform float uEdgeWidth; uniform float uGlowBoost;
    varying vec3 vObjPos;
    float hash3(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    float vnoise(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
      return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z); }
    float fbm3(vec3 p){ return vnoise(p)*0.55 + vnoise(p*2.13)*0.3 + vnoise(p*4.7)*0.15; }
  `,
};

// DEPTH LAYERING (armour layers never visibly interpenetrate): legs < skirt cloth < hip plates. A material with
// DEPTH_LAYER (metres) moves each vertex that far toward the camera ALONG THE VIEW RAY, scaled by the per-vertex aLayer
// weight: the projected screen position is identical (no swelling, nothing shifts), only depth changes, so the outer
// layer always wins the depth test against the one under it by up to that distance. The cloth/plate sim keeps real
// penetration shallow; this hides what remains.
if (!THREE.ShaderChunk.project_vertex.includes('DEPTH_LAYER')) {
  THREE.ShaderChunk.uv_pars_vertex += '\n#ifdef DEPTH_LAYER\nattribute float aLayer;\n#endif\n';
  THREE.ShaderChunk.project_vertex += '\n#ifdef DEPTH_LAYER\n{ float dl = length( mvPosition.xyz ); gl_Position = projectionMatrix * vec4( mvPosition.xyz * ( 1.0 - ( DEPTH_LAYER ) * aLayer / max( dl, 0.25 ) ), mvPosition.w ); }\n#endif\n';
}
export const DEPTH_LAYERS = { BeastShellBody_Double: 0.04, BeastShellBody_Opaque: 0.08 };   // skirt 4 cm over legs, plates 8 cm (over the skirt)
function makeMaterial(matName, renderer) {
  const isDouble = matName === 'BeastShellBody_Double';
  const m = new THREE.MeshStandardMaterial({
    map: tex(matName + '_albedo.webp', true, renderer),
    normalMap: tex(matName + '_normal.webp', false, renderer),
    roughnessMap: tex(matName + '_orm.webp', false, renderer),
    metalnessMap: tex(matName + '_orm.webp', false, renderer),
    aoMap: tex(matName + '_orm.webp', false, renderer),
    roughness: 1, metalness: 1, aoMapIntensity: 1,
  });
  m.normalScale.set(1, -1); // source normals are DirectX (Y-down) convention
  if (matName === 'BeastEdge') { // authored glow map, off by default; skills amplify it (emissiveIntensity)
    m.emissiveMap = tex(matName + '_glow.webp', true, renderer); m.emissive.set(0xffffff); m.emissiveIntensity = 0;
  }
  if (HAS_GLOW.has(matName)) {
    m.emissiveMap = tex(matName + '_glow.webp', true, renderer);
    m.emissive.set(0xffffff);
    m.emissiveIntensity = 2.0;
  }
  if (isDouble) {
    m.side = THREE.DoubleSide;
    m.alphaTest = 0.3; m.alphaToCoverage = true;   // smooth cutout edges with MSAA instead of hard aliased stair-steps
    m.transparent = false;
  }
  if (matName === 'BeastShellHelmet') m.emissive.setRGB(1.0, 0.3, 0.2);   // Berserk visor / helmet glow: the authored map is orange-white; tinted so the eye slits burn blood red at HDR instead of blowing out to white slashes
  if (HAS_GLOW.has(matName)) m.userData.glowBase = 4.0;   // Berserk body/skull glow: HDR emission (blooms and reads as light without swamping the silhouette), scaled by Berserk k   // body glow: Berserk only (scaled at runtime)
  m.userData.skirtDissolve = isDouble;
  if (DEPTH_LAYERS[matName]) m.defines = Object.assign({}, m.defines, { DEPTH_LAYER: DEPTH_LAYERS[matName].toFixed(3) });
  addSSS(m, matName, renderer);
  m.name = matName;
  return m;
}

// Auxiliary passes (shadow depth, GTAO depth/normals feeding AO, soft particles, volumes, lens-flare occlusion) must respect
// alpha cutouts, or the transparent gaps between skirt strands are treated as a solid sheet: AO and contact shadows behind
// it get knocked out in a halo. This builds a variant of any depth/normal material that discards exactly like `src` does.
const _cutCache = new WeakMap();
export function cutoutVariant(base, src) {
  const m = base; m.side = src.side;
  m.userData.cutSrc = src;
  const U = { uCutMap: { value: src.map }, uCutTest: { value: src.alphaTest }, uCutXf: { value: src.map ? src.map.matrix : new THREE.Matrix3() } };
  const baseOBC = m.userData.baseOBC;   // the override material's own injection (e.g. the SSS occluder's alpha-0 write), chained first
  const rv = !!(src.userData.rev && src.userData.dissolve);   // weapon dissolve / grip->tip materialise mask (addDissolve): same discard as the shaded pass
  m.onBeforeCompile = (sh, r) => {
    if (baseOBC) baseOBC(sh, r);
    Object.assign(sh.uniforms, U); sh.uniforms.uBerserk = BERSERK.uBerserk; sh.uniforms.uBTime = BERSERK.uBTime; sh.uniforms.uBzTint = BERSERK.uBzTint;
    // inject before main(): not every built-in shader includes <common> (MeshNormalMaterial's fragment doesn't)
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec2 vCutUv; uniform mat3 uCutXf;\n' + BERSERK_GLSL.vertPars + '\nvoid main() {')
      .replace('#include <project_vertex>', 'vCutUv = (uCutXf * vec3(uv, 1.0)).xy;\n' + BERSERK_GLSL.vertMain + '\n#include <project_vertex>');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec2 vCutUv; uniform sampler2D uCutMap; uniform float uCutTest;\n' + BERSERK_GLSL.fragPars + '\nvoid main() {')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (texture2D(uCutMap, vCutUv).a < uCutTest) discard;
        ${src.userData.skirtDissolve ? '{ vec4 diffuseColor = vec4(1.0); ' + BERSERK_GLSL.skirt + ' }' : ''}`);
    if (rv) {   // every auxiliary pass (shadow depth, GTAO depth/normals, contact-shadow depth, SSS occluder) sees exactly the revealed part
      sh.uniforms.uDissolve = src.userData.dissolve; sh.uniforms.uRevY = src.userData.rev;
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vObjPos;\nvoid main() {\n  vObjPos = position;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float uRevY;\n' + dissolveChunk.pars.replace('uniform vec3 uEdgeColor; uniform float uEdgeWidth; uniform float uGlowBoost;', '') + '\nvoid main() {')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (fbm3(vObjPos*9.0) * 0.85 + (vObjPos.y*0.25+0.5)*0.15 - uDissolve < 0.0) discard;
        if (uRevY < 50.0 && uRevY - max(vObjPos.y, -1.5 * vObjPos.y) + (fbm3(vObjPos * vec3(16.0, 5.0, 16.0)) - 0.5) * 0.08 < 0.0) discard;`);
    }
    if (src.userData.trLayer !== undefined) trCutChunks(src.userData.trLayer, !!src.userData.trRigid, src.userData.trLen).inject(sh);   // ascension burn / reveal mask (trmask.js)
    if (src.userData.occ) {   // (14:33) the isometric camera's crumble-out (limestone.js OCC): the prepasses see exactly the drawn stone
      Object.assign(sh.uniforms, OCC);
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vOccW;\nvoid main() {')
        .replace('#include <project_vertex>', 'vOccW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#include <project_vertex>');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vOccW;\n' + OCC_GLSL + '\nvoid main() {')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          { float occIn; float occE = occCut(vOccW, occIn, gl_FrontFacing ? 1.0 : 0.0); if (occE > 0.0 || (!gl_FrontFacing && occIn < 0.5)) discard; }`);
    }
  };
  const bk = baseOBC && base.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? base.customProgramCacheKey() : '';
  m.customProgramCacheKey = () => 'cut_' + bk + (src.userData.occ ? 'occ' : '') + (rv ? 'rv' : '') + (src.userData.skirtDissolve ? 's' : '') + (src.userData.trLayer !== undefined ? (src.userData.trRigid ? 'trR' : 'tr') : '') + base.type;
  return m;
}
// per-source cached variant of a shared override material (e.g. GTAO's MeshNormalMaterial)
// does this material need its own auxiliary-pass variant (alpha cutout or the ascension mask)?
export const needsCut = (m) => (m.alphaTest > 0 && !!m.map) || (m.userData && (m.userData.trLayer !== undefined || !!m.userData.rev || !!m.userData.occ));
export function cutoutFor(overrideMat, src) {
  let byOv = _cutCache.get(src); if (!byOv) { byOv = new Map(); _cutCache.set(src, byOv); }
  let v = byOv.get(overrideMat);
  if (!v) { const c = overrideMat.clone(); if (Object.prototype.hasOwnProperty.call(overrideMat, 'onBeforeCompile')) { c.userData.baseOBC = overrideMat.onBeforeCompile; c.customProgramCacheKey = overrideMat.customProgramCacheKey; }
    v = cutoutVariant(c, src); byOv.set(overrideMat, v); }
  return v;
}

export { tex as loadTex };
// plain: the human (base form) weapons - same dissolve / phase-in, but no magic in the light: the authored glow map
// (Worldcutter) keeps its own colour, the dissolve edge is a pale bone-white seam, no blood grade, no ghost tint
export function addDissolve(material, opts = {}) {
  const plain = !!opts.plain;
  const m = material.clone();
  m.userData.dissolve = { value: 0 };
  m.userData.edge = { value: plain ? new THREE.Color(1.2, 1.1, 0.95) : new THREE.Color(3.0, 0.45, 0.15) };
  m.userData.glow = { value: 0 };
  // materialise (weapons.js materialise): the blade grows out of the grip to the tip along its axis (object +y; the
  // pommel below the hand fills in at 1.5x the pace). Past the noise-broken front nothing is drawn (discard); behind it the
  // blade is its normal lit self, with a thin hot seam at the front (ghost cyan in bone form via ghostify). 99 = idle.
  m.userData.rev = { value: 99 };
  const base = material.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    if (base) base(sh, r);
    sh.uniforms.uDissolve = m.userData.dissolve;
    sh.uniforms.uEdgeColor = m.userData.edge;
    sh.uniforms.uEdgeWidth = { value: 0.08 };
    sh.uniforms.uGlowBoost = m.userData.glow; sh.uniforms.uThemeRed = THEME.uThemeRed;
    sh.uniforms.uBuff = opts.noBuff ? { value: 0 } : BUFF.uBuff; sh.uniforms.uBuffFrost = BUFF.uBuffFrost; sh.uniforms.uBuffTime = BUFF.uBuffTime;   // blade coat (bladebuff.js); noBuff: scabbards (same program, their own zero uniform)
    sh.uniforms.uBzW = opts.noBuff ? { value: 0 } : BERSERK.uBerserk;   // Berserk on the blades: a dark blood-tempered steel, not a red mirror
    sh.uniforms.uRevY = m.userData.rev;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uThemeRed;\nuniform float uBuff, uBuffFrost, uBuffTime, uBzW, uRevY;\n' + GHOST_GLSL + '\n' + dissolveChunk.pars)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float dn = fbm3(vObjPos*9.0) * 0.85 + (vObjPos.y*0.25+0.5)*0.15;
        float dEdge = dn - uDissolve;
        if (dEdge < 0.0) discard;
        float rvEdge = 0.0;
        if (uRevY < 50.0) {   // materialising: nothing exists past the front; behind it the blade is its normal lit self
          float rvE = uRevY - max(vObjPos.y, -1.5 * vObjPos.y) + (fbm3(vObjPos * vec3(16.0, 5.0, 16.0)) - 0.5) * 0.08;
          if (rvE < 0.0) discard;
          rvEdge = 1.0 - smoothstep(0.0, 0.045, rvE);
        }`)
      // blade coat (bladebuff.js): bone form = ghostflame (18:27: was white frost rime) - cold fire licking up the steel, the
      // steel under it darkened like it is burning cold; flame = the steel glowing red-hot under the licking flames.
      // Coverage pattern: domain-warped value-noise fbm + fine grain, scrolled UP the blade so it creeps like flame.
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 preStain = diffuseColor.rgb;   // the steel before the Berserk stain (applied right after this chunk)
        float bladeK = smoothstep(0.08, 0.2, vObjPos.y) * uBuff;
        vec3 rw = vObjPos * 9.0 - vec3(0.0, uBuffTime * 0.9, 0.0); vec3 rq = vObjPos * vec3(60.0, 24.0, 60.0) - vec3(0.0, uBuffTime * 9.0, 0.0) + (vec3(vnoise(rw), vnoise(rw + 7.1), vnoise(rw + 3.3)) - 0.5) * 2.2;
        float rFine = vnoise(vObjPos * 190.0);
        float rCov = bladeK * uBuffFrost * 0.62;   // patchy: cold-flame tongues creeping up, bare steel shows between them
        float rimeM = rCov > 0.001 ? smoothstep(1.02 - rCov * 0.9, 1.17 - rCov * 0.9, fbm3(rq) * 0.8 + rFine * 0.35) : 0.0;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.4, 0.5, 0.47), rimeM * 0.7);`)   // ghostflame-darkened steel (no white rime)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.5, rimeM * 0.6);
        // Berserk blade: the full red stain on a metal turns its specular into a red mirror (a flat 'neon' blade). Keep the
        // steel's own detail, darkened and tempered toward blood red, so engraving / edges / reflections stay readable.
        if (uBzW > 0.001) { float sl = dot(preStain, vec3(0.3, 0.55, 0.15));
          diffuseColor.rgb = mix(diffuseColor.rgb, preStain * vec3(0.5, 0.2, 0.19) + vec3(0.06, 0.0, 0.0) * sl, uBzW * 0.75); }`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, metalnessFactor * 0.7, rimeM);`)
      .replace('#include <emissivemap_fragment>', plain ? `#include <emissivemap_fragment>
        float edgeT = 1.0 - smoothstep(0.0, uEdgeWidth, dEdge);
        totalEmissiveRadiance += uEdgeColor * edgeT * step(0.001, uDissolve) * 2.0;
        totalEmissiveRadiance += uEdgeColor * rvEdge * 2.0;
` : `#include <emissivemap_fragment>
        {   // blade glow grade: deep blood red, high contrast - mid tones sink, only the brightest veins run hot
          float eMax = max(max(emissive.r, emissive.g), emissive.b);
          if (eMax > 1e-4) {
            float Ln = clamp(max(max(totalEmissiveRadiance.r, totalEmissiveRadiance.g), totalEmissiveRadiance.b) / eMax, 0.0, 1.0);
            float Lc = pow(Ln, 3.4);   // high contrast: the glow lives in the brightest veins / edge, mid tones stay steel
            vec3 tint = mix(vec3(0.5, 0.004, 0.01), vec3(1.2, 0.08, 0.05), smoothstep(0.85, 1.0, Ln));
            totalEmissiveRadiance = tint * Lc * eMax * 1.1;
          }
        }
        float edgeT = 1.0 - smoothstep(0.0, uEdgeWidth, dEdge);
        totalEmissiveRadiance += uEdgeColor * edgeT * step(0.001, uDissolve) * 4.0;
        totalEmissiveRadiance += uEdgeColor * rvEdge * 2.2;   // the materialising front: a thin hot seam (ghost cyan in bone form, below)
        totalEmissiveRadiance = ghostify(totalEmissiveRadiance, 1.0 - uThemeRed);   // bone form: cold cyan ghost light in the blades
        {   // blade coat light: ghostflame (bone) / flame heat (red, Berserk) crawling up the steel, strongest at grazing edges
          // (18:27: the bone coat's ice-white rime glints are gone - cold-fire tongues rising through the coat instead, GHOST palette)
          float gfl = fbm3(vObjPos * vec3(26.0, 8.0, 26.0) - vec3(0.0, uBuffTime * 2.1, 0.0));
          float gEdge = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
          totalEmissiveRadiance += mix(${gv(0.04, 0.45, 0.52)}, ${gv(0.45, 1.25, 1.3)}, gfl * gfl) * (rimeM * (0.05 + 0.5 * gfl * gfl * gfl) + bladeK * 0.08 * gfl * gfl * gEdge * gEdge) * uBuffFrost;
          float heat = bladeK * (1.0 - uBuffFrost);
          if (heat > 0.001) {
            float fl = fbm3(vObjPos * vec3(22.0, 7.0, 22.0) - vec3(0.0, uBuffTime * 1.6, 0.0));
            float edge = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
            totalEmissiveRadiance += vec3(0.6, 0.014, 0.01) * heat * (0.005 + 0.3 * fl * fl * fl) * (edge * edge);   // a subtle ember along the edges under the fire, never a lit-up blade
          }
        }
`);
  };
  m.customProgramCacheKey = () => (plain ? 'dissolve_plain' : 'dissolve_sss');
  return m;
}

export async function loadCharacter(renderer) {
  const gltf = await new GLTFLoader().loadAsync('assets/beastshell.glb');
  const meta = await (await fetch('assets/skeleton.json')).json();
  meta.plates = await (await fetch('assets/plates.json')).json();   // hip/pelvis plate rig + leg armour volumes (tools/build_plates.py)
  const root = gltf.scene;
  const mats = {};
  const getMat = (n) => (mats[n] ||= makeMaterial(n, renderer));
  let skinned = null;
  const weapons = {};
  root.traverse((o) => {
    if (!o.isMesh) return;
    const matName = o.userData.material || (o.parent && o.parent.userData.material);
    o.material = getMat(matName || 'BeastShellBody_Opaque');
    o.castShadow = true; o.receiveShadow = true;
    // cutout surfaces (skirt strands): shadow maps see exactly what the shaded pass sees - same alpha cutout and Berserk dissolve
    if (o.material.alphaTest > 0) o.customDepthMaterial = cutoutVariant(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), o.material);
    if (o.isSkinnedMesh) { skinned = o; o.frustumCulled = false; }
  });
  // collect weapon meshes (unskinned) and detach them
  for (const n of ['Sword1H_R', 'Sword1H_L', 'GS_SwordR', 'GS_SwordL', 'Greatsword00', 'Greatsword01', 'Greatsword02']) {
    const o = root.getObjectByName(n);
    const mesh = o.isMesh ? o : o.children.find((c) => c.isMesh);
    o.parent.remove(o);
    mesh.material = addDissolve(getMat('BeastEdge'));
    mesh.castShadow = true;
    weapons[n] = o;
  }
  // aLayer weights: every skirt-cloth vertex; on the body only the hip/pelvis plate pieces (plates.json plateVerts)
  { const dbl = root.getObjectByName('BodyDouble'), opq = root.getObjectByName('BodyOpaque');
    const setW = (o, f) => { const m = o && (o.isMesh ? o : o.children.find((c) => c.isMesh)); if (!m) return; const n = m.geometry.attributes.position.count; const a = new Float32Array(n); f(a, n); m.geometry.setAttribute('aLayer', new THREE.BufferAttribute(a, 1)); };
    setW(dbl, (a) => a.fill(1));
    setW(opq, (a, n) => { for (const i of (meta.plates && meta.plates.plateVerts) || []) if (i < n) a[i] = 1; }); }
  const skeleton = skinned.skeleton;
  // BeastShell leg bind fix: its meshes are modelled in the rig's A-pose (feet apart: ankles at x = +-0.20 m, thighs
  // abducted ~6 deg) but were bound with the runtime skeleton bind (skeleton.json: straight legs, ankles at +-0.11), so
  // every BeastShell leg vertex sat off its joints - the boots 10-11 cm OUTBOARD of the ankles (feet wider than the
  // animation puts them, swinging about an off-centre ankle when the foot turns). The human was re-posed per joint from its
  // own Maya A-pose bind and sits on the joints. The leg joints' inverse binds now come from the rig's A-pose bind (the
  // Gladiator skinCluster bindPreMatrix, same PoE rig; the BeastShell boot verts match it to < 1 cm), so both forms
  // deform identically. char.skeletonRT keeps the runtime-bind inverses for meshes re-posed into it (human.js).
  const RT_INV = skeleton.boneInverses.map((m) => m.clone());
  { const LEG = {"L_thigh_jntBnd":[0.10035,-0.99479,-0.01811,0.0,0.00182,-0.01801,0.99984,0.0,-0.99495,-0.10037,-0.0,-0.0,0.10888,0.99848,0.0,1.0],"L_knee_jntBnd":[0.0998,-0.9893,-0.10645,0.0,0.01068,-0.10591,0.99432,0.0,-0.99495,-0.10037,0.0,-0.0,0.15502,0.54107,-0.00833,1.0],"L_knee_attachment_jntBnd":[0.0998,-0.9893,-0.10645,0.0,0.01068,-0.10591,0.99432,0.0,-0.99495,-0.10037,0.0,-0.0,0.15502,0.54107,-0.00833,1.0],"L_ankle_jntBnd":[0.07422,-0.42367,0.90277,0.0,0.03841,0.90581,0.42194,0.0,-0.9965,0.00336,0.0835,0.0,0.20143,0.08106,-0.05782,1.0],"L_foot_jntBnd":[0.01124,0.00633,0.99992,-0.0,0.01007,0.99993,-0.00644,0.0,-0.99989,0.01014,0.01117,0.0,0.21157,0.02315,0.06558,1.0],"aux_L_foot_attachment":[0.9965,-0.00336,-0.0835,-0.0,0.0034,0.99999,0.0003,0.0,0.0835,-0.00058,0.99651,0.0,0.20947,0.00715,0.04111,1.0],"L_toe_jntBnd":[0.01124,0.00633,0.99992,0.0,0.01007,0.99993,-0.00644,-0.0,-0.99989,0.01014,0.01117,0.0,0.21258,0.02372,0.15557,1.0],"R_thigh_jntBnd":[0.10035,0.99479,0.01811,-0.0,0.00182,0.01801,-0.99984,-0.0,-0.99495,0.10037,0.0,-0.0,-0.10888,0.99848,0.0,1.0],"R_knee_jntBnd":[0.0998,0.9893,0.10645,-0.0,0.01068,0.10591,-0.99432,-0.0,-0.99495,0.10037,-0.0,-0.0,-0.15502,0.54107,-0.00833,1.0],"R_knee_attachment_jntBnd":[0.0998,0.9893,0.10645,-0.0,0.01068,0.10591,-0.99432,-0.0,-0.99495,0.10037,-0.0,-0.0,-0.15502,0.54107,-0.00833,1.0],"R_ankle_jntBnd":[0.07422,0.42367,-0.90277,-0.0,0.03841,-0.90581,-0.42194,-0.0,-0.9965,-0.00336,-0.0835,-0.0,-0.20143,0.08106,-0.05782,1.0],"R_foot_jntBnd":[0.01124,-0.00633,-0.99992,0.0,0.01007,-0.99993,0.00644,-0.0,-0.99989,-0.01014,-0.01117,-0.0,-0.21157,0.02315,0.06558,1.0],"aux_R_foot_attachment":[0.9965,0.00336,0.0835,0.0,-0.0034,0.99999,0.0003,0.0,-0.0835,-0.00058,0.99651,0.0,-0.20947,0.00715,0.04111,1.0],"R_toe_jntBnd":[0.00952,0.15017,-0.98861,-0.0,0.01171,-0.98861,-0.15006,-0.0,-0.99989,-0.01014,-0.01117,-0.0,-0.21258,0.02372,0.15557,1.0]};
    const fixed = new Set(), _m = new THREE.Matrix4();
    root.traverse((o) => { if (!o.isSkinnedMesh) return; const sk = o.skeleton;
      for (const n in LEG) { const i = sk.bones.findIndex((b) => b.name === n); if (i < 0) continue; const ib = sk.boneInverses[i]; if (fixed.has(ib)) continue; fixed.add(ib);
        ib.copy(_m.fromArray(LEG[n]).invert()); }
      sk.computeBoneTexture && sk.boneTexture && (sk.boneTexture.needsUpdate = true); }); }
  const bones = meta.joints.map((n) => skeleton.bones.find((b) => b.name === n));
  const skeletonRT = new THREE.Skeleton(skeleton.bones, RT_INV);
  return { root, skeleton, skeletonRT, bones, meta, weapons, materials: mats, makeWeaponMat: () => addDissolve(getMat('BeastEdge')) };
}
