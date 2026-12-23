// Lunging Strike (twin blades, bone form: L2 + R2): the forward stab releases a lance of frost.
// Built like the Arbiter's Divine Ire, but as a true volume rather than a camera-facing ribbon:
//  - FrostLance: a convex hull around the lance is ray-marched analytically per pixel - the view ray's path through
//    three nested gaussian tubes (white-cyan core, glacial body, haze) is integrated in closed form (erf) and CLIPPED BY
//    THE SCENE DEPTH, so the lance is depth-correct from every angle and ends exactly on the surface it strikes (the
//    part inside a wall / the floor / a foe simply has no path length). Writhing crisp filaments ride the core, frost
//    surges race down it, a glow sphere (also depth-clipped: a hemisphere on a wall) burns at the impact.
//    It renders in the accumulated particle field (fxScene): the half-res pass gives its soft body/haze glow, the
//    full-res crisp pass its core and filaments - so it reads as one field with the frost particles streaming down it.
//  - dense frost filament streams (GPU particles, kind 19.25) racing down the lance, rime glitter (21) shed off it and
//    lingering in the air, spray at the impact
//  - on striking a foe or solid geometry: a frost detonation (filament burst, rime, freezing vapour, refraction
//    shock, a local cyan light flash) and a frozen crater mark (scorchfield) on the struck surface / the ground under
//    the foe.
// Berserk (dual blades only): the same lance tech re-coloured through uniforms (no extra program) as a RED energy beam -
// a red-hot core with dark crimson edges, dark-magic bands twisting along it (uBz), red flow filaments + dark abyssal
// tendrils spiralling around the axis, embers and crackle shed off it; its detonation burns (red) instead of freezing.
import * as THREE from 'three';
import { THEME, ghostArr, ghostHex } from './theme.js';
import { GF_GLSL, GF, GhostRibbons } from './ghostflame.js';

const FIRE = 0.62, PEAK = 0.7, HOLD = 0.78, OUT = 0.9, CHARGE = 0.27, LAUNCH = 0.07;   // CHARGE (move time, ~0.2 s): the energy gathering along the blades; LAUNCH (s): the lance shooting out from the tip   // move time (s): ignite just before the stab lands, hold through it
const REACH = 160, RADIUS = 0.42, DMG = 85;   // thick: both blades drive one lance; reach is effectively unlimited (stops only on a foe or solid geometry)
const HULL = 1.5;                             // proxy hull radius (m): covers the haze tube and the impact glow

const LANCE_VS = /* glsl */`
  uniform vec3 uA, uB; uniform float uOn;
  varying vec3 vW;
  void main(){
    if (uOn < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vW = vec3(0.0); return; }   // idle: no fragments (stays in the scene so it is compiled at load)
    vec3 ax = uB - uA; float L = max(length(ax), 1e-3); vec3 d = ax / L;
    vec3 t = abs(d.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 e1 = normalize(cross(d, t)), e2 = cross(d, e1);
    float R = ${(HULL / Math.cos(Math.PI / 16)).toFixed(4)};
    vec3 p = uA - d * R + d * (L + 2.0 * R) * (position.y + 0.5) + (e1 * position.x + e2 * position.z) * R;
    vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const LANCE_FS = /* glsl */`
  #include <packing>
  uniform sampler2D tDepth; uniform vec2 uScreen; uniform float uNear, uFar, uSharp, uPass;
  uniform vec3 uA, uB; uniform float uI, uT, uHit, uEnd, uFadeIn;
  uniform vec3 uCCore, uCBody, uCHaze, uCFil; uniform float uBz;
  varying vec3 vW;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
  ${GF_GLSL}
  float erf1(float x){ float x2 = x * x, a = 0.147; return sign(x) * sqrt(1.0 - exp(-x2 * (1.2732395 + a * x2) / (1.0 + a * x2))); }
  // path integral of a gaussian tube of width s along the ray, between the camera (t = 0) and the scene surface (tS)
  float tube(float dd, float s, float tc, float sn, float tS){
    float k = sn / s;
    return exp(-dd * dd / (s * s)) * min(1.0 / sn, 2.5) * 0.5 * (erf1((tS - tc) * k) - erf1(-tc * k));
  }
  // the same for a gaussian sphere (impact / source glow): clipped by the surface it sits on
  float ball(vec3 c, float s, vec3 ro, vec3 rd, float tS){
    vec3 q = c - ro; float tc = dot(q, rd); float dd2 = max(dot(q, q) - tc * tc, 0.0);
    return exp(-dd2 / (s * s)) * 0.5 * (erf1((tS - tc) / s) - erf1(-tc / s));
  }
  void main(){
    if (uPass < 0.5) { gl_FragColor = vec4(0.0); return; }   // (the flipbook-fire pass of the particle field)
    vec3 ro = cameraPosition, rd = normalize(vW - ro);
    float sd = texture2D(tDepth, gl_FragCoord.xy / uScreen).r;
    float vz = perspectiveDepthToViewZ(sd, uNear, uFar);
    vec3 rdv = mat3(viewMatrix) * rd;
    float tS = sd >= 0.99999 ? 1e5 : vz / min(rdv.z, -1e-4);   // distance along the ray to the scene surface
    vec3 ax = uB - uA; float L = max(length(ax), 1e-3); vec3 u = ax / L;
    vec3 w0 = ro - uA; float b = dot(rd, u), dv = dot(rd, w0), e = dot(u, w0);
    float den = max(1.0 - b * b, 1e-4), sn = sqrt(den);
    float tc = (b * e - dv) / den, sc = (e - b * dv) / den;   // closest approach: ray param, axis param (m from the source)
    vec3 rv = (ro + rd * tc) - (uA + u * sc); float dd = length(rv);
    float lat = dot(rv, normalize(cross(u, rd)));             // signed lateral offset from the axis, across the screen
    float ends = smoothstep(-0.06, uFadeIn, sc) * smoothstep(-0.06, uFadeIn * 0.5, sc) * (1.0 - smoothstep(uEnd, uEnd + 0.35, sc));   // uFadeIn: the lance starts back along the blade and fades in toward the tip (no start disc); uEnd: its launched length
    float nearC = smoothstep(0.4, 1.6, tc);                    // never a blob in the lens
    float surge = n(vec2(sc * 0.8 - uT * 34.0, 3.1)) * 0.6 + n(vec2(sc * 2.4 - uT * 58.0, 7.7)) * 0.4;   // frost surges racing down the lance
    float shim = n(vec2(sc * 5.0 - uT * 20.0, lat * 9.0 + 1.3));
    // Berserk: dark-magic bands twisting around the beam (oblique to the axis = a spiral seen side-on), broken up by a
    // second, counter-rotating octave and a slow domain warp so they never read as regular stripes
    float wq = n(vec2(sc * 0.35 - uT * 3.0, 17.0)) * 2.0;
    float twist = n(vec2(sc * 1.7 + lat * 6.5 + wq - uT * 11.0, 3.3)) * 0.62 + n(vec2(sc * 3.3 - lat * 9.0 - uT * 17.0, 9.1)) * 0.38;
    float dark = uBz * smoothstep(0.42, 0.64, twist);
    float core = tube(dd, 0.032, tc, sn, tS), body = tube(dd, 0.1, tc, sn, tS), haze = tube(dd, 0.3, tc, sn, tS);
    // crisp filaments writhing around the core (frost lightning), flickering on and off, depth-clipped like the rest
    float px = max(fwidth(lat), 1e-4), wf = max(0.011, px * 0.8), fil = 0.0;
    float vis = smoothstep(-0.04, 0.12, tS - tc) * smoothstep(0.3, 0.8, sc);
    for (int k = 0; k < 4; k++) {
      float fk = float(k);
      float c = (n(vec2(sc * (1.3 + fk * 0.6) - uT * (14.0 + fk * 5.0), fk * 13.0)) - 0.5) * (0.42 + 0.1 * fk)
              + (n(vec2(sc * (4.1 + fk) - uT * 25.0, fk * 5.0 + 2.0)) - 0.5) * 0.08;
      float on = smoothstep(0.42, 0.72, n(vec2(sc * 0.55 - uT * 22.0, fk * 7.0 + 40.0)));
      float line = exp(-pow((lat - c) / wf, 2.0)) * on;
      fil += line;
    }
    fil *= vis * (0.011 / wf) * smoothstep(0.25, 0.05, dd);
    // Berserk: two counter-wound ribbons of dark magic spiralling round the beam (a helix seen side-on: lateral offset =
    // radius * sin(phase), in front when cos(phase) > 0). Where a ribbon passes in front it eats the beam's light (black
    // smoke over the red), its edge glows deep crimson; radius, phase and density are noise-broken (never a clean coil).
    float hel = 0.0, helF = 0.0;
    for (int k = 0; k < 2; k++) {
      float fk = float(k);
      float ph = sc * 1.7 - uT * 11.0 + fk * 3.14159 + (n(vec2(sc * 0.5 - uT * 3.0, fk * 9.0 + 60.0)) - 0.5) * 1.3;
      float rad = 0.17 + 0.09 * n(vec2(sc * 1.3 - uT * 2.0, fk * 5.0 + 70.0));
      float wS = max(0.075, px * 1.5) * (0.7 + 0.6 * n(vec2(sc * 2.0, fk * 4.0 + 90.0)));
      float ln = exp(-pow((lat - rad * sin(ph)) / wS, 2.0)) * (0.6 + 0.4 * n(vec2(sc * 3.0 - uT * 20.0, fk * 3.0 + 80.0)));
      hel += ln; helF += ln * smoothstep(-0.1, 0.5, cos(ph));
    }
    float hv = uBz * smoothstep(-0.04, 0.12, tS - tc) * smoothstep(0.3, 0.9, sc) * smoothstep(0.45, 0.22, dd);
    hel *= hv; helF = min(helF * hv, 1.0);
    float hitG = ball(uB, 0.26, ro, rd, tS) * uHit, hitC = ball(uB, 0.07, ro, rd, tS) * uHit * (1.0 - 0.55 * uBz);   // (Berserk: the strike point never blooms to white)
    float srcG = 0.0;   // (no glow ball at the source: the lance grows out of the blade)
    float flick = 0.85 + 0.15 * sin(uT * 47.0) * sin(uT * 23.0);
    // GHOSTFLAME (bone, 18:52): the lance is a stream of cold fire - tongues licking out from the core on both sides and
    // streaming back down the beam (seen side-on: the lateral offset is the flame's height), depth-clipped like the tubes
    float gfv = (1.0 - uBz) * smoothstep(-0.04, 0.12, tS - tc) * smoothstep(0.1, 0.6, sc);
    float fl = 0.0;
    if (gfv > 0.001) {
      float side = step(0.0, lat);
      float fy = abs(lat) / (0.36 + 0.1 * n(vec2(sc * 0.4 - uT * 3.0, 5.0)));
      vec2 fb = gfFireS(sc * 3.2 + uT * 10.0 + side * 23.0, fy, uT * 2.2 + side * 1.7, 0.0, 4.0) * gfv;
      fl = fb.x * 0.5 + fb.y * 0.9;
    }
    vec3 col;
    if (uSharp > 0.5) {   // full resolution: the crisp parts
      col = uCCore * core * (0.7 + 0.45 * surge) * 0.85 + uCFil * fil * (0.5 + 0.5 * surge) * 0.8 * (1.0 - 0.6 * dark) + uCBody * body * 0.12 * (0.6 + 0.6 * surge) * (1.0 - 0.8 * dark)
          + uCCore * (hitC * 0.6 * flick + srcG * 0.3);
      col = col * (1.0 - 0.95 * helF) + vec3(0.7, 0.0, 0.02) * max(hel - helF, 0.0) * 0.7;   // in front: black smoke over the beam; behind: its crimson glow
      col += (mix(uCHaze * 2.2, uCBody, smoothstep(0.1, 0.55, fl)) + uCCore * 0.5 * smoothstep(0.75, 1.2, fl)) * fl * 0.75;   // ghostflame licks (crisp)
    } else {              // half resolution, diffused into the field: the luminous body and haze
      col = uCBody * body * (0.3 + 0.4 * surge) * (0.8 + 0.4 * shim) * (1.0 - 0.85 * dark) + uCHaze * haze * (0.1 + 0.08 * surge) * (1.0 + 1.4 * uBz) * (1.0 - 0.9 * dark)
          + uCBody * hitG * 0.45 * flick + uCCore * hitC * 0.15 + uCBody * srcG * 0.25;
      col = col * (1.0 - 0.9 * helF) + vec3(0.25, 0.0, 0.01) * max(hel - helF, 0.0) * 0.4;
      col += uCBody * fl * 0.22;   // ghostflame body glow (soft)
    }
    gl_FragColor = vec4(col * uI * ends * nearC, 0.0);   // purely additive in the field's premultiplied blend
  }`;

const PAL = { core: ghostArr(1.35, 2.2, 2.35), body: ghostArr(0.16, 1.2, 1.35), haze: ghostArr(0.04, 0.48, 0.56), fil: ghostArr(1.0, 2.1, 2.3), light: ghostHex(0x5ff4ff), vol: ghostArr(0.32, 0.95, 1.0), bz: 0 };
// Berserk: a red-hot core (green / blue kept low: never orange / yellow, never white), blood-red body, dark crimson haze
const PAL_BZ = { core: [1.75, 0.07, 0.045], body: [1.15, 0.03, 0.025], haze: [0.3, 0.004, 0.012], fil: [1.6, 0.06, 0.045], light: 0xff2614, vol: [1.0, 0.05, 0.03], bz: 1 };

export class FrostLance {
  constructor(scene, fieldScene, gp) {
    this.gp = gp; this.pal = PAL;
    const G = gp ? gp.mat.uniforms : { tDepth: { value: null }, uScreen: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.05 }, uFar: { value: 600 }, uSharp: { value: 0 } };
    this.U = { uReady: THEME.uReady, uBz: { value: 0 }, uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uW: { value: RADIUS * 0.9 }, uI: { value: 0 }, uT: { value: 0 }, uOn: { value: 0 }, uHit: { value: 0 }, uEnd: { value: 1 }, uFadeIn: { value: 0.4 }, uPass: { value: 1 },
      tDepth: G.tDepth, uScreen: G.uScreen, uNear: G.uNear, uFar: G.uFar, uSharp: G.uSharp,   // shared with the particle field: its depth, target size and pass
      uCCore: { value: new THREE.Vector3().fromArray(PAL.core) }, uCBody: { value: new THREE.Vector3().fromArray(PAL.body) }, uCHaze: { value: new THREE.Vector3().fromArray(PAL.haze) }, uCFil: { value: new THREE.Vector3().fromArray(PAL.fil) } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: LANCE_VS, fragmentShader: LANCE_FS, transparent: true, depthTest: false, depthWrite: false, side: THREE.BackSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    this.mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 16, 1, false), this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.userData.noVelocity = true;
    // the field renders its scene three times (soft body, crisp streaks, flipbook fire with the particle points hidden): skip the last
    this.mesh.onBeforeRender = () => { this.U.uPass.value = gp && !gp.points.visible ? 0 : 1; };
    (fieldScene || scene).add(this.mesh);
    // the same two lights the ribbon beam had (the scene's light count is part of every compiled program)
    this.light = new THREE.PointLight(PAL.light, 0, 14, 2); scene.add(this.light);
    this.hitLight = new THREE.PointLight(PAL.light, 0, 9, 2); scene.add(this.hitLight);
  }
  setForm(bz) {   // bone frost / Berserk red: uniforms only (one program, compiled at load)
    const P = this.pal = bz ? PAL_BZ : PAL; const U = this.U;
    U.uCCore.value.fromArray(P.core); U.uCBody.value.fromArray(P.body); U.uCHaze.value.fromArray(P.haze); U.uCFil.value.fromArray(P.fil); U.uBz.value = P.bz;
    this.light.color.setHex(P.light); this.hitLight.color.setHex(P.light);
  }
  set(from, to, I, t, { hit = 0, open = false, back = 0, grow = 1 } = {}) {   // back: m of the lance laid along the blade behind 'from'; grow: launch 0..1
    const on = I > 0.002; this.U.uOn.value = on ? 1 : 0; this.U.uI.value = on ? I : 0;
    if (!on) { this.light.intensity = 0; this.hitLight.intensity = 0; return; }
    const L = from.distanceTo(to);
    this.U.uA.value.copy(from); this.U.uB.value.copy(to); this.U.uT.value = t; this.U.uHit.value = hit;
    this.U.uFadeIn.value = Math.max(0.4, back + 0.12);
    this.U.uEnd.value = back + (open ? (L - back) * 0.55 : L - back) * grow;   // open air: the lance thins away into the distance; struck: it runs into the surface. It shoots out from the tip over the launch
    this.light.position.copy(from).lerp(to, Math.min(0.25, 3 / Math.max(L, 1e-3))); this.light.intensity = 5 * I;
    this.hitLight.position.copy(to).addScaledVector(this.U.uA.value.clone().sub(to).normalize(), 0.35);   // just off the struck face this.hitLight.intensity = 3 * I * hit * (0.85 + 0.15 * Math.sin(t * 37));
  }
}

const R = (s = 1) => (Math.random() * 2 - 1) * s;
const FROST_FLASH = new THREE.Vector3(...ghostArr(0.12, 0.55, 0.62));   // the impact's instant flash: frost cyan, moderate (was a near-white 0.35 / 1.25 / 1.4)
const BZ_FLASH = new THREE.Vector3(0.6, 0.02, 0.015);       // Berserk: blood red, moderate
// the beam fires on Lunging Strike in bone form (either stance) and, in Berserk, on the twin blades' Lunging Strike
// (17:42) Berserk greatsword: its running heavy attack (gs/sprint_heavy, the same forward thrust on the 'engage' clip) fires the
// red beam too, instead of its wave slice
// (20:29) Berserk: the FIRST R2 (heavy) swing of both stances (*/dash_skill, segment 1 - it had no release) and the twin
// blades' running heavy (dual/sprint_heavy, the same 'engage' thrust as gs/sprint_heavy, replacing its wave slice) fire it too.
// value = the ignition (move time): FIRE for the 'engage' thrusts; the dash_skill first swing ignites as its blades come through to the front (PC trace bzfix_beam_2: tip reach crosses 0 at ~0.46 / 0.48, peaks 0.53 / 0.59).
export const BZ_LANCE = new Map([['dual/leap', 0.62], ['gs/sprint_heavy', 0.62], ['dual/sprint_heavy', 0.62]]);   // (00:57: the standing heavy (dash_skill) no longer fires a beam in Berserk - both its slashes send waves)
export const lanceFire = (player, a) => (player.berserk && BZ_LANCE.get(a.key)) || 0.62;   // move-time ignition of this move's beam
// (22:06) bone form: Lunging Strike and the running heavy of both stances (*/sprint_heavy) fire the (ghostflame) lance
export const lanceMove = (player, a) => !!a && !player.human && (player.berserk ? BZ_LANCE.has(a.key) : /\/(leap|sprint_heavy)$/.test(a.key));
export class LungeBeam {
  constructor(scene, gp, fieldScene = null) {
    this.beam = new FrostLance(scene, fieldScene, gp); this.gp = gp;
    this.gfr = new GhostRibbons(scene, { n: 8, cols: 30, life: 0.5, width: 0.1, rise: 0.35, billow: 0.7, intensity: 0.8 });   // GHOSTFLAME ribbons: 0-1 the blade tips during the charge, 2-7 flame streams running down the lance
    this.from = new THREE.Vector3(); this.to = new THREE.Vector3(); this.dir = new THREE.Vector3(0, 0, 1);
    this.I = 0; this.act = null; this._v = new THREE.Vector3(); this._q = new THREE.Vector3(); this._p = new THREE.Vector3(); this._j = new THREE.Vector3(); this._u = new THREE.Vector3(); this._s = new THREE.Vector3(); this._bd = new THREE.Vector3();
  }
  update(player, dt, time) {
    this.gfr.update(dt);
    const a = player.action;
    const lt = a ? a.t - lanceFire(player, a) + FIRE : 0;   // move time re-based so FIRE is this move's ignition
    const live = lanceMove(player, a) && lt >= FIRE && lt < OUT;   // human form: a plain lunge (physical thrust trail only)
    if (live && this.act !== a) {   // ignition: lock the aim to where the stab points
      this.act = a; this.hit = new Set(); this.dir.copy(player.facingVec()).setY(0).normalize(); this.aim = null; this.blasted = false;
      this.bz = !!player.berserk; this.beam.setForm(this.bz); this.grow = 0;
      player.fx.addShake(0.3); player.fx.post.flash = Math.max(player.fx.post.flash || 0, 0.04); player.input.rumble(0.5, 0.8, 260);
    }
    this.charge(player, a, dt);
    const want = live ? (lt < PEAK ? THREE.MathUtils.smoothstep(lt, FIRE, PEAK) : 1 - THREE.MathUtils.smoothstep(lt, HOLD, OUT)) : 0;
    this.I += (want - this.I) * Math.min(1, dt * (want > this.I ? 30 : 24));
    if (this.I < 0.003) { this.I = 0; this.beam.set(this.from, this.from, 0, time); if (!live) this.act = null; return; }
    // origin: just ahead of the blade tips (both blades thrust together), following the lunge; eased so it never jitters
    const tips = player.weapons.bladeSamples(2); const o = this._v.set(0, 0, 0);
    for (const b of tips) o.add(b.pts[1]); o.divideScalar(Math.max(1, tips.length)).addScaledVector(this.dir, 0.15);
    if (!this.aim) this.aim = o.clone(); else this.aim.lerp(o, Math.min(1, dt * 18));
    this.from.copy(this.aim);
    // reach: unlimited in open air; the lance stops where it actually meets solid geometry (wall, column, rising
    // stairs/ground) or the first foe in its path
    let L = REACH, wall = false;
    { const p = this._p, W = player.world;
      for (let s = 0.4; s < REACH; s += 0.25) { p.copy(this.from).addScaledVector(this.dir, s);
        if (W.hitSolid(p) || W.groundAt(p.x, p.z, p.y + 0.05).y > p.y) {   // refine the surface crossing (the lance must end ON it)
          let lo = s - 0.25, hi = s; for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; p.copy(this.from).addScaledVector(this.dir, m); if (W.hitSolid(p) || W.groundAt(p.x, p.z, p.y + 0.05).y > p.y) hi = m; else lo = m; }
          L = hi; wall = true; break; } } }
    // (user 17:02) the lance PIERCES: it runs on to the wall / ground and strikes every foe along its path (each once
    // per cast), not just the first one it meets
    const struckAll = this._struck || (this._struck = []); struckAll.length = 0; let first = null, firstAlong = 1e9;
    for (const d of player.world.dummies) {
      if (d.dead || (d.group && !d.group.visible)) continue;
      const q = this._q.copy(d.pos).sub(this.from); const along = q.x * this.dir.x + q.z * this.dir.z;
      if (along < 0 || along > L + 0.6) continue;
      const lat = Math.hypot(q.x - this.dir.x * along, q.z - this.dir.z * along), r = (d.radius || 0.5) + (d.extra || 0) * 0.5;
      if (lat < r + RADIUS && Math.abs(q.y + (d.extraH || 0.8) - 0.8) < 2.4) { struckAll.push(d); if (along < firstAlong) { firstAlong = along; first = d; } }
    }
    const struck = first;
    this.to.copy(this.from).addScaledVector(this.dir, L);
    const impact = !!struck || wall;
    // the lance lies back along the blade (fading in toward the tip) and shoots out from the tip over LAUNCH s
    this.grow = Math.min(1, (this.grow ?? 1) + dt / LAUNCH); const grown = this.grow >= 1;
    const back = this.bladeLen(player) * 0.85, start = this._s.copy(this.from).addScaledVector(this.dir, -back);
    this.beam.set(start, this.to, this.I * 0.95, time, { hit: wall && grown ? 1 : 0, open: !wall, back, grow: this.grow });
    if (grown && this.I > 0.5 && this.act) for (const d of struckAll) {
      if (this.hit.has(d)) continue;
      const along = this._q.copy(d.pos).sub(this.from), a = along.x * this.dir.x + along.z * this.dir.z;
      const hp = this.from.clone().addScaledVector(this.dir, a);   // where the lance passes through this foe
      this.hit.add(d); player.world.hitTarget(d, DMG, hp, 'beam', player);
      d.flash = 1.4; player.fx.hitstop = Math.max(player.fx.hitstop, 0.05); player.input.rumble(0.8, 1, 180);
    }
    // the detonation: once per cast - on the first foe it pierces (at the point it passes through), else where it meets the wall
    if (impact && grown && this.I > 0.5 && !this.blasted) { this.blasted = true; this.detonate(player, struck ? this.from.clone().addScaledVector(this.dir, firstAlong) : this.to.clone(), struck); }
    this.stream(dt, L, wall);   // (the end splash: where the lance actually ends - it pierces foes)
    if (!this.bz) {   // GHOSTFLAME: six flame ribbons running down the lance (each spine point travels from the hands along the axis and
      // respawns), spiralling round it; + the dense caustic stream layer along it (distance LOD)
      const d = this.dir, Lv = Math.min(L, 30), e1 = this._ge1 || (this._ge1 = new THREE.Vector3()), e2 = this._ge2 || (this._ge2 = new THREE.Vector3());
      e1.set(-d.z, 0, d.x).normalize(); e2.crossVectors(d, e1); this.gfS = this.gfS || [0, 0.17, 0.33, 0.5, 0.67, 0.83];
      for (let j = 0; j < 6; j++) { const prev = this.gfS[j]; this.gfS[j] = (this.gfS[j] + dt * (1.1 + 0.2 * j) / Math.max(0.5, Lv / 12)) % 1; if (this.gfS[j] < prev) this.gfr.cut(2 + j);
        const sd = this.gfS[j] * Lv, ang = sd * 1.6 + time * 4.0 + j * 1.05, r = 0.12 + 0.06 * Math.sin(time * 3 + j);
        this.gfr.push(2 + j, this._p.copy(this.from).addScaledVector(d, sd).addScaledVector(e1, Math.cos(ang) * r).addScaledVector(e2, Math.sin(ang) * r), this.I * Math.min(1, this.gfS[j] * 6)); }
      const cam = player.fx && player.fx.camera, lod = cam ? 1 - THREE.MathUtils.smoothstep(cam.position.distanceTo(this.from), 6, 22) : 1;
      if (this.gp && lod > 0.01) for (let i = 0, n = Math.min(2600, Math.floor(dt * 80000 * lod * this.I + Math.random())); i < n; i++) {
        const sd = Math.pow(Math.random(), 1.3) * Lv, ang = Math.random() * 6.283, r = 0.05 + Math.random() * 0.2;
        this.gp.emit(this._p.copy(this.from).addScaledVector(d, sd).addScaledVector(e1, Math.cos(ang) * r).addScaledVector(e2, Math.sin(ang) * r), this._u.copy(d).multiplyScalar(-0.6).addScaledVector(e1, -Math.sin(ang) * 0.5).addScaledVector(e2, Math.cos(ang) * 0.5), 0.4 + Math.random() * 0.4, 20.85, 0.0011 + Math.random() * 0.0008);
      }
    }
  }
  // frost detonation at p (on the foe's body or the struck surface) + a frozen crater mark. (_detonating: the marks
  // it stamps stay silent - the beam's one sound covers the cast, audiohooks.js)
  detonate(player, p, struck) { this._detonating = true; try { this._detonate(player, p, struck); } finally { this._detonating = false; } }
  _detonate(player, p, struck) {
    const fx = player.fx, gp = this.gp, back = this.dir.clone().negate();
    const cx = fx.cx, S = cx && cx.scorchField;
    const bz = this.bz, frost = !bz;   // Berserk: a burning (red) mark, not a frozen one
    if (struck) { if (cx && cx.markBurst) cx.markBurst(new THREE.Vector3(struck.pos.x, p.y, struck.pos.z), 1.0, { frost, heat: 1.0, life: 0.55, speed: 22 }); }   // on the ground under the foe
    else if (S) {   // on the surface it struck: the rising ground under it, else the wall at blade height
      const g = player.world.groundAt(p.x, p.z, p.y + 0.5).y;
      if (p.y - g < 0.6) S.addBurst(new THREE.Vector3(p.x, g, p.z), { radius: 0.9, frost, heat: 1.0, life: 0.55, speed: 22 });
      else S.addBurst(p.clone(), { radius: 0.8, frost, heat: 1.0, life: 0.55, speed: 22 });
    }
    if (fx.blast && fx.blast.shockOnly) fx.blast.shockOnly(p, bz ? BZ_FLASH : FROST_FLASH);   // refraction shock ring (no fire), its instant flash in the beam's colour
    if (fx.lights && fx.lights.length) {   // a local, moderate frost-cyan flash (set directly: the lance is always frost, whatever element is being stamped)
      let Lf = fx.lights[0]; for (const l of fx.lights) if (l.light.intensity < Lf.light.intensity) Lf = l;
      Lf.light.color.setHex(bz ? 0xff1e10 : ghostHex(0x52e6f2)); Lf.light.distance = 6; Lf.light.position.copy(p).addScaledVector(back, 0.5); Lf.t = 0; Lf.dur = 0.25; Lf.i0 = 8; Lf.light.intensity = 8;
    }
    fx.addShake(0.22); fx.post.flash = Math.max(fx.post.flash || 0, 0.03); player.input.rumble(0.9, 1, 220);
    if (!gp) return;
    const n = back.clone().setY(0.25).normalize();
    if (bz) { this.detonateBz(p, n); return; }
    gp.flowBurst(p, 3200, 3.4, 0.75, { radius: 0.12, size: 0.0026, kind: 19.25, per: 14, tail: 2.2 });                              // frost filaments flung out in curling strands
    gp.flowBurst(p, 450, 1.6, 0.3, { radius: 0.08, size: 0.0026, kind: 19.25, per: 8 });                                             // a brief white-cyan heart
    gp.flowBurst(p.clone().addScaledVector(n, 0.15), 1400, 2.2, 0.8, { dir: n, spread: 0.55, radius: 0.15, size: 0.0026, kind: 19.25, per: 12, tail: 1.8 });   // thrown back out of the struck face
    gp.flowBurst(p.clone().addScaledVector(n, 0.1), 1000, 1.3, 1.6, { dir: n, spread: 0.85, radius: 0.25, size: 0.028, kind: 20.4, per: 10, tail: 1.5, delay: 0.03 });   // freezing vapour rolling off
    for (let i = 0; i < 220; i++) {   // ghost embers thrown out, flickering and drifting up (18:27: was settling rime glitter)
      const v = this._j.set(R(), R() * 0.8 + 0.35, R()).normalize().multiplyScalar(1.2 + Math.random() * 3.2).addScaledVector(n, 1.2);
      gp.emit(p.clone().add(this._u.set(R(0.2), R(0.2), R(0.2))), v.clone(), 0.9 + Math.random() * 1.1, 21, 0.003 + Math.random() * 0.003);
    }
  }
  bladeLen(player) { const W = player.weapons; return W.stance === 'dual' ? (W.baseTier >= 1 ? 1.42 : 1.16) - 0.12 : W.gsLen(W.tier) - 0.15; }
  // the charge: before the release the beam's energy gathers ALONG each blade, a front of fine points (frost cyan / Berserk
  // red) travelling grip -> tip over ~0.2 s and streaming off toward the tip, where the lance then launches
  charge(player, a, dt) {
    const gp = this.gp; if (!gp || dt <= 0 || !lanceMove(player, a)) return;
    const lt = a.t - lanceFire(player, a) + FIRE; if (lt < FIRE - CHARGE || lt > FIRE + 0.03) return;
    const pr = Math.min(1, (lt - (FIRE - CHARGE)) / CHARGE), kind = player.berserk ? 23.4 : 23.45, bd = this._bd;
    if (!player.berserk) player.weapons.bladeSamples(2).forEach((b, j) => { if (j < 2) this.gfr.push(j, b.pts[1], 0.4 + 0.6 * pr); });   // GHOSTFLAME ribbons trailing the blade tips through the build-up
    for (const b of player.weapons.bladeSamples(2)) {
      const base = b.pts[0], tip = b.pts[1]; bd.subVectors(tip, base); const len = bd.length(); if (len < 1e-3) continue; bd.divideScalar(len);
      const lt = (this._lastTip || (this._lastTip = {}))[b.key], bv = this._bv || (this._bv = new THREE.Vector3());   // the blade's own velocity (the lunge carries it 4-5 m forward): the charge rides the blade instead of being left behind
      if (lt && lt.a === a) bv.subVectors(base, lt.p).divideScalar(dt); else bv.set(0, 0, 0);
      this._lastTip[b.key] = { a, p: base.clone() };
      for (let i = 0, n = Math.min(1500, Math.floor(dt * 45000 * (0.4 + 0.6 * pr) + Math.random())); i < n; i++) {
        const u = Math.max(0, pr * (1 - Math.pow(Math.random(), 1.8) * 0.9)), j = this._j.set(R(), R(), R()).multiplyScalar(0.018);
        const p = this._p.copy(base).addScaledVector(bd, u * len).add(j);
        const v = this._u.copy(bd).multiplyScalar(1.2 + 3.5 * u).addScaledVector(j, 6).addScaledVector(bv, 0.9);
        if (player.berserk || Math.random() < 0.45) gp.emit(p, v, 0.1 + Math.random() * 0.16, kind, 0.0011 + Math.random() * 0.0008);   // (bone: fewer - the ghostflame licks below carry the build-up)
      }
      if (!player.berserk) for (let i = 0, n = Math.floor(dt * 900 * (0.35 + 0.65 * pr) + Math.random()); i < n; i++) {   // GHOSTFLAME (18:52): cold fire licking up the blade as the charge runs grip -> tip
        const u = Math.max(0.05, pr * (1 - Math.pow(Math.random(), 1.5) * 0.95)), p = this._p.copy(base).addScaledVector(bd, u * len).add(this._j.set(R(), R(), R()).multiplyScalar(0.015));
        const v = this._u.copy(bd).multiplyScalar(0.6 + 1.8 * u).addScaledVector(bv, 0.92).add(this._j.set(R(0.35), 0.5 + Math.random() * 0.8, R(0.35)));
        GF.tongue(gp, p, v, { n: 6, len: 0.05, life: 0.18 + Math.random() * 0.14, size: 0.0016 + Math.random() * 0.001 });
      }
    }
  }
  // Berserk detonation: red flow filaments flung out in curling strands, dark tendrils coiling off, embers + crackle
  detonateBz(p, n) {
    const gp = this.gp;
    gp.flowBurst(p, 1600, 3.2, 0.75, { radius: 0.12, size: 0.0026, kind: 6, per: 14, tail: 2.0 });
    gp.flowBurst(p, 1400, 2.6, 0.7, { radius: 0.14, size: 0.0026, kind: 7, per: 12, tail: 1.6 });
    gp.flowBurst(p.clone().addScaledVector(n, 0.15), 1300, 2.2, 0.8, { dir: n, spread: 0.55, radius: 0.15, size: 0.0026, kind: 6, per: 12, tail: 1.8 });
    gp.flowBurst(p.clone().addScaledVector(n, 0.1), 900, 0.8, 1.3, { dir: n, spread: 0.9, radius: 0.22, size: 0.004, kind: 1, per: 10, tail: 1.4, delay: 0.02 });   // dark magic coiling off the struck face
    for (let i = 0; i < 160; i++) {   // embers thrown out, drifting
      const v = this._j.set(R(), R() * 0.8 + 0.35, R()).normalize().multiplyScalar(1.0 + Math.random() * 3.0).addScaledVector(n, 1.0);
      gp.emit(p.clone().add(this._u.set(R(0.2), R(0.2), R(0.2))), v.clone(), 0.7 + Math.random() * 0.9, 0, 0.003 + Math.random() * 0.003);
    }
  }
  // Berserk stream: red flow filaments racing down the beam, dark-magic tendrils + crackle spiralling around its axis
  // (emitted on a helix with a tangential swirl; the curl field breaks the spirals up), embers shed off it
  streamBz(dt, L, impact) {
    const gp = this.gp, I = this.I, d = this.dir, from = this.from, Lv = Math.min(L, 45), k = Math.min(2, Math.max(0.6, Lv / 15));
    const e1 = this._e1 || (this._e1 = new THREE.Vector3()), e2 = this._e2 || (this._e2 = new THREE.Vector3());
    e1.set(-d.z, 0, d.x).normalize(); e2.crossVectors(d, e1);
    const sw = this.swirl = (this.swirl || 0) + dt * 9.0;
    for (let i = 0, n = Math.floor(dt * 2400 * I * k + Math.random()); i < n; i++) {   // red filaments down the beam, biased toward the hands
      const s = Math.pow(Math.random(), 1.6) * Lv; const j = this._j.set(R(), R(), R()).multiplyScalar(0.12);
      gp.emit(this._p.copy(from).addScaledVector(d, s).add(j), this._u.copy(d).multiplyScalar(20 + Math.random() * 14).addScaledVector(j, 3), 0.18 + Math.random() * 0.3, 6, 0.0024 + Math.random() * 0.0022);
    }
    for (let i = 0, n = Math.floor(dt * 3000 * I * k + Math.random()); i < n; i++) {   // dark magic coiling around the axis (two counter-wound strands): crimson threads, crackle, black tendrils
      const s = Math.pow(Math.random(), 1.3) * Lv, strand = i & 1, q = Math.random(), r = (q < 0.3 ? 0.1 : 0.17) + Math.random() * 0.14;
      const ang = s * 1.9 * (strand ? 1 : -1) + sw * (strand ? 1 : -1) + R(0.35) + strand * Math.PI;
      const c = Math.cos(ang), sn = Math.sin(ang);
      const pos = this._p.copy(from).addScaledVector(d, s).addScaledVector(e1, c * r).addScaledVector(e2, sn * r);
      const kind = q < 0.3 ? 1 : q < 0.48 ? 7 : 6;   // (black tendrils ride inside the glowing ones: they eat into the beam's glow)
      const sp = kind === 1 ? 0.6 + Math.random() * 0.5 : 2.0 + Math.random() * 1.6;   // slow black ones: kind 1 is velocity-stretched (0.45 s) - short curling tendrils, never sticks
      const v = this._u.copy(e1).multiplyScalar(-sn).addScaledVector(e2, c).multiplyScalar((strand ? 1 : -1) * sp).addScaledVector(d, sp * 0.8).addScaledVector(e1, c * 0.25).addScaledVector(e2, sn * 0.25);
      gp.emit(pos, v, kind === 6 ? 0.3 + Math.random() * 0.35 : 0.35 + Math.random() * 0.45, kind, kind === 1 ? 0.004 + Math.random() * 0.003 : 0.0026 + Math.random() * 0.0022);
    }
    for (let i = 0, n = Math.floor(dt * 260 * I * k + Math.random()); i < n; i++) {   // embers shed off the beam, hanging in the air after it
      const s = Math.random() * Lv; const j = this._j.set(R(), R(), R()).multiplyScalar(0.3);
      gp.emit(this._p.copy(from).addScaledVector(d, s).add(j), this._u.set(R(0.6), R(0.4) + 0.2, R(0.6)).addScaledVector(d, 1.0), 0.6 + Math.random() * 0.8, 0, 0.003 + Math.random() * 0.003);
    }
    if (impact) for (let i = 0, n = Math.floor(dt * 450 * I + Math.random()); i < n; i++) {   // red spray splashing back off the struck surface
      const v = this._u.set(R(), R() * 0.7 + 0.3, R()).normalize().multiplyScalar(2 + Math.random() * 5).addScaledVector(d, -3);
      gp.emit(this._p.copy(this.to).addScaledVector(d, -0.12), v, 0.2 + Math.random() * 0.3, 7, 0.0025 + Math.random() * 0.002);   // (crackle: deep red - dense hot filaments here bloomed toward white)
    }
  }
  // particles that make the lance a stream: frost filaments racing down it, rime shed off it, spray at the impact
  stream(dt, L, impact) {
    const gp = this.gp; if (!gp || dt <= 0) return;
    const RD = this.bz ? 0.5 : THEME.uReady.value;   // (18:12) Berserk beam: the same blood coils at half density   // (fine-point stream version: soft AA points + per-particle motion blur)
    if (this.bz) this.streamBz(dt, L, impact);
    if (RD > 0.01) {   // Berserk ready: a deep-red smoky blood wake coiling along and behind the frost lance (an addition - the lance stays frost)
      const d = this.dir, Lv = Math.min(L, 45), e1 = this._e1 || (this._e1 = new THREE.Vector3()), e2 = this._e2 || (this._e2 = new THREE.Vector3());
      e1.set(-d.z, 0, d.x).normalize(); e2.crossVectors(d, e1); const sw = this.swirl = (this.swirl || 0) + dt * 6.0;
      for (let i = 0, n = Math.min(2600, Math.floor(dt * 90000 * RD * this.I * Math.min(2, Math.max(0.6, Lv / 15)) + Math.random())); i < n; i++) {   // very fine points on two counter-wound coils; the nested flow pulls them into ribbons
        const s = Math.pow(Math.random(), 1.2) * Lv, st = i & 1, ang = (st ? 1 : -1) * (s * 1.6 + sw) + st * Math.PI + R(0.25), r = 0.14 + Math.random() * 0.1, c = Math.cos(ang), sn = Math.sin(ang);
        const p = this._p.copy(this.from).addScaledVector(d, s).addScaledVector(e1, c * r).addScaledVector(e2, sn * r);
        const v = this._u.copy(e1).multiplyScalar(-sn).addScaledVector(e2, c).multiplyScalar((st ? 1 : -1) * 0.7).addScaledVector(d, -0.4 - Math.random() * 0.4).addScaledVector(e1, c * 0.25).addScaledVector(e2, sn * 0.25);
        this.gp.emit(p, v, 0.6 + Math.random() * 0.4, 23.4, 0.0011 + Math.random() * 0.0009);
      }
    }
    if (this.bz) return;   // (Berserk: its own stream above + the coils)
    const I = this.I, d = this.dir, from = this.from, Lv = Math.min(L, 45);
    for (let k = 0, n = Math.floor(dt * 2600 * I * Math.min(2, Math.max(0.6, Lv / 15)) + Math.random()); k < n; k++) {   // dense, biased toward the hands
      const s = Math.pow(Math.random(), 1.6) * Lv; const j = this._j.set(R(), R(), R()).multiplyScalar(0.13);
      gp.emit(this._p.copy(from).addScaledVector(d, s).add(j), this._u.copy(d).multiplyScalar(22 + Math.random() * 16).addScaledVector(j, 3), 0.18 + Math.random() * 0.3, 19.25, 0.0024 + Math.random() * 0.0022);
    }
    {   // GHOSTFLAME (18:52): licking tongues spiralling round the lance (two counter-wound coils, swirling outward and
      // streaming back toward the hands) - the shader's flame sheet gets torn into rising licks here
      const e1 = this._e1 || (this._e1 = new THREE.Vector3()), e2 = this._e2 || (this._e2 = new THREE.Vector3());
      e1.set(-d.z, 0, d.x).normalize(); e2.crossVectors(d, e1); const sw = this.gswirl = (this.gswirl || 0) + dt * 7.0;
      for (let k = 0, n = Math.floor(dt * 1100 * I * Math.min(2, Math.max(0.6, Lv / 15)) + Math.random()); k < n; k++) {
        const s = Math.pow(Math.random(), 1.4) * Lv, st = k & 1, ang = (st ? 1 : -1) * (s * 2.2 - sw) + st * Math.PI + R(0.4), r = 0.06 + Math.random() * 0.14, c = Math.cos(ang), sn = Math.sin(ang);
        const p = this._p.copy(from).addScaledVector(d, s).addScaledVector(e1, c * r).addScaledVector(e2, sn * r);
        const v = this._u.copy(e1).multiplyScalar(-sn).addScaledVector(e2, c).multiplyScalar((st ? 1 : -1) * 1.4).addScaledVector(e1, c * 1.1).addScaledVector(e2, sn * 1.1).addScaledVector(d, -1.5 - Math.random() * 1.5);
        v.y += 0.6;
        GF.tongue(gp, p, v, { n: 7, len: 0.08, life: 0.22 + Math.random() * 0.2, size: 0.0022 + Math.random() * 0.0012 });
      }
    }
    for (let k = 0, n = Math.floor(dt * 420 * I * Math.min(2, Math.max(0.6, Lv / 15)) + Math.random()); k < n; k++) {   // ghost embers shed off the lance, drifting up after it (18:27: were rime crystals)
      const s = Math.random() * Lv; const j = this._j.set(R(), R(), R()).multiplyScalar(0.3);
      gp.emit(this._p.copy(from).addScaledVector(d, s).add(j), this._u.set(R(0.6), R(0.4) + 0.1, R(0.6)).addScaledVector(d, 1.2), 0.9 + Math.random() * 1.0, 21, 0.003 + Math.random() * 0.003);
    }
    if (impact) for (let k = 0, n = Math.floor(dt * 700 * I + Math.random()); k < n; k++) {   // spray splashing back off the struck surface
      const v = this._u.set(R(), R() * 0.7 + 0.3, R()).normalize().multiplyScalar(2 + Math.random() * 5).addScaledVector(d, -3);
      gp.emit(this._p.copy(this.to).addScaledVector(d, -0.12), v, 0.2 + Math.random() * 0.3, 19.25, 0.0025 + Math.random() * 0.002);
    }
  }
}
