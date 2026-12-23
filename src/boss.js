// The Arbiter of Divinity - a fallen angel. Model, materials, animation and secondary motion live here; the fight
// itself (AI, attacks, phases) is in bossai.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Clip, Pose, PoseAccum, blendPose, applyPose } from './anim.js';
import { WING_MODES } from './wingmodes.js';
import { addSSS, loadTex, cutoutVariant } from './character.js';

const HOLY = { uTime: { value: 0 }, uWrath: { value: 0 }, uBurn: { value: 0 }, uDissolve: { value: 0 } };
export { HOLY };

// flat scatter amount for materials without an authored SSS map (feathers and hair are thin and translucent)
function constTex(rgb) { const t = new THREE.DataTexture(new Uint8Array([rgb[0], rgb[1], rgb[2], 255]), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }
function makeMat(name, renderer) {
  const T = (n, srgb) => loadTex(n, srgb, renderer);
  const alpha = /Wing|Skirt|Hair|Spear/.test(name);
  let m;
  if (name === 'ArbiterHair') {
    // anisotropic hair: the authored flow map steers the highlight along the strands
    m = new THREE.MeshPhysicalMaterial({ map: T('ArbiterHair_albedo.webp', true), normalMap: T('ArbiterHair_normal.webp', false), roughness: 0.42, metalness: 0,
      anisotropy: 0.85, anisotropyMap: T('ArbiterHair_aniso.webp', false), sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.9, 0.8, 0.6),
      specularColorMap: T('ArbiterHair_spec.webp', true), specularIntensity: 0.8, side: THREE.DoubleSide });
    m.alphaTest = 0.35;
  } else {
    m = new THREE.MeshStandardMaterial({
      map: T(name + '_albedo.webp', true), normalMap: T(name + '_normal.webp', false),
      roughnessMap: T(name + '_orm.webp', false), metalnessMap: T(name + '_orm.webp', false), aoMap: T(name + '_orm.webp', false),
      roughness: 1, metalness: 1, aoMapIntensity: 1, side: alpha ? THREE.DoubleSide : THREE.FrontSide,
    });
    m.normalScale.set(1, -1);   // DirectX normals
    if (alpha) { m.alphaTest = 0.4; }   // no alpha-to-coverage: on some D3D drivers it produced black blocks with the MSAA half-float target
    if (name !== 'ArbiterSkirt') { m.emissiveMap = T(name + '_glow.webp', true); m.emissive.set(1.0, 0.86, 0.6); m.emissiveIntensity = 1.6; }
  }
  m.name = name;
  // holy glow pulse / wing burn / dissolve on death, layered into the standard shader (and its SSS twin)
  const extra = (sh) => {
    for (const k of Object.keys(HOLY)) sh.uniforms[k] = HOLY[k];
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uTime, uWrath, uBurn, uDissolve;
      float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1,0)), f.x), mix(hh(i + vec2(0,1)), hh(i + vec2(1,1)), f.x), f.y); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      #ifdef USE_EMISSIVEMAP
        // divine light pulses through the gold inlays; wrath (phase two) pushes it hot, the wings' burn mask crawls
        float pulse = 0.75 + 0.25 * sin(uTime * 2.2 + vEmissiveMapUv.y * 18.0);
        float crawl = vn(vEmissiveMapUv * 9.0 + vec2(0.0, -uTime * 0.6));
        totalEmissiveRadiance *= pulse * (1.0 + uWrath * (1.2 + 1.6 * crawl)) + uBurn * crawl * 2.0;
      #endif`)
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        if (uDissolve > 0.001) { float dn = 0.6 * vn(vViewPosition.xy * 7.0 + vNormal.xy * 1.7) + 0.4 * vn(vViewPosition.yz * 23.0); if (dn < uDissolve * 1.15 - 0.05) discard; }`);
  };
  addSSS(m, name, renderer, { berserk: false, extra, key: 'arbiter', sssTex: name === 'Arbiter' || name === 'ArbiterSpear' ? T(name + '_sss.webp', true) : constTex(name === 'ArbiterSkirt' ? [70, 60, 50] : [150, 125, 100]) });
  return m;
}

// Secondary motion for the attachments that the game drives with physics: a Verlet chain per strand (pinned at its
// root bone, pulled back toward the animated pose by a stiffness, with inertia, gravity, fixed segment lengths and
// sphere / ground collision), written back to the bones as minimal rotations. Teleports and blinks reset it.
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _u = new THREE.Vector3(), _w = new THREE.Vector3();
class Strand {
  // pin: leading particles held exactly on the authored pose; wts: per-bone share of the swing limit (0 = authored)
  constructor(bones, { stiff = 6, damp = 0.9, grav = 1, tail = 0.15, radius = 0.04, collide = null, pin = 1, wts = null } = {}) {
    Object.assign(this, { bones, stiff, damp, grav, radius, collide, pin, wts }); this.tailLen = tail;
    this.n = bones.length + 1; this.P = []; this.O = []; this.A = []; this.L = [];
    for (let i = 0; i < this.n; i++) { this.P.push(new THREE.Vector3()); this.O.push(new THREE.Vector3()); this.A.push(new THREE.Vector3()); }
    this.inited = false; this.w = 1;
  }
  anim() {   // animated (target) positions incl. a virtual tail along the last bone
    const B = this.bones, A = this.A;
    for (let i = 0; i < B.length; i++) B[i].getWorldPosition(A[i]);
    const last = B[B.length - 1];
    if (B.length > 1) _u.subVectors(A[B.length - 1], A[B.length - 2]).normalize(); else { last.getWorldQuaternion(_q); _u.set(0, 1, 0).applyQuaternion(_q); }
    A[B.length].copy(A[B.length - 1]).addScaledVector(_u, this.tailLen);
  }
  step(dt) {
    this.anim(); const P = this.P, O = this.O, A = this.A, n = this.n;
    if (!this.inited || P[0].distanceTo(A[0]) > 1.5) { for (let i = 0; i < n; i++) { P[i].copy(A[i]); O[i].copy(A[i]); } this.inited = true; return; }
    for (let i = 0; i < this.pin; i++) { P[i].copy(A[i]); O[i].copy(A[i]); }
    const k = 1 - Math.exp(-this.stiff * dt);
    for (let i = this.pin; i < n; i++) {
      _p.subVectors(P[i], O[i]).multiplyScalar(this.damp); O[i].copy(P[i]); P[i].add(_p); P[i].y -= 9.8 * this.grav * dt * dt;
      _w.copy(P[i - 1]).add(_u.subVectors(A[i], A[i - 1])); P[i].lerp(_w, k);           // back toward the authored shape
      const L = A[i].distanceTo(A[i - 1]); _u.subVectors(P[i], P[i - 1]); const d = _u.length() || 1e-6; P[i].copy(P[i - 1]).addScaledVector(_u, L / d);
      if (this.collide) this.collide(P[i], this.radius);
    }
    // write back: rotate each bone so its segment points at the simulated next particle
    for (let i = 0; i < this.bones.length; i++) {
      const b = this.bones[i]; b.getWorldPosition(_p);
      const cur = (i + 1 < this.bones.length ? this.bones[i + 1].getWorldPosition(_w) : _w.copy(A[i + 1]).sub(A[i]).add(_p)).sub(_p);
      const want = _u.subVectors(P[i + 1], P[i]);
      if (cur.lengthSq() < 1e-8 || want.lengthSq() < 1e-8) continue;
      cur.normalize(); want.normalize();
      // secondary motion only: at most ~25 degrees off the authored pose, scaled by the global weight
      const ang = Math.acos(THREE.MathUtils.clamp(cur.dot(want), -1, 1)), lim = 0.44 * this.w * (this.wts ? this.wts[i] : 1);
      if (ang > 1e-4 && lim > 1e-4) { _p.crossVectors(cur, want); if (_p.lengthSq() < 1e-10) continue; _q.setFromAxisAngle(_p.normalize(), Math.min(ang, lim)); } else continue;
      b.getWorldQuaternion(_q2); _q.multiply(_q2);
      b.parent.getWorldQuaternion(_q2); b.quaternion.copy(_q2.invert().multiply(_q)); b.updateMatrixWorld(true);
    }
  }
}

// MikkTSpace-style tangents from the UVs, with every degenerate / non-finite tangent replaced by a vector
// perpendicular to the normal (a zero tangent normalizes to NaN in the shader and blooms into a white square)
function safeTangents(g) {
  if (g.attributes.tangent || !g.index || !g.attributes.uv || !g.attributes.normal) return;
  try { g.computeTangents(); } catch (e) { return; }
  const T = g.attributes.tangent, N = g.attributes.normal, t = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < T.count; i++) {
    t.fromBufferAttribute(T, i); n.fromBufferAttribute(N, i);
    t.addScaledVector(n, -t.dot(n));
    if (!(t.lengthSq() > 1e-10) || !isFinite(t.x + t.y + t.z)) { t.set(n.y, -n.x, 0); if (t.lengthSq() < 1e-6) t.set(0, n.z, -n.y); }
    t.normalize(); const w = T.getW(i);
    T.setXYZW(i, t.x, t.y, t.z, w < 0 ? -1 : 1);
  }
  T.needsUpdate = true;
}

// (23:36) authored pose CUTS (FK of every clip: 4+ body bones jump together in one frame, not just a translation) -
// crossed in play, the pose is cross-faded through them instead of snapping
const POSE_CUTS = {"arbiter_emerge_cine_01":[[7.467,7.5]],"arbiter_emerge_cine_02":[[8.567,8.6]],"ascended_blink_01":[[1.167,1.233]],"ascended_knockdown_bwd_01":[[0.033,0.033]],"ascended_spear_combo_01":[[5.8,5.867]],"ascended_spear_throw_01":[[1.233,1.267]],"extended_spear_combo_01":[[11.9,11.933]],"spear_throw_01":[[2.7,2.7],[4.7,4.733]],"storm_blink_start_01":[[2.4,2.467]],"swooping_dash_01":[[2.667,2.767],[3.967,4.0]],"triangulate_end_01":[[0.7,0.8]],"unleash_divine_start_01":[[1.7,1.733],[2.167,2.167]]};
const _wl = new THREE.Vector3(), _wv = new THREE.Vector3(), _wq = new THREE.Quaternion(), _wq2 = new THREE.Quaternion();
export class BossModel {
  static async load(renderer) {
    const [gltf, meta, buf] = await Promise.all([
      new GLTFLoader().loadAsync('assets/arbiter/arbiter.glb'),
      fetch('assets/arbiter/arbiter_anims.json').then((r) => r.json()),
      fetch('assets/arbiter/arbiter_anims.bin').then((r) => r.arrayBuffer()),
    ]);
    return new BossModel(gltf, meta, buf, renderer);
  }
  constructor(gltf, meta, buf, renderer) {
    this.root = new THREE.Group();
    this.model = gltf.scene; this.root.add(this.model);
    this.meta = meta; this.nj = meta.joints.length;
    const byName = {}; this.model.traverse((o) => { if (o.isBone) byName[o.name] = o; });
    this.bones = meta.joints.map((n) => byName[n.replace(/[\[\]\.:\/]/g, '_')] || byName[n]);
    const miss = meta.joints.filter((n, i) => !this.bones[i]); if (miss.length) console.warn('boss bones missing', miss.slice(0, 8));
    this.B = (n) => this.bones[meta.joints.indexOf(n)];
    this.clips = {}; for (const [k, m] of Object.entries(meta.clips)) { this.clips[k] = new Clip(k, m, buf, this.nj); this.clips[k].dur = m.dur; }
    const mats = {};
    this.meshes = [];
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      const n = (o.userData && o.userData.material) || 'Arbiter';
      o.material = mats[n] || (mats[n] = makeMat(n, renderer));
      if (o.material.anisotropy > 0) safeTangents(o.geometry);   // authored tangents: screen-derivative tangents go NaN on folded strips
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      if (o.material.alphaTest > 0) o.customDepthMaterial = cutoutVariant(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), o.material);
      this.meshes.push(o);
    });
    this.mats = mats;
    // pose buffers
    const P = () => new Pose(this.nj);
    this.P = { a: P(), b: P(), out: P(), snap: P(), tmp: P() }; this.acc = new PoseAccum(this.nj);
    this.layers = [];   // [{clip, t, w, rate}]
    this.xf = 0; this.xfDur = 0.2;
    this.iroot = meta.joints.indexOf('root_jntBnd'); this.iwng = meta.joints.indexOf('WNG_root_jntBnd'); this.iwpn = meta.joints.indexOf('WPN_root_jntBnd');
    this.rootDelta = new THREE.Vector2(); this.prevRoot = null;
    // (21:55) authored vertical 'teleports' (spear_throw_01: 10 m up in 0.17 s, held, dropped in 0.16 s; the ascended
    // combo's 11 m leap): the hips' height is eased across each jump (a launch over ~0.35 s, a dive over ~0.25 s), as a
    // per-frame offset on the root (+ the wing root, + the spear while it is held - a planted spear stays where it is)
    this.ihip = meta.joints.indexOf('hip_jntBnd');
    for (const c of Object.values(this.clips)) c._vy = this.vertSmooth(c);
    // (21:56) the planted spear 'slides': spear_throw_01 sticks it 4.9 m ahead, then slides it back 3.6 m under him while he
    // leaps (and the ascended throw slides it 6 m) - the animator's stand-in for the root motion of the dive onto it.
    // That slide becomes his travel (rootDelta, clip space): the boss moves, the spear stays where it landed in the world
    for (const c of Object.values(this.clips)) c._slide = this.spearSlide(c);
    for (const c of Object.values(this.clips)) c._planted = this.spearPlantedFrames(c);
    this.prevSlide = null;
    // (21:58) the wings: the source files only animate them in some clips (attacks, spellcast, the long combo, dodges,
    // flinches, walk...). In every ascended clip, idle, run, death, the blinks and the triangulates the wing rig has no
    // motion at all (PoE drives those bones with its bone-group physics in-engine). Those clips get a living wing layer
    // (breathing at rest, real beats when he moves or flies), and the authored snaps (feathers flipping ~170 deg in one
    // frame in spear_throw / swoop / knockdown / the long combo) are eased out.
    this.wj = WING_MODES.joints.map((n) => meta.joints.indexOf(n));
    for (const c of Object.values(this.clips)) { this.deflipWings(c); c._wingStill = !/death|cine/.test(c.name) && this.wingRange(c) < 0.05; }
    this.wingW = 0; this.wingPh = 0; this.wingDrive = 0; this._hipPrev = null; this._hipV = new THREE.Vector3();
    this.springs = null;
    this.setupPhysics();
  }
  vertSmooth(c) {
    const F = c.frames, nj = this.nj, ih = this.ihip, iw = this.iwpn; if (ih < 0 || F < 8) return null;
    const Y = new Float32Array(F), WY = new Float32Array(F);
    for (let f = 0; f < F; f++) { Y[f] = c.T[(f * nj + ih) * 3 + 1]; WY[f] = iw >= 0 ? c.T[(f * nj + iw) * 3 + 1] : 0; }
    const out = Float32Array.from(Y), V = 12 / 30; let any = false;
    for (let f = 0; f < F - 1;) {
      if (Math.abs(Y[f + 1] - Y[f]) > V) {
        let a = f, b = f + 1; while (b < F - 1 && Math.abs(Y[b + 1] - Y[b]) > V) b++;
        // (a quick crouch / hop: authored, kept)
        if (Math.abs(Y[b] - Y[a]) < 1.5) { f = b; continue; }
        const up = Y[b] > Y[a], a0 = Math.max(0, a - (up ? 3 : 4)), b0 = Math.min(F - 1, b + (up ? 7 : 4));
        for (let i = a0; i <= b0; i++) { const u = (i - a0) / Math.max(1, b0 - a0), w = up ? u * u * (3 - 2 * u) : u * u; out[i] = Y[a0] + (Y[b0] - Y[a0]) * w; }
        any = true; f = b0;
      } else f++;
    }
    if (!any) return null;
    const dy = new Float32Array(F), held = new Uint8Array(F);
    for (let f = 0; f < F; f++) { dy[f] = out[f] - Y[f]; held[f] = Math.abs(WY[f] - Y[f]) < 2.2 ? 1 : 0; }
    return { dy, held };
  }
  // frames where the spear stands planted in the floor (rotation frozen, height unchanged for 4+ frames, away from him)
  spearPlantedFrames(c) {
    const F = c.frames, nj = this.nj, T = c.T, Q = c.Q, iw = this.iwpn, ih = this.ihip; if (iw < 0 || ih < 0) return null;
    const at = (f, k) => T[(f * nj + iw) * 3 + k], still = new Uint8Array(F), out = new Uint8Array(F); let any = false;
    for (let f = 1; f < F; f++) { const a = (f * nj + iw) * 4, b = ((f - 1) * nj + iw) * 4;
      const dq = Math.abs(Q[a] * Q[b] + Q[a + 1] * Q[b + 1] + Q[a + 2] * Q[b + 2] + Q[a + 3] * Q[b + 3]) / Math.sqrt((Q[a] ** 2 + Q[a + 1] ** 2 + Q[a + 2] ** 2 + Q[a + 3] ** 2) * (Q[b] ** 2 + Q[b + 1] ** 2 + Q[b + 2] ** 2 + Q[b + 3] ** 2));
      still[f] = dq > 0.99999 && Math.abs(at(f, 1) - at(f - 1, 1)) < 0.005 && at(f, 1) < 1.5 && Math.hypot(at(f, 0) - T[(f * nj + ih) * 3], at(f, 2) - T[(f * nj + ih) * 3 + 2]) > 0.8 ? 1 : 0; }
    for (let f = 0; f < F; f++) { let a = f, b = f; while (a > 0 && still[a]) a--; while (b < F - 1 && still[b + 1]) b++; if (still[f] && b - a >= 4) { out[f] = 1; any = true; } }
    return any ? out : null;
  }
  spearPlanted() { const c = this.cur; if (!c || !c.clip._planted) return false; const f = THREE.MathUtils.clamp(Math.round((c.loop ? c.t % c.clip.dur : c.t) * 30), 0, c.clip.frames - 1); return !!c.clip._planted[f]; }
  spearSlide(c) {
    // planted = the spear's rotation frozen and its height unchanged for 4+ frames, far from his hips; any xz change
    // inside such a run is the slide. A step > 0.5 m in one frame is a blink (the ascended throw): flagged for its FX
    const F = c.frames, nj = this.nj, T = c.T, Q = c.Q, iw = this.iwpn, ih = this.ihip; if (iw < 0 || ih < 0 || !/spear_throw/.test(c.name)) return null;
    const at = (f, k) => T[(f * nj + iw) * 3 + k], qd = (f) => { const a = (f * nj + iw) * 4, b = ((f - 1) * nj + iw) * 4; return Math.abs(Q[a] * Q[b] + Q[a + 1] * Q[b + 1] + Q[a + 2] * Q[b + 2] + Q[a + 3] * Q[b + 3]) / Math.sqrt((Q[a] ** 2 + Q[a + 1] ** 2 + Q[a + 2] ** 2 + Q[a + 3] ** 2) * (Q[b] ** 2 + Q[b + 1] ** 2 + Q[b + 2] ** 2 + Q[b + 3] ** 2)); };
    const still = new Uint8Array(F);
    for (let f = 1; f < F; f++) still[f] = qd(f) > 0.99999 && Math.abs(at(f, 1) - at(f - 1, 1)) < 0.005 && Math.hypot(at(f - 1, 0) - T[((f - 1) * nj + ih) * 3], at(f - 1, 2) - T[((f - 1) * nj + ih) * 3 + 2]) > 1.0 ? 1 : 0;
    const S = new Float32Array(F * 2), blink = []; let sx = 0, sz = 0, any = false;
    for (let f = 1; f < F; f++) {
      let run = 0; for (let g = f; g < F && still[g]; g++) run++; for (let g = f - 1; g > 0 && still[g]; g--) run++;
      if (still[f] && run >= 4) {
        const dx = at(f, 0) - at(f - 1, 0), dz = at(f, 2) - at(f - 1, 2), st = Math.hypot(dx, dz);
        if (st > 1e-3) { sx -= dx; sz -= dz; any = true; if (st > 0.5) blink.push(f); }
      }
      S[f * 2] = sx; S[f * 2 + 1] = sz;
    }
    if (!any || Math.hypot(sx, sz) < 0.5) return null;
    S.blink = blink; return S;
  }
  wingRange(c) {
    const F = c.frames, nj = this.nj, Q = c.Q; let mx = 0;
    for (const j of this.wj) { if (j < 0) continue; const b = j * 4;
      for (let f = 1; f < F; f++) { const o = (f * nj) * 4 + b; const d = Math.abs(Q[o] * Q[b] + Q[o + 1] * Q[b + 1] + Q[o + 2] * Q[b + 2] + Q[o + 3] * Q[b + 3]); mx = Math.max(mx, 2 * Math.acos(Math.min(1, d))); } }
    return mx;
  }
  deflipWings(c) {
    const F = c.frames, nj = this.nj, Q = c.Q, T = c.T, lim = Math.cos(THREE.MathUtils.degToRad(45) / 2);
    const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qo = new THREE.Quaternion();
    for (const j of this.wj) {
      if (j < 0) continue;
      for (let f = 0; f < F - 1;) {
        const o0 = (f * nj + j) * 4, o1 = ((f + 1) * nj + j) * 4;
        const d = Math.abs(Q[o0] * Q[o1] + Q[o0 + 1] * Q[o1 + 1] + Q[o0 + 2] * Q[o1 + 2] + Q[o0 + 3] * Q[o1 + 3]);
        if (d >= lim) { f++; continue; }
        let b = f + 1;
        while (b < F - 1) { const p0 = (b * nj + j) * 4, p1 = ((b + 1) * nj + j) * 4; if (Math.abs(Q[p0] * Q[p1] + Q[p0 + 1] * Q[p1 + 1] + Q[p0 + 2] * Q[p1 + 2] + Q[p0 + 3] * Q[p1 + 3]) >= lim) break; b++; }
        const a0 = Math.max(0, f - 4), b0 = Math.min(F - 1, b + 4);
        qa.fromArray(Q, (a0 * nj + j) * 4); qb.fromArray(Q, (b0 * nj + j) * 4);
        const ta = [0, 1, 2].map((k) => T[(a0 * nj + j) * 3 + k]), tb = [0, 1, 2].map((k) => T[(b0 * nj + j) * 3 + k]);
        for (let i = a0 + 1; i < b0; i++) {
          const u = (i - a0) / (b0 - a0), w = u * u * (3 - 2 * u);
          qo.slerpQuaternions(qa, qb, w).toArray(Q, (i * nj + j) * 4);
          for (let k = 0; k < 3; k++) T[(i * nj + j) * 3 + k] = ta[k] + (tb[k] - ta[k]) * w;
        }
        f = b0;
      }
    }
  }
  // living wings over the clips whose wings are not animated: breathing at rest, beats that grow with his speed / flight
  wingLayer(dt, out) {
    const still = this.cur && this.cur.clip._wingStill ? 1 : 0;
    this.wingW = THREE.MathUtils.damp(this.wingW, still, 5, dt);
    const hip = this.B('hip_jntBnd');
    // (a teleport / blink is not speed: a jump of more than a metre in one frame resets the reading)
    if (hip) { hip.getWorldPosition(_wl); if (this._hipPrev && _wl.distanceTo(this._hipPrev) > 1.0) this._hipPrev = null; if (this._hipPrev && dt > 0) this._hipV.lerp(_wv.copy(_wl).sub(this._hipPrev).divideScalar(dt), 1 - Math.exp(-8 * dt)); this._hipPrev = (this._hipPrev || new THREE.Vector3()).copy(_wl); }
    const sp = this._hipV.length(), up = this._hipV.y;
    const drive = THREE.MathUtils.clamp(Math.max(sp / 7, (this.flyDrive || 0)), 0, 1);
    this.wingDrive = THREE.MathUtils.damp(this.wingDrive, drive, 3, dt);
    if (this.wingW < 0.002) return;
    const D = this.wingDrive;
    this.wingPh += dt * (0.42 + 0.9 * D) * Math.PI * 2;
    // mode 0 (spread / fold) leads, the clavicles (mode 1) follow a quarter beat behind; a rising body opens them wide
    const a0 = this.wingW * ((0.45 + 1.25 * D) * Math.sin(this.wingPh) + THREE.MathUtils.clamp(up * 0.08, -0.6, 0.9));
    const a1 = this.wingW * (0.35 + 0.8 * D) * Math.sin(this.wingPh - 1.3);
    const a2 = this.wingW * 0.3 * Math.sin(this.wingPh * 2.1 + 0.7);
    const M = WING_MODES.modes, q = out.q;
    for (let k = 0; k < this.wj.length; k++) {
      const j = this.wj[k]; if (j < 0) continue;
      const rx = M[0][k][0] * a0 + M[1][k][0] * a1 + M[2][k][0] * a2, ry = M[0][k][1] * a0 + M[1][k][1] * a1 + M[2][k][1] * a2, rz = M[0][k][2] * a0 + M[1][k][2] * a1 + M[2][k][2] * a2;
      const ang = Math.hypot(rx, ry, rz); if (ang < 1e-5) continue;
      _wq.setFromAxisAngle(_wl.set(rx / ang, ry / ang, rz / ang), ang);
      _wq2.fromArray(q, j * 4).multiply(_wq).toArray(q, j * 4);
    }
  }
  setupPhysics() {
    const J = this.meta.joints, B = (n) => this.B(n);
    const legs = ['L', 'R'].map((s) => [B(s + '_thigh_jntBnd'), B(s + '_knee_jntBnd'), B(s + '_ankle_jntBnd')]);
    const caps = [];
    const collide = (p, r) => {
      // legs: capsules thigh->knee (r .16) and knee->ankle (r .13), then the floor
      for (const c of caps) {
        _u.subVectors(c[1], c[0]); const t = THREE.MathUtils.clamp(_w.subVectors(p, c[0]).dot(_u) / (_u.lengthSq() || 1e-6), 0, 1);
        _w.copy(c[0]).addScaledVector(_u, t); const d = p.distanceTo(_w), R = c[2] + r;
        if (d < R && d > 1e-5) p.sub(_w).multiplyScalar(R / d).add(_w);
      }
      const gy = (this.groundY ?? this.root.position.y) + 0.02 + r; if (p.y < gy) p.y = gy;   // rests on the floor, never through it
    };
    this.capsUpdate = () => {
      caps.length = 0;
      for (const [th, kn, an] of legs) { if (!th) continue; const a = th.getWorldPosition(new THREE.Vector3()), b = kn.getWorldPosition(new THREE.Vector3()), c = an.getWorldPosition(new THREE.Vector3()); caps.push([a, b, 0.16], [b, c, 0.13]); }
    };
    this.strands = [];
    // cloth skirt: 7 strips of 4
    for (const [side, starts] of [['L', [1, 5, 9, 13]], ['R', [1, 5, 9]]]) for (const s0 of starts) {
      const bones = [0, 1, 2, 3].map((k) => B(`SKIRT_phys_skinned_${side}_${String(s0 + k).padStart(2, '0')}_jntBnd`)).filter(Boolean);
      if (bones.length === 4) this.strands.push(new Strand(bones, { stiff: 9, damp: 0.92, grav: 0.8, tail: 0.25, radius: 0.05, collide, pin: 2, wts: [0, 0.55, 1, 1] }));   // the pelvis section (under the hip plates) keeps its sculpted, skinned shape; the cloth moves from below the plates down
    }
    // hair
    const hb = (n) => B('HAIR_phys_tri_' + n);
    if (hb('back_2') && hb('back_3')) this.strands.push(new Strand([hb('back_2'), hb('back_3')], { stiff: 7, damp: 0.9, grav: 0.7, tail: 0.25, radius: 0.04, collide }));
    for (const n of ['back_1', 'back_4', 'front_1', 'front_2']) if (hb(n)) this.strands.push(new Strand([hb(n)], { stiff: 8, damp: 0.9, grav: 0.6, tail: 0.3, radius: 0.04, collide }));
    // spear banner
    const sp = [1, 2, 3].map((k) => B(`WPN_phys_tri_${k}_jntBnd`)).filter(Boolean);
    if (sp.length === 3) this.strands.push(new Strand(sp, { stiff: 5, damp: 0.9, grav: 0.6, tail: 0.18, radius: 0.02 }));
    // primary feathers: stiff (the authored wing motion leads), just a flutter of follow-through
    for (const s of ['L', 'R']) for (const f of [1, 2, 3]) {
      const fb = [1, 2].map((k) => B(`WNG_phys_skinned_${s}_wing_primary_feather_${f}_${k}_jntBnd`)).filter(Boolean);
      if (fb.length === 2) this.strands.push(new Strand(fb, { stiff: 22, damp: 0.88, grav: 0.15, tail: 0.5, radius: 0.03 }));
    }
  }
  updatePhysics(dt) {
    if (!this.strands || dt <= 0) return;
    this.root.updateMatrixWorld(true); this.capsUpdate();
    const h = Math.min(dt, 1 / 30);
    this.physW = THREE.MathUtils.damp(this.physW ?? 0, this.physOn ? 1 : 0, 4, dt);
    if (this.physW < 0.01) { for (const s of this.strands) s.inited = false; return; }   // authored pose only; resnap when it returns
    for (const s of this.strands) { s.w = this.physW; s.step(h); }
  }
  resetPhysics() { if (this.strands) for (const s of this.strands) s.inited = false; }
  // play a clip: crossfades from the current pose
  // (22:48) the body's own heading inside a clip (root x hip, forward), radians - a clip can end turned (the swoop
  // ends 180 deg round, having dived past you)
  bodyYaw(name, t) {
    const c = this.clips[name]; if (!c || this.ihip < 0) return 0;
    const f = THREE.MathUtils.clamp(Math.round(t * 30), 0, c.frames - 1), Q = c.Q, nj = this.nj, a = (f * nj + this.iroot) * 4, b = (f * nj + this.ihip) * 4;
    const q = _wq.set(Q[a], Q[a + 1], Q[a + 2], Q[a + 3]).normalize().multiply(_wq2.set(Q[b], Q[b + 1], Q[b + 2], Q[b + 3]).normalize());
    const v = _wv.set(0, 0, 1).applyQuaternion(q); return Math.atan2(v.x, v.z);
  }
  play(name, { fade = 0.2, t = 0, rate = 1, loop, yawFix = 0 } = {}) {
    const c = this.clips[name]; if (!c) { console.warn('no boss clip', name); return null; }
    if (this.cur) { this.P.snap.copy(this.P.out); this.xf = 1; this.xfDur = Math.max(0.01, fade); }
    // the boss's own yaw was just turned by -yawFix to take over a clip's turned ending: the pose we blend away from
    // turns the other way about his origin, so nothing moves on screen at the hand-off
    if (yawFix && this.cur) {
      const R = _wq.setFromAxisAngle(_wv.set(0, 1, 0), yawFix), sn = this.P.snap, P = this.meta.parents;
      for (let j = 0; j < this.nj; j++) if (P[j] < 0) {
        _wq2.fromArray(sn.q, j * 4).premultiply(R).toArray(sn.q, j * 4);
        _wl.fromArray(sn.t, j * 3).applyQuaternion(R).toArray(sn.t, j * 3);
      }
    }
    this.cur = { name, clip: c, t, rate, loop: loop ?? c.loop }; this.prevRoot = null;
    return this.cur;
  }
  // advance + evaluate. Root motion (main root xz) is removed from the pose and returned as a delta in clip space
  update(dt) {
    const c = this.cur; if (!c) return;
    c.t += dt * c.rate;
    const dur = c.clip.dur;
    const tt = c.loop ? c.t % dur : Math.min(c.t, dur);
    { const cl = POSE_CUTS[c.name], t0 = c.loop ? (c.t - dt * c.rate) % dur : Math.min(c.t - dt * c.rate, dur);
      if (cl && this.cur.prevT !== undefined) for (const [a0, b] of cl) { const a = a0 - 0.034; if (t0 < a && tt >= a) { this.P.snap.copy(this.P.out); this.xf = 1; this.xfDur = Math.max(0.14, b - a + 0.1); break; } } }
    c.prevT = tt;
    c.clip.sample(tt, this.P.a);
    const out = this.P.out; out.copy(this.P.a);
    // in place: the clip's root travel drives the boss instead
    const rx = out.t[this.iroot * 3], rz = out.t[this.iroot * 3 + 2];
    if (this.prevRoot && !(c.loop && c.t % dur < (c.t - dt * c.rate) % dur)) this.rootDelta.set(rx - this.prevRoot.x, rz - this.prevRoot.y); else this.rootDelta.set(0, 0);
    this.prevRoot = this.prevRoot || new THREE.Vector2(); this.prevRoot.set(rx, rz);
    if (c.clip._slide) {
      const S = c.clip._slide, F = c.clip.frames, ff = Math.min(F - 1, tt * 30), i0 = Math.floor(ff), i1 = Math.min(F - 1, i0 + 1), w = ff - i0;
      // (a blink step is taken whole, not smeared across the frame pair)
      const bl = S.blink.includes(i1), ww = bl ? (w > 0.5 ? 1 : 0) : w;
      const sx = S[i0 * 2] * (1 - ww) + S[i1 * 2] * ww, sz = S[i0 * 2 + 1] * (1 - ww) + S[i1 * 2 + 1] * ww;
      if (this.prevSlide && this.prevSlide.c === c) { const ddx = sx - this.prevSlide.x, ddz = sz - this.prevSlide.z; this.rootDelta.x += ddx; this.rootDelta.y += ddz; if (Math.hypot(ddx, ddz) > 0.5) { this.blinkStep = Math.hypot(ddx, ddz); this.resetPhysics(); } }
      this.prevSlide = { c, x: sx, z: sz };
    } else this.prevSlide = null;
    for (const i of [this.iroot, this.iwng, this.iwpn]) { if (i < 0) continue; out.t[i * 3] -= rx; out.t[i * 3 + 2] -= rz; }
    if (c.clip._vy) { const S = c.clip._vy, F = c.clip.frames, ff = Math.min(F - 1, tt * 30), i0 = Math.floor(ff), i1 = Math.min(F - 1, i0 + 1), w = ff - i0, dy = S.dy[i0] * (1 - w) + S.dy[i1] * w;
      out.t[this.iroot * 3 + 1] += dy; if (this.iwng >= 0) out.t[this.iwng * 3 + 1] += dy; if (this.iwpn >= 0 && S.held[w < 0.5 ? i0 : i1]) out.t[this.iwpn * 3 + 1] += dy; }
    if (this.xf > 0) {
      this.xf = Math.max(0, this.xf - dt / this.xfDur);
      const w = this.xf * this.xf * (3 - 2 * this.xf);
      blendPose(this.P.tmp, out, this.P.snap, w); out.copy(this.P.tmp);
    }
    this.wingLayer(dt, out);
    applyPose(out, this.bones);
    this.model.updateMatrixWorld(true);
    this.updatePhysics(dt);
  }
  done() { const c = this.cur; return !c || (!c.loop && c.t >= c.clip.dur); }
  get t() { return this.cur ? this.cur.t : 0; }
  bonePos(n, out = new THREE.Vector3()) { const b = this.B(n); return b ? b.getWorldPosition(out) : out.set(0, 0, 0); }
}
