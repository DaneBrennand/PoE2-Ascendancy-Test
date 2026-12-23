// Human base form (the Gladiator, before the Ascendancy): skinned body / face / hair / outfit from Gladiator_armour.mb
// (visible set: armour_Gladiator body + the StrDex_A outfit) and the human weapons (Commander Sword R + Falchion L twin
// blades, Montante greatsword, the Worldcutter for World Splitter). Built by tools/build_human.py + tools/human_tex.py.
// The meshes carry their authored Maya skin weights, re-posed into the BeastShell bind, and bind to the SAME skeleton:
// every animation, IK, foot planting and ragdoll works unchanged.
//   char.setHuman(on)  swaps the visible set (meshes + weapons) between the human and the BeastShell
//   char.humanMats     the human body materials (skin, eyes, brows, scalp stubble, hair, tunic, sandals, gloves)
//   char.humanMeshes   { HumanSkin, HumanEyes, ... } skinned meshes
//   char.humanEyes     { bone (head joint), local: [eye x<0, eye x>0] in head space, radius, world(out?) -> [Vector3, Vector3] }
//   char.hair          HairSim (hair.js): strand physics, char.hair.update(dt) per frame, .reset()
//   char.humanScabbards { R1, L1, GS0 } sheath meshes (mounted by weapons.js on the hips / back, with sway physics)
//   char.humanBurnables () -> the scabbard meshes (for the Ascension burn; with char.humanWeapons = every rigid human mesh)
//   char.humanK        1 = human, 0 = BeastShell (drives the skin subsurface profile in main.js; a transition may animate it)
import * as THREE from 'three';
import { THEME } from './theme.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { addSSS, loadTex, cutoutVariant, addDissolve } from './character.js';
import { hairShade, hairTangents, HairSim } from './hair.js';

const HAIRY = new Set(['HumanHair', 'HumanBrows', 'HumanScalp']);
const T = (n, srgb, r) => loadTex('human/' + n, srgb, r);
// clothing sits on the skin: each layer wins the depth test by up to this much along the view ray (same mechanism as
// the BeastShell skirt / hip plates, character.js DEPTH_LAYER) - no z-fighting where the cloth hugs the body
const LAYER = { HumanTunic: 0.012, HumanBoots: 0.008, HumanGloves: 0.008, HumanHair: 0.006 };

function pbr(name, r, o = {}) {
  const P = o.physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const orm = o.noOrm ? null : T(name + '_orm.webp', false, r);
  const m = new P(Object.assign({
    map: T(name + '_albedo.webp', true, r),
    normalMap: o.noNormal ? null : T(name + '_normal.webp', false, r),
    roughnessMap: orm, metalnessMap: orm, aoMap: orm, roughness: 1, metalness: orm ? 1 : 0, aoMapIntensity: 1,
  }, o.params || {}));
  if (m.normalMap) m.normalScale.set(1, -1);   // PoE normals are DirectX (Y down), like the BeastShell set
  m.name = name;
  return m;
}

function humanMaterial(name, r) {
  let m;
  switch (name) {
    case 'HumanSkin':   // DielectricSpecGloss + Skin.fxgraph: SSS 1.0, Translucency 0.3, fuzz 0.57, oil 0.09
      // dielectric skin: F0 0.028 (ior 1.4, full specular), the authored roughness map remapped into the 0.38-0.52
      // lobe range (wet eyes / lips at the glossy end), a light fuzz sheen, and cavity occlusion from the AO channel
      // on the direct diffuse too (eye sockets, lip line, nostrils read under the key light, not only in ambient)
      m = pbr(name, r, { physical: true, params: { ior: 1.4, specularIntensity: 0.85, sheen: 0.12, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.85, 0.7, 0.62) } });
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb *= mix(1.0, texture2D(aoMap, vAoMapUv).r, 0.4);')
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = 0.38 + 0.14 * roughnessFactor;');
      };
      addSSS(m, name, r, { berserk: false, skin: true, key: 'humanskin', transmitWrap: -0.15, amount: 0.6, sssTex: T('HumanSkin_sss.webp', true, r) });   // transmission only where the light is truly behind (ears, fingers, nostrils), never a lit-side wash
      break;
    case 'HumanEyes':   // wet eyeball: clear coat over the iris / sclera
      m = pbr(name, r, { physical: true, noNormal: true, params: { clearcoat: 1, clearcoatRoughness: 0.08, ior: 1.376, envMapIntensity: 1.4 } });
      // Eye.fxgraph: the iris sits recessed under the cornea - parallax-shift the iris (centred in the eye texture)
      // against the view direction in the surface's tangent frame (from derivatives), so it reads as depth behind
      // the wet clear-coat highlight instead of a painted sticker
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uIrisRed = THEME.uIrisRed;   // (user 11:31) Berserk ready in human form: a subtle red glow in the iris (no flare)
        sh.fragmentShader = 'uniform float uIrisRed;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float ir = length(eUv - 0.5); float ring = (1.0 - smoothstep(0.12, 0.15, ir)) * smoothstep(0.035, 0.06, ir);
            totalEmissiveRadiance += vec3(1.0, 0.04, 0.025) * uIrisRed * ring * (0.55 + 0.45 * sampledDiffuseColor.r) * 1.1; }`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
          vec2 eUv = vMapUv;
          { vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vMapUv), s1 = dFdy(vMapUv);
            vec3 N = normalize(vNormal); vec3 q1p = cross(q1, N), q0p = cross(N, q0);
            vec3 Tt = q1p * s0.x + q0p * s1.x, Bt = q1p * s0.y + q0p * s1.y; float d = max(dot(Tt, Tt), dot(Bt, Bt));
            float sc = d == 0.0 ? 0.0 : inversesqrt(d); vec3 V = normalize(vViewPosition);
            vec2 vt = vec2(dot(V, Tt * sc), dot(V, Bt * sc));
            float irisM = 1.0 - smoothstep(0.12, 0.155, length(vMapUv - 0.5));
            eUv -= vt * EYE_DEPTH * irisM; }
          vec4 sampledDiffuseColor = texture2D(map, eUv);
          diffuseColor *= sampledDiffuseColor;`);
      };
      m.defines = Object.assign({}, m.defines, { EYE_DEPTH: '0.035' });
      break;
    case 'HumanHair':   // Hair.fxgraph: dual-lobe anisotropic strand shading along the authored flow map (hair.js), cut out with alpha-to-coverage
      m = pbr(name, r, { params: { envMapIntensity: 0.35, side: THREE.DoubleSide, alphaTest: 0.45, alphaToCoverage: true } });
      hairShade(m, { flow: T('HumanHair_flow.webp', false, r), lumMean: 0.03 });
      break;
    case 'HumanBrows':  // brows / lashes: the same strand shading along the cards (no flow map), quieter
      m = pbr(name, r, { params: { envMapIntensity: 0.3, side: THREE.DoubleSide, alphaTest: 0.35, alphaToCoverage: true } });
      hairShade(m, { lumMean: 0.03, spec: 0.45, tt: 0.6, roughR: 0.38, roughTRT: 0.58 });
      break;
    case 'HumanScalp':  // stubble / hairline shadow cards: soft alpha over the skin (blended, never writes depth)
      m = pbr(name, r, { params: { envMapIntensity: 0.3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 } });
      hairShade(m, { lumMean: 0.03, spec: 0.3, tt: 0.4, roughR: 0.42, roughTRT: 0.6 });
      break;
    case 'HumanTunic':  // MetalRough (leather, cloth, buckles) with fringe cut-outs
      m = pbr(name, r, { params: { side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: true } });
      break;
    case 'HumanBoots': case 'HumanGloves':   // DielectricSpecGloss (no metal), cut-out straps
      m = pbr(name, r, { params: { side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: true, metalness: 0 } });
      m.metalnessMap = null;
      break;
    default: m = pbr(name, r);
  }
  // roughness floor: hair cards / stubble / skin never go mirror-sharp (thin cards at grazing angles otherwise throw
  // single-pixel specular fireflies that bloom into flickering white slashes around the head)
  const RMIN = { HumanHair: 0.5, HumanBrows: 0.5, HumanScalp: 0.55, HumanSkin: 0.32, HumanTunic: 0.25, HumanBoots: 0.3, HumanGloves: 0.3 }[name];
  if (RMIN) {
    const prev0 = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => { if (prev0) prev0(sh, r);
      sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = max(roughnessFactor, ' + RMIN.toFixed(2) + ');'); };
  }
  if (m.alphaTest > 0) {   // cut-outs keep their coverage at distance: alpha scaled up with the mip level (mip averaging
    // otherwise thins hair cards / frayed hems until they vanish), then alpha-to-coverage gives the soft edge
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => { if (prev) prev(sh, r);
      sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `
        #ifdef USE_MAP
        { vec2 ts = vec2(textureSize(map, 0)); vec2 dx = dFdx(vMapUv * ts), dy = dFdy(vMapUv * ts);
          float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
          diffuseColor.a = min(1.0, diffuseColor.a * (1.0 + lod * 0.25)); }
        #endif
        #include <alphatest_fragment>`); };
  }
  if (LAYER[name]) m.defines = Object.assign({}, m.defines, { DEPTH_LAYER: LAYER[name].toFixed(3) });
  // per-material program key: the injected code differs per material (roughness floor, eye parallax ...), so two
  // materials must never share a program just because their onBeforeCompile closures stringify the same
  const baseKey = m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
  m.customProgramCacheKey = () => (baseKey ? baseKey() : '') + '_human_' + name;
  m.userData.human = true;
  return m;
}

function weaponMaterial(name, r, o = {}) {
  const m = pbr(name, r);
  if (name.startsWith('Worldcutter')) {   // GlowAdd x2: the authored glow (its own pale light, not a magic tint)
    m.emissiveMap = T(name + '_glow.webp', true, r); m.emissive.set(0xffffff); m.emissiveIntensity = 2.0;
  }
  return addDissolve(m, { plain: true, noBuff: !!o.noBuff });   // noBuff: scabbards never take the blade coat / Berserk stain
}

export async function loadHuman(char, renderer) {
  // scabbards / sheaths (tools/build_scabbards.py): authored in each weapon's attachment space, co-registered with the sword
  const [gltf, sgl] = await Promise.all([new GLTFLoader().loadAsync('assets/human/human.glb'), new GLTFLoader().loadAsync('assets/human/scabbards_00.glb')]);
  const sk = char.skeletonRT || char.skeleton;   // (the human is re-posed into the runtime bind: character.js)
  let bsMesh = null; char.root.traverse((o) => { if (!bsMesh && o.isSkinnedMesh) bsMesh = o; });
  const parent = bsMesh.parent;
  // the BeastShell body meshes go into their own group so the whole set shows / hides in one switch, whatever the
  // Berserk helmet swap does with the individual meshes inside it
  const bsSet = new THREE.Group(); bsSet.name = 'BeastShellSet'; parent.add(bsSet);
  for (const o of [...parent.children]) if (o !== bsSet && (o.isSkinnedMesh || (o.isMesh && o.material))) bsSet.add(o);
  const hSet = new THREE.Group(); hSet.name = 'HumanSet'; parent.add(hSet);
  const mats = {}, meshes = {}, weapons = {};
  for (const node of gltf.scene.children) {
    const src = node.isMesh ? node : node.children.find((c) => c.isMesh); if (!src) continue;
    const ex = node.userData || {}; const matName = ex.material;
    if (ex.skinned) {
      const g = src.geometry;
      if (LAYER[matName]) g.setAttribute('aLayer', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1));
      if (HAIRY.has(matName)) hairTangents(g);   // strand frame for the anisotropic hair shading (vertex tangents, never screen derivatives)
      const m = mats[matName] ||= humanMaterial(matName, renderer);
      if (g.attributes.color && !m.vertexColors) m.vertexColors = true;   // baked vertex tint (Vertex Influence in the .mat)
      const sm = new THREE.SkinnedMesh(g, m); sm.name = node.name;
      sm.bind(sk, bsMesh.bindMatrix); sm.bindMode = bsMesh.bindMode;
      sm.castShadow = true; sm.receiveShadow = true; sm.frustumCulled = false;
      if (m.alphaTest > 0) sm.customDepthMaterial = cutoutVariant(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), m);
      if (m.transparent) { sm.castShadow = false; sm.renderOrder = 1; }
      hSet.add(sm); meshes[node.name] = sm;
    } else {
      const mesh = new THREE.Mesh(src.geometry, weaponMaterial(matName, renderer)); mesh.name = node.name; mesh.castShadow = true;
      weapons[node.name] = mesh;
    }
  }
  // hair strand physics on the authored PoE hair chains (hair.js; tools/build_hair_rig.py). main.js steps it each frame.
  try {
    const rig = await (await fetch('assets/human/hair_rig.json')).json();
    const sim = new HairSim(char, meshes.HumanHair, rig); if (sim.ok) char.hair = sim;
  } catch (e) { console.warn('hair rig', e); }
  // scabbards: one mesh per stowable slot (R1 Commander Sword sheath, L1 Falchion sheath, GS0 Montante back scabbard), with
  // their own material instances (same programs as the blades); weapons.js mounts them on the hips / back
  const scabbards = {};
  for (const node of sgl.scene.children) {
    const src = node.isMesh ? node : node.children.find((c) => c.isMesh); if (!src) continue;
    const ex = node.userData || {};
    const mesh = new THREE.Mesh(src.geometry, weaponMaterial(ex.material, renderer, { noBuff: true })); mesh.name = node.name; mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.humanBurn = true; mesh.userData.slot = ex.slot; scabbards[ex.slot] = mesh;
  }
  // eye centres (bind space) -> head joint space, for the Ascendancy transformation (glow / flares from the eyes)
  const head = char.bones[char.meta.joints.indexOf('head_jntBnd')];
  const hi = sk.bones.indexOf(head);
  const eg = meshes.HumanEyes.geometry.attributes.position; const acc = [new THREE.Vector3(), new THREE.Vector3()], cnt = [0, 0], v = new THREE.Vector3();
  let rad = 0;
  for (let i = 0; i < eg.count; i++) { v.fromBufferAttribute(eg, i); const s = v.x < 0 ? 0 : 1; acc[s].add(v); cnt[s]++; }
  acc.forEach((a, s) => a.divideScalar(Math.max(1, cnt[s])));
  for (let i = 0; i < eg.count; i++) { v.fromBufferAttribute(eg, i); rad = Math.max(rad, v.distanceTo(acc[v.x < 0 ? 0 : 1])); }
  const toHead = new THREE.Matrix4().copy(sk.boneInverses[hi]).multiply(bsMesh.bindMatrix);
  const local = acc.map((a) => a.clone().applyMatrix4(toHead));
  const _w = [new THREE.Vector3(), new THREE.Vector3()];
  char.humanEyes = { bone: head, local, radius: rad, world(out = _w) { head.updateWorldMatrix(true, false); for (let i = 0; i < 2; i++) out[i].copy(local[i]).applyMatrix4(head.matrixWorld); return out; } };
  // one-handers + their hip scabbards at 80 % (user 10:35), scaled about their own origin (the grip): the sheathed blades
  // stay seated exactly (sword and scabbard share that origin)
  for (const m of [weapons.H_Commander_R, weapons.H_Falchion_L, scabbards.R1, scabbards.L1]) if (m) { m.geometry.scale(0.8, 0.8, 0.8); m.geometry.computeBoundingBox(); m.geometry.computeBoundingSphere(); }
  char.humanMats = Object.values(mats); char.humanMatsByName = mats; char.humanMeshes = meshes; char.humanWeapons = weapons;
  char.humanSet = hSet; char.beastSet = bsSet;
  // Ascension burn list (transform.js rigidMeshes): the three scabbards; the human blades come from char.humanWeapons
  char.humanScabbards = scabbards; char.humanBurnables = () => Object.values(scabbards);
  char.isHuman = false; char.humanK = 0;
  char.setHuman = (on) => {
    on = !!on; char.isHuman = on; char.humanK = on ? 1 : 0;
    hSet.visible = on; bsSet.visible = !on;
    if (char.weaponSys) char.weaponSys.setHuman(on);
    if (char.onHuman) char.onHuman(on);   // main.js: player.human (vanilla attack FX gate)
  };
  hSet.visible = false;
  return char;
}
