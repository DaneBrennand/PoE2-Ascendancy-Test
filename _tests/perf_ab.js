// perf_ab: A/B stills (run once on the live build, once on wt/perf): human spawn, bone close-up (AO / contact),
// Berserk with its fire volume (frozen time), temple wide view
export default async function (T) {
  const { G, sleep, frame, cap, log } = T; const Pl = G.player, bz = G.bz;
  const view = async (name, yawOff, pitch, dist, ty = 1.0) => {
    G.photo.enter(); const ph = document.getElementById('photo'); if (ph) ph.style.display = 'none';
    G.photo.target.set(Pl.pos.x, Pl.pos.y + ty, Pl.pos.z); G.photo.yaw = Pl.yaw + yawOff; G.photo.pitch = pitch; G.photo.dist = dist;
    for (let i = 0; i < 6; i++) await frame(); await cap(name); G.photo.exit(); await frame(); await frame(); };
  await sleep(1.5); await view('ab_human', 2.6, 0.25, 3.4);
  await view('ab_wide', 3.1, 0.12, 9.0, 1.6);
  G.char.setHuman(false); await sleep(1.5); await view('ab_bone', 2.4, 0.3, 2.8);
  bz.ready = true; bz.meter = 1; Pl.startAction(Pl.stance + '/berserk', { blendIn: 0.15 }); await sleep(4.5); bz.timer = 10;
  await view('ab_bz', 2.6, 0.2, 3.2); await view('ab_bz_low', 0.4, 0.05, 2.6, 0.8);
  await log('done');
}
