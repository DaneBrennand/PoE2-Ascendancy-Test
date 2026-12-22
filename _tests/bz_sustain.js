// bz_sustain: Berserk in the test area - swinging every 0.6 s for 8 s (each swing counts as a landed hit), then idle 3 s. Muted.
export default async function (T) {
  const { G, sleep, log } = T; const C = G.combat, P = G.player, bz = G.bz;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  C.grace = 99; await sleep(1.0);
  for (let i = 0; i < 10; i++) P.onSwing(); await sleep(0.3);
  P.human = false; bz.active = true; bz.ready = false; bz.meter = 0; bz.timer = bz.DURATION; P.berserk = true; await sleep(0.2);
  await log('berserk on', bz.active, 'timer', bz.timer.toFixed(2), 'arenaRules', bz.arenaRules);
  const t0 = bz.timer;
  for (let i = 0; i < 14; i++) { P.onSwing(); await sleep(0.6); }
  await log('after 8.4 s of swinging: timer', t0.toFixed(2), '->', bz.timer.toFixed(2));
  const t1 = bz.timer; await sleep(3);
  await log('after 3 s idle: timer', t1.toFixed(2), '->', bz.timer.toFixed(2), 'active', bz.active);
}
