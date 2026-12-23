// hum_wrist (20:56): the human basic sword swings in slow motion - is the wavy blade path in the clip data itself, in
// the key interpolation, or added by the procedural layers? For each light attack of the combo: the blade tip in
// character space sampled finely from the clip (as played: Catmull-Rom), at the raw 30 Hz keys, and with plain
// per-key slerp; plus the tip actually drawn in game (world) at 1/20 speed, and side-on captures
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const P = G.player, I = G.input; G.combat.grace = 99; await sleep(2.5);
  const iR = P.bones.indexOf(G.weapons.handR), tipLen = 1.04 * 0.8;
  const click = (b) => { I.mouseBtn.add(b); I.mlatch.add(b); setTimeout(() => I.mouseBtn.delete(b), 60); };
  const tipOf = (pose) => new THREE.Vector3(0, tipLen, 0).applyMatrix4(P.fkMatrix(pose, iR));
  const pose = P.P.tmp2, lin = new (pose.constructor)(pose.n);
  const r3 = (v) => [+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)];
  const sampleLin = (clip, time, out) => { const F = clip.frames, nj = clip.nj; let f = Math.min(Math.max(time * 30, 0), F - 1); const i1 = Math.floor(f), i2 = Math.min(F - 1, i1 + 1), w = f - i1;
    for (let j = 0; j < nj; j++) { for (let k = 0; k < 3; k++) out.t[j * 3 + k] = clip.T[(i1 * nj + j) * 3 + k] * (1 - w) + clip.T[(i2 * nj + j) * 3 + k] * w;
      const qa = new THREE.Quaternion().fromArray(clip.Q, (i1 * nj + j) * 4), qb = new THREE.Quaternion().fromArray(clip.Q, (i2 * nj + j) * 4); qa.normalize(); qb.normalize(); qa.slerp(qb, w); qa.toArray(out.q, j * 4); } return out; };
  const seen = new Set();
  for (let atk = 0; atk < 4; atk++) {
    window.__timeScale = 0.05; click(0);
    let a = null; for (let i = 0; i < 40 && !(a = P.action); i++) await frame();
    if (!a) { await log('no action'); break; }
    const key = a.key, clip = a.clip; const game = []; let shots = 0;
    // in game, slowed: the drawn tip (world) + the clip time each frame
    while (P.action === a) { await frame(); const w = new THREE.Vector3(0, tipLen, 0).applyMatrix4(G.weapons.handR.matrixWorld); game.push([+a.t.toFixed(4), ...r3(w)]);
      if (a.mv.hits && a.mv.hits[0] && shots < 3 && a.t > a.mv.hits[0][0] + shots * 0.06) { await cap(`${atk}_${key.replace(/\W/g, '_')}_${shots}`); shots++; }
      if (game.length > 900) break; }
    window.__timeScale = 1;
    if (!seen.has(key)) { seen.add(key);
      const dur = clip.dur, cat = [], keys = [], ln = [];
      for (let t = 0; t <= dur; t += 1 / 600) { cat.push([+t.toFixed(4), ...r3(tipOf(clip.sample(t, pose)))]); ln.push(r3(tipOf(sampleLin(clip, t, lin)))); }
      for (let f = 0; f < clip.frames; f++) keys.push(r3(tipOf(clip.sample(f / 30, pose))));
      await log('CLIP ' + JSON.stringify({ key, clip: clip.name, dur, hits: a.mv.hits, frames: clip.frames }));
      await log('CAT ' + JSON.stringify(cat)); await log('LIN ' + JSON.stringify(ln)); await log('KEYS ' + JSON.stringify(keys)); }
    await log('GAME ' + JSON.stringify({ key, game }));
    await sleep(0.3);
  }
  window.__timeScale = 1;
}
