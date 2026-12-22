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
import * as THREE from 'three';
import { THEME } from './theme.js';

const FIRE = 0.62, PEAK = 0.7, HOLD = 0.78, OUT = 0.9;   // move time (s): ignite just before the stab lands, hold through it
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
  uniform vec3 uA, uB; uniform float uI, uT, uHit, uEnd;
  uniform vec3 uCCore, uCBody, uCHaze, uCFil; uniform float uReady;
  varying vec3 vW;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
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
    float ends = smoothstep(-0.06, 0.4, sc) * (1.0 - smoothstep(uEnd, uEnd + 0.35, sc));   // uEnd: L (struck) or a long fade (open air)
    float nearC = smoothstep(0.4, 1.6, tc);                    // never a blob in the lens
    float surge = n(vec2(sc * 0.8 - uT * 34.0, 3.1)) * 0.6 + n(vec2(sc * 2.4 - uT * 58.0, 7.7)) * 0.4;   // frost surges racing down the lance
    float shim = n(vec2(sc * 5.0 - uT * 20.0, lat * 9.0 + 1.3));
    float core = tube(dd, 0.032, tc, sn, tS), body = tube(dd, 0.1, tc, sn, tS), haze = tube(dd, 0.3, tc, sn, tS);
    // crisp filaments writhing around the core (frost lightning), flickering on and off, depth-clipped like the rest
    float px = max(fwidth(lat), 1e-4), wf = max(0.011, px * 0.8), fil = 0.0, filR = 0.0;
    float vis = smoothstep(-0.04, 0.12, tS - tc) * smoothstep(0.3, 0.8, sc);
    for (int k = 0; k < 4; k++) {
      float fk = float(k);
      float c = (n(vec2(sc * (1.3 + fk * 0.6) - uT * (14.0 + fk * 5.0), fk * 13.0)) - 0.5) * (0.42 + 0.1 * fk)
              + (n(vec2(sc * (4.1 + fk) - uT * 25.0, fk * 5.0 + 2.0)) - 0.5) * 0.08;
      float on = smoothstep(0.42, 0.72, n(vec2(sc * 0.55 - uT * 22.0, fk * 7.0 + 40.0)));
      float line = exp(-pow((lat - c) / wf, 2.0)) * on;
      if (k == 1 || k == 3) filR += line * uReady; fil += line * (k == 1 || k == 3 ? 1.0 - uReady : 1.0);   // Berserk ready: two of the four run red
    }
    fil *= vis * (0.011 / wf) * smoothstep(0.25, 0.05, dd);
    filR *= vis * (0.011 / wf) * smoothstep(0.25, 0.05, dd);
    float hitG = ball(uB, 0.26, ro, rd, tS) * uHit, hitC = ball(uB, 0.07, ro, rd, tS) * uHit;
    float srcG = ball(uA, 0.1, ro, rd, tS);
    float flick = 0.85 + 0.15 * sin(uT * 47.0) * sin(uT * 23.0);
    vec3 col;
    if (uSharp > 0.5) {   // full resolution: the crisp parts
      col = uCCore * core * (0.7 + 0.45 * surge) * 0.85 + uCFil * fil * (0.5 + 0.5 * surge) * 0.8 + uCBody * body * 0.12 * (0.6 + 0.6 * surge)
          + uCCore * (hitC * 0.6 * flick + srcG * 0.3) + vec3(1.8, 0.03, 0.02) * filR * (0.6 + 0.5 * surge);
    } else {              // half resolution, diffused into the field: the luminous body and haze
      col = uCBody * body * (0.3 + 0.4 * surge) * (0.8 + 0.4 * shim) + mix(uCHaze, vec3(0.55, 0.01, 0.02), uReady * smoothstep(0.35, 0.75, shim)) * haze * (0.1 + 0.08 * surge)
          + uCBody * hitG * 0.45 * flick + uCCore * hitC * 0.15 + uCBody * srcG * 0.25;
    }
    gl_FragColor = vec4(col * uI * ends * nearC, 0.0);   // purely additive in the field's premultiplied blend
  }`;

const PAL = { core: [1.35, 2.2, 2.35], body: [0.16, 1.2, 1.35], haze: [0.04, 0.48, 0.56], fil: [1.0, 2.1, 2.3], light: 0x5ff4ff, vol: [0.32, 0.95, 1.0] };

export class FrostLance {
  constructor(scene, fieldScene, gp) {
    this.gp = gp; this.pal = PAL;
    const G = gp ? gp.mat.uniforms : { tDepth: { value: null }, uScreen: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.05 }, uFar: { value: 600 }, uSharp: { value: 0 } };
    this.U = { uReady: THEME.uReady, uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uW: { value: RADIUS * 0.9 }, uI: { value: 0 }, uT: { value: 0 }, uOn: { value: 0 }, uHit: { value: 0 }, uEnd: { value: 1 }, uPass: { value: 1 },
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
  set(from, to, I, t, { hit = 0, open = false } = {}) {
    const on = I > 0.002; this.U.uOn.value = on ? 1 : 0; this.U.uI.value = on ? I : 0;
    if (!on) { this.light.intensity = 0; this.hitLight.intensity = 0; return; }
    const L = from.distanceTo(to);
    this.U.uA.value.copy(from); this.U.uB.value.copy(to); this.U.uT.value = t; this.U.uHit.value = hit;
    this.U.uEnd.value = open ? L * 0.55 : L;   // open air: the lance thins away into the distance; struck: it runs into the surface
    this.light.position.copy(from).lerp(to, Math.min(0.25, 3 / Math.max(L, 1e-3))); this.light.intensity = 5 * I;
    this.hitLight.position.copy(to).addScaledVector(this.U.uA.value.clone().sub(to).normalize(), 0.35);   // just off the struck face this.hitLight.intensity = 3 * I * hit * (0.85 + 0.15 * Math.sin(t * 37));
  }
}

const R = (s = 1) => (Math.random() * 2 - 1) * s;
const FROST_FLASH = new THREE.Vector3(0.12, 0.55, 0.62);   // the impact's instant flash: frost cyan, moderate (was a near-white 0.35 / 1.25 / 1.4)
export class LungeBeam {
  constructor(scene, gp, fieldScene = null) {
    this.beam = new FrostLance(scene, fieldScene, gp); this.gp = gp;
    this.from = new THREE.Vector3(); this.to = new THREE.Vector3(); this.dir = new THREE.Vector3(0, 0, 1);
    this.I = 0; this.act = null; this._v = new THREE.Vector3(); this._q = new THREE.Vector3(); this._p = new THREE.Vector3(); this._j = new THREE.Vector3(); this._u = new THREE.Vector3();
  }
  update(player, dt, time) {
    const a = player.action;
    const live = a && /\/leap$/.test(a.key) && !player.berserk && !player.human && a.t >= FIRE && a.t < OUT;   // human form: a plain lunge (physical thrust trail only)
    if (live && this.act !== a) {   // ignition: lock the aim to where the stab points
      this.act = a; this.hit = new Set(); this.dir.copy(player.facingVec()).setY(0).normalize(); this.aim = null; this.blasted = false;
      player.fx.addShake(0.3); player.fx.post.flash = Math.max(player.fx.post.flash || 0, 0.04); player.input.rumble(0.5, 0.8, 260);
    }
    const want = live ? (a.t < PEAK ? THREE.MathUtils.smoothstep(a.t, FIRE, PEAK) : 1 - THREE.MathUtils.smoothstep(a.t, HOLD, OUT)) : 0;
    this.I += (want - this.I) * Math.min(1, dt * (want > this.I ? 30 : 24));
    if (this.I < 0.003) { this.I = 0; this.beam.set(this.from, this.from, 0, time); if (!live) this.act = null; return; }
    // origin: just ahead of the blade tips (both blades thrust together), following the lunge; eased so it never jitters
    const tips = player.weapons.bladeSamples(2); const o = this._v.set(0, 0, 0);
    for (const b of tips) o.add(b.pts[1]); o.divideScalar(Math.max(1, tips.length)).addScaledVector(this.dir, 0.15);
    if (!this.aim) this.aim = o.clone(); else this.aim.lerp(o, Math.min(1, dt * 18));
    this.from.copy(this.aim);
    // reach: unlimited in open air; the lance stops where it actually meets solid geometry (wall, column, rising
    // stairs/ground) or the first foe in its path
    let L = REACH, struck = null, wall = false;
    { const p = this._p, W = player.world;
      for (let s = 0.4; s < REACH; s += 0.25) { p.copy(this.from).addScaledVector(this.dir, s);
        if (W.hitSolid(p) || W.groundAt(p.x, p.z, p.y + 0.05).y > p.y) {   // refine the surface crossing (the lance must end ON it)
          let lo = s - 0.25, hi = s; for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; p.copy(this.from).addScaledVector(this.dir, m); if (W.hitSolid(p) || W.groundAt(p.x, p.z, p.y + 0.05).y > p.y) hi = m; else lo = m; }
          L = hi; wall = true; break; } } }
    for (const d of player.world.dummies) {
      if (d.dead || (d.group && !d.group.visible)) continue;
      const q = this._q.copy(d.pos).sub(this.from); const along = q.x * this.dir.x + q.z * this.dir.z;
      if (along < 0 || along > L + 0.6) continue;
      const lat = Math.hypot(q.x - this.dir.x * along, q.z - this.dir.z * along), r = (d.radius || 0.5) + (d.extra || 0) * 0.5;
      if (lat < r + RADIUS && Math.abs(q.y + (d.extraH || 0.8) - 0.8) < 2.4) { L = Math.max(0.6, along - r * 0.6); struck = d; wall = false; }
    }
    this.to.copy(this.from).addScaledVector(this.dir, L);
    const impact = struck || wall;
    this.beam.set(this.from, this.to, this.I * 0.95, time, { hit: impact ? 1 : 0, open: !impact });
    if (struck && this.I > 0.5 && this.act && !this.hit.has(struck)) {
      this.hit.add(struck); player.world.hitTarget(struck, DMG, this.to.clone(), 'beam', player);
      struck.flash = 1.4; player.fx.hitstop = Math.max(player.fx.hitstop, 0.05); player.input.rumble(0.8, 1, 180);
    }
    // the detonation: once per cast, where the lance first strikes something
    if (impact && this.I > 0.5 && !this.blasted) { this.blasted = true; this.detonate(player, this.to.clone(), struck); }
    this.stream(dt, L, impact);
  }
  // frost detonation at p (on the foe's body or the struck surface) + a frozen crater mark
  detonate(player, p, struck) {
    const fx = player.fx, gp = this.gp, back = this.dir.clone().negate();
    const cx = fx.cx, S = cx && cx.scorchField;
    if (struck) { if (cx && cx.markBurst) cx.markBurst(new THREE.Vector3(struck.pos.x, p.y, struck.pos.z), 1.0, { frost: true, heat: 1.0, life: 0.55, speed: 22 }); }   // on the ground under the foe
    else if (S) {   // on the surface it struck: the rising ground under it, else the wall at blade height
      const g = player.world.groundAt(p.x, p.z, p.y + 0.5).y;
      if (p.y - g < 0.6) S.addBurst(new THREE.Vector3(p.x, g, p.z), { radius: 0.9, frost: true, heat: 1.0, life: 0.55, speed: 22 });
      else S.addBurst(p.clone(), { radius: 0.8, frost: true, heat: 1.0, life: 0.55, speed: 22 });
    }
    if (fx.blast && fx.blast.shockOnly) fx.blast.shockOnly(p, FROST_FLASH);   // refraction shock ring (no fire), its instant flash in frost cyan
    if (fx.lights && fx.lights.length) {   // a local, moderate frost-cyan flash (set directly: the lance is always frost, whatever element is being stamped)
      let Lf = fx.lights[0]; for (const l of fx.lights) if (l.light.intensity < Lf.light.intensity) Lf = l;
      Lf.light.color.setHex(0x52e6f2); Lf.light.distance = 6; Lf.light.position.copy(p).addScaledVector(back, 0.5); Lf.t = 0; Lf.dur = 0.25; Lf.i0 = 8; Lf.light.intensity = 8;
    }
    fx.addShake(0.22); fx.post.flash = Math.max(fx.post.flash || 0, 0.03); player.input.rumble(0.9, 1, 220);
    if (!gp) return;
    const n = back.clone().setY(0.25).normalize();
    gp.flowBurst(p, 3200, 3.4, 0.75, { radius: 0.12, size: 0.0026, kind: 19.25, per: 14, tail: 2.2 });                              // frost filaments flung out in curling strands
    gp.flowBurst(p, 450, 1.6, 0.3, { radius: 0.08, size: 0.0026, kind: 19.25, per: 8 });                                             // a brief white-cyan heart
    gp.flowBurst(p.clone().addScaledVector(n, 0.15), 1400, 2.2, 0.8, { dir: n, spread: 0.55, radius: 0.15, size: 0.0026, kind: 19.25, per: 12, tail: 1.8 });   // thrown back out of the struck face
    gp.flowBurst(p.clone().addScaledVector(n, 0.1), 260, 1.3, 1.6, { dir: n, spread: 0.85, radius: 0.25, size: 0.028, kind: 20.4, per: 10, tail: 1.5, delay: 0.03 });   // freezing vapour rolling off
    for (let i = 0; i < 220; i++) {   // rime glitter thrown out, settling and twinkling
      const v = this._j.set(R(), R() * 0.8 + 0.35, R()).normalize().multiplyScalar(1.2 + Math.random() * 3.2).addScaledVector(n, 1.2);
      gp.emit(p.clone().add(this._u.set(R(0.2), R(0.2), R(0.2))), v.clone(), 0.9 + Math.random() * 1.1, 21, 0.003 + Math.random() * 0.003);
    }
  }
  // particles that make the lance a stream: frost filaments racing down it, rime shed off it, spray at the impact
  stream(dt, L, impact) {
    const gp = this.gp; if (!gp || dt <= 0) return;
    const I = this.I, d = this.dir, from = this.from, Lv = Math.min(L, 45);
    for (let k = 0, n = Math.floor(dt * 2600 * I * Math.min(2, Math.max(0.6, Lv / 15)) + Math.random()); k < n; k++) {   // dense, biased toward the hands
      const s = Math.pow(Math.random(), 1.6) * Lv; const j = this._j.set(R(), R(), R()).multiplyScalar(0.13);
      gp.emit(this._p.copy(from).addScaledVector(d, s).add(j), this._u.copy(d).multiplyScalar(22 + Math.random() * 16).addScaledVector(j, 3), 0.18 + Math.random() * 0.3, 19.25, 0.0024 + Math.random() * 0.0022);
    }
    for (let k = 0, n = Math.floor(dt * 420 * I * Math.min(2, Math.max(0.6, Lv / 15)) + Math.random()); k < n; k++) {   // rime crystals shed off the lance, hanging in the air after it
      const s = Math.random() * Lv; const j = this._j.set(R(), R(), R()).multiplyScalar(0.3);
      gp.emit(this._p.copy(from).addScaledVector(d, s).add(j), this._u.set(R(0.6), R(0.4) + 0.1, R(0.6)).addScaledVector(d, 1.2), 0.9 + Math.random() * 1.0, 21, 0.003 + Math.random() * 0.003);
    }
    if (impact) for (let k = 0, n = Math.floor(dt * 700 * I + Math.random()); k < n; k++) {   // spray splashing back off the struck surface
      const v = this._u.set(R(), R() * 0.7 + 0.3, R()).normalize().multiplyScalar(2 + Math.random() * 5).addScaledVector(d, -3);
      gp.emit(this._p.copy(this.to).addScaledVector(d, -0.12), v, 0.2 + Math.random() * 0.3, 19.25, 0.0025 + Math.random() * 0.002);
    }
  }
}
