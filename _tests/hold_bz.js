// hold_bz: human + Berserk ready: hold D-up 0.7 s -> ascension, then straight into Berserk; tap -> plain ascension. Muted.
export default async function (T) {
  const { G, sleep, frame, log } = T; const P = G.player, bz = G.bz, I = G.input, C = G.combat;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  C.grace = 99; await sleep(1.5);
  let hold = false; const up = I.update.bind(I); I.update = (dt) => { up(dt); if (hold) I.state.berserk = true; };
  const st = (tag) => log(tag, '| human', P.human, 'ready', bz.ready, 'active', bz.active, 'action', P.action && P.action.key, 'ascend', G.ascend.active);
  bz.meter = 1; bz.ready = true; await sleep(0.5); await st('start');
  hold = true; await sleep(0.3); await st('held 0.3 s'); await sleep(0.4); await st('held 0.7 s'); hold = false;
  for (let i = 0; i < 14; i++) { await sleep(0.5); await st('+' + ((i + 1) * 0.5).toFixed(1)); if (bz.active && !(P.action && /berserk/.test(P.action.key))) break; }
  // back to human for the tap test
  bz.reset(); bz.meter = 1; bz.ready = true; await sleep(1); G.ascend.revert(); await sleep(4); await st('reverted');
  bz.meter = 1; bz.ready = true; hold = true; await frame(); await frame(); await frame(); hold = false; await sleep(0.3); await st('tap +0.3');
  await sleep(5); await st('tap +5.3');
}
