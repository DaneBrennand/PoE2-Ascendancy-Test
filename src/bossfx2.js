// The Arbiter's big holy powers (user 22:48-22:49), all pooled at load (no compiles or allocations of GPU state in
// play):
//  - HolyNovas: expanding spheres of holy light (the slam / plant / pulse shockwaves); their front is the damage
//  - BeamFan: pooled light-less DivineBeams fired in fans (radial beams off slams and the heaven blast)
//  - HolyOrbs: golden orbs summoned above him, then loosed as homing missiles that burst on impact
//  - VoidRift: the storm blink's golden black hole - it swallows him, explodes and collapses
import * as THREE from 'three';
import { DivineBeam } from './bossfx.js';

const V = () => new THREE.Vector3();
function segSeg(p1, q1, p2, q2) {
  const d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2);
  const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r); let s, t;
  if (a < 1e-9) { s = 0; t = THREE.MathUtils.clamp(f / e, 0, 1); }
  else { const c = d1.dot(r); if (e < 1e-9) { t = 0; s = THREE.MathUtils.clamp(-c / a, 0, 1); }
    else { const b = d1.dot(d2), den = a * e - b * b; s = den > 1e-9 ? THREE.MathUtils.clamp((b * f - c * e) / den, 0, 1) : 0; t = (b * s + f) / e;
      if (t < 0) { t = 0; s = THREE.MathUtils.clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = THREE.MathUtils.clamp((b - c) / a, 0, 1); } } }
  return p1.clone().addScaledVector(d1, s).distanceTo(p2.clone().addScaledVector(d2, t));
}

// ---------------------------------------------------------------- shells of light (novas, orbs, the rift's swirl)
const SHELL_VS = `varying vec3 vN; varying vec3 vV; varying vec3 vP;
  void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = position; vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`;
const SHELL_FS = `uniform float uFade; uniform float uTime; uniform float uSeed; uniform float uMode; varying vec3 vN; varying vec3 vV; varying vec3 vP;
  float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
  void main(){
    float fr = 1.0 - abs(dot(normalize(vN), vV));
    vec3 p = normalize(vP);
    vec3 gold = vec3(1.45, 0.86, 0.32), white = vec3(1.7, 1.5, 1.15);
    float a;
    if (uMode < 0.5) {            // nova shell: a wall of holy fire tearing outward - flame-eroded (never a clean bubble),
                                  // white-hot along its rim, gold through its body, burning out to amber tatters as it fades
      float n1 = n3(p * 3.2 + vec3(0.0, -uTime * 2.2, uSeed)), n2 = n3(p * 9.0 + vec3(uTime * 1.7, -uTime * 3.1, uSeed * 1.7));
      float n = n1 * 0.65 + n2 * 0.35;
      float up = clamp(p.y * 0.5 + 0.5, 0.0, 1.0);
      float body = smoothstep(0.52, 0.8, n + pow(fr, 1.5) * 0.35 - (1.0 - uFade) * 0.7 - up * 0.3);
      float rim = pow(fr, 3.0) * smoothstep(0.45, 0.7, n) * (1.0 - up * 0.6);
      a = (body * (0.55 + fr * 0.9) + rim * 1.2) * uFade;
      vec3 amber = vec3(1.3, 0.45, 0.08);
      vec3 col = mix(mix(amber, gold, smoothstep(0.0, 0.6, uFade)), white, rim * 0.8 + body * fr * 0.25);
      gl_FragColor = vec4(col * a, 1.0);
    } else if (uMode < 1.5) {     // orb: a white-hot heart inside a gold corona that boils
      float core = pow(1.0 - fr, 3.0);
      float boil = n3(p * 6.0 + vec3(uTime * 3.0, uSeed, -uTime * 2.0));
      a = (core * 0.9 + pow(fr, 1.2) * (0.35 + boil * 0.6)) * uFade;
      gl_FragColor = vec4(mix(gold * vec3(1.0, 0.85, 0.6), white, core * core) * a, 1.0);
    } else {                      // the rift's swirl: gold light spiralling in round the black heart
      float ang = atan(p.z, p.x), lat = p.y;
      float sw = sin(ang * 3.0 + lat * 6.0 - uTime * 9.0 + n3(p * 4.0 + uTime) * 3.0) * 0.5 + 0.5;
      float band = pow(sw, 3.0) * smoothstep(0.95, 0.2, abs(lat));
      a = (band * 1.4 + pow(fr, 3.0) * 1.2) * uFade;
      gl_FragColor = vec4(mix(gold, white, band * 0.6) * a, 1.0);
    }
  }`;
function shellMat(mode) {
  return new THREE.ShaderMaterial({ uniforms: { uFade: { value: 0 }, uTime: { value: 0 }, uSeed: { value: Math.random() * 50 }, uMode: { value: mode } },
    vertexShader: SHELL_VS, fragmentShader: SHELL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
}
function shell(scene, geo, mode) {
  const m = new THREE.Mesh(geo, shellMat(mode)); m.visible = false; m.frustumCulled = false; m.renderOrder = 7; m.userData.noVelocity = true; scene.add(m); return m;
}

// ---------------------------------------------------------------- novas
export class HolyNovas {
  constructor(scene, gp, fx, n = 10) {
    this.gp = gp; this.fx = fx; this.t = 0; const geo = new THREE.SphereGeometry(1, 48, 32);
    this.pool = Array.from({ length: n }, () => ({ m: shell(scene, geo, 0), live: false }));
  }
  // c: centre (on the floor), R: final radius, dur: expansion time, dmg: damage of the front (0: harmless)
  spawn(c, R, dur, dmg, { squash = 0.45, delay = 0, big = R > 4 } = {}) {
    const s = this.pool.find((q) => !q.live) || this.pool[0];
    Object.assign(s, { live: true, c: c.clone(), R, dur, dmg, t: -delay, hit: false, squash, big, burst: false });
    return s;
  }
  burstFx(s) {
    const gp = this.gp, c = s.c, R = s.R;
    this.fx.flashLight(c.clone().setY(c.y + 1.2), 0xfff0d0, 10 + R * 3, R * 2.4, 0.35);
    this.fx.addShake(Math.min(0.7, 0.15 + R * 0.07)); if (s.big) this.fx.hitstop = Math.max(this.fx.hitstop, 0.05);
    gp.flowBurst(c.clone().setY(c.y + 0.4), Math.round(400 + R * 260), 4 + R * 2.2, 0.6, { ring: true, radius: 0.4, size: 0.0024, kind: 19, per: 40 });
    for (let i = 0, N = Math.round(80 + R * 60); i < N; i++) {
      const a = Math.random() * 6.283, el = Math.random() * 1.2, v = (3 + Math.random() * 6) * (0.6 + R * 0.18);
      gp.emit(c.clone().setY(c.y + 0.3), new THREE.Vector3(Math.cos(a) * Math.cos(el) * v, Math.sin(el) * v * 0.8 + 1, Math.sin(a) * Math.cos(el) * v), 0.5 + Math.random() * 0.9, Math.random() < 0.5 ? 18 : 17, 0.003 + Math.random() * 0.004);
    }
  }
  update(dt, player, hitFn) {
    this.t += dt; const gp = this.gp;
    for (const s of this.pool) {
      if (!s.live) continue;
      s.t += dt; if (s.t < 0) continue;
      if (!s.burst) { s.burst = true; this.burstFx(s); }
      const u = Math.min(1, s.t / s.dur), r = Math.max(0.05, s.R * (1 - Math.pow(1 - u, 3))), fade = Math.pow(1 - u, 1.3);
      s.m.visible = true; s.m.position.copy(s.c); s.m.scale.set(r, r * s.squash, r);
      s.m.material.uniforms.uFade.value = fade * (s.big ? 1.25 : 1); s.m.material.uniforms.uTime.value = this.t;
      // the front tears up the floor light as it passes: fine points thrown off its foot
      for (let i = 0, n = Math.floor(dt * (300 + s.R * 160) * fade + Math.random()); i < n; i++) {
        const a = Math.random() * 6.283, p = new THREE.Vector3(s.c.x + Math.cos(a) * r, s.c.y + 0.05 + Math.random() * 0.4, s.c.z + Math.sin(a) * r);
        gp.emit(p, new THREE.Vector3(Math.cos(a) * 2.5, 1.2 + Math.random() * 2.5, Math.sin(a) * 2.5), 0.3 + Math.random() * 0.5, Math.random() < 0.4 ? 22 : Math.random() < 0.6 ? 19 : 17, 0.0025 + Math.random() * 0.003);
      }
      if (player && s.dmg > 0 && !s.hit && fade > 0.12) {
        const P = player.pos, d = Math.hypot(P.x - s.c.x, P.z - s.c.z);
        if (d < r + 0.35 && d > r - 1.6 && P.y < s.c.y + r * s.squash + 0.6) { s.hit = true; hitFn(s.dmg, s.c, s.big); }
      }
      if (u >= 1) { s.live = false; s.m.visible = false; }
    }
  }
  clear() { for (const s of this.pool) { s.live = false; s.m.visible = false; } }
}

// ---------------------------------------------------------------- fans of beams
export class BeamFan {
  constructor(scene, gp, n = 10) { this.pool = Array.from({ length: n }, () => ({ b: new DivineBeam(scene, gp, 'holy', false), live: false })); this.t = 0; }
  // one beam from `from` along `dir` (normalised), `len` m, radius w, lasting dur s; it ends on the sanctum wall
  fire(from, dir, len, w, dur, dmg, { delay = 0, arenaC = null, arenaR = 0 } = {}) {
    const s = this.pool.find((q) => !q.live); if (!s) return null;
    let L = len;
    if (arenaC) for (let k = 0; k < 60; k++) { const ex = from.x + dir.x * L - arenaC.x, ez = from.z + dir.z * L - arenaC.z; if (Math.hypot(ex, ez) < arenaR - 0.5 || L < 2) break; L -= 0.6; }
    Object.assign(s, { live: true, from: from.clone(), to: from.clone().addScaledVector(dir, L), w, dur, dmg, t: -delay, hit: false });
    s.b.hitK = 0.7; s.b.flareK = 0.7; return s;
  }
  update(dt, player, hitFn) {
    this.t += dt;
    for (const s of this.pool) {
      if (!s.live) continue;
      s.t += dt; if (s.t < 0) { s.b.set(s.from, s.from, 0.1, 0, this.t); continue; }
      const k = s.t / s.dur, I = k < 0.1 ? k / 0.1 : Math.max(0, 1 - (k - 0.1) / 0.9) ** 1.4;
      s.b.set(s.from, s.to, s.w * (0.75 + 0.5 * Math.min(1, k * 5)), I * 1.3, this.t);
      if (player && s.dmg > 0 && !s.hit && I > 0.45) {
        const P = player.pos; if (segSeg(s.from, s.to, new THREE.Vector3(P.x, P.y + 0.3, P.z), new THREE.Vector3(P.x, P.y + 1.6, P.z)) < s.w + 0.4) { s.hit = true; hitFn(s.dmg, s.from); }
      }
      if (k >= 1) { s.live = false; s.b.set(s.from, s.from, 0.1, 0, this.t); }
    }
  }
  clear() { for (const s of this.pool) { s.live = false; s.b.set(new THREE.Vector3(), new THREE.Vector3(), 0.1, 0, this.t); } }
}

// ---------------------------------------------------------------- golden orbs -> missiles
export class HolyOrbs {
  constructor(scene, gp, fx, novas, n = 12) {
    this.gp = gp; this.fx = fx; this.novas = novas; this.t = 0; const geo = new THREE.SphereGeometry(1, 24, 16);
    this.pool = Array.from({ length: n }, (_, i) => ({ m: shell(scene, geo, 1), live: false, i }));
  }
  get any() { return this.pool.some((o) => o.live); }
  // n orbs rise out of `from` (his raised hand) to a crown above him (centre fn(): his head + up)
  summon(n, from, crown, { stagger = 0.05 } = {}) {
    let k = 0;
    for (const o of this.pool) {
      if (o.live || k >= n) continue;
      Object.assign(o, { live: true, st: 'rise', t: -k * stagger, p: from.clone(), v: V(), slot: k, n, crown, life: 0, age: 0 });
      this.gp.flowBurst(from.clone(), 90, 2.2, 0.35, { radius: 0.05, size: 0.0016, kind: 19, per: 8 }); k++;
    }
  }
  // loose them at the target one after another (`gap` s apart)
  launch(target, { gap = 0.12, speed = 15, dmg = 70 } = {}) {
    let k = 0;
    for (const o of this.pool) if (o.live && (o.st === 'rise' || o.st === 'hold')) { o.st = 'wait'; o.t = -k * gap; o.target = target; o.speed = speed; o.dmg = dmg; k++; }
  }
  update(dt, player, groundY, hitFn) {
    this.t += dt; const gp = this.gp;
    for (const o of this.pool) {
      if (!o.live) continue;
      o.t += dt; o.age += dt;
      const crown = o.crown(), a = this.t * 1.4 + o.slot / o.n * 6.283, slot = new THREE.Vector3(crown.x + Math.cos(a) * 1.8, crown.y + 0.25 * Math.sin(this.t * 2.2 + o.slot), crown.z + Math.sin(a) * 1.8);
      let sz = 0.32;
      if (o.st === 'rise' || o.st === 'hold' || (o.st === 'wait' && o.t < 0)) {
        if (o.t < 0 && o.st === 'rise') { o.m.visible = false; continue; }
        o.p.lerp(slot, 1 - Math.exp(-dt * (o.st === 'rise' ? 6 : 10))); if (o.st === 'rise' && o.t > 0.6) o.st = 'hold';
        sz = 0.32 * Math.min(1, Math.max(0, o.t) / 0.25 + 0.2);
      } else if (o.st === 'wait') {
        o.st = 'fly'; const tg = o.target().clone(); o.v.copy(tg.sub(o.p)).normalize().multiplyScalar(4).add(new THREE.Vector3(0, 3, 0));
        this.fx.flashLight(o.p.clone(), 0xffe2b0, 6, 5, 0.12);
      } else if (o.st === 'fly') {
        // homing: steer toward where you are (a limited turn, so a late sidestep makes it miss), accelerating
        const tg = o.target().clone().add(new THREE.Vector3(0, 0.9, 0)), want = tg.sub(o.p), dist = want.length(); want.normalize();
        const sp = Math.min(o.speed * 1.4, o.v.length() + dt * 22), cur = o.v.clone().normalize();
        const turn = Math.min(1, dt * (dist > 4 ? 3.2 : 1.2)); cur.lerp(want, turn).normalize(); o.v.copy(cur).multiplyScalar(sp);
        o.p.addScaledVector(o.v, dt); o.life += dt;
        const P = player ? player.pos : null;
        const hitP = P && o.p.distanceTo(new THREE.Vector3(P.x, P.y + 0.9, P.z)) < 0.85;
        if (hitP || o.p.y < groundY + 0.15 || o.life > 3.5) {
          this.novas.spawn(o.p.clone().setY(Math.max(groundY, o.p.y - 0.4)), 2.4, 0.38, hitP ? 0 : o.dmg * 0.8, { squash: 0.8 });
          if (hitP) hitFn(o.dmg, o.p.clone());
          gp.flowBurst(o.p.clone(), 500, 6, 0.45, { radius: 0.1, size: 0.002, kind: 19, per: 24 });
          o.live = false; o.m.visible = false; continue;
        }
        // its trail: a stream of light and holy fire
        for (let i = 0, n = Math.floor(dt * 520 + Math.random()); i < n; i++) gp.emit(o.p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.2)), o.v.clone().multiplyScalar(-0.15).add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5))), 0.25 + Math.random() * 0.35, Math.random() < 0.4 ? 22 : 19, 0.003 + Math.random() * 0.003);
      }
      // (23:23) not a solid ball: a tiny white-hot spark of a heart inside a crackling cloud of motes of light that
      // swirl round it and stream off behind, little arcs of holy lightning snapping off it
      o.m.visible = true; o.m.position.copy(o.p); o.m.scale.setScalar(sz * 0.28 * (1 + 0.25 * Math.sin(this.t * 31 + o.slot * 2.1)));
      o.m.material.uniforms.uFade.value = 0.8; o.m.material.uniforms.uTime.value = this.t + o.slot;
      for (let i = 0, n = Math.floor(dt * 320 + Math.random()); i < n; i++) {
        const a = Math.random() * 6.283, b = (Math.random() - 0.5) * 3.1, r = 0.08 + Math.random() * 0.22, off = new THREE.Vector3(Math.cos(a) * Math.cos(b) * r, Math.sin(b) * r, Math.sin(a) * Math.cos(b) * r);
        const sw = new THREE.Vector3(-off.z, 0, off.x).normalize().multiplyScalar(2.5 + Math.random() * 2);
        gp.emit(o.p.clone().add(off), sw.addScaledVector(o.v, 0.3).add(new THREE.Vector3(0, 0.3, 0)), 0.15 + Math.random() * 0.25, Math.random() < 0.45 ? 18 : Math.random() < 0.6 ? 19 : 17, 0.0022 + Math.random() * 0.0025);
      }
      if (this.crackle && Math.random() < dt * (o.st === 'fly' ? 14 : 6)) this.crackle(o.p.clone(), o.p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9)));
    }
  }
  clear() { for (const o of this.pool) { o.live = false; o.m.visible = false; } }
}

// ---------------------------------------------------------------- the golden black hole
export class VoidRift {
  constructor(scene, gp, fx) {
    this.gp = gp; this.fx = fx; this.t = 0; const geo = new THREE.SphereGeometry(1, 40, 28);
    this.core = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x000000 })); this.core.visible = false; this.core.renderOrder = 6; this.core.userData.noVelocity = true; scene.add(this.core);
    this.swirl = shell(scene, geo, 2); this.halo = shell(scene, geo, 0);
    this.s = null;
  }
  // grows over `grow` s to radius R round p, swirls, collapses at `at` (s after open), then explodes
  open(p, R, { grow = 0.45, at = 1.0 } = {}) { this.s = { p: p.clone(), R, grow, at, t: 0, boom: false }; }
  get active() { return !!this.s; }
  update(dt) {
    this.t += dt; const S = this.s; if (!S) return null;
    S.t += dt; const gp = this.gp; let r, ev = null;
    if (S.t < S.at) r = S.R * (1 - Math.pow(1 - Math.min(1, S.t / S.grow), 3)) * (1 + 0.04 * Math.sin(this.t * 23));
    else r = S.R * Math.max(0, 1 - (S.t - S.at) / 0.14);
    if (S.t >= S.at + 0.14 && !S.boom) { S.boom = true; ev = 'boom'; }
    const vis = r > 0.02;
    for (const m of [this.core, this.swirl, this.halo]) { m.visible = vis; m.position.copy(S.p); }
    this.core.scale.setScalar(r * 0.62); this.swirl.scale.setScalar(r); this.halo.scale.setScalar(r * 1.5);
    this.swirl.material.uniforms.uFade.value = 1.2; this.swirl.material.uniforms.uTime.value = this.t; this.halo.material.uniforms.uFade.value = 0.5; this.halo.material.uniforms.uTime.value = this.t;
    // light and holy fire drawn in, spiralling round it
    if (vis && S.t < S.at) for (let i = 0, n = Math.floor(dt * 1400 + Math.random()); i < n; i++) {
      const a = Math.random() * 6.283, el = (Math.random() - 0.5) * 1.6, rr = r * (2.2 + Math.random() * 2.5);
      const p = new THREE.Vector3(S.p.x + Math.cos(a) * Math.cos(el) * rr, S.p.y + Math.sin(el) * rr * 0.6, S.p.z + Math.sin(a) * Math.cos(el) * rr);
      const inw = S.p.clone().sub(p), tan = new THREE.Vector3(-inw.z, 0, inw.x).normalize();
      gp.emit(p, inw.multiplyScalar(2.2).addScaledVector(tan, 6 + Math.random() * 4), 0.3 + Math.random() * 0.25, Math.random() < 0.5 ? 19 : Math.random() < 0.5 ? 17 : 22, 0.003 + Math.random() * 0.003);
    }
    if (S.boom && S.t > S.at + 0.6) { this.s = null; for (const m of [this.core, this.swirl, this.halo]) m.visible = false; }
    return ev;
  }
  clear() { this.s = null; for (const m of [this.core, this.swirl, this.halo]) m.visible = false; }
}
