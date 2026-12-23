// The Ascension: the human base form becomes the bone Ascendancy (D↑ / V in human form).
// One continuous, animation-timed event (player locked, feet planted, ~4 s):
//   1. power gathers: the eyes begin to burn cyan, the air heats
//   2. the outfit and the hair ignite at the sternum and burn away along a noise front (trmask.js): scorching,
//      charring, a glowing ember rim, flipbook flames licking off the front, embers, ash and smoke shed from it
//   3. the skin sears and blisters, cyan bone-light splits through fissures
//   4. BURST: the skin tears open along the same front and explodes in blood - a red mist, droplets and wet chunks
//      thrown out that land and splash into the floor's blood field - the bone body is revealed exactly where the skin
//      goes (shared mask), wet with blood; the eyes burst into ghostly cyan with long anamorphic lens flares, a moderate
//      shake and a local light flash (no white-out)
//   5. the bone form settles (blood runs off it), player.human = false: the existing bone / Berserk gameplay continues
// Plugs into the human agent's contract: char.setHuman(bool), char.humanMats, char.humanEyes. Until that exists the
// game starts in the bone form as before; ?trproxy builds a stand-in "human" layer from the current meshes (testing).
import * as THREE from 'three';
import { TR, TR_LAYER, applyTrMask, trFieldJS, trBriefKJS } from './trmask.js';
import { cutoutVariant, SSS_DIFFUSE } from './character.js';
import { BloodDrops } from './berserk.js';
import { ELEMENT, THEME, ghostArr, ghostHex } from './theme.js';
import { GF } from './ghostflame.js';
import { Clip } from './anim.js';
import { MOVES } from './moves.js';
const FIRE_G = ghostArr(0.25, 0.95, 1.0);

// ---- the animation: the PoE2 war cry (WarCry/warcry_{sword_sword,2hsword}_01, feet planted throughout), paced as the
// transformation: a quick hunch, held in agony while the outfit burns (slow), the explosive rise into the roar at the
// burst, the roar held while the blood rains, then the recovery. warp = [[source t0, rate]] (moves.js convention).
const ASCEND_WARP = [[0, 0.8], [0.2, 0.14], [0.4, 0.85], [0.68, 0.36], [1.2, 1.0]];
const SRC_BURST = 0.655;   // the roar's release: chest thrown open, arms flung wide (source frame ~19.6, measured)
const realAt = (src) => { let t = 0, s = 0; for (let i = 0; i < ASCEND_WARP.length; i++) { const [t0, r] = ASCEND_WARP[i], t1 = i + 1 < ASCEND_WARP.length ? ASCEND_WARP[i + 1][0] : 1e9;
  if (src <= t0) break; const e = Math.min(src, t1); t += (e - t0) / r; s = e; } void s; return t; };
for (const S of ['dual', 'gs']) MOVES[S + '/ascend'] = { clip: 'ascend', warp: ASCEND_WARP, blendIn: 0.3, blendOut: 0.45, end: 1.5, ik: 'plant', skill: true,
  iframes: [0, 9], cancel: {} };   // locked: no cancels, untouchable while it happens
// the way back (Revert, hold D-up / V in bone form): the same war cry from the roar on (arms flung wide, the power
// leaving the body) into its recovery, slowed so the settle spans the reversal (~2.2 s)
const REVERT_SRC0 = 0.72;
for (const S of ['dual', 'gs']) MOVES[S + '/revert'] = { clip: 'ascend', t0: REVERT_SRC0, warp: [[0, 0.22], [1.0, 0.36], [1.25, 0.55]], blendIn: 0.45, blendOut: 0.5, end: 1.5, ik: 'plant', skill: true,
  iframes: [0, 9], cancel: {} };
// the reversal (real s from the press), the ascension's language run backwards and gentler: the bone body recedes from
// the pelvis outward while the skin re-forms over it (extremities last), then the outfit and hair re-form (cooling ember
// edges), then the weapons: bone blades withdraw tip -> grip while the human steel / scabbards re-form grip -> tip
// Healing, as time running backwards: streams of blood spiral in out of the air and up off the floor and soak into the
// bones where the flesh knits back (wet red first, then skin), ash and embers swirl in and re-weave the outfit and hair,
// and last the human steel re-forms out of ash
export const RV = { streams: [0.0, 1.15], skin: [0.35, 1.4], cloth: [0.8, 1.85], hair: [1.0, 1.9], heat: [0.4, 2.2], blade: [1.25, 1.95], wpn: [1.4, 2.25], END: 2.45 };
// the clips live in their own small pack (tools/build_ascend_anim.py) so the main anims.bin is never touched
export async function loadAscendClips(lib) {
  try {
    const [meta, buf] = await Promise.all([fetch('assets/anims_tr.json').then((r) => r.json()), fetch('assets/anims_tr.bin').then((r) => r.arrayBuffer())]);
    for (const [k, m] of Object.entries(meta.clips)) lib.clips[k] = new Clip(k, m, buf, lib.nj);
  } catch (e) { console.warn('ascension clips missing', e); }
}
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// timeline (seconds of the action, at the clip's own pacing). BURST is matched to the animation's release beat.
// timeline in real (game) seconds from the press; BURST lands on the roar's release
const B0 = realAt(SRC_BURST);
// the Berserk cast's apex (its transformAt, 0.82 s of clip) in real seconds: 0.55 / 1.35 + 0.27 / 1.3 (moves.js warp)
const CHAIN_LEAD = 0.55 / 1.35 + 0.27 / 1.3;
// the outfit and hair burn CONCURRENTLY with the skin searing and tearing (never a naked human phase): at the burst about
// half the outfit is still on the body, burning, and its remnants burn off over the tearing skin and the revealed bone
export const TL = { glow: 0.2, ignite: [B0 - 1.3, B0 + 0.55], hair: [B0 - 1.1, B0 + 0.1], heat: [B0 - 1.1, B0], crack: [B0 - 0.55, B0], BURST: B0, tear: 0.5, wetFade: 6,
  // the weapons follow the body (user 10:16): the human steel / scabbards burn tip -> grip from once the hands have gone,
  // finishing after the body; the bone blades grow grip -> tip after the bone arms are revealed, a beat after the body
  wpn: [B0 - 0.25, B0 + 0.65], blade: [B0 + 0.25, B0 + 1.15], END: realAt(1.5) };
const GLOW_VS = 'varying vec3 vN; varying vec3 vV; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const GLOW_FS = 'uniform vec3 uCol; uniform float uI, uPow; varying vec3 vN; varying vec3 vV; void main(){ float mu = max(dot(normalize(vN), normalize(vV)), 0.0); gl_FragColor = vec4(uCol * pow(mu, uPow) * uI, 0.0); }';

// Revert: the blood streams as real geometry - tapered tubes of wet dark blood (two twisting strands per stream)
// following each stream's trail, so they read as continuous fluid ribbons rather than particles. One mesh, always
// drawn (unused tubes collapse to zero-area triangles), so its program is compiled with the rest at load.
const BS_MAX = 40, BS_TP = 28, BS_SIDES = 10;
class BloodRibbons {
  constructor(scene) {
    const nv = BS_MAX * BS_TP * BS_SIDES, g = new THREE.BufferGeometry();
    this.pos = new Float32Array(nv * 3); this.nrm = new Float32Array(nv * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nrm, 3).setUsage(THREE.DynamicDrawUsage));
    const idx = []; for (let t = 0; t < BS_MAX; t++) for (let i = 0; i < BS_TP - 1; i++) for (let k = 0; k < BS_SIDES; k++) {
      const a = (t * BS_TP + i) * BS_SIDES + k, b = (t * BS_TP + i) * BS_SIDES + (k + 1) % BS_SIDES, c = a + BS_SIDES, d = b + BS_SIDES; idx.push(a, c, b, b, c, d); }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x3a0306, roughness: 0.3, metalness: 0, emissive: 0x060000 }));
    this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = false; this.mesh.userData.noVelocity = true; this.mesh.renderOrder = 2;
    scene.add(this.mesh); this.dirty = true;
  }
  // tubes: [{ pts: Vector3[] (tail..head), r0, r1, ph, spin, off }]
  update(tubes) {
    const P = this.pos, N = this.nrm, up = new THREE.Vector3(0, 1, 0), tg = new THREE.Vector3(), n1 = new THREE.Vector3(), n2 = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
    if (!tubes.length && !this.dirty) return;
    P.fill(0); N.fill(0);
    for (let t = 0; t < Math.min(BS_MAX, tubes.length); t++) {
      const T = tubes[t], pts = T.pts, n = pts.length; if (n < 2) continue;
      for (let i = 0; i < BS_TP; i++) {
        const fx = i * (n - 1) / (BS_TP - 1), j = Math.min(n - 2, Math.floor(fx)), fr = fx - j, f = fx / (n - 1);
        // centripetal-ish Catmull-Rom through the trail: a smooth curve, never a polyline
        const p0 = pts[Math.max(0, j - 1)], p1 = pts[j], p2 = pts[j + 1], p3 = pts[Math.min(n - 1, j + 2)], t2 = fr * fr, t3 = t2 * fr;
        const cr = (a, b, cc, dd) => 0.5 * (2 * b + (-a + cc) * fr + (2 * a - 5 * b + 4 * cc - dd) * t2 + (-a + 3 * b - 3 * cc + dd) * t3);
        const cp = new THREE.Vector3(cr(p0.x, p1.x, p2.x, p3.x), cr(p0.y, p1.y, p2.y, p3.y), cr(p0.z, p1.z, p2.z, p3.z));
        tg.copy(p2).sub(p1).multiplyScalar(1 - fr).add(new THREE.Vector3().copy(p3).sub(p2).multiplyScalar(fr)); if (tg.lengthSq() < 1e-10) tg.set(0, 1, 0); tg.normalize();
        n1.crossVectors(tg, up); if (n1.lengthSq() < 1e-6) n1.set(1, 0, 0); n1.normalize(); n2.crossVectors(tg, n1);
        const r = (T.r0 + (T.r1 - T.r0) * Math.pow(f, 0.8) * (1 - Math.pow(f, 10) * 0.6)) * (1 + (T.wave || 0) * Math.sin(f * 17.0 + T.ph * 3.0));   // thin tail, swelling toward a rounded head, pinching / swelling along
        const an = T.ph + f * T.spin, ox = Math.cos(an) * T.off, oy = Math.sin(an) * T.off;   // the strand twists about the stream's path
        c.copy(cp).addScaledVector(n1, ox).addScaledVector(n2, oy);
        for (let k = 0; k < BS_SIDES; k++) { const a = k / BS_SIDES * 6.2832; d.copy(n1).multiplyScalar(Math.cos(a)).addScaledVector(n2, Math.sin(a));
          const o = ((t * BS_TP + i) * BS_SIDES + k) * 3; P[o] = c.x + d.x * r; P[o + 1] = c.y + d.y * r; P[o + 2] = c.z + d.z * r; N[o] = d.x; N[o + 1] = d.y; N[o + 2] = d.z; }
      }
    }
    const g = this.mesh.geometry; g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true; this.dirty = tubes.length > 0;
  }
}

export class Ascension {
  constructor({ scene, char, player, fx, blood, bz, spirit, world, input, rig, params }) {
    Object.assign(this, { scene, char, player, fx, blood, bz, spirit, world, input, rig });
    this.active = false; this.t = 0; this.eyeBurst = 0; this.ownsAudio = true; this.audio = null; this.eyeI = 0; this.eyeData = [];
    this.real = typeof char.setHuman === 'function';
    this.proxy = !this.real && !!(params && params.has('trproxy'));
    const J = (n) => char.bones[char.meta.joints.indexOf(n)];
    this.J = { hip: J('hip_jntBnd'), neck: J('neck_jntBnd'), chest: J('chest_jntBnd'), head: J('head_jntBnd'), L: J('L_ankle_jntBnd'), R: J('R_ankle_jntBnd') };
    // ---- the human set (layers) and the bone set (revealed)
    if (this.proxy) this.buildProxy();
    const humanMats = new Set(this.real ? (char.humanMats || []) : this.proxy ? this.proxyMats : []);
    this.humanMeshes = []; this.boneMeshes = [];
    char.root.traverse((o) => {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      if (humanMats.has(o.material)) this.humanMeshes.push(o);
      else if (o.isSkinnedMesh) this.boneMeshes.push(o);
    });
    for (const m of humanMats) this.mask(m, this.layerOf(m));
    for (const o of this.boneMeshes) this.mask(o.material, TR_LAYER.bone);
    // rigid burnables: the human weapons and anything else the human set carries on bones (scabbards ...) burn with the outfit.
    // Sources: char.humanWeapons, char.humanBurnables (array or function), any object flagged userData.humanBurn. Their
    // masks follow their world position in the character's root space (TR.uTrToLocal), so a scabbard on the hip burns late
    // (near the pelvis), one on the back with the torso. Must exist before the load-time warm-up (no play-time compiles).
    this.TR = TR;   // (tests)
    this.rigidMeshes = [];
    { const seen = new Set(), addR = (o) => { if (o && o.isMesh && !o.isSkinnedMesh && o.material && !Array.isArray(o.material) && !seen.has(o)) { seen.add(o); this.rigidMeshes.push(o); } };
      const roots = [...Object.values(char.humanWeapons || {}), ...[].concat(typeof char.humanBurnables === 'function' ? char.humanBurnables() : (char.humanBurnables || []))];
      for (const r of roots) if (r && r.traverse) r.traverse(addR);
      char.root.traverse((o) => { if (o.userData && o.userData.humanBurn) o.traverse(addR); }); }
    char.root.updateMatrixWorld(true); TR.uTrToLocal.value.copy(char.root.matrixWorld).invert();
    { const len = new Map();   // per material: the furthest vertex from the piece's origin (its grip / throat) - the rigid front's length
      for (const o of this.rigidMeshes) { o.geometry.computeBoundingSphere(); const g = o.geometry.attributes.position, v0 = new THREE.Vector3(); let L = 0; for (let i = 0; i < g.count; i++) L = Math.max(L, v0.fromBufferAttribute(g, i).length()); len.set(o.material, Math.max(len.get(o.material) || 0, L)); o.userData.trLen = L; }
      for (const o of this.rigidMeshes) { const L = len.get(o.material); applyTrMask(o.material, TR_LAYER.cloth, true, L); const tw = SSS_DIFFUSE.get(o.material); if (tw) applyTrMask(tw, TR_LAYER.cloth, true, L); } }
    for (const o of [...this.humanMeshes, ...this.boneMeshes, ...this.rigidMeshes]) {   // shadows lose the burned / unrevealed parts too
      if (!o.customDepthMaterial) o.customDepthMaterial = cutoutVariant(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), o.material);
    }
    // ---- CPU twin of the front: sample points over the human surfaces (bind pose) with their field value
    this.samples = { 0: [], 1: [], 2: [] }; this.range = {};
    const v = new THREE.Vector3();
    for (const o of this.humanMeshes) {
      const L = o.material.userData.trLayer; if (!(L in this.samples)) continue;
      const pos = o.geometry.attributes.position, n = pos.count, want = Math.min(n, L === 2 ? 900 : 700);
      for (let k = 0; k < want; k++) { const i = Math.floor(Math.random() * n); v.fromBufferAttribute(pos, i); this.samples[L].push({ o, i, f: trFieldJS(v), bk: L === 0 ? trBriefKJS(v) : 0 }); }
    }
    for (const o of this.rigidMeshes) {   // rigid: field from the current root-space position (re-evaluated each frame while burning)
      const n = o.geometry.attributes.position.count;
      for (let k = 0; k < Math.min(n, 120); k++) { const s = { o, i: Math.floor(Math.random() * n), rigid: true, bk: 0 }; s.f = 1 - v.fromBufferAttribute(o.geometry.attributes.position, s.i).length() / (o.material.userData.trLen ? o.material.userData.trLen.value : 1); this.samples[0].push(s); }   // rigid: fraction along the piece, tip 0 -> grip 1 (TR_RIGID)
    }
    for (const L of [0, 1, 2]) { const s = this.samples[L]; if (!s.length) { this.range[L] = [0, 1]; continue; }
      let a = 1e9, b = -1e9; for (const x of s) { if (x.rigid) continue; a = Math.min(a, x.f); b = Math.max(b, x.f); }   /* the body's range; rigid weapons beyond it simply burn first / last */
      this.range[L] = [a - 0.01, b + 0.01]; s.sort((p, q) => p.f - q.f); }
    // ---- gore: droplets (the shared wet blood material) and a few torn wet bits, both splash into the blood field
    // (a little less mirror-like than the Berserk drips: dozens of tiny highlights under the burst light read as glitter)
    // wet blood, not glass: an opaque arterial red with a soft wet sheen (clear-coated spheres read as bubbles with rim glints)
    this.drops = new BloodDrops(scene, 320, { mat: new THREE.MeshStandardMaterial({ color: 0x5a0306, roughness: 0.32, metalness: 0 }) });
    const lump = new THREE.IcosahedronGeometry(1, 2); { const p = lump.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 0.7 + 0.45 * Math.abs(Math.sin(v.x * 5.1 + v.y * 3.7) * Math.cos(v.z * 4.3 - v.y * 2.2)); p.setXYZ(i, v.x * k, v.y * k * 0.75, v.z * k); } lump.computeVertexNormals(); }
    this.chunks = new BloodDrops(scene, 24, { geo: lump, mat: new THREE.MeshStandardMaterial({ color: 0x4a0507, roughness: 0.38, metalness: 0 }) });
    // ---- lights (virtual: main.js' light pool carries them) and the eyes' glow
    this.fireLight = new THREE.PointLight(0xff7a2a, 0, 4.5, 2); scene.add(this.fireLight);
    this.burstLight = new THREE.PointLight(ghostHex(0x7ff4ff), 0, 4, 2); scene.add(this.burstLight);
    const mk = (pow) => new THREE.ShaderMaterial({ vertexShader: GLOW_VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uCol: { value: new THREE.Color(...ghostArr(0.22, 2.05, 2.2)) }, uI: { value: 0 }, uPow: { value: pow } } });
    const sg = new THREE.SphereGeometry(1, 16, 12);
    this.eyes = [0, 1].map(() => { const a = new THREE.Mesh(sg, mk(1.6)), b = new THREE.Mesh(sg, mk(3.0)); for (const m of [a, b]) { m.frustumCulled = false; m.userData.noVelocity = true; m.renderOrder = 6; scene.add(m); } a.scale.setScalar(0.012); b.scale.setScalar(0.0055); return { a, b, p: new THREE.Vector3() }; });
    this.acc = {}; this.ribbons = new BloodRibbons(scene);
    // ---- starting form
    if (this.real) { if (player.human === undefined) player.human = true; char.setHuman(!!player.human); }
    else if (this.proxy) { player.human = true; this.setProxyHuman(true); }
    else player.human = false;
    this.formK = player.human ? 0 : 1; if (spirit) spirit.formK = this.formK;
  }
  // which layer a human material belongs to: explicit userData.trLayer (human agent) or its name
  layerOf(m) {
    if (typeof m.userData.trLayerHint === 'number') return m.userData.trLayerHint;
    const n = (m.name || '').toLowerCase();
    if (/hair|beard|brow|lash|scalp/.test(n)) return TR_LAYER.hair;
    if (/skin|eye|body|head|face|flesh|hand|arm|leg|torso/.test(n) && !/cloth|armou?r|sandal|boot|belt|strap|leather|metal|plate/.test(n)) return TR_LAYER.skin;
    return TR_LAYER.cloth;
  }
  mask(m, layer) { applyTrMask(m, layer); const tw = SSS_DIFFUSE.get(m); if (tw) applyTrMask(tw, layer); }
  rate(k, perSec, dt) { const a = (this.acc[k] || 0) + perSec * dt; const n = Math.floor(a); this.acc[k] = a - n; return n; }

  // ------------------------------------------------------------------ stand-in human (?trproxy, until the real model lands)
  buildProxy() {
    this.proxyMats = []; this.proxyMeshes = [];
    const src = []; this.char.root.traverse((o) => { if (o.isSkinnedMesh && o.visible && !/BodyDouble|Berserk/.test(o.name) && !/Berserk/.test(o.parent && o.parent.name)) src.push(o); });
    const mat = (o, layer, tint, rough, inflate) => {
      const m = new THREE.MeshStandardMaterial({ map: o.material.map, normalMap: o.material.normalMap, color: tint, roughness: rough, metalness: 0 });
      m.normalScale.set(1, -1); m.name = ['Proxy_Cloth', 'Proxy_Hair', 'Proxy_Skin'][layer];
      if (inflate) { m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += objectNormal * ' + inflate.toFixed(4) + ';'); }; m.customProgramCacheKey = () => 'trproxy' + inflate; }
      m.userData.trLayerHint = layer; this.proxyMats.push(m); return m;
    };
    for (const o of src) {
      const head = /Helmet/.test(o.name);
      const add = (layer, tint, rough, inflate) => { const c = new THREE.SkinnedMesh(o.geometry, mat(o, layer, tint, rough, inflate)); c.bind(o.skeleton, o.bindMatrix); c.name = o.name + '_trProxy' + layer;
        c.position.copy(o.position); c.quaternion.copy(o.quaternion); c.scale.copy(o.scale); c.frustumCulled = false; c.castShadow = c.receiveShadow = true; o.parent.add(c); this.proxyMeshes.push(c); };
      add(TR_LAYER.skin, new THREE.Color(0.86, 0.6, 0.5), 0.5, 0);                       // "skin" over the bone
      if (head) add(TR_LAYER.hair, new THREE.Color(0.09, 0.06, 0.04), 0.7, 0.008);       // "hair" over the head
      else add(TR_LAYER.cloth, new THREE.Color(0.32, 0.22, 0.15), 0.85, 0.007);          // "clothes" over the body
    }
    this.proxyBone = src;
  }
  setProxyHuman(h) { for (const o of this.proxyMeshes) o.visible = h; for (const o of this.proxyBone) o.visible = !h; }
  setHuman(h) { if (this.real) this.char.setHuman(h); else if (this.proxy) this.setProxyHuman(h); }

  // ------------------------------------------------------------------ control
  canStart() { return this.player.human && !this.active && (this.real || this.proxy) && !!this.player.clip('ascend'); }
  start() {
    if (!this.canStart()) return false;
    if (!this.player.startAction(this.player.stance + '/ascend', { blendIn: 0.3 })) return false;
    this.chainBz = false; this.chainThrust = false;
    this.active = true; this.t = 0; this.burst = false; this.done = false; this.boneStarted = false; this.lastF = { 0: -9, 1: -9, 2: -9 };
    this.input.rumble(0.25, 0.35, 300);
    this.sound();
    return true;
  }
  // eyes: the human's (contract: char.humanEyes) until the skull takes over, then the bone sockets (spirit.js)
  eyePos(i, out) {
    const E = this.char.humanEyes;
    if (!this.burst && E) {
      if (typeof E.world === 'function') return out.copy(E.world()[i]);   // human.js: { bone, local, world() }
      const e = typeof E === 'function' ? E(i) : E[i];
      if (e && e.isVector3) return out.copy(e);
      if (e && e.bone && e.local) return out.copy(e.local).applyMatrix4(e.bone.matrixWorld);
      if (e && e.p) return out.copy(e.p);
    }
    return out.copy((this.bz.boneEyes && this.bz.boneEyes[i]) || this.J.head.getWorldPosition(out));
  }
  front(L, p) { const r = this.range[L]; return r[0] + (r[1] - r[0]) * p; }
  // a rigid burnable that is not actually shown (e.g. the human World Splitter's Worldcutter model, hidden in the weapon set,
  // whose stale transform sat 1-2 m above the head: PC audit 14:08) never sheds flames / embers / ash
  shown(o) { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; }
  worldOf(s, out) { s.o.getVertexPosition(s.i, out); return out.applyMatrix4(s.o.matrixWorld); }
  // outward direction from the body's core (closest point on the hip -> neck segment)
  outward(p, out) {
    const a = this.J.hip.getWorldPosition(this._a || (this._a = new THREE.Vector3())), b = this.J.neck.getWorldPosition(this._b || (this._b = new THREE.Vector3()));
    const ab = b.clone().sub(a); const t = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / ab.lengthSq()));
    out.copy(p).sub(a.addScaledVector(ab, t)); if (out.lengthSq() < 1e-6) out.set(0, 0, 1); return out.normalize();
  }

  update(dt) {
    const P = this.player, gp = this.fx.gp; TR.uTrTime.value += dt;
    this.char.root.updateMatrixWorld(); TR.uTrToLocal.value.copy(this.char.root.matrixWorld).invert();   // rigid burnables' mask space
    if (this.rig) {   // camera assist: during the deep hunch the framing eases down with the head (subtle, damped, never a snap)
      const hunch = this.active && !this.burst ? ss(0.15, 0.7, this.t) * (1 - ss(TL.BURST - 0.4, TL.BURST, this.t)) : 0;
      this.rig.assistY = (this.rig.assistY || 0) + (-0.3 * hunch - (this.rig.assistY || 0)) * Math.min(1, dt * 2.5);
    } this.eyeBurst = Math.max(0, this.eyeBurst - dt * 1.5);
    this.drops.update(dt, this.world, this.blood); this.chunks.update(dt, this.world, this.blood);
    // form crossfade for the bone-form ambience (spirit eyes, wisps, ghostfire) - nothing of it in human form
    this.formK += ((this.reverting || (P.human && !this.burst) ? 0 : 1) - this.formK) * Math.min(1, dt * (this.active ? 0.9 : this.reverting ? 1.8 : 3)); if (this.spirit) this.spirit.formK = this.formK;
    if (this.reverting) { this.updateRevert(dt); return; }
    if (!this.active) {
      this.eyeI = Math.max(0, this.eyeI - dt * 1.5);
      TR.uTrWet.value = Math.max(0, TR.uTrWet.value - dt / TL.wetFade);
      this.lights(dt, 0, 0); this.updateEyes(dt); return;
    }
    const a = P.action;
    if (!a || !(/\/ascend$/.test(a.key) || (this.chainBz && /\/berserk$/.test(a.key)))) { this.finish(); return; }   // (interrupted - e.g. death; the human -> Berserk chain runs on under the Berserk cast)
    this.t += dt; const t = this.t;   // real (game) time since the press: the effects keep their own pacing through the warp
    // (user 11:42 / 11:46) human -> Berserk in one go (hold with Berserk ready): the ascension's fire turns to blood as it
    // bursts (the ghostflame comes up red, building into the Berserk red), and the moment the bone body has torn free and
    // the blades are forming, the settle is cut short and the Berserk eruption takes over (main.js chains the cast)
    // (user 11:59) human -> Berserk as ONE transformation: it opens on the ascension's anguish (the hunch, the scream, the
    // outfit / hair / weapons catching and burning exactly as in the ascension) but the fire is the beast's from the
    // start (blood red, not ghost cyan), and before the roar it blends into the Berserk cast's triumphant blade thrust
    // (main.js: onChainThrust), timed so the thrust's apex - the Berserk ignition, its red nova and form swap - lands on
    // the burst itself: the body tears open straight into the red Berserk form, no skull-knight beat in between.
    if (this.chainBz) {
      if (this.bz) this.bz.chainRed = ss(TL.BURST - 1.3, TL.BURST - 0.5, t);
      if (!this.chainThrust && t >= TL.BURST - CHAIN_LEAD) { this.chainThrust = true; if (this.onChainThrust) this.onChainThrust(); }
      if (t >= TL.BURST + 1.75) { this.finish(); return; }
    }
    // ---- fronts
    const pc = ss(TL.ignite[0], TL.ignite[1], t), ph = ss(TL.hair[0], TL.hair[1], t);
    const ps = t < TL.BURST ? 0 : Math.min(1, Math.pow((t - TL.BURST) / TL.tear, 0.7));
    const F = TR.uTrFront.value;
    F.x = pc > 0 ? this.front(0, pc) : -1; F.y = ph > 0 ? this.front(1, ph) : -1;
    F.z = t >= TL.BURST ? this.front(2, ps) : -1;
    // bone shows only where the skin has just gone; once the skin is gone the front keeps sweeping out (anything of the
    // bone body beyond the human's extent - horns, plate rims - is revealed the same way, never popped in)
    F.w = t >= TL.BURST ? this.front(2, ps) - 0.012 + Math.max(0, t - TL.BURST - TL.tear) * 1.5 : -1;
    // the outfit burns on smoothly everywhere; only the briefs region (trBriefK) is held, until the bone plates there appear
    TR.uTrBrief.value = F.w > -0.5 ? F.w - 0.03 : -1;
    TR.uTrHeat.value = ss(TL.heat[0], TL.heat[1], t); TR.uTrCrack.value = ss(TL.crack[0], TL.crack[1], t); TR.uTrGlow.value = 1;
    // ---- burning front: flames, embers, ash, smoke shed exactly where the outfit / hair is burning (CPU twin of the mask)
    const w = new THREE.Vector3(), o = new THREE.Vector3();
    const kw = Math.min(1, Math.max(0, (t - TL.wpn[0]) / (TL.wpn[1] - TL.wpn[0])));
    TR.uTrRig.value = t < TL.wpn[0] ? -1 : -0.08 + 1.24 * (kw * kw * (3 - 2 * kw) * 0.5 + kw * 0.5);   // tip (0) -> grip (1) + the noise margin: 1.16 = all gone
    // the bone blades materialise grip -> tip in the hands while the human weapons there are burning away (from ~30% burned:
    // the overlap means the hand is never empty and nothing pops); the human weapons stay until fully burned
    if (!this.boneStarted && this.real && this.char.weaponSys && t >= TL.blade[0]) { this.boneStarted = true; this.char.weaponSys.materialise(TL.blade[1] - TL.blade[0]); }
    // hidden only once every sample of them has burned (the mask has already removed them: no visible change)
    if (this.burst && this.keepHumanWeapons && TR.uTrRig.value >= 1.15) { this.keepHumanWeapons = false; if (this.char.weaponSys) this.char.weaponSys.setHuman(false); }
    // FIRE -> GHOSTFLAME (user 14:18): the clothes burn away in natural orange fire at their burn front; where the cloth is
    // gone and the flame sits on the exposed flesh it gets so hot it turns cold-magical: within ~0.3 s of the front passing a
    // region its flames go white-hot and then cyan ghostflame (bright cyan core, deep teal edges). Orange stays only on the
    // cloth edge. Every flame clings where it was born (12.25 / 12.35); only embers drift (orange off the cloth, cyan off the flesh).
    const headY = this.J.neck.getWorldPosition(this._hy || (this._hy = new THREE.Vector3())).y + 0.3, hipP = this.J.hip.getWorldPosition(this._hp || (this._hp = new THREE.Vector3()));
    const offBody = (p) => { if (p.y > headY + 0.12 || Math.hypot(p.x - hipP.x, p.z - hipP.z) > 0.8) { this.flRej = (this.flRej || 0) + 1; return true; } return false; };   // (PC audit 14:08: stale samples put flames 2.5 m above the head)
    const flesh = t < TL.BURST + 0.25 ? 1 : Math.max(0, 1 - (t - TL.BURST - 0.25) / 0.35);   // the flesh flames die as the skin tears off the bone
    const thP = this.thPrev || (this.thPrev = [null, null]), thR = this.thRate || (this.thRate = [0.3, 0.3]);
    for (const L of [0, 1]) {
      const th = L === 0 ? F.x : F.y, rg = TR.uTrRig.value; if (th < -0.5 && rg < -0.5) { thP[L] = null; continue; }
      if (th > -0.5) { if (thP[L] !== null && dt > 0) thR[L] += (Math.max(0.02, (th - thP[L]) / dt) - thR[L]) * Math.min(1, dt * 4); thP[L] = th; }
      const W = thR[L] * 0.7, W1 = thR[L] * 0.3;   // the field span the front crossed in the last 0.7 s (flesh flames) / 0.3 s (the white-hot turn)
      const tb = TR.uTrBrief.value, tOf = (s) => (s.bk > 0 ? th + (Math.min(th, tb) - th) * s.bk : th);
      const band = this.samples[L].filter((s) => { if (s.rigid) return rg > -0.5 && s.f >= rg && s.f < rg + 0.08 && this.shown(s.o); if (th < -0.5) return false; const t2 = tOf(s); return s.f >= t2 && s.f < t2 + 0.06; });   // samples on the burning cloth rim
      const behind = th < -0.5 || flesh <= 0 ? [] : this.samples[L].filter((s) => { if (s.rigid) return false; const d = tOf(s) - s.f; return d > 0 && d < W; });   // flesh just bared behind it
      ELEMENT.force = true;   // the cloth rim: real orange fire
      if (band.length) {
        const k = L === 1 ? 0.7 : 1, nF = this.rate('fl' + L, 200 * k, dt), nE = this.rate('em' + L, 45 * k, dt), nS = this.rate('sm' + L, 26 * k, dt), nA = this.rate('as' + L, 30 * k, dt);
        for (let i = 0; i < nF + nE + nS + nA; i++) {
          const s = band[(Math.random() * band.length) | 0]; this.worldOf(s, w);
          if (offBody(w)) continue;
          this.outward(w, o);
          if (i < nF && s.rigid) continue;   // the steel / scabbards only smoulder
          if (i < nF) gp.emit(w.clone().addScaledVector(o, 0.012), o.clone().multiplyScalar(0.03).add(new THREE.Vector3(0, 0.08, 0)), 0.16 + Math.random() * 0.14, 12.25, 0.004 + Math.random() * 0.004);     // flame licks stuck to the burning cloth
          else if (i < nF + nE) gp.emit(w.clone().addScaledVector(o, 0.015), o.clone().multiplyScalar(0.15 + Math.random() * 0.3).add(new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.35 + Math.random() * 0.6, (Math.random() - 0.5) * 0.2)), 0.6 + Math.random() * 0.7, 22, 0.0025 + Math.random() * 0.0025);   // orange embers: the only thing that leaves the fire
          else if (i < nF + nE + nS) gp.emit(w, o.clone().multiplyScalar(0.2).add(new THREE.Vector3(0, 0.45 + Math.random() * 0.3, 0)), 1.4 + Math.random() * 1.2, 10, 0.015 + Math.random() * 0.015);   // smoke (fine)
          else gp.emit(w, o.clone().multiplyScalar(0.3).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.3 + Math.random() * 0.4, (Math.random() - 0.5) * 0.3)), 1.5 + Math.random() * 1.0, 20, 0.012 + Math.random() * 0.012);   // ash (smouldering)
        }
      }
      ELEMENT.force = this.chainBz ? null : false;   // the bared flesh: ghostflame (the human -> Berserk chain: the theme's red)
      if (behind.length) {
        const k = (L === 1 ? 0.6 : 1) * flesh, nG = this.rate('gf' + L, 560 * k, dt), nC = this.rate('ge' + L, 70 * k, dt);   // (PC 15:21: the flesh ghostflame read too sparse next to the orange cloth fire)
        for (let i = 0; i < nG + nC; i++) {
          const s = behind[(Math.random() * behind.length) | 0], d = tOf(s) - s.f; this.worldOf(s, w);
          if (offBody(w)) continue;
          this.outward(w, o);
          if (i < nG) { const turning = d < W1;   // the first ~0.3 s: the flame itself turns orange -> white-hot -> cyan over its life (12.35)
            gp.emit(w.clone().addScaledVector(o, 0.006), o.clone().multiplyScalar(0.03).add(new THREE.Vector3(0, 0.08, 0)), turning ? 0.26 + Math.random() * 0.12 : 0.18 + Math.random() * 0.14, turning ? 12.35 : 12.25, (0.0055 + Math.random() * 0.005) * (1 - 0.3 * d / W)); }
          else gp.emit(w.clone().addScaledVector(o, 0.012), o.clone().multiplyScalar(0.15 + Math.random() * 0.25).add(new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.35 + Math.random() * 0.55, (Math.random() - 0.5) * 0.2)), 0.6 + Math.random() * 0.7, 22.25, 0.0025 + Math.random() * 0.0025);   // cyan ghost embers off the flesh
        }
      }
    }
    // GHOSTFLAME (18:52): from the nova on, the bared bone body burns - cold-fire licks rising off it all over, dying down
    // over ~1.4 s (fine-point tongues, kind 20.6: ghostflame.js)
    if (t > TL.BURST - 0.05 && t < TL.BURST + 1.6 && this.fx.surf && this.fx.surf.length) {
      const kk = Math.min(1, (t - TL.BURST + 0.05) / 0.1) * Math.max(0, 1 - (t - TL.BURST) / 1.6), q = this._gq || (this._gq = new THREE.Vector3()), vv = this._gv || (this._gv = new THREE.Vector3());
      ELEMENT.force = this.chainBz ? null : false; this.fx.gfBodyBurn = kk;   // the body ribbons + caustic streams (fx.js) rise off the burning body
      for (let i = this.rate('gft', 500 * kk, dt); i > 0; i--) {
        const sm = this.fx.surf[(Math.random() * this.fx.surf.length) | 0]; if (!sm.mesh.visible) continue;
        sm.mesh.getVertexPosition(sm.i, q); sm.mesh.localToWorld(q); if (offBody(q)) continue;
        vv.set((q.x - hipP.x) * 0.6 + (Math.random() - 0.5) * 0.3, 0.7 + Math.random() * 1.1, (q.z - hipP.z) * 0.6 + (Math.random() - 0.5) * 0.3);
        GF.tongue(gp, q, vv, { n: 7, len: 0.07, life: 0.32 + Math.random() * 0.3, size: 0.002 + Math.random() * 0.0012 });
      }
      for (let i = this.rate('gfe', 90 * kk, dt); i > 0; i--) { const sm = this.fx.surf[(Math.random() * this.fx.surf.length) | 0]; sm.mesh.getVertexPosition(sm.i, q); sm.mesh.localToWorld(q);
        GF.ember(gp, q, vv.set((Math.random() - 0.5) * 1.6, 1.0 + Math.random() * 2.2, (Math.random() - 0.5) * 1.6), 1.0, 0.0018); }
      ELEMENT.force = null;
    } else if (this.fx && this.fx.gfBodyBurn) this.fx.gfBodyBurn = 0;
    // melting skin: glossy molten drops swell on the body, cling as it moves and drip to the floor (blood field)
    if (TR.uTrHeat.value > 0.25 && !this.burst) {
      const S = this.samples[2]; for (let i = this.rate('melt', 45 * TR.uTrHeat.value, dt); i > 0 && S.length; i--) { const s = S[(Math.random() * S.length) | 0]; const v3 = new THREE.Vector3();
        this.drops.hang(() => this.worldOf(s, v3), 0.004 + Math.random() * 0.006, 0.25 + Math.random() * 0.5); }
    }
    // searing skin: thin smoke / steam off the hottest areas before it tears
    if (TR.uTrHeat.value > 0.2 && !this.burst) {
      const S = this.samples[2]; for (let i = this.rate('st', 30 * TR.uTrHeat.value, dt); i > 0 && S.length; i--) { const s = S[(Math.random() * S.length) | 0]; this.worldOf(s, w); this.outward(w, o);
        gp.emit(w, o.multiplyScalar(0.15).add(new THREE.Vector3(0, 0.35, 0)), 1.2 + Math.random(), 10, 0.025 + Math.random() * 0.02); }
    }
    ELEMENT.force = null;
    if (this.audio && this.audio.loop) this.audio.loop('trSizzle', 'transform_sizzle', t > TL.ignite[0] && t < TL.BURST + 0.8 ? 1 : 0, { follow: () => P.pos.clone().setY(P.pos.y + 1.0), attack: 0.3, release: 0.8 });   // the burning / searing bed
    // ---- BURST
    if (!this.burst && t >= TL.BURST) this.doBurst();
    if (this.burst) {   // gore at the tearing front: mist, droplets, chunks thrown out where the skin breaks
      const th = F.z, prev = this.lastF[2]; this.lastF[2] = th;
      const S = this.samples[2];
      for (const s of S) { if (s.f <= prev) continue; if (s.f > th) break;
        if (Math.random() > 0.8) continue;
        this.worldOf(s, w); this.outward(w, o);
        const sp = 1.2 + Math.random() * 2.6;
        if (Math.random() < 0.35) gp.emit(w.clone().addScaledVector(o, 0.02), o.clone().multiplyScalar(0.5 + Math.random() * 1.0).add(new THREE.Vector3(0, 0.15 + Math.random() * 0.35, 0)), 0.45 + Math.random() * 0.5, 23, 0.008 + Math.random() * 0.008);   // fine blood mist (soft field)
        if (Math.random() < 0.5) this.drops.fling(w, o.clone().multiplyScalar(sp * 0.45).add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.3 + Math.random() * 1.0, (Math.random() - 0.5) * 0.5)), 0.0025 + Math.random() * 0.005);   // short heavy throws: most lands within a metre
        if (Math.random() < 0.015) this.chunks.fling(w, o.clone().multiplyScalar(0.4 + Math.random() * 0.6).add(new THREE.Vector3(0, 0.2 + Math.random() * 0.5, 0)), 0.006 + Math.random() * 0.005);   // rare wet bits that slump off and splat close
      }
      // the bone body bleeds: drops run off it for a while after
      const wet = TR.uTrWet.value;
      for (let i = this.rate('dr', 26 * wet, dt); i > 0; i--) { const s = S[(Math.random() * S.length) | 0]; this.worldOf(s, w); this.drops.fling(w, new THREE.Vector3((Math.random() - 0.5) * 0.3, -0.2, (Math.random() - 0.5) * 0.3), 0.003 + Math.random() * 0.005); }
      TR.uTrWet.value = Math.max(0, 1 - (t - TL.BURST - TL.tear) / TL.wetFade);
      if (ps >= 1 && !this.done) { this.done = true; P.human = false; }
    }
    // ---- light, eyes, flares
    const fire = pc * (1 - ss(TL.ignite[1] - 0.2, TL.ignite[1] + 0.4, t)) + 0.4 * TR.uTrHeat.value * (this.burst ? 0 : 1);
    this.lights(dt, fire, this.burst ? Math.exp(-(t - TL.BURST) * 3.2) : 0);
    this.eyeI = ss(TL.glow, TL.BURST, t) * 0.6 + (this.burst ? 0.4 : 0);
    this.updateEyes(dt);
    if (/\/ascend$/.test(a.key) && a.t >= (a.mv.end ?? a.clip.dur) - 0.02) this.finish();
  }
  // ---- Revert: bone form -> human (hold D-up / V). Not during Berserk (it must burn out / be calmed first).
  canRevert() { const P = this.player, a = P.action; return this.real && !P.human && !this.active && !this.reverting && !(this.bz && this.bz.active) && !!P.clip('ascend', P.stance) && (!a || (a.mv.cancel && a.t >= (a.mv.cancel.attack ?? 9))); }
  revert() {
    if (!this.canRevert()) return false;
    const P = this.player;
    if (!P.startAction(P.stance + '/revert', { blendIn: 0.45, t0: REVERT_SRC0 })) return false;
    this.reverting = true; this.t = 0; this.input.rumble(0.3, 0.3, 250);
    const F = TR.uTrFront.value, ws = this.char.weaponSys;
    // the human set comes back fully masked (everything 'burned'), over the bone body which is still whole
    F.set(this.front(0, 1) + 0.05, this.front(1, 1) + 0.05, this.front(2, 1) + 0.05, this.front(2, 1) + 1.5); TR.uTrBrief.value = F.w - 0.03;
    TR.uTrRig.value = 1.2; TR.uTrHeat.value = 0; TR.uTrCrack.value = 0; TR.uTrWet.value = 0; TR.uTrGlow.value = 0;   // healing, not burning: no ember rim / fire glow at all on the re-weaving edges (user 13:14)
    if (this.char.humanSet) this.char.humanSet.visible = true; for (const o of this.humanMeshes) o.visible = true;
    if (this.char.hair && this.char.hair.reset) this.char.hair.reset();
    if (ws) { ws.boneShow = true; ws.setHuman(true); }   // human steel + scabbards shown (masked: uTrRig), bone blades stay in hand
    this.wDone = false; this.bDone = false;
    const A = this.audio; if (A) { const follow = () => P.pos.clone().setY(P.pos.y + 1.0);
      A.play('transform_whoosh', { follow, gain: 0.55 }); A.play('transform_bone', { follow, delay: 0.35, gain: 0.45 }); A.play('transform_burn', { follow, delay: 0.7, gain: 0.35 }); A.play('transform_bone', { follow, delay: 1.2, gain: 0.3 }); A.play('transform_splash', { follow, delay: 0.25, gain: 0.3 }); A.play('transform_splash', { follow, delay: 0.7, gain: 0.22 }); }
    return true;
  }
  updateRevert(dt) {
    const P = this.player, gp = this.fx.gp, a = P.action;
    this.t += dt; const t = this.t, F = TR.uTrFront.value;
    const k = (r) => ss(r[0], r[1], t);
    const ps = 1 - k(RV.skin), pc = 1 - k(RV.cloth), ph = 1 - k(RV.hair);
    F.z = this.front(2, ps) + (ps < 1 ? 0 : 0.05);
    F.w = this.front(2, ps) - 0.012 + 1.5 * (1 - ss(0, 0.35, t)) - (ps <= 0 ? 0.06 : 0);   // the bone beyond the human's extent withdraws first, then behind the returning skin
    F.x = this.front(0, pc) + (pc >= 1 ? 0.05 : 0); F.y = this.front(1, ph) + (ph >= 1 ? 0.05 : 0);
    TR.uTrBrief.value = F.w - 0.03;
    TR.uTrHeat.value = 0.4 * ss(RV.heat[0], RV.heat[0] + 0.3, t) * (1 - ss(1.2, RV.heat[1], t));   // the skin comes back seared and cools
    const kw = Math.min(1, Math.max(0, (t - RV.wpn[0]) / (RV.wpn[1] - RV.wpn[0])));
    TR.uTrRig.value = 1.2 - 1.28 * (kw * kw * (3 - 2 * kw) * 0.5 + kw * 0.5);   // human steel re-forms grip -> tip
    const ws = this.char.weaponSys;
    if (ws && !this.bDone && t >= RV.blade[0]) { this.bDone = true; ws.dematerialise(RV.blade[1] - RV.blade[0]); }
    TR.uTrWet.value = 0.75 * ss(0.1, 0.45, t) * (1 - ss(1.2, 1.9, t));   // the bones run with the blood soaking into them
    this.updateStreams(dt, t, F.z);
    // the floor's blood is drawn back up (negative splats under / around the body while the streams rise from it)
    if (this.blood && t < RV.streams[1] + 0.3) { const c = P.pos; for (let i = 0; i < 2; i++) { const ang = Math.random() * 6.283, r = Math.random() * 0.9;
      this.blood.splat(c.x + Math.cos(ang) * r, c.z + Math.sin(ang) * r, 0.25 + Math.random() * 0.25, -0.02 * Math.min(1, dt * 60)); } }
    // ash and embers swirl in and coalesce into the outfit / hair at their re-forming fronts, then into the steel
    const w = new THREE.Vector3(), o = new THREE.Vector3(), tg = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    ELEMENT.force = true;
    const rg = TR.uTrRig.value;
    for (const [L, th, rk, pk] of [[0, F.x, 1, pc], [1, F.y, 0.6, ph], [9, rg, 0.7, rg]]) {
      const isR = L === 9; if (isR ? (rg > 1.15 || rg < -0.07) : (pk >= 1 || pk <= 0)) continue;
      const band = isR ? this.samples[0].filter((s) => s.rigid && s.f >= th - 0.02 && s.f < th + 0.06 && this.shown(s.o)) : this.samples[L].filter((s) => !s.rigid && s.f >= th - 0.04 && s.f < th + 0.02);
      if (!band.length) continue;
      const nE = this.rate('rve' + L, 45 * rk, dt), nA = this.rate('rva' + L, 40 * rk, dt);
      for (let i = 0; i < nE + nA; i++) { const s = band[(Math.random() * band.length) | 0]; this.worldOf(s, tg); this.outward(tg, o);
        // start out in the air around the point, curving in (a swirl about the body's vertical axis) to land on it
        const life = 0.35 + Math.random() * 0.35, r = 0.25 + Math.random() * 0.55;
        w.copy(o).applyAxisAngle(up, (Math.random() - 0.5) * 1.6).multiplyScalar(r).add(tg); w.y += (Math.random() - 0.4) * 0.3;
        const k = 1.4 / (1 - Math.exp(-1.4 * life)), vin = tg.clone().sub(w).multiplyScalar(k / 1.0);
        vin.addScaledVector(new THREE.Vector3().crossVectors(up, o).normalize(), 0.6 + Math.random() * 0.6);
        if (i < nE) gp.emit(w, vin, life, 4.015, 0.003 + Math.random() * 0.003);   // fine grey ash flecks (no embers: healing, not burning)
        else gp.emit(w, vin.multiplyScalar(0.8), life * 1.2, 10, 0.007 + Math.random() * 0.007);   // dark ash drawn in (soft near-black puffs)
      }
    }
    ELEMENT.force = null;
    this.eyeI = Math.max(0, this.eyeI - dt * 1.5); this.lights(dt, 0, 0);   /* no fire light on the way back: it lit the healing body orange */ this.updateEyes(dt);
    const end = t >= RV.END && TR.uTrRig.value <= -0.07 && (!ws || !ws.revealing());
    if (end || !a || !/\/revert$/.test(a.key)) this.finishRevert();
  }
  // blood streams: each follows a converging spiral about its soak point (a skin sample near the knitting front): the
  // radius shrinks and the angle keeps turning all the way in (never a straight run), a curl wobble that dies as it
  // arrives, accelerating; drawn as fat tapered wet tubes (BloodRibbons). Arrived, the stream pours in after its head.
  updateStreams(dt, t, skinTh) {
    const S = this.streams || (this.streams = []), gp = this.fx.gp, P = this.player;
    if (t >= RV.streams[0] && t < RV.streams[1] && S.length < BS_MAX / 2) for (let n = this.rate('strm', 11, dt); n > 0; n--) {
      const sk = this.samples[2]; if (!sk.length) break;
      const near = sk.filter((s) => s.f >= skinTh - 0.12 && s.f < skinTh + 0.25), pick = near.length ? near : sk, tgt = pick[(Math.random() * pick.length) | 0];
      const floor = Math.random() < 0.35;
      S.push({ s: tgt, u: 0, dur: 0.5 + Math.random() * 0.25, th0: Math.random() * 6.283, sg: Math.random() < 0.5 ? -1 : 1, turns: 1.0 + Math.random() * 0.8,
        R0: 0.8 + Math.random() * 1.0, floor, y0: floor ? null : (Math.random() - 0.3) * 1.2, ph: Math.random() * 100, pts: [], drain: false, r: 0.02 + Math.random() * 0.012, p: new THREE.Vector3() });
    }
    const tg = new THREE.Vector3(), tubes = [], c = P.pos, sp0 = new THREE.Vector3(), sp1 = new THREE.Vector3();
    for (let i = S.length - 1; i >= 0; i--) {
      const st = S[i]; this.worldOf(st.s, tg);
      if (st.y0g === undefined) st.y0g = this.world ? this.world.groundAt(tg.x, tg.z, c.y + 0.5).y + 0.02 : c.y;
      if (st.drain) { st.uT = (st.uT ?? Math.max(0, 1 - 0.32)) + dt / (st.dur * 0.35); if (st.uT >= 1) { S.splice(i, 1); continue; } }   // poured in: the tail follows it into the soak point
      else {
        st.u = Math.min(1, st.u + dt / st.dur);
        // a soft field of blood mist and fine droplets swirling in along the same path, just behind / around the stream
        for (let m = 0; m < 18; m++) { const ub = Math.max(0, st.u - Math.random() * 0.35);   // (PC 15:22: the field read too sparse beside the streams) this.spiralAt(st, ub, tg, sp0); this.spiralAt(st, Math.min(1, ub + 0.04), tg, sp1);
          const vel = sp1.sub(sp0).multiplyScalar(1 / (0.04 * st.dur)).multiplyScalar(0.55), jit = 0.09 * (1 - ub);
          sp0.x += (Math.random() - 0.5) * jit * 2; sp0.y += (Math.random() - 0.5) * jit * 2; sp0.z += (Math.random() - 0.5) * jit * 2;
          gp.emit(sp0, vel, 0.16 + Math.random() * 0.16, 23.25, m < 5 ? 0.006 + Math.random() * 0.004 : 0.003 + Math.random() * 0.0025); }   // fine motes only (dense field of droplets / mist, never puffs - 23.25 is not smoky)
        if (st.u >= 1) { st.drain = true;
          for (let m = 0; m < 3; m++) gp.emit(tg, new THREE.Vector3((Math.random() - 0.5) * 0.06, (Math.random() - 0.3) * 0.05, (Math.random() - 0.5) * 0.06), 0.2 + Math.random() * 0.15, 23.25, 0.006 + Math.random() * 0.004); }   // a little wet bloom as it soaks in
      }
      // the stream's body: sampled straight off its own spiral (exact and smooth - no polyline, no kinks), tail .. head
      { const uH = st.drain ? 1 : st.u, uT = st.drain ? st.uT : Math.max(0, st.u - 0.32), NP = 30; if (!st.pts.length) for (let m = 0; m < NP; m++) st.pts.push(new THREE.Vector3());
        for (let m = 0; m < NP; m++) this.spiralAt(st, uT + (uH - uT) * m / (NP - 1), tg, st.pts[m]);
        if (uH - uT < 0.004) continue; }
      if (st.pts.length < 2) continue;
      // one fat body and a thinner strand winding round it; width swells and pinches a little along the stream
      const r1 = st.r * (st.drain ? Math.max(0.35, (1 - st.uT) / 0.32) : Math.min(1, 0.4 + st.u * 3));
      tubes.push({ pts: st.pts, r0: 0.004, r1, ph: st.ph, spin: 7 * st.sg, off: r1 * 0.25, wave: 0.22 }, { pts: st.pts, r0: 0.002, r1: r1 * 0.45, ph: st.ph + 3.14, spin: 7 * st.sg, off: r1 * 1.0, wave: 0.3 });
    }
    this.ribbons.update(tubes);
  }
  // a stream's position at progress u (0 out in the air .. 1 at the soak point): a converging spiral about its target,
  // always turning, with a curl wobble that dies as it arrives; accelerating (u^1.5)
  spiralAt(st, uu, tg, out) {
    const u = Math.pow(uu, 1.5), R = st.R0 * Math.pow(1 - u, 1.15), th = st.th0 + st.sg * st.turns * 6.2832 * u, k = 1 - u;
    const y0 = st.floor ? st.y0g : tg.y + st.y0, w = 0.14 * k, q = st.ph + u * 5.0;
    return out.set(tg.x + Math.cos(th) * R + Math.sin(q * 1.3) * w, y0 + (tg.y - y0) * (1 - Math.pow(k, 1.6)) + Math.sin(q * 1.7 + 2.0) * w * 0.7, tg.z + Math.sin(th) * R + Math.cos(q * 1.1) * w);
  }
  finishRevert() {
    if (!this.reverting) return;
    this.reverting = false;
    const ws = this.char.weaponSys; if (ws) { ws.boneShow = false; ws.endDematerialise(); }
    this.char.setHuman(true); this.player.human = true;   // the bone set hides only now: its mask is already fully receded
    TR.uTrFront.value.set(-1, -1, -1, 9); TR.uTrBrief.value = 9; TR.uTrRig.value = -1; TR.uTrHeat.value = 0; TR.uTrCrack.value = 0; TR.uTrWet.value = 0; TR.uTrGlow.value = 1;
    this.formK = 0; if (this.spirit) this.spirit.formK = 0; if (this.streams) this.streams.length = 0; this.ribbons.update([]);
  }
  doBurst() {
    this.burst = true; this.lastF[2] = -9;
    this.setHuman(false);
    if (this.real && this.char.weaponSys && this.rigidMeshes.length) { const ws = this.char.weaponSys; ws.boneShow = !!this.boneStarted; ws.setHuman(true); this.keepHumanWeapons = true; }   // (they burn away first; bone blades already materialising stay)
    else if (this.real && this.char.weaponSys && !this.boneStarted) { this.boneStarted = true; this.char.weaponSys.materialise(0.9); }   // (no human weapons: grow the bone blades now)
    for (const o of this.humanMeshes) o.visible = true;   // the burning human layers stay until their fronts finish
    if (this.char.humanSet) this.char.humanSet.visible = true;   // (human.js shows / hides the whole set as a group)
    this.eyeBurst = this.chainBz ? 0 : 1.6; this.sizzleT = 0;   // (the chain: no ghost-cyan eye flare - the Berserk ignition carries the beat)   // the big flare burst + the sizzle spitting from the sockets (updateEyes)
    this.fx.addShake(0.3); this.fx.hitstop = Math.max(this.fx.hitstop || 0, 0.05); this.input.rumble(1, 0.8, 420);
    // GHOSTFLAME NOVA (user 13:20): the Berserk nova in the bone form's palette at the culminating impact - the same blade
    // ring / spokes / shockwave / ground burst (frost-rimed instead of scorched), it strikes and pushes what it meets.
    // Same mesh and programs as the Berserk one (compiled at load); its element is stamped ghost at launch.
    if (!this.chainBz && this.fx.cx && this.fx.cx.nova) { const tr = THEME.uThemeRed.value, ef = ELEMENT.force; THEME.uThemeRed.value = 0; ELEMENT.force = false;
      try { this.fx.cx.nova(this.player.pos.clone().setY(this.player.pos.y + 1.0), this.player); } finally { THEME.uThemeRed.value = tr; ELEMENT.force = ef; } }
    if (!this.chainBz && window.GAME && window.GAME.radialBurst) window.GAME.radialBurst(1, 0.65);   // (the chain: the Berserk ignition fires its own, on this same beat)   // the same screen-edge radial burst / shock ring the Berserk ignition fires with its nova (compiled at load)
    TR.uTrWet.value = 1;
    // blood hits the floor around the feet: a pool under the body and smears flung outward
    const c = this.player.pos, g = this.world.groundAt(c.x, c.z, c.y + 0.5).y;
    this.blood.splat(c.x, c.z, 0.42, 0.16);
    for (let i = 0; i < 6; i++) { const a = Math.random() * 6.283, r = 0.12 + Math.random() * 0.3; this.blood.splat(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, 0.12 + Math.random() * 0.12, 0.08 + Math.random() * 0.06); }   // pooled mass under the body
    for (let i = 0; i < 9; i++) { const a = Math.random() * 6.283, r = 0.25 + Math.random() * 0.6, dx = Math.cos(a), dz = Math.sin(a);   // a few irregular smears thrown outward
      this.blood.splat(c.x + dx * r, c.z + dz * r, 0.04 + Math.random() * 0.08, 0.04 + Math.random() * 0.05, dx, dz, 0.8 + Math.random() * 2.2); }
    // the eruption itself: a thick spray out of the chest and back as the body bursts open
    const ch = this.J.chest.getWorldPosition(new THREE.Vector3()), gp = this.fx.gp, o = new THREE.Vector3();
    for (let i = 0; i < 70; i++) {
      o.set(Math.random() - 0.5, Math.random() * 0.7 - 0.15, Math.random() - 0.5).normalize();
      const p = ch.clone().addScaledVector(o, 0.12 + Math.random() * 0.08).add(new THREE.Vector3(0, (Math.random() - 0.5) * 0.5, 0));
      if (i < 28) gp.emit(p, o.clone().multiplyScalar(0.8 + Math.random() * 1.6).add(new THREE.Vector3(0, 0.3, 0)), 0.5 + Math.random() * 0.5, 23, 0.009 + Math.random() * 0.009);   // a soft spray (not a cloud)
      if (i < 40) this.drops.fling(p, o.clone().multiplyScalar(0.8 + Math.random() * 1.6).add(new THREE.Vector3(0, 0.5 + Math.random() * 1.2, 0)), 0.003 + Math.random() * 0.006);
      if (i < 3) this.chunks.fling(p, o.clone().multiplyScalar(0.5 + Math.random() * 0.8).add(new THREE.Vector3(0, 0.6 + Math.random() * 0.6, 0)), 0.007 + Math.random() * 0.005);
    }
    void g;
  }
  // sound beats (assets/audio transform_* layers, audio.js), placed on this timeline: the burn catches, the skin
  // sizzles (managed loop in update), the scream peaks on the roar, then tear / bone / eyes / gore / whoosh at the burst
  // and the blood splashing down after it
  sound() {
    const A = this.audio; if (!A) return;
    const P = this.player, follow = () => P.pos.clone().setY(P.pos.y + 1.0), B = TL.BURST;
    const beats = [[TL.ignite[0], 'transform_burn'], [TL.ignite[0] + 0.55, 'transform_burn', 0.7], [TL.heat[0], 'transform_sizzle_hit'], [B - 0.45, 'transform_sizzle_hit', 0.8],
      [B - 0.3, 'transform_scream'], [B - 0.3, 'vo_human_scream'], [B, 'transform_tear'], [B, 'transform_gore'], [B + 0.02, 'transform_whoosh'], [B + 0.05, 'transform_eyes'], [B + 0.1, 'transform_bone'],
      [B + 0.22, 'transform_tear', 0.8], [B + 0.3, 'transform_bone', 0.8], [B + 0.45, 'transform_bone', 0.6],
      [B + 0.4, 'transform_splash'], [B + 0.55, 'transform_splash', 0.8], [B + 0.75, 'transform_splash', 0.7], [B + 1.0, 'transform_splash', 0.55], [B + 1.3, 'transform_splash', 0.4]];
    for (const [t, n, g] of beats) A.play(n, { follow, delay: t, gain: g ?? 1 });
    A.duckFor(0.35, B + 0.8, 1.5);
  }
  // test / debug helper: back to the human base form (the blood already on the floor stays)
  reset() { this.finish(); this.player.human = true; this.setHuman(true); TR.uTrWet.value = 0; TR.uTrFront.value.set(-1, -1, -1, 9); this.eyeBurst = 0; this.eyeI = 0; this.sizzleT = undefined; this.formK = 0; if (this.spirit) this.spirit.formK = 0; }
  finish() {
    if (!this.active) return;
    if (this.fx) this.fx.gfBodyBurn = 0;   // (user 12:01 bug: a cut-short ascension left the body ribbons burning forever)
    if (this.keepHumanWeapons) { this.keepHumanWeapons = false; if (this.char.weaponSys) this.char.weaponSys.setHuman(false); }
    this.active = false;
    if (this.audio && this.audio.loop) this.audio.loop('trSizzle', 'transform_sizzle', 0, {});
    if (!this.burst) { this.doBurst(); }
    TR.uTrFront.value.set(-1, -1, -1, 9); TR.uTrBrief.value = 9; TR.uTrRig.value = -1; TR.uTrHeat.value = 0; TR.uTrCrack.value = 0;
    for (const o of this.humanMeshes) o.visible = false;
    if (this.char.humanSet) { this.char.humanSet.visible = false; for (const o of this.humanMeshes) o.visible = true; }   // group hidden; meshes ready for setHuman(true)
    this.player.human = false; this.burst = false;
  }
  lights(dt, fire, flash) {
    const c = this.J.chest.getWorldPosition(this._c || (this._c = new THREE.Vector3()));
    const fl = 0.75 + 0.25 * Math.sin(TR.uTrTime.value * 23) * Math.sin(TR.uTrTime.value * 13.7 + 1);
    this.fireLight.position.copy(c); this.fireLight.intensity = 12 * fire * fl;
    // the light follows the fire's colour: orange while the cloth burns, ghost cyan once the flames sit on the bared flesh
    const gk = ss(TL.ignite[0] + 0.35, TL.BURST - 0.25, this.t || 0) * 0.75;
    this.fireLight.color.setRGB(1 + (FIRE_G[0] - 1) * gk, 0.48 + (FIRE_G[1] - 0.48) * gk, 0.16 + (FIRE_G[2] - 0.16) * gk);   // bone: GHOST palette
    this.burstLight.position.copy(c).add(new THREE.Vector3(0, 0.25, 0)); this.burstLight.intensity = 3.5 * flash;   // local: lights the body and the floor around it, never the whole view
  }
  updateEyes(dt) {
    const I = this.eyeI;
    this.eyeData.length = 0;
    const cam = this.fx.camera;
    for (let i = 0; i < 2; i++) {
      const e = this.eyes[i]; this.eyePos(i, e.p);
      for (const m of [e.a, e.b]) { m.position.copy(e.p); m.visible = I > 0.01; }
      e.a.material.uniforms.uI.value = 1.4 * I + this.eyeBurst * 0.4; e.b.material.uniforms.uI.value = 4.5 * I + this.eyeBurst * 1.5;
      // lens flare intensity: facing the camera (the glow streams forward out of the eyes)
      const toCam = cam.position.clone().sub(e.p).normalize(); const fwd = this.player.facingVec(new THREE.Vector3());
      const vis = THREE.MathUtils.smoothstep(fwd.dot(toCam), -0.1, 0.35);
      // the flare: a strong burst on the roar that settles within ~1.5 s; afterwards the skull's own soft glow (spirit.js) carries the eyes
      const settle = this.active ? Math.max(0, 1 - Math.max(0, this.t - TL.BURST - 0.4) / 1.2) : 0;
      this.eyeData.push({ p: e.p.clone(), I: (I * 0.25 * (this.burst ? settle : 1) + this.eyeBurst * 0.42) * vis });
    }
    // the cyan sizzle explosion: ghostfire spitting and crackling out of both sockets on the burst, dying down over ~1 s
    // (fine points: ghostfire licks, ectoplasm wisps, ghost embers - the GHOST palette)
    if (this.sizzleT !== undefined && this.sizzleT < 1.0) {
      this.sizzleT += dt; const k = Math.pow(Math.max(0, 1 - this.sizzleT / 1.0), 1.5), gp = this.fx.gp;
      const fwd = this.player.facingVec(new THREE.Vector3()), v = new THREE.Vector3();
      ELEMENT.force = false;   // bone element: ghost cyan
      for (let i = 0; i < 2; i++) {
        const p = this.eyes[i].p, side = new THREE.Vector3(fwd.z, 0, -fwd.x).multiplyScalar(i ? 1 : -1);
        const dir = () => v.copy(fwd).addScaledVector(side, 0.35 + Math.random() * 0.5).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, Math.random() * 0.7, (Math.random() - 0.5) * 0.6)).normalize();
        for (let n = this.rate('szF' + i, 160 * k, dt); n > 0; n--) gp.emit(p.clone().addScaledVector(fwd, 0.02), dir().clone().multiplyScalar(0.4 + Math.random() * 1.0), 0.18 + Math.random() * 0.2, 12, 0.0012 + Math.random() * 0.0016);   // spitting ghostfire licks
        for (let n = this.rate('szW' + i, 70 * k, dt); n > 0; n--) gp.emit(p.clone().addScaledVector(fwd, 0.02), dir().clone().multiplyScalar(0.3 + Math.random() * 0.6), 0.5 + Math.random() * 0.5, 13, 0.0016 + Math.random() * 0.0016);   // ectoplasm wisps streaming out
        for (let n = this.rate('szG' + i, 110 * k, dt); n > 0; n--) gp.emit(p.clone().addScaledVector(fwd, 0.02), dir().clone().multiplyScalar(1.0 + Math.random() * 2.2), 0.25 + Math.random() * 0.35, 21, 0.0022 + Math.random() * 0.002);   // crackling glints flung out (soft round glows)
      }
      ELEMENT.force = null;
    }
  }
}
