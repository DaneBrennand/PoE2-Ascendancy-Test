// hum_wrist3: the swing smoothing (src/swingsmooth.js) applied to the light attacks' blade: played tip vs corrected tip
// (character space, 300 Hz) for a plot
import { buildSwingPath, swingTip } from '../src/swingsmooth.js';
export default async function (T) {
  const { G, THREE, sleep, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const P = G.player; await sleep(2);
  const pose = P.P.tmp2, hp = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), L = 0.83, tgt = new THREE.Vector3();
  const r3 = (v) => [+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)];
  for (const key of ['light_a', 'light_b']) for (const [side, hand] of [['r', G.weapons.handR], ['l', G.weapons.handL]]) {
    const clip = P.clip(key, 'dual'), ix = P.bones.indexOf(hand); const tips = [];
    for (let f = 0; f < clip.frames; f++) { clip.sample(f / 30, pose); P.fkMatrix(pose, ix).decompose(hp, q, sc); tips.push(new THREE.Vector3(0, L, 0).applyQuaternion(q).add(hp)); }
    for (const sigma of [1.0, 1.5]) {
      const S = buildSwingPath(tips, { sigma }); if (!S) { await log('no swing', key, side); continue; }
      const played = [], fixed = [], wt = [];
      for (let t = 0; t <= clip.dur; t += 1 / 300) { clip.sample(t, pose); P.fkMatrix(pose, ix).decompose(hp, q, sc); const tip = new THREE.Vector3(0, L, 0).applyQuaternion(q).add(hp); played.push(r3(tip));
        const w = swingTip(S, t, tgt); const d0 = tip.clone().sub(hp).normalize(), d1 = tgt.clone().sub(hp).normalize(); const d = d0.lerp(d1, w).normalize(); fixed.push(r3(hp.clone().addScaledVector(d, L))); wt.push(+w.toFixed(2)); }
      await log('S ' + JSON.stringify({ key, side, sigma, played, fixed, wt, keys: tips.map(r3) }));
    }
  }
}
