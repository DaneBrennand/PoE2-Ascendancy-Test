// split_mana: bone-form World Splitter mana: start, each charge tier, the final blow; then a dry run (not enough for tier 2). Muted.
export default async function (T) {
  const { G, sleep, frame, log } = T; const P = G.player, C = G.combat;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  C.grace = 99; await sleep(1.0);
  G.ascend.start(); while (G.ascend.active) await frame(); await sleep(1.0);
  if (P.stance !== 'gs') { P.trySwap(); await sleep(1.8); }
  const origDown = P.input.down.bind(P.input); let hold = false; P.input.down = (b) => (b === 'heavy' ? hold : origDown(b));
  const run = async (tag, mana) => {
    C.mana = mana; C.manaDelay = 0; P.splitCd = 0; hold = true; const ok = P.startAction('gs/splitter', { btn: 'heavy' }); const a = P.action;
    await log(tag, 'start ok', ok, 'mana', mana, '->', C.mana.toFixed(1), 'boneForm', C.boneForm());
    let lastT = a && a.charge ? a.charge.tier : -1;
    for (let i = 0; i < 600 && P.action === a && a && !a.impactDone; i++) {
      if (a.charge.tier !== lastT) { await log('  tier', a.charge.tier, 'mana', C.mana.toFixed(1)); lastT = a.charge.tier; }
      if (a.charge.tier >= 2 && a.charge.time > 4.2) hold = false;
      await frame();
    }
    await log('  impact', a && a.impactDone, 'tier', a && a.charge && a.charge.tier, 'mana', C.mana.toFixed(1), 'released', a && a.charge && a.charge.released);
    hold = false; await sleep(2.0);
  };
  await run('full mana', 100);
  await run('dry (35 mana)', 35);
  await log('regen check: mana', C.mana.toFixed(1));
}
