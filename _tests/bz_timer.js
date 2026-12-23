// bz_timer: hold-chain into Berserk, then log the timer every 0.5 s (no captures). Muted.
export default async function (T) {
  const { G, sleep, log } = T; const P = G.player, bz = G.bz, I = G.input, C = G.combat;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  C.grace = 99; await sleep(1.5);
  let hold = false; const up = I.update.bind(I); I.update = (dt) => { up(dt); if (hold) I.state.berserk = true; };
  bz.meter = 1; bz.ready = true; await sleep(0.5); hold = true; await sleep(0.65); hold = false;
  const t0 = performance.now();
  for (let i = 0; i < 40; i++) { await sleep(0.5); await log(((performance.now() - t0) / 1000).toFixed(1), 'human', P.human, 'active', bz.active, 'timer', (bz.timer || 0).toFixed(2), 'broken', bz.broken, 'action', P.action && P.action.key, 'hp', C.hp.toFixed(0)); if (i > 6 && !bz.active) break; }
}
