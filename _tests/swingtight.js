// swingtight: bone (ghostflame) strike trails - Ascend, then light, light, heavy swings filmed in slow motion
// (stills every ~50 ms of game time for 1.1 s per swing) from the gameplay camera, to judge trail length / size / linger
export default async function (T) {
  const { G, sleep, frame, cap, log, perf } = T;
  const A = G.ascend, P = G.player, R = G.rig, I = G.input;
  const view = () => { R.yaw = P.yaw + 0.5; R.dist = 4.8; R.pitch = 0.32; R.recenterT = 0; };
  A.start(); while (A.active) await frame(); for (let i = 0; i < 90; i++) { view(); await frame(); }
  await log('form', P.human ? 'human' : 'bone', 'berserk', !!P.berserk);
  const click = async (b) => { I.mouseBtn.add(b); I.mlatch.add(b); await frame(); await frame(); I.mouseBtn.delete(b); };
  const film = async (tag, b) => {
    const S = 0.3; window.__timeScale = S; await click(b);
    let tg = 0, last = performance.now(), next = 0, n = 0;
    while (tg < 1.1) { view(); await frame(); const now = performance.now(); tg += (now - last) / 1000 * S; last = now;
      if (tg >= next) { await cap(`${tag}_${String(n).padStart(2, '0')}_${Math.round(tg * 1000)}ms`); n++; next += 0.05; last = performance.now(); } }
    window.__timeScale = 1; for (let i = 0; i < 80; i++) { view(); await frame(); }
  };
  await film('L1', 0); await film('L2', 0); await film('H', 2);
  await log('perf', await perf(1.5));
}
