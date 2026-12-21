// Blade-vs-world contact. During a swing every active blade is swept between frames (hilt-to-tip samples, sub-stepped)
// against the visible world surfaces (world.js contactInside: boxes, ramps, round column shafts, lying drums, the low
// sanctum walls, the open floor). Where an edge enters stone:
//  - hot metal sparks thrown off along the reflection of the blade's travel (GPU particle kind 3.25: ballistic, they
//    skip off the floor, cool white-yellow -> orange -> dull red in ~0.2-0.6 s), a puff of stone dust and grit chips,
//    a brief warm flash light at the contact;
//  - a scuff on the surface along the blade's path (scorchfield.js shape 2: pale scraped stone, a dark gouge, chipped
//    pits - physical in every form; a coated blade (Blade Buff) adds a faint, fast-cooling tint of its element);
//  - the swing reacts: a head-on strike stops the blade for a beat (hit-stop), drags the clip and throws the hand
//    back off the surface (additive recoil on the arm / upper body); a glancing blow only skips and scrapes on;
//  - a little camera shake, rumble and a sound ('blade_clang_stone' for a strike, 'blade_scrape' for a scrape - played
//    only if the audio bank has them).
// One strike reaction per blade per hit window; a blade that stays on the surface (a low swing grinding along the
// floor) extends its scuff and sheds a thin stream of sparks instead of re-triggering.
// No shader programs are created here (the sparks / dust / chips / marks all live in systems compiled at load).
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3(), _v = new THREE.Vector3(), _d = new THREE.Vector3();
const _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const rnd = (s = 1) => (Math.random() * 2 - 1) * s;
const FLOOR = { floor: true };

export class BladeContact {
  constructor({ scene, world, weapons, fx, player, audio = null }) {
    Object.assign(this, { scene, world, weapons, fx, player, audio });
    this.time = 0; this.prev = {}; this.st = {}; this.recoil = null; this.drag = null; this.near = []; this.count = 0; this.log = [];
    // a few small warm lights for the contact flash (virtual: the main light pool carries them, no light-count change)
    this.lights = []; for (let i = 0; i < 3; i++) { const L = new THREE.PointLight(0xffa456, 0, 2.6, 2); scene.add(L); this.lights.push({ L, i0: 0, t: 1 }); }
    const J = (n) => player.J(n);
    this.bones = { chest: player.b.chest, spine2: player.b.spine2, r: { sh: J('R_shoulder_jntBnd'), el: J('R_elbow_jntBnd'), hand: weapons.handR }, l: { sh: J('L_shoulder_jntBnd'), el: J('L_elbow_jntBnd'), hand: weapons.handL } };
  }
  get gp() { return this.fx.gp; }
  // ---- what the blade can strike: solids near the player, the open floor
  _gather(p, R) {
    const N = this.near; N.length = 0;
    for (const s of this.world.solids) if (!s.noContact && p.x > s.bounds[0] - R && p.x < s.bounds[1] + R && p.z > s.bounds[2] - R && p.z < s.bounds[3] + R && p.y + R > s.y && p.y - R < s.top) N.push(s);
  }
  _inside(p) {
    if (p.y < this.world.floorY) return FLOOR;
    for (const s of this.near) if (this.world.contactInside(s, p)) return s;
    return null;
  }
  // a round shaft struck within its round part: the stroke is laid on the cylinder itself (one continuous curve round it)
  _cyl(s, p) {
    if (!s || !s.cyl || p.y < s.cyl.y0 || p.y > s.cyl.y1) return null;
    const r = s.cylBase && p.y < s.cylBase.y1 ? s.cylBase.r : s.cyl.r; return { x: s.x, z: s.z, r: Math.hypot(p.x - s.x, p.z - s.z) || r };
  }
  _in(s, p) { return s === FLOOR ? p.y < this.world.floorY : this.world.contactInside(s, p); }
  _normal(s, pIn, pOut, out) { return s === FLOOR ? out.set(0, 1, 0) : this.world.contactNormal(s, pIn, pOut, out); }
  // surface point between an outside point a and an inside point b (bisection)
  _surface(s, a, b, out) {
    _a.copy(a); _b.copy(b);
    for (let k = 0; k < 7; k++) { _c.addVectors(_a, _b).multiplyScalar(0.5); if (this._in(s, _c)) _b.copy(_c); else _a.copy(_c); }
    return out.copy(_a);
  }
  // the move's contact window: a little either side of each hit window (the blade is moving with intent)
  _window(a) {
    const H = a.mv.hits; if (!H || a.mv.splitter) return -1;
    for (let i = 0; i < H.length; i++) if (a.t >= H[i][0] - 0.06 && a.t <= H[i][1] + 0.1) return i;
    return -1;
  }
  update(dt, rawDt) {
    const P = this.player, W = this.weapons;
    this.time += dt;
    for (const l of this.lights) { l.t += rawDt; l.L.intensity = l.i0 * Math.exp(-l.t * 26); if (l.t > 0.4) l.L.intensity = 0; }
    // swing drag: the clip slows where the blade bit, then catches up
    if (this.drag) { this.drag.t += dt; const u = this.drag.t / this.drag.dur; P.clipDrag = u >= 1 ? 1 : this.drag.k + (1 - this.drag.k) * u * u; if (u >= 1) this.drag = null; this.dragMin = Math.min(this.dragMin ?? 1, P.clipDrag); }
    else if (P.clipDrag !== undefined && P.clipDrag !== 1) P.clipDrag = 1;
    this.applyRecoil(dt);
    const a = P.action; const wi = a ? this._window(a) : -1;
    if (wi < 0 || dt <= 0) { if (!a || wi < 0) { this.prev = {}; for (const k in this.st) this.st[k].on = false; } return; }
    const mask = P.swingMask ? P.swingMask(a, wi) : null;
    const blades = W.bladeSamples(9);
    this._gather(P.pos, W.stance === 'gs' ? 5.2 : 3.6);
    for (const b of blades) {
      const pts = b.pts, n = pts.length;
      const pr = this.prev[b.key];
      this.prev[b.key] = { a, wi, pts: pts.map((p) => p.clone()) };
      if (mask && mask[b.key] === false) continue;
      if (!pr || pr.a !== a) continue;
      const st = this.st[b.key] || (this.st[b.key] = { on: false, h: null, last: new THREE.Vector3(), win: -1, a: null, acc: 0, lastHit: -9, k: 0.3, hw: 0.025, elem: 0 });
      if (st.a !== a || st.win !== wi) { st.a = a; st.win = wi; st.struck = false; st.on = false; }
      // 1) entry: sweep each sample from last frame's position to this frame's (sub-stepped), earliest entry wins
      let maxD = 0; for (let i = 2; i < n; i++) maxD = Math.max(maxD, pts[i].distanceToSquared(pr.pts[i])); maxD = Math.sqrt(maxD);
      const S = Math.max(1, Math.min(18, Math.ceil(maxD / 0.035)));
      let hit = null;
      if (maxD > 1e-4) {
        for (let s = 1; s <= S && !hit; s++) {
          for (let i = n - 1; i >= 2; i--) {   // tip first: at equal time the outermost sample leads
            if (this._inside(pr.pts[i])) continue;   // already in contact there: not a new entry
            _v.lerpVectors(pr.pts[i], pts[i], s / S); const so = this._inside(_v); if (!so) continue;
            _d.lerpVectors(pr.pts[i], pts[i], (s - 1) / S);
            const c = this._surface(so, _d, _v, new THREE.Vector3());
            const nrm = this._normal(so, _v, _d, new THREE.Vector3());
            const vel = pts[i].clone().sub(pr.pts[i]).divideScalar(dt);
            hit = { c, n: nrm, vel, s: so, i }; break;
          }
        }
      }
      if (hit) { this.strike(hit, b, st, a); continue; }
      // 2) still on the surface: the edge grinding along it - follow it with the scuff and a thin stream of sparks
      if (st.on) {
        let cp = null, so = null;
        // where the edge crosses the surface now (entering or leaving it along the blade): the crossing nearest the last
        // contact point, so the stroke follows the edge continuously instead of jumping along the blade
        let bd = 0.3 * 0.3, ins = pts.map((p, i) => i < 1 ? null : this._inside(p));
        for (let i = 2; i < n; i++) {
          const a0 = ins[i - 1], a1 = ins[i]; if (!a0 === !a1) continue;
          const sIn = a1 || a0, pin = a1 ? pts[i] : pts[i - 1], pout = a1 ? pts[i - 1] : pts[i];
          const q = this._surface(sIn, pout, pin, _c.clone()); const d2 = q.distanceToSquared(st.last);
          if (d2 < bd) { bd = d2; cp = q; so = sIn; this._normal(sIn, pin, pout, _n); }
        }
        if (!cp) { st.on = false; st.last2 = st.last.clone(); continue; }
        const vel = _v.subVectors(cp, st.last).divideScalar(dt), sp = vel.length();
        if (sp > 0.6 && cp.distanceTo(st.last) > 0.005) {
          const S2 = this.fx.cx && this.fx.cx.scorchField;
          if (S2 && st.mark !== false && !(st.h && S2.extendScuff(st.h, cp))) st.h = S2 ? S2.addScuff(st.last, _n, _d.subVectors(cp, st.last), { halfWidth: st.hw, strength: st.k * 0.8, elem: st.elem, length: cp.distanceTo(st.last), cyl: this._cyl(so, st.last) }) : null;
          st.acc += dt * Math.min(40, sp * 5) * (0.4 + st.k);
          const m = Math.min(5, Math.floor(st.acc)); st.acc -= m;
          if (m > 0) this.sparks(cp, _n.clone(), vel.clone().divideScalar(sp), 0.35 * st.k, 0.1, m);
          if (Math.random() < dt * 8) this.dust(cp, _n, vel.clone().divideScalar(sp), 0.3, 2);
        }
        st.last.copy(cp);
      }
    }
  }
  strike(h, b, st, a) {
    const P = this.player, fx = this.fx;
    const sp = h.vel.length(); if (sp < 1.0) { st.on = true; st.last.copy(h.c); return; }   // resting / barely moving: just touching
    const vh = h.vel.clone().divideScalar(sp), impact = Math.max(0, -vh.dot(h.n));
    const k = THREE.MathUtils.clamp((sp - 1) / 11, 0.12, 1) * (0.3 + 0.7 * impact) + 0.08;
    const again = st.struck && this.time - st.lastHit < 0.35;   // the same blade re-entering within this swing: no second reaction
    const hard = !st.struck && impact > 0.42 && sp > 2.5;
    st.on = true; st.last.copy(h.c); st.k = Math.min(1, k); st.acc = 0;
    const gs = b.key === 'gs', buff = P.bladeBuff && P.bladeBuff.active && !P.human;
    st.hw = (gs ? 0.04 : 0.028) * (0.75 + 0.5 * k); st.elem = buff ? (P.bladeBuff.frost > 0.5 ? 2 : 1) : 0;
    // the mark: begins where the edge met the stone, aimed along its travel (lengthened while it slides on)
    const S = fx.cx && fx.cx.scorchField;
    const same = st.h && st.hKey === a.key + ':' + st.win && st.hAct === a;   // this edge already marked the stone in this swing
    const cont = same && !st.edgeBite && S && (S.extendScuff(st.h, h.c) || (st.last2 && st.last2.distanceTo(h.c) < 0.35 && !!(st.h = S.addScuff(st.last2, h.n, _d.subVectors(h.c, st.last2), { halfWidth: st.hw, strength: st.k * 0.8, elem: st.elem, length: st.last2.distanceTo(h.c), cyl: this._cyl(h.s, st.last2) }))));
    // (re-entering it elsewhere in the same swing - the clip carrying the blade on through - only adds sparks: one
    // continuous stroke per edge per swing, never a hatch of separate strokes)
    st.hAct = a; st.hKey = a.key + ':' + st.win;
    st.mark = !same || !!cont;   // this contact draws (a fresh stroke or the same one carried on)
    if (S && !same) {
      // a head-on blow bites in along the EDGE (the blade's own line on the stone, as long as it struck with), a
      // glancing one runs along its travel; in between, a blend
      const bd = _a.subVectors(b.pts[b.pts.length - 1], b.pts[0]); bd.addScaledVector(h.n, -bd.dot(h.n));
      const tv = _b.copy(vh).addScaledVector(h.n, -vh.dot(h.n));
      if (bd.lengthSq() > 1e-6) bd.normalize(); if (tv.lengthSq() > 1e-6) tv.normalize();
      const wE = THREE.MathUtils.smoothstep(impact, 0.35, 0.75);
      if (bd.dot(tv) < 0 && wE < 0.5) bd.negate();
      const dir = new THREE.Vector3().copy(tv).multiplyScalar(1 - wE).addScaledVector(bd, wE); if (dir.lengthSq() < 1e-6) dir.copy(vh);
      dir.normalize();
      const len = wE > 0.5 ? (gs ? 0.22 : 0.15) + 0.2 * k * wE : 0.03 + 0.05 * k, p0 = h.c.clone().addScaledVector(dir, -len * 0.55 * wE);
      st.edgeBite = wE > 0.5; if (st.edgeBite) st.mark = false;   // a head-on bite is the whole mark: the edge grinding on afterwards (held at the face) adds sparks, not a second stroke across it
      st.h = S.addScuff(p0, h.n, dir, { halfWidth: st.hw, strength: Math.min(1, 0.35 + 0.75 * k * (hard ? 1 : 0.7)), elem: st.elem, length: len, cyl: this._cyl(h.s, p0) });
    }
    if (again) { this.sparks(h.c, h.n, vh, k * 0.5, impact, Math.round(4 + 6 * k)); return; }
    st.struck = true; st.lastHit = this.time; this.count++;
    this.log.push({ t: +this.time.toFixed(3), key: b.key, hard, k: +k.toFixed(2), impact: +impact.toFixed(2), sp: +sp.toFixed(1), p: h.c.toArray().map((x) => +x.toFixed(2)), n: h.n.toArray().map((x) => +x.toFixed(2)), floor: h.s === FLOOR || h.n.y > 0.7 });
    if (this.log.length > 60) this.log.shift();
    // sparks + dust + grit + flash
    this.sparks(h.c, h.n, vh, k, impact, Math.round((hard ? 14 : 8) + 22 * k));
    this.dust(h.c, h.n, vh, k, Math.round(5 + 9 * k));
    if (fx.van) { const gy = this.world.groundAt(h.c.x, h.c.z, h.c.y + 0.05).y; fx.van.chips(h.c.clone().addScaledVector(h.n, 0.03), Math.round(2 + 4 * k), h.n, gy, { speed: 1.4 + 2 * k, up: 1.0 + h.n.y, size: 0.016, life: 2 }); }
    let L = this.lights[0]; for (const l of this.lights) if (l.L.intensity < L.L.intensity) L = l;
    L.L.position.copy(h.c).addScaledVector(h.n, 0.12); L.i0 = (hard ? 3.5 : 2.0) + 4 * k; L.t = 0; L.L.intensity = L.i0;
    // the reaction
    const dfl = h.n.clone().multiplyScalar(0.55 + 0.45 * impact).addScaledVector(vh, -0.6).normalize();   // thrown back off the surface
    if (hard) {
      this.recoil = { key: b.key, d: dfl, t: 0, amp: 0.55 + 0.45 * k, hold: { p: h.c.clone(), n: h.n.clone(), a, win: st.win, w: 1, ang: 0 } };
      this.drag = { t: 0, dur: 0.16 + 0.08 * k, k: 0.3 - 0.15 * k };
      fx.hitstop = Math.max(fx.hitstop, 0.03 + 0.035 * k);
      fx.addShake(0.1 + 0.16 * k);
      if (P.input && P.input.rumble) P.input.rumble(0.4 + 0.4 * k, 0.6, 80 + 70 * k);
    } else {
      this.recoil = { key: b.key, d: dfl, t: 0, amp: 0.18 + 0.2 * k };
      fx.addShake(0.04 + 0.06 * k);
      if (P.input && P.input.rumble) P.input.rumble(0.15 + 0.2 * k, 0.4, 60);
    }
    this.sound(hard ? 'blade_clang_stone' : 'blade_scrape', h.c, 0.55 + 0.45 * k);
  }
  sound(name, pos, gain) {
    const A = this.audio || (window.GAME && window.GAME.audio);
    if (A && A.has && A.has(name)) A.play(name, { pos: pos.clone(), gain });
    this.lastSound = name;
  }
  // hot metal sparks: thrown off along the reflection of the blade's travel (a glancing scrape sprays them on along the
  // stroke, a head-on strike throws them back off the face), a little cone of spread, never into the surface
  sparks(c, n, vh, k, impact, count) {
    const gp = this.gp; if (!gp) return;
    const refl = vh.clone().addScaledVector(n, -2 * vh.dot(n));
    const base = refl.multiplyScalar(0.8).addScaledVector(n, 0.3 + 0.3 * impact).normalize();
    for (let j = 0; j < count; j++) {
      _d.set(base.x + rnd(0.42), base.y + rnd(0.42), base.z + rnd(0.42));
      const dn = _d.dot(n); if (dn < 0.08) _d.addScaledVector(n, 0.08 - dn + Math.random() * 0.2);
      _d.normalize().multiplyScalar((2.2 + 6.5 * Math.pow(Math.random(), 0.7)) * (0.5 + 0.6 * k));
      _a.copy(c).addScaledVector(n, 0.012).add(_b.set(rnd(0.015), rnd(0.015), rnd(0.015)));
      gp.emit(_a, _d, 0.16 + 0.42 * Math.random() * (0.5 + 0.5 * k), 3.25, 0.0022 + 0.0016 * Math.random());
    }
  }
  // stone dust knocked off the face, drifting out along the stroke
  dust(c, n, vh, k, count) {
    const gp = this.gp; if (!gp) return;
    for (let j = 0; j < count; j++) {
      _d.copy(n).multiplyScalar(0.25 + Math.random() * 0.6 * (0.5 + k)).addScaledVector(vh, 0.3 + Math.random() * 0.5).add(_b.set(rnd(0.25), rnd(0.2) + 0.08, rnd(0.25)));
      _a.copy(c).addScaledVector(n, 0.03).add(_b.set(rnd(0.04), rnd(0.04), rnd(0.04)));
      gp.emit(_a, _d, 0.5 + Math.random() * 0.7, 4, 0.014 + Math.random() * 0.02 * (0.6 + k));
    }
  }
  // additive recoil after the pose: the striking arm (twin blades) or the upper body (greatsword, two-handed) is thrown
  // back off the surface - a fast kick that springs back within ~0.3 s
  applyRecoil(dt) {
    const R = this.recoil; if (!R) return;
    R.t += dt; if (R.t > 0.9) { this.recoil = null; return; }
    const B = this.bones;
    const rot = (bone, hand, dir, ang, axis = null) => {   // turn bone so the hand moves toward dir (or about a fixed axis)
      if (!bone || !bone.parent || Math.abs(ang) < 1e-5) return;
      if (axis) _n.copy(axis); else {
        bone.getWorldPosition(_a); hand.getWorldPosition(_b); _c.subVectors(_b, _a);
        _n.crossVectors(_c, dir); const l = _n.length(); if (l < 1e-4) return; _n.divideScalar(l); }
      bone.getWorldQuaternion(_q0); bone.parent.getWorldQuaternion(_q1);
      _q2.setFromAxisAngle(_n, ang).multiply(_q0); bone.quaternion.copy(_q1.invert().multiply(_q2)); bone.updateMatrixWorld(true);
    };
    const side = R.key === 'l' ? B.l : B.r, gs = R.key === 'gs';
    // 1) the blade stays ON the stone it struck: while the swing is still driving into it, the arm (twin blades) or the
    // upper body (greatsword) is turned just enough to keep the edge at the surface - it grinds along the face instead of
    // passing through it - eased in and out (smoothed angle, capped) so it never pops; released once the clip carries
    // the blade away, or the window closes
    const H = this.noHold ? null : R.hold;   // (noHold: test switch)
    if (H) {
      const P = this.player, a = P.action, live = a === H.a && this._window(a) === H.win;
      H.w = live ? 1 : Math.max(0, H.w - dt / 0.15);
      let need = 0, deep = null;
      if (H.w > 0) {
        const b = this.weapons.bladeSamples(9).find((x) => x.key === R.key);
        if (b) for (let i = 2; i < b.pts.length; i++) { const d = _d.subVectors(H.p, b.pts[i]).dot(H.n); if (d > need) { need = d; deep = b.pts[i].clone(); } }
        if (deep) { (gs ? B.chest : side.sh).getWorldPosition(_a); if (!H.axis) { const ax = new THREE.Vector3().subVectors(deep, _a).cross(H.n); if (ax.lengthSq() > 1e-8) H.axis = ax.normalize(); } need = Math.min(0.4, Math.atan2(need, Math.max(0.3, deep.distanceTo(_a)))); }
      }
      const want = need * H.w;
      const dA = (want - H.ang) * Math.min(1, dt * (want > H.ang ? 18 : 8)); H.ang += Math.max(-dt * 3, Math.min(dt * 3.5, dA));   // catch the edge quickly, let go gently - never faster than ~3.5 rad/s (no pops)
      if (H.ang > 1e-4 && H.axis) {
        // (about ONE axis fixed at the strike: a per-frame axis swings the offset round as the arm moves - a pop)
        if (gs) { rot(B.spine2, B.r.hand, H.n, H.ang * 0.45, H.axis); rot(B.chest, B.r.hand, H.n, H.ang * 0.55, H.axis); }
        else { rot(side.sh, side.hand, H.n, H.ang * 0.8, H.axis); rot(side.el, side.hand, H.n, H.ang * 0.2, H.axis); }
      }
      if (H.w <= 0 && H.ang < 1e-3) R.hold = null;
    }
    // 2) the kick back off the surface
    const e = Math.sin(Math.min(1, R.t / 0.035) * Math.PI / 2) * Math.exp(-R.t * 9) * R.amp; if (e < 0.002) return;
    if (gs) { rot(B.spine2, B.r.hand, R.d, e * 0.1); rot(B.chest, B.r.hand, R.d, e * 0.12); }
    else { rot(B.chest, side.hand, R.d, e * 0.04); rot(side.sh, side.hand, R.d, e * 0.3); rot(side.el, side.hand, R.d, e * 0.16); }
  }
}
