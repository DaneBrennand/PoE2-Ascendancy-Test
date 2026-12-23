// hum_trail: the human light attacks' trails frozen just after each swing (photo mode), side and over-shoulder - to
// compare the smoothed swing with ?swingraw
export default async function (T) {
  const { G, sleep, frame, cap, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const P = G.player, I = G.input; G.combat.grace = 99; await sleep(2.5);
  const click = (b) => { I.mouseBtn.add(b); I.mlatch.add(b); setTimeout(() => I.mouseBtn.delete(b), 60); };
  for (let k = 0; k < 3; k++) {
    click(0); let a = null; for (let i = 0; i < 40 && !(a = P.action); i++) await frame(); if (!a) break;
    const h = a.mv.hits && a.mv.hits[0]; const tEnd = h ? h[1] + 0.03 : 0.7;
    while (P.action === a && a.t < tEnd) await frame();
    G.photo.enter(); await frame(); await frame(); await cap(`${k}_${a.key.replace(/\W/g, '_')}`); G.photo.exit(); await sleep(0.9);
  }
}
