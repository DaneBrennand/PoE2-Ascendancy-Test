// Death: the weapons leave the hands and fall as rigid bodies (long thin steel on stone), then go back at respawn.
// The held weapon meshes themselves are re-parented into one rigid group per hand (same objects, same materials: no
// new shader programs, their glow / dissolve state is frozen by weapons.js while the player is dead). Collision points
// are the meshes' own extreme vertices in slices along the blade, against the floor and the world solids (the same
// visible surfaces blade contact uses). Impulse solver, fixed 240 Hz, game time (so it shares the death slow-motion).
import * as THREE from 'three';

const H = 1 / 240, G = 9.81, RELEASE = 0.16;   // grip lets go early in the fall (game s after the killing blow)
const REST = 0.26, MU = 0.5, SLICES = 16;
const V = () => new THREE.Vector3();

class Body {
  constructor(scene, world, hand, meshes, key) {
    this.world = world; this.key = key; this.meshes = meshes;
    hand.updateWorldMatrix(true, false); for (const o of meshes) o.updateWorldMatrix(false, true);
    const hp = V(), hq = new THREE.Quaternion(), hs = V(); hand.matrixWorld.decompose(hp, hq, hs);
    const inv = new THREE.Matrix4().compose(hp, hq, hs.set(1, 1, 1)).invert(), pts = [], box = new THREE.Box3(), M = new THREE.Matrix4();
    for (const o of meshes) o.traverse((m) => { if (!m.isMesh || !m.visible) return;
      const pa = m.geometry.attributes.position, st = Math.max(1, Math.floor(pa.count / 12000)); M.multiplyMatrices(inv, m.matrixWorld);
      for (let i = 0; i < pa.count; i += st) { const p = V().fromBufferAttribute(pa, i).applyMatrix4(M); pts.push(p); box.expandByPoint(p); } });
    const size = box.getSize(V()), mid = box.getCenter(V());
    // centre of mass toward the hilt (pommel, grip and guard carry the weight)
    this.c = V().set(mid.x, box.min.y + size.y * 0.3, mid.z); this.len = size.y; this.ymin = box.min.y; this.ymax = box.max.y;
    // contact points: the extremes of each slice along the blade (edges, flats, guard, pommel, tip)
    const dirs = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].map((d) => new THREE.Vector3(...d)), best = new Map();
    const take = (k, p, s) => { const b = best.get(k); if (!b || s > b.s) best.set(k, { p, s }); };
    for (const p of pts) { const sl = Math.min(SLICES - 1, Math.floor((p.y - box.min.y) / size.y * SLICES));
      for (let d = 0; d < 4; d++) take(sl * 8 + d, p, p.dot(dirs[d])); take('y0', p, -p.y); take('y1', p, p.y); }
    this.pts = [...new Set([...best.values()].map((b) => b.p))].map((p) => ({ l: p.clone().sub(this.c), r: V(), w: V(), prev: V(), touch: -1 }));
    this.rad = Math.max(...this.pts.map((p) => p.l.length()));
    // inertia of a slender box (unit mass), floored so it can't spin like a needle about the blade axis
    const sx = Math.max(size.x, 0.05), sz = Math.max(size.z, 0.03), Ly = size.y * 0.9;
    this.iI = V().set(12 / (Ly * Ly + sz * sz), 12 / Math.max(sx * sx + sz * sz, 0.04), 12 / (Ly * Ly + sx * sx));
    this.x = this.c.clone().applyQuaternion(hq).add(hp); this.q = hq.clone(); this.x0 = this.x.clone(); this.q0 = this.q.clone();
    this.v = V(); this.w = V(); this.t = 0; this.still = 0; this.asleep = false; this.lastSnd = -1; this.hand = hp.clone();
    this.group = new THREE.Group(); this.group.name = 'deathdrop_' + key; this.group.position.copy(this.x); this.group.quaternion.copy(this.q); scene.add(this.group);
    this.group.updateMatrixWorld(true);
    this.saved = meshes.map((o) => ({ o, parent: o.parent, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), m: o.matrix.clone(), auto: o.matrixAutoUpdate }));
    for (const o of meshes) { this.group.attach(o); o.userData.dropped = true; }
  }
  restore() {
    for (const s of this.saved) { s.parent.add(s.o); s.o.position.copy(s.p); s.o.quaternion.copy(s.q); s.o.scale.copy(s.s); s.o.matrix.copy(s.m); s.o.matrixAutoUpdate = s.auto; s.o.matrixWorldNeedsUpdate = true; s.o.userData.dropped = false; }
    this.group.removeFromParent();
  }
  // world inverse inertia applied to a (in place)
  invI(a) { return a.applyQuaternion(this._iq).multiply(this.iI).applyQuaternion(this.q); }
  step(onImpact) {
    if (this.asleep) { this.x0.copy(this.x); this.q0.copy(this.q); return; }
    const W = this.world; this.t += H; this.x0.copy(this.x); this.q0.copy(this.q);
    this.v.y -= G * H; this.v.multiplyScalar(1 - 0.05 * H); this.w.multiplyScalar(1 - 0.35 * H);
    this._iq = (this._iq || new THREE.Quaternion()).copy(this.q).invert();
    // solids within reach
    const near = this._near || (this._near = []); near.length = 0; const R = this.rad + 0.3, x = this.x;
    for (const s of W.solids) if (!(s.noContact || x.x < s.bounds[0] - R || x.x > s.bounds[1] + R || x.z < s.bounds[2] - R || x.z > s.bounds[3] + R)) near.push(s);
    const C = []; const n = V(), tmp = V();
    for (const P of this.pts) {
      P.r.copy(P.l).applyQuaternion(this.q); P.w.copy(P.r).add(x);
      let depth = 0; n.set(0, 1, 0);
      if (P.w.y < W.floorY) depth = W.floorY - P.w.y;
      for (const s of near) {
        if (!W.contactInside(s, P.w)) continue;
        const lz = s.local(P.w.x, P.w.z)[1], top = Math.min(s.topAt(Math.max(-s.d / 2, Math.min(s.d / 2, lz))), s.vTop ?? 1e9), dt = top - P.w.y;
        let d; const nn = V();
        if (dt < 0.07 && !s.cyl && !s.hcyl) { d = dt; if (s.rise) { const [wx, wz] = s.toWorldDir(0, -s.rise / s.d); nn.set(wx, 1, wz).normalize(); } else nn.set(0, 1, 0); }
        else { W.contactNormal(s, P.w, P.prev, nn); let lo = 0, hi = 0.4; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (W.contactInside(s, tmp.copy(P.w).addScaledVector(nn, m))) lo = m; else hi = m; } d = hi; }
        if (d > depth) { depth = d; n.copy(nn); }
      }
      P.prev.copy(P.w);
      if (depth <= 0) continue;
      const c = { P, r: P.r, n: n.clone(), depth, jn: 0, jt: V(), jp: 0 };
      const u = V().crossVectors(this.w, c.r).add(this.v), vn = u.dot(c.n);
      const rn = V().crossVectors(c.r, c.n); c.k = 1 + this.invI(rn).cross(c.r).dot(c.n);
      c.target = vn < -0.6 ? -REST * vn : 0;
      if (this.t - P.touch > 0.06 && vn < -0.35) onImpact(this, -vn, P.w);
      P.touch = this.t; C.push(c);
    }
    const imp = (c, J, v, w) => { v.add(J); w.add(this.invI(V().crossVectors(c.r, J))); };
    for (let it = 0; it < 10; it++) for (const c of C) {
      const u = V().crossVectors(this.w, c.r).add(this.v), vn = u.dot(c.n);
      const jn = Math.max(0, c.jn + (c.target - vn) / c.k), dj = jn - c.jn; c.jn = jn;
      if (dj) imp(c, tmp.copy(c.n).multiplyScalar(dj).clone(), this.v, this.w);
      // Coulomb friction (accumulated, clamped to the cone)
      const u2 = V().crossVectors(this.w, c.r).add(this.v); u2.addScaledVector(c.n, -u2.dot(c.n)); const sp = u2.length();
      if (sp < 1e-6) continue;
      const t = u2.clone().divideScalar(sp), kt = 1 + this.invI(V().crossVectors(c.r, t)).cross(c.r).dot(t);
      const old = c.jt.clone(); c.jt.addScaledVector(t, -sp / kt); const lim = MU * c.jn; if (c.jt.length() > lim) c.jt.setLength(lim);
      imp(c, c.jt.clone().sub(old), this.v, this.w);
    }
    // penetration: split impulse (positions only, adds no velocity)
    const pv = V(), pw = V();
    for (let it = 0; it < 4; it++) for (const c of C) {
      const u = V().crossVectors(pw, c.r).add(pv), target = Math.min(0.8, Math.max(0, c.depth - 0.0015) * 0.25 / H);
      const j = Math.max(0, c.jp + (target - u.dot(c.n)) / c.k), dj = j - c.jp; c.jp = j;
      if (dj) imp(c, c.n.clone().multiplyScalar(dj), pv, pw);
    }
    if (C.length) {   // steel on stone: rocking dies quickly, and a nearly-still blade is brought to rest (no buzzing)
      const slow = this.v.length() < 0.35 && this.w.length() < 1.8;
      this.w.multiplyScalar(Math.exp(-(slow ? 7 : 1.2) * H)); if (slow) this.v.multiplyScalar(Math.exp(-5 * H));
    }
    this.x.addScaledVector(this.v, H).addScaledVector(pv, H);
    const om = V().copy(this.w).add(pw), a = om.length();
    if (a > 1e-7) this.q.premultiply(new THREE.Quaternion().setFromAxisAngle(om.divideScalar(a), a * H)).normalize();
    this.still = C.length && this.v.length() < 0.05 && this.w.length() < 0.25 ? this.still + H : 0;
    if (this.still > 0.3 || this.t > 7) { this.asleep = true; this.v.set(0, 0, 0); this.w.set(0, 0, 0); }
  }
  apply(a) { this.group.position.lerpVectors(this.x0, this.x, a); this.group.quaternion.slerpQuaternions(this.q0, this.q, a); this.group.updateMatrixWorld(true); }
  // lowest contact point's height above the ground under it (tests)
  clearance() { let m = 1e9; for (const P of this.pts) { const p = V().copy(P.l).applyQuaternion(this.q).add(this.x); m = Math.min(m, p.y - this.world.groundAt(p.x, p.z, p.y + 0.1).y); } return m; }
}

export class DeathDrop {
  constructor({ weapons, world, combat, scene, audio }) {
    Object.assign(this, { weapons, world, combat, scene, audio });
    this.bodies = []; this.released = false; this.t = 0; this.acc = 0; this.clock = 0; this.log = []; this.lastSnd = -1;
    this.track = [weapons.handR, weapons.handL].map(() => []);
    weapons.deathDrop = this;
    const die = combat.die.bind(combat), reset = combat.reset.bind(combat);
    combat.die = (...a) => { if (!combat.dead) { this.restore(); this.held = this.heldNow(); this.t = 0; } return die(...a); };
    combat.reset = (...a) => { this.restore(); return reset(...a); };
  }
  // weapons.js freezes its dissolve / glow state while this holds (Berserk ends on death: the blades must not swap)
  holding() { return this.combat.dead; }
  // the meshes in each hand right now (stowed human weapons stay on the body)
  heldNow() {
    const w = this.weapons, out = [[], []];
    for (const k of Object.keys(w.items)) for (const o of [w.items[k], ...w.hitems[k]]) {
      if (!o.visible) continue;
      const h = w.hstow[k]; if (w.hitems[k].includes(o) && h && !(h.mode === 'hand' || h.s < 0.5)) continue;
      if (w.hitems[k].includes(o) && (k === 'GS1' || k === 'GS2') && !(w.hstow.GS0.mode === 'hand' || w.hstow.GS0.s < 0.5)) continue;
      if (o.parent === w.handR) out[0].push(o); else if (o.parent === w.handL) out[1].push(o);
    }
    return out;
  }
  release() {
    this.released = true; const w = this.weapons, hands = [w.handR, w.handL]; this.acc = 0; this.log.length = 0; this.lastSnd = -1; this.clock = 0;
    hands.forEach((hand, i) => {
      if (!this.held[i].length) return;
      const b = new Body(this.scene, this.world, hand, this.held[i], i ? 'l' : w.stance === 'gs' ? 'gs' : 'r');
      // inherit the hand's motion over the last ~80 ms (linear + angular), plus a small loose-grip toss away from the body
      const T = this.track[i], now = T[T.length - 1]; let past = T[0];
      for (const s of T) if (now.t - s.t >= 0.08) past = s;
      const dt = now && past ? now.t - past.t : 0;
      if (dt > 0.02) {
        b.v.subVectors(now.p, past.p).divideScalar(dt);
        const dq = now.q.clone().multiply(past.q.clone().invert()); if (dq.w < 0) { dq.x = -dq.x; dq.y = -dq.y; dq.z = -dq.z; dq.w = -dq.w; }
        const s = Math.hypot(dq.x, dq.y, dq.z); if (s > 1e-6) b.w.set(dq.x, dq.y, dq.z).multiplyScalar(2 * Math.atan2(s, dq.w) / s / dt);
        b.w.clampLength(0, 9);
        b.v.add(V().crossVectors(b.w, b.x.clone().sub(b.hand))).clampLength(0, 5);
      }
      const chest = this.combat.player.b.chest.getWorldPosition(V()), out = b.hand.clone().sub(chest).setY(0).normalize();
      b.v.addScaledVector(out, 0.9).y += 0.5;
      b.w.x += (Math.random() - 0.5) * 2; b.w.z += (Math.random() - 0.5) * 2;
      this.bodies.push(b);
    });
  }
  restore() {
    this.held = null; this.t = 0;
    if (!this.released) return;
    for (const b of this.bodies) b.restore();
    this.bodies.length = 0; this.released = false;
    const w = this.weapons; for (const k of Object.keys(w.items)) w.setDissolve(k, w.state[k].v);
  }
  impact(b, speed, pos) {
    const gap = speed > 1.4 ? 0.07 : 0.14;
    if (b.t - b.lastSnd < gap || this.clock - this.lastSnd < 0.035 || speed < 0.45) return;
    b.lastSnd = b.t; this.lastSnd = this.clock;
    const hard = speed > 1.4, big = b.key === 'gs' || b.len > 1.35;
    const gain = hard ? Math.min(0.62, 0.22 + (speed - 1.4) * 0.11) : 0.07 + (speed - 0.45) * 0.12;
    const rate = (big ? 0.84 : 1) * (hard ? 0.9 + Math.random() * 0.2 : 1.18 + Math.random() * 0.25);
    const v = this.audio && this.audio.play('blade_clang_stone', { pos: pos.clone(), gain, rate });
    this.log.push({ t: +b.t.toFixed(3), hand: b.key, speed: +speed.toFixed(2), gain: +gain.toFixed(2), rate: +rate.toFixed(2), played: !!v });
  }
  // call once per frame after weapons.update (dt = game time)
  update(dt) {
    if (!this.released) {
      this.clock += dt;
      [this.weapons.handR, this.weapons.handL].forEach((hand, i) => {
        const T = this.track[i]; if (dt <= 0) return;
        const s = T.length > 24 ? T.shift() : { p: V(), q: new THREE.Quaternion() };
        s.t = this.clock; hand.updateWorldMatrix(true, false); hand.matrixWorld.decompose(s.p, s.q, this._s || (this._s = V())); T.push(s);
      });
      if (!this.combat.dead || !this.held) return;
      this.t += dt; if (this.t >= RELEASE) this.release();
      return;
    }
    this.acc = Math.min(this.acc + dt, 0.1);
    const hit = (b, s, p) => this.impact(b, s, p);
    while (this.acc >= H) { this.acc -= H; this.clock += H; for (const b of this.bodies) b.step(hit); }
    for (const b of this.bodies) b.apply(this.acc / H);
  }
  // Weapons.bladeSamples while dropped: along the fallen blades (the steel's own mist / glow stays with the steel)
  samples(n) {
    if (!this.bodies.length) return null;
    return this.bodies.map((b) => {
      const pts = []; for (let i = 0; i < n; i++) pts.push(V().set(0, 0.12 + (b.ymax - 0.12) * i / (n - 1), 0).sub(b.c).applyQuaternion(b.group.quaternion).add(b.group.position));
      return { key: b.key, pts, width: b.key === 'gs' ? 1 : 0.7 };
    });
  }
}
