// perf2_g: A/B stills at gameplay distance (photo mode freezes time; same framing every build): human, mid-Ascension,
// bone (blood from the Ascension on the floor -> mirror), World Splitter wall, Berserk, Berserk after dummy hits
export default async function (T) {
  const { G, sleep, frame, cap, log } = T; const Pl = G.player, bz = G.bz; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const view = async (name, yawOff, pitch, dist, ty = 1.0) => {
    G.photo.enter(); const ph = document.getElementById('photo'); if (ph) ph.style.display = 'none';
    G.photo.target.set(Pl.pos.x, Pl.pos.y + ty, Pl.pos.z); G.photo.yaw = Pl.yaw + yawOff; G.photo.pitch = pitch; G.photo.dist = dist;
    for (let i = 0; i < 8; i++) await frame(); await cap(name); G.photo.exit(); await frame(); await frame(); };
  const p0 = G.renderer.info.programs.length;
  await sleep(1.5); await view('g_human', 2.8, 0.42, 6.5);
  G.ascend.start(); await sleep(2.6); await view('g_ascend', 2.8, 0.3, 5.5);
  for (let i = 0; i < 80 && (G.ascend.active || Pl.action); i++) await sleep(0.1);
  await sleep(1); await view('g_bone', 2.8, 0.42, 6.5);
  if (Pl.stance !== 'gs') { Pl.trySwap(); await sleep(1.8); }
  const od = Pl.input.down.bind(Pl.input); let hold = true; Pl.input.down = (b) => (b === 'heavy' ? hold : od(b));
  Pl.startAction('gs/splitter', { btn: 'heavy' }); await sleep(2.5); hold = false; await sleep(1.2); await view('g_splitter', 0.5, 0.35, 8, 0.8); Pl.input.down = od;
  for (let i = 0; i < 60 && Pl.action; i++) await sleep(0.1); await sleep(2);
  bz.ready = true; bz.meter = 1; Pl.startAction(Pl.stance + '/berserk', { blendIn: 0.15 }); await sleep(4.5); bz.timer = 10;
  await view('g_bz', 2.8, 0.42, 6.5);
  const d = G.world.dummies[0].group.position; Pl.pos.set(d.x, Pl.pos.y, d.z + 1.4); Pl.group.position.copy(Pl.pos);
  Pl.yaw = Math.atan2(d.x - Pl.pos.x, d.z - Pl.pos.z); await sleep(0.6);
  const I = G.input; for (let i = 0; i < 14; i++) { bz.timer = 10; I.mouseBtn.add(0); I.mlatch.add(0); await sleep(0.06); I.mouseBtn.delete(0); await sleep(0.3); }
  await sleep(1.0); bz.timer = 10; await view('g_bz_dummy', 1.2, 0.5, 6.0);
  await log('programs start', p0, 'end', G.renderer.info.programs.length);
}
