// boss_snaps (23:36): a fine-tooth comb over the Arbiter's motion. Every move forced in turn (then the AI on its own
// for a while in each phase) while a scripted player circles him at a walking pace. Per 1/60 s step, for a set of body
// bones (world space): the second difference |p(t) - 2p(t-1) + p(t-2)| - a pop / snap shows as a spike far above the
// motion around it; also his yaw rate, root position jumps, clip changes. Logs every event above threshold with the
// clip, clip time and act, plus per-move maxima.
import { lib } from './boss2_lib.js';
export default async function (T) {
  const { G, THREE, sleep, log } = T; const L = lib(T), P = G.player;
  await L.warp(); L.god(true); const B = L.B = G.boss; await sleep(1.0);
  const C = L.C, M = B.model;
  const bones = ['hip_jntBnd', 'spine_2_jntBnd', 'head_jntBnd', 'L_wrist_jntBnd', 'R_wrist_jntBnd', 'L_ankle_jntBnd', 'R_ankle_jntBnd', 'WNG_L_wing_tip_1_jntBnd', 'WNG_R_wing_tip_1_jntBnd', 'WNG_L_wing_wrist_jntBnd', 'WNG_R_wing_wrist_jntBnd', 'WPN_root_jntBnd'].filter((n) => M.B(n));
  const hist = bones.map(() => []); const ev = []; const per = {};
  const only = (new URLSearchParams(location.search).get('keys') || '').split(',').filter(Boolean);
  const keys = only.length ? only : ['intro', 'thrust', 'sweep', 'swoop', 'heaven', 'ire', 'orbs', 'spell', 'grand', 'aThrust', 'aSweep', 'aCombo', 'aHeaven', 'aNova', 'blink', 'live1', 'live2', 'phase'];
  let a = 0; const v = new THREE.Vector3();
  let prevYaw = B.yaw, prevPos = B.pos.clone(), prevClip = '', step = 0;
  const record = (key) => {
    const clip = M.cur ? M.cur.name : '-', ct = M.cur ? +M.cur.t.toFixed(3) : 0, act = B.act ? B.act.key : B.state;
    const pm = per[key] || (per[key] = { acc: 0, accAt: '', yaw: 0, yawAt: '', pos: 0, posAt: '' });
    bones.forEach((n, i) => {
      M.bonePos(n, v); const h = hist[i]; h.push(v.clone()); if (h.length > 3) h.shift();
      if (h.length === 3 && M.root.visible) {
        const acc = h[2].clone().sub(h[1]).sub(h[1].clone().sub(h[0])).length();
        if (acc > pm.acc) { pm.acc = +acc.toFixed(3); pm.accAt = `${n} ${clip}@${ct}`; }
        if (acc > 0.06) ev.push(['acc', key, n, +acc.toFixed(3), clip, ct, act, step]);
      }
    });
    const yr = Math.abs(Math.atan2(Math.sin(B.yaw - prevYaw), Math.cos(B.yaw - prevYaw))) * 60; prevYaw = B.yaw;
    if (yr > pm.yaw) { pm.yaw = +yr.toFixed(2); pm.yawAt = `${clip}@${ct} ${act}`; }
    if (yr > 7) ev.push(['yaw', key, '', +yr.toFixed(2), clip, ct, act, step]);
    const pj = B.pos.distanceTo(prevPos); prevPos.copy(B.pos);
    if (pj > pm.pos) { pm.pos = +pj.toFixed(3); pm.posAt = `${clip}@${ct} ${act}`; }
    if (pj > 0.25) ev.push(['pos', key, '', +pj.toFixed(3), clip, ct, act, step]);
    if (clip !== prevClip) { ev.push(['clip', key, prevClip + '>' + clip, 0, clip, ct, act, step]); prevClip = clip; }
  };
  const movePlayer = (dt, r = 5, sp = 2.6) => {
    const rel = P.pos.clone().sub(B.pos).setY(0); a = Math.atan2(rel.x, rel.z) + sp / r * dt;
    const want = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(r).add(B.pos);
    const dc = want.clone().sub(C).setY(0); if (dc.length() > 20) want.copy(C).add(dc.setLength(20));
    const pv = want.clone().sub(P.pos).divideScalar(Math.max(dt, 1e-4)); L.place(want.x, want.z, Math.atan2(-rel.x, -rel.z)); P.vel.copy(pv).setY(0);
  };
  for (const key of keys) {
    for (const h of hist) h.length = 0;
    if (key === 'intro') { B.reset(); B.phase = 1; L.place(C.x, C.z + 6, Math.PI); for (let n = 0; n < 60 * 6; n++) { await L.step(1); step++; record(key); } continue; }
    if (key === 'phase') { B.force('thrust'); B.act = null; B.phase = 1; B.hp = B.maxHp * 0.56; B.state = 'neutral'; B.startPhase(); for (let n = 0; n < 60 * 7; n++) { movePlayer(1 / 60, 7, 1.5); await L.step(1); step++; record(key); } continue; }
    const live = key.startsWith('live');
    B.phase = live ? +key.slice(4) : (['aThrust', 'aSweep', 'aCombo', 'aHeaven', 'aNova', 'blink'].includes(key) ? 2 : 1);
    B.pos.set(C.x, C.y, C.z - 2); B.yaw = 0; B.hover = 0;
    const far = ['swoop', 'heaven', 'aHeaven', 'blink', 'ire', 'orbs'].includes(key);
    L.place(C.x, C.z + (far ? 7 : 2.5), Math.PI);
    if (live) { B.force('thrust'); B.act = null; B.state = 'neutral'; B.cd = {}; } else B.force(key);
    prevYaw = B.yaw; prevPos.copy(B.pos);
    let n = 0, quiet = 0, busy = false;
    while (n < 60 * (live ? 30 : 15)) {
      movePlayer((G.fx.hitstop > 0 ? 0.05 : 1) * (G.fx.post.slow > 0 ? 0.3 : 1) / 60, far ? 7 : 4, 2.2); await L.step(1); n++; step++; record(key);
      if (live) continue;
      const idle = !B.act && !B.ireS && !B._blink && B.state === 'neutral'; quiet = idle ? quiet + 1 : 0; if (!idle) busy = true;
      if (busy && quiet > 30) break;
    }
    B.act = null; B.ireS = null; B._blink = null; B.state = 'neutral'; B.hover = 0; B.model.root.visible = true;
  }
  await log('SNAPS ' + JSON.stringify({ per, ev: ev.filter((e) => e[0] !== 'clip' || true) }));
}
