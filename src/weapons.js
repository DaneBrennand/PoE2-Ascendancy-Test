// Weapon visuals: dual 1H blades <-> greatsword (with the 1H blades embedded), charge tiers for the
// World Splitter, dissolve/phase transitions, blade sample points for trails and hit tests.
import * as THREE from 'three';
import { Pose } from './anim.js';
import { cutoutVariant } from './character.js';

const STOWABLE = ['R1', 'L1', 'GS0'];   // human weapons that are never dissolved: in a hand or stowed on the body

export class Weapons {
  constructor(char, scene) {
    this.char = char; const names = char.meta.joints; const J = (n) => char.bones[names.indexOf(n)];
    this.handR = J('aux_R_Weapon_attachment_jntBnd'); this.handL = J('aux_L_Weapon_attachment_jntBnd');
    const W = char.weapons;
    this.items = {
      R1: W.Sword1H_R, L1: W.Sword1H_L,
      GS0: W.Greatsword00, GSL: W.GS_SwordL, GSR: W.GS_SwordR, GS1: W.Greatsword01, GS2: W.Greatsword02,
    };
    // Berserk dual form: a base greatsword in each hand. The left one's grip is the right greatsword's placement
    // relative to the right 1H sword, re-applied relative to the left 1H sword.
    for (const o of [W.Sword1H_R, W.Sword1H_L, W.Greatsword00]) o.updateMatrix();
    const mkGS = (local) => {
      const o = W.Greatsword00.clone(true); const mesh = o.isMesh ? o : o.children.find((c) => c.isMesh);
      mesh.material = char.makeWeaponMat(); mesh.castShadow = true;
      local.decompose(o.position, o.quaternion, o.scale); return o;
    };
    this.items.BR = mkGS(W.Greatsword00.matrix.clone());
    this.items.BL = mkGS(W.Sword1H_L.matrix.clone().multiply(W.Sword1H_R.matrix.clone().invert()).multiply(W.Greatsword00.matrix));
    this.handR.add(W.Sword1H_R); this.handL.add(W.Sword1H_L);
    for (const k of ['GS0', 'GSL', 'GSR', 'GS1', 'GS2', 'BR']) this.handR.add(this.items[k]);
    this.handL.add(this.items.BL);
    // Human base form: the same logical slots drive the human weapons (Commander Sword R / Falchion L, Montante, and the
    // Worldcutter layers growing out of the Montante as World Splitter charges). The greatsword's embedded 1H blades
    // (GSL/GSR) and the Berserk twin greatswords (BR/BL) have no human counterpart.
    const H = char.humanWeapons || {};
    this.hitems = { R1: [H.H_Commander_R], L1: [H.H_Falchion_L], GS0: [H.H_Montante], GS1: [H.H_WorldcutterA], GS2: [H.H_WorldcutterB, H.H_WorldcutterC], GSL: [], GSR: [], BR: [], BL: [] };
    for (const k of Object.keys(this.hitems)) this.hitems[k] = this.hitems[k].filter(Boolean);
    for (const k of ['R1', 'GS0', 'GS1', 'GS2']) for (const o of this.hitems[k]) this.handR.add(o);
    for (const o of this.hitems.L1) this.handL.add(o);
    this.human = false; char.weaponSys = this;
    // human stowing: twin swords on the hips (Commander Sword on the left hip for the right-hand cross draw, Falchion
    // mirrored on the right hip), the Montante on the back (aux_Back_attachment). The stowed placement is the weapon's
    // pose at the first frame of its own draw clip (weapon_swap_*: the frame the hand closes on the hilt), relative to
    // the socket, so the hand-off between socket and hand is seamless (initHumanStow).
    this.sockHip = J('hip_jntBnd'); this.sockBack = J('aux_Back_attachment');
    this.hstow = { R1: { mode: 'hand', s: 0, d: 0, t: 1, dur: 1 }, L1: { mode: 'hand', s: 0, d: 0, t: 1, dur: 1 }, GS0: { mode: 'stowed', s: 1, d: 0, t: 1, dur: 1 } };
    // scabbards: hang point (pivot) / centre of mass along the scabbard axis (m, weapon space +y toward the tip), draw
    // length (tip to throat), sway spring (Hz, damping ratio), drive gains (linear / angular acceleration), angle limits
    // (rad: free sway, hard limit with body contact), collision sample points [x, y, z, swordOnly] + radius
    const HS = 0.8;   // human one-handers + their scabbards at 80 % (user 10:35; human.js scales the meshes about their origin)
    const swordPts = [[0, -0.12, 0, 1], [0, 0.02, 0, 1], [0, 0.2, 0], [0.05, 0.22, 0], [-0.05, 0.22, 0], [0, 0.28, 0], [0, 0.36, 0], [0, 0.52, 0], [0, 0.68, 0], [0, 0.84, 0], [0, 1.0, 0], [0.06, 0.3, 0], [-0.06, 0.3, 0]];
    for (const p of swordPts) { p[0] *= HS; p[1] *= HS; }
    this.sheathCfg = {
      hipPos: [0.25, 0.106, 0.164], hipDir: [-0.08, -0.76, -0.45], falchionRoll: Math.PI,   // (user 11:18: hung ON the belt at the side of the hip, the body lying against the thigh: fitted on the bind-pose skin + outfit surface - throat / buckle gaps 0.4 / 0.8 cm, tip leaning ~5 deg in toward the leg; ~30 deg back)
      backOff: [0, 0, -0.035], backRoll: 1.0, backLift: 0.02,   // (legacy draw-frame mount, unused since 00:31)
      // (user 00:31: was too high, hilt clipping the head / neck, guard angled off the back) Montante laid FLAT on the back:
      // blade flat facing backward, hilt over the right shoulder, tip down toward the left hip (tilt from vertical, rad);
      // grip point dropped below the neck base, offset to the right and out behind the back (m)
      backTilt: 0.5, backDrop: -0.07, backSide: 0.11, backOut: 0.2,   // (user 12:28: 0.25 left the back scabbard + sword floating ~6 cm off the back -> ~1.5 cm) (00:52: 0.27 sat at the buttocks; 01:00: 0.04 still low - scabbard up on the shoulder blades)
      hipRoll: Math.PI,   // (user 10:18: the hip scabbards read upside down) turned 180 deg about the blade axis, sword re-seated with it
      R1: { pivot: 0.13 * HS, com: 0.45 * HS, out: 0.91 * HS, freq: 1.5, zeta: 0.42, ka: 0.45, kal: 0.25, twist: 0.3, max: 0.21, lim: [0.21, 0.02, 0.17, 0.07], hardMax: 0.45, rad: 0.03, samples: swordPts },
      L1: { pivot: 0.13 * HS, com: 0.45 * HS, out: 0.925 * HS, freq: 1.5, zeta: 0.42, ka: 0.45, kal: 0.25, twist: 0.3, max: 0.21, lim: [0.21, 0.02, 0.17, 0.07], hardMax: 0.45, rad: 0.03, samples: swordPts },
      GS0: { pivot: 0.25, com: 0.45, out: 0.32, freq: 2.0, zeta: 0.45, ka: 0.22, kal: 0.14, twist: 0.2, max: 0.07, lim: [0.07, 0.01, 0.06, 0.04], hardMax: 0.25, rad: 0.025,
        samples: [[0, -0.3, 0, 1], [0, -0.1, 0, 1], [0.15, 0.16, 0, 1], [-0.15, 0.16, 0, 1], [0, 0.16, 0], [0, 0.3, 0], [0, 0.44, 0], [0, 0.65, 0, 1], [0, 0.9, 0, 1], [0, 1.15, 0, 1], [0, 1.4, 0, 1]] },
    };
    // grip: 180 deg about the blade axis for the twin swords (user 08:10: they were facing the wrong way in the hands)
    this.hgrip = { R1: new THREE.Matrix4().makeRotationY(Math.PI), L1: new THREE.Matrix4().makeRotationY(Math.PI), GS0: new THREE.Matrix4() };
    this._m = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()]; this._p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]; this._q = [new THREE.Quaternion(), new THREE.Quaternion()];
    this.state = {}; // key -> {target, value, speed}
    for (const k of Object.keys(this.items)) { this.state[k] = { v: 1, target: 1, speed: 4, glow: 0, glowT: 0 }; this.setDissolve(k, 1); this.items[k].visible = false; }
    // materialise (Ascension): the bone blades grow out of the grip to the tip (character.js addDissolve uRevY) while the
    // human weapons are still burning in the hands (boneShow: both sets visible for the overlap - never an empty hand)
    this.rev = {}; this.boneShow = false;
    for (const k of Object.keys(this.items)) { const m = this.items[k].isMesh ? this.items[k] : this.items[k].children.find((c) => c.isMesh);
      m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; this.rev[k] = { t: 1, dur: 1, len: Math.max(b.max.y, -1.5 * b.min.y) + 0.06, mesh: m }; }
    // shadows honour the dissolve + materialise mask (cutoutVariant 'rv'): the shadow grows / withdraws with the blade instead
    // of popping in whole when the reveal ends (and the human steel's too: its depth variant carries the same mask)
    const depthCut = (o) => o.traverse((c) => { if (c.isMesh && c.material && c.material.userData.rev && !c.customDepthMaterial) { c.customDepthMaterial = cutoutVariant(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), c.material); c.castShadow = true; } });
    for (const k of Object.keys(this.items)) depthCut(this.items[k]);
    this.stance = null; this.tier = 0; this.tierResetT = -1; this.baseTier = 0;   // baseTier: the resting form (Berserk greatsword = 1)
  }
  mat(k) { const o = this.items[k]; return (o.isMesh ? o : o.children[0]).material; }
  setDissolve(k, v) {
    this.mat(k).userData.dissolve.value = v; this.items[k].visible = (!this.human || this.boneShow) && v < 0.999;
    const keep = STOWABLE.includes(k);   // human Commander / Falchion / Montante: always solid, in a hand or stowed
    for (const o of this.hitems[k]) { o.material.userData.dissolve.value = keep ? 0 : v; o.visible = this.human && (keep || v < 0.999); }
  }
  // ---- human weapon stowing + scabbards ---------------------------------------------------------------------------
  // Each stowable human weapon has its scabbard (char.humanScabbards, tools/build_scabbards.py) mounted on its socket
  // (Commander Sword: left hip, Falchion: right hip, Montante: back at aux_Back_attachment). The scabbard is authored in
  // the weapon's own attachment space, co-registered with the sword, so the stowed sword = the scabbard's transform: the
  // blade sits exactly inside it. Scabbards stay on the body in human form whether the sword is drawn or not.
  // Draw / stow run along the scabbard's axis (the "rail"): drawing, the blade slides out along the axis (following the
  // hand's own pull along it, never slower than the slide curve) and only leaves the rail once the tip is at the throat;
  // stowing, the blade comes onto the rail tip-first at the throat and slides home. (sheath space: +y = toward the tip)
  initHumanStow(lib, meta) {
    const J = lib.joints, par = J.map((n) => { const p = meta.parents[meta.joints.indexOf(n)]; return p >= 0 ? J.indexOf(meta.joints[p]) : -1; });
    const fk = (pose) => { const W = []; const q = new THREE.Quaternion(), t = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
      for (let i = 0; i < J.length; i++) { q.fromArray(pose.q, i * 4); t.fromArray(pose.t, i * 3); const L = new THREE.Matrix4().compose(t, q, one); W.push(par[i] >= 0 ? W[par[i]].clone().multiply(L) : L); } return W; };
    const rel = (W, sock, hand) => W[J.indexOf(sock)].clone().invert().multiply(W[J.indexOf(hand)]);
    const P = new Pose(lib.nj);
    lib.clips['dual/swap'].sample(0, P); const Wd = fk(P);
    lib.clips['gs/swap'].sample(0, P); const Wg = fk(P);
    // hip scabbards (user 09:xx): flat along the side of the hip / thigh, hung from the belt at the front-side and angled
    // down and back (~32 deg from vertical, a belt-hung sword), only a slight outward splay; the scabbard's belt rings face
    // forward-up (toward the belt). Built directly as the sword's frame in the hip frame (x = body left, y up, z forward):
    // Y = blade axis (toward the tip), X = forward edge (rings), Z = X x Y = the blade's flat normal ~ outward.
    const R1 = new THREE.Matrix4();
    { const Y = new THREE.Vector3(...this.sheathCfg.hipDir).normalize(), X = new THREE.Vector3(0, 0, 1).addScaledVector(Y, -Y.z).normalize(), Z = new THREE.Vector3().crossVectors(X, Y);
      R1.makeBasis(X, Y, Z).setPosition(...this.sheathCfg.hipPos).multiply(new THREE.Matrix4().makeRotationY(this.sheathCfg.hipRoll)); }
    // Falchion: mirrored across the pelvis (x is the body's left-right axis in the hip frame) and re-expressed in the left
    // hand's mirrored weapon frame (its mesh is baked rotY180), then turned about the blade so its rings face forward too
    const S = new THREE.Matrix4().makeScale(-1, 1, 1), Zf = new THREE.Matrix4().makeScale(1, 1, -1);
    const L1 = S.clone().multiply(R1).multiply(Zf).multiply(new THREE.Matrix4().makeRotationY(this.sheathCfg.falchionRoll));
    // Montante on the back (00:31): placed in the BIND pose (A-pose, upright, the body's own axes - the draw clip's first
    // frame has the torso twisted by the reach back) and expressed in the back socket's bind frame (skinned mesh inverse
    // bind matrices). Body axes: up = world up, forward = jaw ahead of the head joint, left = up x forward.
    const GS0 = new THREE.Matrix4();
    { const C = this.sheathCfg; let sk = null; this.char.root.traverse((o) => { if (!sk && o.isSkinnedMesh && o.skeleton.bones.includes(this.sockBack)) sk = o; });
      const bindW = (bone) => { const k = sk.skeleton.bones.indexOf(bone); return new THREE.Matrix4().copy(sk.bindMatrix).multiply(sk.skeleton.boneInverses[k].clone().invert()); };
      const bone = (n) => this.char.bones[this.char.meta.joints.indexOf(n)];
      const pos = (n) => new THREE.Vector3().setFromMatrixPosition(bindW(bone(n)));
      const up = new THREE.Vector3(0, 1, 0), neck = pos('neck_jntBnd');
      const fwd = pos('jaw_jntBnd').sub(pos('head_jntBnd')); fwd.y = 0; if (fwd.lengthSq() < 1e-8) fwd.set(0, 0, 1); fwd.normalize();
      const Lv = new THREE.Vector3().crossVectors(up, fwd).normalize();
      const Y = up.clone().multiplyScalar(-Math.cos(C.backTilt)).addScaledVector(Lv, Math.sin(C.backTilt)).normalize();   // toward the tip: down + to the left
      const Z = fwd.clone().negate(), X = new THREE.Vector3().crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y).normalize();   // the blade's flat faces backward
      const o = neck.clone().addScaledVector(up, -C.backDrop).addScaledVector(Lv, -C.backSide).addScaledVector(fwd, -C.backOut);
      GS0.copy(bindW(this.sockBack)).invert().multiply(new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(o));
      this._backDbg = { fwd: fwd.toArray().map((x) => +x.toFixed(3)), o: o.toArray().map((x) => +x.toFixed(3)), neck: neck.toArray().map((x) => +x.toFixed(3)) }; }
    this.stowLocal = { R1, L1, GS0: GS0.multiply(this.hgrip.GS0) };
    this.stowSock = { R1: this.sockHip, L1: this.sockHip, GS0: this.sockBack };
    this.stowHand = { R1: this.handR, L1: this.handL, GS0: this.handR };
    // scabbards: parented to their socket bone, local matrix = stow placement x the sway rotation about the hang point
    const SC = this.char.humanScabbards || {};
    this.sheath = {};
    for (const k of STOWABLE) {
      const mesh = SC[k]; if (!mesh) continue;
      const cfg = this.sheathCfg[k];
      this.stowSock[k].add(mesh); mesh.matrixAutoUpdate = false; mesh.matrix.copy(this.stowLocal[k]); mesh.visible = this.human;
      this.sheath[k] = { mesh, cfg, off: new THREE.Vector3(), th: new THREE.Vector3(), w: new THREE.Vector3(), init: false, acc: 0,
        P: new THREE.Vector3(), V: new THREE.Vector3(), A: new THREE.Vector3(), Q: new THREE.Quaternion(), W: new THREE.Vector3(), Al: new THREE.Vector3(),
        world: new THREE.Matrix4(), maxTh: 0, hits: 0 };
    }
    // body collision capsules (bone segments, radii from the human body + outfit surface around each bone)
    const B = (n) => this.char.bones[this.char.meta.joints.indexOf(n)];
    this.capsules = [
      ['L_thigh_jntBnd', 'L_knee_jntBnd', 0.072], ['R_thigh_jntBnd', 'R_knee_jntBnd', 0.072],   // (inside the cloth: the scabbard rests against the leg; it only pushes off when the leg swings into it)
      ['L_knee_jntBnd', 'L_ankle_jntBnd', 0.06], ['R_knee_jntBnd', 'R_ankle_jntBnd', 0.06],   // (the loose trouser legs)
      ['L_thigh_jntBnd', 'R_thigh_jntBnd', 0.11],   // pelvis / buttocks
      ['hip_jntBnd', 'spine_2_jntBnd', 0.15], ['spine_2_jntBnd', 'neck_jntBnd', 0.17],   // belly / back, chest / shoulder blades
      ['L_elbow_jntBnd', 'L_wrist_jntBnd', 0.05], ['R_elbow_jntBnd', 'R_wrist_jntBnd', 0.05], ['L_wrist_jntBnd', 'aux_L_Weapon_attachment_jntBnd', 0.055], ['R_wrist_jntBnd', 'aux_R_Weapon_attachment_jntBnd', 0.055],   // forearms / hands swinging past the hilts
      ['L_clavicle_jntBnd', 'L_shoulder_jntBnd', 0.085], ['R_clavicle_jntBnd', 'R_shoulder_jntBnd', 0.085], ['neck_jntBnd', 'head_jntBnd', 0.11],
    ].map(([a, b, r]) => ({ a: B(a), b: B(b), r, pa: new THREE.Vector3(), pb: new THREE.Vector3() }));
  }
  // move a human weapon between its hand and its scabbard over dur seconds (along the scabbard axis); dur 0 = instant
  humanStow(k, stowed, dur = 0) {
    const h = this.hstow[k];
    if (dur <= 0) { h.mode = stowed ? 'stowed' : 'hand'; h.s = stowed ? 1 : 0; h.t = 1; return; }
    if (stowed ? (h.mode === 'stowed' || h.mode === 'in') : (h.mode === 'hand' || h.mode === 'out')) return;   // already there / on its way
    h.mode = stowed ? 'in' : 'out'; h.t = 0; h.dur = dur;
  }
  // stance change on the human: which weapons are in the hands (no dissolves); swap animation drives the timing
  humanStance(stance, dur = 0) {
    this.humanStow('R1', stance !== 'dual', dur); this.humanStow('L1', stance !== 'dual', dur); this.humanStow('GS0', stance !== 'gs', dur);
  }
  // all rigid human meshes for the Ascension burn (transform.js): the blades + Worldcutter and the three scabbards
  humanBurnList() { return [...Object.values(this.hitems).flat(), ...Object.values(this.sheath || {}).map((s) => s.mesh)]; }
  resetSheaths() { for (const s of Object.values(this.sheath || {})) { s.init = false; s.th.set(0, 0, 0); s.w.set(0, 0, 0); s.off.set(0, 0, 0); } }
  // ---- scabbard sway: a damped spring about the hang point, driven by the socket's linear + angular acceleration
  // (fixed 240 Hz substeps, frame-rate independent), angle-limited, then pushed out of the body capsules
  // Drive: the character ROOT's motion (smooth physics / root motion: travel, turning), not the animated hip bone (its
  // frame-to-frame noise from foot planting / breathing finite-differenced into accelerations made the scabbards snap at
  // idle). Linear and angular accelerations are low-passed (80 ms) and clamped. Limits are soft (a stiffening spring past
  // the free angle) and body contact is a penalty spring evaluated in the substeps (never a per-frame projection), so the
  // response is continuous: no snapping at idle, no flips.
  updateSheaths(dt) {
    const v = this._v || (this._v = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(() => new THREE.Vector3())), q = this._qq || (this._qq = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()]);
    const m0 = this._ms0 || (this._ms0 = new THREE.Matrix4()), m1 = this._ms1 || (this._ms1 = new THREE.Matrix4());
    const root = this.char.root; root.updateWorldMatrix(true, false);
    const hipB = this.sockHip; hipB.updateWorldMatrix(true, false); const hy = hipB.matrixWorld.elements[13];
    const D = this._drive || (this._drive = { hy: 0, hv: 0, ha: 0, init: false, P: new THREE.Vector3(), V: new THREE.Vector3(), A: new THREE.Vector3(), Q: new THREE.Quaternion(), W: new THREE.Vector3(), Al: new THREE.Vector3() });
    const rp = v[0].setFromMatrixPosition(root.matrixWorld), rq = q[0].setFromRotationMatrix(root.matrixWorld);
    if (!D.init || dt > 0.25 || rp.distanceTo(D.P) > 1.5) { D.init = true; D.P.copy(rp); D.V.set(0, 0, 0); D.A.set(0, 0, 0); D.Q.copy(rq); D.W.set(0, 0, 0); D.Al.set(0, 0, 0); D.hy = hy; D.hv = 0; D.ha = 0; this.resetSheaths(); }
    else if (dt > 1e-5) {
      const lp = 1 - Math.exp(-dt / 0.08);
      const vel = v[1].subVectors(rp, D.P).divideScalar(dt), acc = v[2].subVectors(vel, D.V).divideScalar(dt); D.V.copy(vel); D.P.copy(rp);
      if (acc.length() > 30) acc.setLength(30); D.A.lerp(acc, lp);
      // footfall bounce: the pelvis' vertical acceleration, low-passed, a gentle part of the drive
      { const vy = (hy - D.hy) / dt, ay = Math.max(-15, Math.min(15, (vy - D.hv) / dt)); D.hy = hy; D.hv = vy; D.ha += (ay - D.ha) * (1 - Math.exp(-dt / 0.06)); }
      const dq = q[1].copy(rq).multiply(q[2].copy(D.Q).invert()); if (dq.w < 0) { dq.x = -dq.x; dq.y = -dq.y; dq.z = -dq.z; dq.w = -dq.w; }
      const sn = Math.hypot(dq.x, dq.y, dq.z), ang = 2 * Math.atan2(sn, dq.w);
      const om = v[3].set(dq.x, dq.y, dq.z).multiplyScalar(sn > 1e-9 ? ang / sn / dt : 0);
      const al = v[4].subVectors(om, D.W).divideScalar(dt); if (al.length() > 60) al.setLength(60); D.Al.lerp(al, lp); D.W.copy(om); D.Q.copy(rq);
    }
    for (const C of this.capsules) { C.a.updateWorldMatrix(true, false); C.b.updateWorldMatrix(true, false); C.pa.setFromMatrixPosition(C.a.matrixWorld); C.pb.setFromMatrixPosition(C.b.matrixWorld); }
    for (const k of STOWABLE) {
      const S = this.sheath[k]; if (!S) continue; const c = S.cfg, sock = this.stowSock[k];
      sock.updateWorldMatrix(true, false);
      m0.multiplyMatrices(sock.matrixWorld, this.stowLocal[k]);   // rest frame (no sway)
      const piv = v[5].set(0, c.pivot, 0).applyMatrix4(m0), Qr = q[1].setFromRotationMatrix(m0), iq = q[2].copy(Qr).invert();
      if (!S.init) { S.init = true; S.th.set(0, 0, 0); S.w.set(0, 0, 0); S.acc = 0; }
      const aL = v[6].copy(D.A); aL.y += D.ha * 0.35; aL.applyQuaternion(iq); const _u = 0, alL = v[7].copy(D.Al).applyQuaternion(iq);
      const withSword = this.hstow[k].mode === 'stowed';
      const w0 = c.freq * Math.PI * 2, k2 = w0 * w0, cd = 2 * c.zeta * w0, h = 1 / 240, kc = (2 * Math.PI * 4) ** 2, cc = 2 * 1.0 * 2 * Math.PI * 4;
      // swing-twist limit axes (rest frame): eIo swings the tip toward the body (inward: almost none allowed), eFa fore / aft
      const ctr = k === 'GS0' ? (this._spine2 || (this._spine2 = this.char.bones[this.char.meta.joints.indexOf('spine_2_jntBnd')])) : this.sockHip;   // body centre the scabbard must not swing toward
      const bIn = v[8].setFromMatrixPosition(ctr.matrixWorld).sub(piv).applyQuaternion(iq); bIn.y = 0; if (bIn.lengthSq() < 1e-8) bIn.set(0, 0, 1);
      const eIo = (S.eIo || (S.eIo = new THREE.Vector3())).set(0, 1, 0).cross(bIn.normalize()).normalize(), eFa = (S.eFa || (S.eFa = new THREE.Vector3())).set(0, 1, 0).cross(eIo).normalize();
      const kl = k2 * 25, cl = cd * 2;
      S.acc = Math.min(S.acc + dt, 0.1); S.hits = 0;
      // contact allowance: whatever the body overlaps at the REST orientation this frame (<= 4 cm: cloth against the
      // hanging scabbard) is tolerated, so the scabbard rests against the hip / thigh instead of being pushed off it;
      // anything that moves INTO it beyond that (a swinging leg, an arm, a swing toward the body) pushes it away
      { const th0 = S.th; S.th = this._zero || (this._zero = new THREE.Vector3()); S.allow = S.allow || new Float32Array(c.samples.length * this.capsules.length); S.allow.fill(0); this._contact(k, S, c, withSword, piv, iq, v[9], S.allow, true); S.th = th0; }
      while (S.acc >= h) {
        S.acc -= h;
        const L = S.th.length(), ax = this._ax(S.th);
        const rc = v[8].set(0, c.com - c.pivot, 0).applyAxisAngle(ax, L), r2 = rc.lengthSq();
        // drive torque (rest frame): inertia of the pivot's acceleration on the mass, lag behind the body's angular acceleration
        let tx = (rc.y * -aL.z - rc.z * -aL.y) / r2 * c.ka - alL.x * c.kal, ty = ((rc.z * -aL.x - rc.x * -aL.z) / r2 * c.ka - alL.y * c.kal) * c.twist, tz = (rc.x * -aL.y - rc.y * -aL.x) / r2 * c.ka - alL.z * c.kal;
        tx -= k2 * S.th.x + cd * S.w.x; ty -= k2 * S.th.y + cd * S.w.y; tz -= k2 * S.th.z + cd * S.w.z;
        // soft swing-twist limits about the rest orientation: [fore/aft, inward, outward, twist]; past an edge a stiff
        // spring (+ damping of the velocity into it) brings it back - no hard clamp, no snap
        const lim = c.lim, lc = (axis, val, lo, hi) => { const ex = val > hi ? val - hi : val < lo ? val - lo : 0; if (!ex) return;
          const wv = S.w.dot(axis), f = -kl * ex - (wv * ex > 0 ? cl * wv : 0); tx += axis.x * f; ty += axis.y * f; tz += axis.z * f; };
        lc(eFa, S.th.dot(eFa), -lim[0], lim[0]); lc(eIo, S.th.dot(eIo), -lim[2], lim[1]); lc(v[9].set(0, 1, 0), S.th.y, -lim[3], lim[3]);
        // body contact: penalty spring toward the rotation that clears each penetrating sample (+ contact damping)
        // body contact (every substep, any movement): eases in / out over ~40 ms - a soft cushion, the leg pushes it away
        const ct = this._contact(k, S, c, withSword, piv, iq, v[9]); S.ct = S.ct || new THREE.Vector3(); S.ct.lerp(v[9], h / 0.04);
        if (ct > 0) S.hits++;
        if (S.ct.lengthSq() > 1e-8) { tx += kc * S.ct.x - cc * S.w.x * 0.5; ty += kc * S.ct.y - cc * S.w.y * 0.5; tz += kc * S.ct.z - cc * S.w.z * 0.5; }
        S.w.x += h * tx; S.w.y += h * ty; S.w.z += h * tz;
        S.th.addScaledVector(S.w, h);
        const L2 = S.th.length(); if (L2 > c.hardMax) { S.th.multiplyScalar(c.hardMax / L2); }
      }
      this._sheathMatrix(k, S, S.world);
      S.maxTh = Math.max(S.maxTh, S.th.length());
      S.mesh.matrix.copy(sock.matrixWorld).invert().multiply(S.world); S.mesh.matrixWorldNeedsUpdate = true;
    }
  }
  // rotation (rest frame, rad) that would clear the sheath's sample points from the body capsules (0 if none touch)
  _contact(k, S, c, withSword, piv, iq, out, allow = null, record = false) {
    const m = this._ms2 || (this._ms2 = new THREE.Matrix4()), u = this._cu || (this._cu = [0, 1, 2, 3, 4].map(() => new THREE.Vector3()));
    this._sheathMatrix(k, S, m); out.set(0, 0, 0); let n = 0;
    const nc = this.capsules.length;
    for (let si = 0; si < c.samples.length; si++) { const sp = c.samples[si];
      if ((!withSword && sp[3]) || Math.abs(sp[1] - c.pivot) < 0.06) continue;   // (the belt ring itself is the fixed point)
      const p = u[0].set(sp[0], sp[1], sp[2]).applyMatrix4(m);
      for (let ci = 0; ci < nc; ci++) { const C = this.capsules[ci];
        const ab = u[1].subVectors(C.pb, C.pa), t = Math.max(0, Math.min(1, u[2].subVectors(p, C.pa).dot(ab) / Math.max(1e-9, ab.lengthSq())));
        const d = u[2].subVectors(p, u[3].copy(C.pa).addScaledVector(ab, t)), dl = d.length(), R = C.r + c.rad;
        if (dl >= R || dl < 1e-6) continue;
        if (record) { allow[si * nc + ci] = Math.min(0.04, R - dl); continue; }
        const pen = R - dl - (S.allow ? S.allow[si * nc + ci] : 0); if (pen <= 0) continue;
        if (this.debugCaps) this.debugCaps.push(k + ':c' + ci + ':s' + si + ':' + (pen * 100).toFixed(1));
        d.multiplyScalar(pen / dl); const r = u[3].subVectors(p, piv), rl2 = Math.max(0.02, r.lengthSq());
        out.add(u[4].crossVectors(r, d).divideScalar(rl2)); n++;
      }
    }
    if (n) { out.divideScalar(Math.max(1, n * 0.5)).applyQuaternion(iq); if (out.length() > 0.2) out.setLength(0.2); }
    return n;
  }
  _ax(th) { const a = this._axv || (this._axv = new THREE.Vector3()); const L = th.length(); return L > 1e-9 ? a.copy(th).divideScalar(L) : a.set(1, 0, 0); }
  // scabbard world matrix: socket x stow placement x (rotation th about the hang point, in the rest frame)
  _sheathMatrix(k, S, out) {
    const c = S.cfg, R = this._mr || (this._mr = new THREE.Matrix4()), T = this._mt || (this._mt = new THREE.Matrix4());
    out.multiplyMatrices(this.stowSock[k].matrixWorld, this.stowLocal[k]);
    out.multiply(T.makeTranslation(0, c.pivot, 0)).multiply(R.makeRotationAxis(this._ax(S.th), S.th.length())).multiply(T.makeTranslation(0, -c.pivot, 0));
    return out;
  }
  updateHumanStow(dt) {
    if (!this.stowLocal) return;
    for (const s of Object.values(this.sheath)) s.mesh.visible = this.human;
    if (!this.human) { this.resetSheaths(); return; }
    this.updateSheaths(dt);
    const [Mh, Ms, Mw, inv] = this._m, [p0, p1, sc] = this._p, [q0, q1] = this._q;
    const ease = (x) => x * x * (3 - 2 * x), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (const k of STOWABLE) {
      const h = this.hstow[k], c = this.sheathCfg[k];
      if (h.mode === 'in' || h.mode === 'out') { h.t = Math.min(1, h.t + dt / h.dur); }
      const hand = this.stowHand[k]; hand.updateWorldMatrix(true, false);
      const S = this.sheath[k];
      if (S) Ms.copy(S.world); else { const sock = this.stowSock[k]; sock.updateWorldMatrix(true, false); Ms.multiplyMatrices(sock.matrixWorld, this.stowLocal[k]); }
      let d = 0, w = 0;   // d: how far the blade is drawn out along the axis; w: 0 on the rail .. 1 in the hand
      if (h.mode === 'hand') w = 1;
      else if (h.mode === 'out') {
        Mh.multiplyMatrices(hand.matrixWorld, this.hgrip[k]);
        const ax = p1.setFromMatrixColumn(Ms, 1).normalize().negate(), dh = p0.setFromMatrixPosition(Mh).sub(sc.setFromMatrixPosition(Ms)).dot(ax);   // the hand's own pull along the axis
        d = Math.min(c.out, Math.max(c.out * ease(h.t), dh)); w = sm(0.72, 1, d / c.out);
        if (h.t >= 1) { h.mode = 'hand'; w = 1; }
      } else if (h.mode === 'in') {
        d = c.out * (1 - ease(h.t)); w = sm(0.72, 1, d / c.out);
        if (h.t >= 1) { h.mode = 'stowed'; d = 0; w = 0; }
      }
      h.s = 1 - w; h.d = d;
      for (const o of this.hitems[k]) {
        if (o.userData.dropped) continue;   // lying on the ground (deathdrop.js)
        o.matrixAutoUpdate = false; o.matrixWorldNeedsUpdate = true;
        if (w >= 1) { o.matrix.copy(this.hgrip[k]); continue; }
        Mw.copy(Ms); if (d > 0) Mw.multiply(inv.makeTranslation(0, -d, 0));   // on the rail: d along the scabbard axis (toward the hilt)
        if (w > 0) {   // leaving / joining the rail: blend with the hand grip
          Mh.multiplyMatrices(hand.matrixWorld, this.hgrip[k]);
          Mw.decompose(p0, q0, sc); Mh.decompose(p1, q1, sc);
          p0.lerp(p1, w); q0.slerp(q1, w); Mw.compose(p0, q0, sc.set(1, 1, 1));
        }
        // the mesh stays parented to the hand: local = hand^-1 * world (hand scale is unit on this rig)
        inv.copy(hand.matrixWorld).invert(); o.matrix.multiplyMatrices(inv, Mw);
      }
    }
  }
  // the bone blades that are (or are becoming) the active ones: dissolve target 0
  activeBone() { return Object.keys(this.items).filter((k) => this.state[k] && this.state[k].target < 0.5); }
  // grow the active bone blades from the grip to the tip over dur seconds (any key list); shown even while human (overlap)
  materialise(dur = 0.8, keys = this.activeBone()) {
    if (this.human) this.boneShow = true;
    for (const k of keys) { const r = this.rev[k]; r.t = 0; r.dur = Math.max(0.05, dur); this.mat(k).userData.rev.value = -0.03; this.setDissolve(k, this.state[k].v); }
  }
  updateRev(dt) {
    for (const k of Object.keys(this.rev)) { const r = this.rev[k]; if (r.t >= 1) continue;
      r.t = Math.min(1, r.t + dt / r.dur);
      if (r.out) { const e = r.t * r.t * (3 - 2 * r.t); this.mat(k).userData.rev.value = r.len - (r.len + 0.05) * e; continue; }   // withdrawing: held fully cut at the end (endDematerialise)
      const e = 1 - Math.pow(1 - r.t, 2.2);   // fast out of the grip, easing into the tip
      this.mat(k).userData.rev.value = r.t >= 1 ? 99 : -0.03 + (r.len + 0.03) * e; }   // (every pass - shadow, AO, contact shadow, SSS, velocity - follows the same mask)
  }
  revealFrac(k) { const r = this.rev[k]; if (!r) return 1; const v = this.mat(k).userData.rev.value; return v > 50 ? 1 : Math.max(0, Math.min(1, v / r.len)); }   // how much of the blade (grip -> tip) is shown
  revealing() { return Object.values(this.rev).some((r) => r.t < 1); }
  // the reverse (Revert): the active bone blades withdraw tip -> grip over dur seconds, then stay fully cut until hidden
  dematerialise(dur = 0.8, keys = this.activeBone()) {
    for (const k of keys) { const r = this.rev[k]; r.t = 0; r.dur = Math.max(0.05, dur); r.out = true; }
  }
  endDematerialise() { for (const k of Object.keys(this.rev)) { const r = this.rev[k]; if (r.out) { r.out = false; r.t = 1; this.mat(k).userData.rev.value = 99; } } }
  setHuman(on) { this.human = !!on; if (!on) this.boneShow = false; for (const k of Object.keys(this.items)) this.setDissolve(k, this.state[k] ? this.state[k].v : 1); if (this.human) this.humanStance(this.stance || 'dual'); this.resetSheaths(); if (this.sheath) for (const s of Object.values(this.sheath)) s.mesh.visible = this.human; }
  fade(k, target, speed) { const s = this.state[k]; s.target = target; s.speed = speed; }
  // Berserk: the greatsword's resting form becomes the 2nd phase (morphs up); leaving Berserk reduces it back
  setBaseTier(t) {
    if (t === this.baseTier) return; this.baseTier = t;
    if (this.stance === 'dual') {   // Berserk dual form: the 1H swords become a greatsword in each hand (and back)
      if (t >= 1) { for (const k of ['R1', 'L1']) this.fade(k, 1, 7); for (const k of ['BR', 'BL']) { this.fade(k, 0, 6.5); this.state[k].glow = 4.5; this.state[k].glowT = 0.3; } }   // resting Berserk glow: veins only, the steel stays readable
      else { for (const k of ['BR', 'BL']) this.fade(k, 1, 7); for (const k of ['R1', 'L1']) { this.fade(k, 0, 6); this.state[k].glow = 2.5; this.state[k].glowT = 0; } }
      return;
    }
    if (this.stance !== 'gs') return;
    if (t >= 1 && this.tier < 1) { this.setTier(1); this.fade('GS1', 0, 6.5); this.state.GS1.glow = 4.5; }   // quick morph: fully formed at the transformation flash
    else if (t === 0 && this.tier > 0) this.collapseTiers(0.05);
  }
  setStance(stance, animated = true, _p = null, fast = false) {   // fast: the swap's tear / join instant
    this.stance = stance;
    if (stance === 'dual') this.tier = 0;
    const bz = this.baseTier >= 1; const dualOn = bz ? ['BR', 'BL'] : ['R1', 'L1'], dualOff = bz ? ['R1', 'L1'] : ['BR', 'BL'];
    const on = stance === 'dual' ? dualOn : ['GS0', 'GSL', 'GSR'];
    const off = stance === 'dual' ? ['GS0', 'GSL', 'GSR', 'GS1', 'GS2', ...dualOff] : ['R1', 'L1', 'BR', 'BL', 'GS1', 'GS2'];
    if (!animated) {
      for (const k of on) { this.state[k].v = this.state[k].target = 0; this.setDissolve(k, 0); }
      for (const k of off) { this.state[k].v = this.state[k].target = 1; this.setDissolve(k, 1); }
      this.tier = 0; if (stance === 'gs' && this.baseTier >= 1) this.setTier(this.baseTier);
      return;
    }
    if (fast) {   // a blink: the outgoing weapon flares and is gone, the incoming one is there, glowing hot, in ~0.1 s
      for (const k of off) { const st = this.state[k]; st.v = st.target = 1; this.setDissolve(k, 1); st.glow = 0; }   // gone on the frame of the join/tear (the flash covers it) - never seen mis-held
      for (const k of on) { this.fade(k, 0, 13); this.state[k].glow = 5; this.state[k].glowT = 0; }
      this.tier = 0; if (stance === 'gs' && this.baseTier >= 1) this.setTier(this.baseTier);
      return;
    }
    if (stance === 'gs') {
      // dual -> greatsword: blades flare and dissolve as the greatsword phases in around them
      for (const k of ['R1', 'L1', 'BR', 'BL']) { this.fade(k, 1, 4.5); this.state[k].glowT = 1.5; }
      this.fade('GSL', 0, 9); this.fade('GSR', 0, 9); this.fade('GS0', 0, 3.2); this.state.GS0.glow = 2.5; this.state.GS0.glowT = 0;
    } else {
      for (const k of ['GS0', 'GS1', 'GS2']) { this.fade(k, 1, 3.5); this.state[k].glow = 2; this.state[k].glowT = 0; }
      this.fade('GSL', 1, 6); this.fade('GSR', 1, 6);
      for (const k of dualOn) { this.fade(k, 0, 5); this.state[k].glow = 2; this.state[k].glowT = 0; }
      for (const k of dualOff) this.fade(k, 1, 6);
    }
    this.tier = 0;
    if (stance === 'gs' && this.baseTier >= 1) this.setTier(this.baseTier);   // Berserk: the greatsword forms directly in its 2nd phase
  }
  setTier(t) {
    this.tier = t;
    if (t >= 1) { this.fade('GS1', 0, 2.2); this.state.GS1.glow = 3; this.state.GS1.glowT = 0.4; }
    if (t >= 2) { this.fade('GS2', 0, 2.0); this.state.GS2.glow = 3.5; this.state.GS2.glowT = 0.5; }
    this.state.GS0.glow = 1.5 + t; this.state.GS0.glowT = 0.3 * t;
  }
  scheduleTierReset(delay) { if (this.tier > 0) this.tierResetT = delay; }
  // large blades vanish (fast dissolve) and the greatsword returns to its base state
  collapseTiers(delay = 0.05) {
    this.tierResetT = Math.max(0.0001, delay);
  }
  chargeGlow(t) { // pulse the authored glow maps while charging
    const p = 0.6 + Math.min(1, t / 1.6) * 1.4 + Math.sin(t * 14) * 0.25;
    for (const k of ['GS0', 'GS1', 'GS2', 'GSL', 'GSR']) this.state[k].glowT = p;
  }
  // point where the active blade tip meets the ground (for impact effects)
  tipGroundPoint(world) {
    const b = this.bladeSamples(9)[0]; let best = b.pts[b.pts.length - 1].clone(), bestY = 1e9;
    for (const p of b.pts) { const g = world.groundAt(p.x, p.z, p.y + 0.3).y; const dy = p.y - g; if (dy < bestY) { bestY = dy; best = p.clone(); best.y = g; } }
    return best;
  }
  update(dt) {
    this.updateHumanStow(dt);
    if (this.deathDrop && this.deathDrop.holding()) return;   // dead: weapon fades / glows freeze (deathdrop.js)
    this.updateRev(dt);
    if (this.tierResetT > 0) { this.tierResetT -= dt; if (this.tierResetT <= 0) {
      const bt = this.stance === 'gs' ? this.baseTier : 0;
      if (bt < 1) this.fade('GS1', 1, 6); this.fade('GS2', 1, 6); this.state.GS1.glow = 3; this.state.GS2.glow = 3; this.state.GS1.glowT = bt >= 1 ? 0.5 : 0; this.state.GS2.glowT = 0;
      for (const k of ['GS0', 'GSL', 'GSR']) this.state[k].glowT = 0; this.tier = bt; } }
    for (const [k, s] of Object.entries(this.state)) {
      if (s.v !== s.target) { const d = s.target - s.v; const st = s.speed * dt; s.v = Math.abs(d) < st ? s.target : s.v + Math.sign(d) * st; this.setDissolve(k, s.v); }
      s.glow += (s.glowT - s.glow) * Math.min(1, dt * 3);
      this.mat(k).emissiveIntensity = Math.max(0, s.glow) * 2.2;
      for (const o of this.hitems[k]) if (o.material.emissiveMap) o.material.emissiveIntensity = 2.0 + Math.max(0, s.glow) * 0.6;   // Worldcutter: its authored glow, swelling with the charge
    }
  }
  // blade sample points (world) per active weapon: [hilt..tip]
  bladeSamples(n = 7, gsLen = null) {   // gsLen: the greatsword's length at a given tier (it keeps the tier it struck with)
    const out = [];
    if (this.deathDrop && this.deathDrop.released) { const s = this.deathDrop.samples(n); if (s) return s; }
    const add = (hand, len0, len1, key) => {
      const pts = []; for (let i = 0; i < n; i++) pts.push(new THREE.Vector3(0, len0 + (len1 - len0) * i / (n - 1), 0).applyMatrix4(hand.matrixWorld));
      out.push({ key, pts, width: key === 'gs' ? 1 : 0.7 });
    };
    // human: Commander Sword / Falchion tips at 1.04 m, Montante 1.42 m, Worldcutter core 1.90 m / full 3.09 m
    if (this.stance === 'dual') { const L = this.human ? 1.04 * 0.8 : this.baseTier >= 1 ? 1.42 : 1.16, L0 = this.human ? 0.1 : 0.12; add(this.handR, L0, L, 'r'); add(this.handL, L0, L, 'l'); }   // (human one-handers at 80 %)
    else { const len = gsLen ?? this.gsLen(this.tier); add(this.handR, 0.15, len, 'gs'); }
    return out;
  }
  gsLen(tier) { const t = Math.min(2, tier | 0); return (this.human ? [1.42, 1.9, 3.09] : [1.42, 2.05, 2.7])[t]; }   // greatsword reach per World Splitter tier
  bladeSegments() { return this.bladeSamples(2).map((b) => [b.pts[0], b.pts[1]]); }
}
