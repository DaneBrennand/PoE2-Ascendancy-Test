// perf_g: A/B stills at gameplay distance (photo mode freezes time; same framing every build): human, bone, Berserk idle, Berserk after dummy hits (blood pools / mirror)
export default async function (T) {
  const { G, sleep, frame, cap, log } = T; const Pl = G.player, bz = G.bz;
  const view = async (name, yawOff, pitch, dist, ty = 1.0) => {
    G.photo.enter(); const ph = document.getElementById('photo'); if (ph) ph.style.display = 'none';
    G.photo.target.set(Pl.pos.x, Pl.pos.y + ty, Pl.pos.z); G.photo.yaw = Pl.yaw + yawOff; G.photo.pitch = pitch; G.photo.dist = dist;
    for (let i = 0; i < 8; i++) await frame(); await cap(name); G.photo.exit(); await frame(); await frame(); };
  const p0 = G.renderer.info.programs.length;
  await sleep(1.5); await view('g_human', 2.8, 0.42, 6.5);
  G.char.setHuman(false); await sleep(1.5); await view('g_bone', 2.8, 0.42, 6.5);
  bz.ready = true; bz.meter = 1; Pl.startAction(Pl.stance + '/berserk', { blendIn: 0.15 }); await sleep(4.5); bz.timer = 10;
  await view('g_bz', 2.8, 0.42, 6.5);
  const d = G.world.dummies[0].group.position; Pl.pos.set(d.x, Pl.pos.y, d.z + 1.4); Pl.group.position.copy(Pl.pos);
  Pl.yaw = Math.atan2(d.x - Pl.pos.x, d.z - Pl.pos.z); await sleep(0.6);
  const I = G.input; for (let i = 0; i < 14; i++) { bz.timer = 10; I.mouseBtn.add(0); I.mlatch.add(0); await sleep(0.06); I.mouseBtn.delete(0); await sleep(0.3); }
  await sleep(1.0); bz.timer = 10; await view('g_bz_dummy', 1.2, 0.5, 6.0);
  await log('programs start', p0, 'end', G.renderer.info.programs.length);
}
