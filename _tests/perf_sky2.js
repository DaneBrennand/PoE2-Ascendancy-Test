// perf_sky2: which part of the new sky causes the periodic slow frames - count >20 ms frames over 240 frames with
// each part switched off in turn. Muted.
export default async function (T) {
  const { G, sleep, frame, log } = T;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  G.combat.grace = 99; await sleep(4.0);
  const slow = async () => { let n = 0, mx = 0, t = performance.now(); for (let i = 0; i < 240; i++) { await frame(); const n2 = performance.now(); const d = n2 - t; if (d > 20) n++; mx = Math.max(mx, d); t = n2; } return n + ' slow, max ' + mx.toFixed(0); };
  const S = G.sky, V = G.volLight; const pre = G.composer ? null : null;
  await log('all on', await slow());
  const up0 = S.update.bind(S); S.update = () => {}; await log('no sky.update', await slow()); S.update = up0;
  const rp = S.renderPre.bind(S); S.renderPre = () => {}; await log('no cloud/LUT pass', await slow()); S.renderPre = rp;
  const sh = V.shaft; V.shaft = 0; await log('no god rays', await slow()); V.shaft = sh;
  const { CLOUD_U } = await import('/wt/sk/src/sky.js').catch(() => ({})); 
  S.CU.uCloudShadow.value = 0; await log('no cloud shadow', await slow()); S.CU.uCloudShadow.value = 0.45;
  S.dome.visible = false; await log('no dome', await slow()); S.dome.visible = true;
  await log('all on again', await slow());
}
