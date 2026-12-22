// rules_bz: the Berserk notch rules (user 23 Dec 10:25) driven directly: bone form hits cost notches (any size), the
// energy shield first, empty meter -> health; Berserk: hits cost notches, health only burns; burning out -> human 1 HP.
export default async function (T) {
  const { G, THREE, sleep, log } = T; const C = G.combat, P = G.player, bz = G.bz;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const from = () => P.pos.clone().add(new THREE.Vector3(0, 0, 2));
  const hit = async (d, tag) => { C.grace = 0; C.staggerLock = 9; C.stunnedT = 0; C.stun = 0; C.playerHit(d, from(), {}); await log(tag, 'dmg', d, '| hp', C.hp.toFixed(0), 'es', C.es.toFixed(0), 'notches', (bz.meter * 12).toFixed(2), 'bzTimer', bz.timer.toFixed(2), 'ready', bz.ready, 'active', bz.active, 'human', P.human); await sleep(0.1); };
  G.char.setHuman(false); P.human = false; await sleep(1.0);
  C.hp = 1000; C.hpChip = 1000; C.es = 0; C.esDelay = 99; bz.meter = 6 / 12; bz.ready = false;
  await hit(5, 'bone, 6 notches, tiny hit'); await hit(1e7, 'bone, huge hit');
  C.es = 300; C.esDelay = 99; await hit(100, 'bone, shield 300, 100 hit'); await hit(250, 'bone, shield 200, 250 hit (breaks through)');
  bz.meter = 0; C.es = 0; await hit(120, 'bone, meter empty, 120 hit');
  // Berserk
  bz.meter = 1; bz.ready = true; P.action = null; bz.toggle(P); C.hp = 1000; await sleep(0.2);
  await log('berserk on: timer', bz.timer.toFixed(2), 'hp', C.hp.toFixed(0));
  await hit(5, 'berserk, hit'); await hit(1e6, 'berserk, huge hit');
  const t0 = bz.timer; await sleep(2.0); await log('berserk 2 s idle drain', t0.toFixed(2), '->', bz.timer.toFixed(2), 'hp', C.hp.toFixed(0));
  // burn to death: health down to a sliver, keep it alive with notches
  bz.timer = 12; C.hp = 20; await sleep(1.6);
  await log('burnt out +0.3s: human', P.human, 'hp', C.hp.toFixed(1), 'berserk', bz.active, 'dead', C.dead, 'action', P.action && P.action.key, 'reverting', !!G.ascend?.reverting);
  await T.cap && T.cap('burnout_revert_a'); await sleep(0.8); await T.cap && T.cap('burnout_revert_b'); await sleep(2.5);
  await log('burnt out +3.6s: human', P.human, 'hp', C.hp.toFixed(1), 'action', P.action && P.action.key);
}
