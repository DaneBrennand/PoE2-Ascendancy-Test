// phone (24 Dec 13:03): the phone profile (?mobile) at a phone-sized window - loads, touch overlay present, quality
// settings applied; a scripted stick push + a Light button tap through the virtual pad; screenshots
export default async function (T) {
  const { G, sleep, frame, log } = T; const P = G.player;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  await sleep(2.0);
  const el = G.renderer.domElement, tc = document.getElementById('touch');
  await log(`window ${innerWidth}x${innerHeight} dpr ${devicePixelRatio} canvas ${el.width}x${el.height} pr ${G.renderer.getPixelRatio()} touch ${!!tc} shadow ${G.sun ? G.sun.shadow.mapSize.x : '?'}`);
  const shot = (name) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null; el.toBlob((b) => fetch(`/cap?run=${encodeURIComponent(T.run)}&name=${name}.jpg`, { method: 'POST', body: b }).then(res, res), 'image/jpeg', 0.85); }; });
  await shot('idle');
  // touch: a stick push up-right from the left half, then a Light tap
  const ev = (type, id, x, y, target) => { const t = new Touch({ identifier: id, target, clientX: x, clientY: y }); target.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true })); };
  if (tc) {
    const x0 = innerWidth * 0.2, y0 = innerHeight * 0.7; ev('touchstart', 1, x0, y0, tc);
    for (let i = 1; i <= 10; i++) { ev('touchmove', 1, x0 + i * 4, y0 - i * 5, tc); await frame(); }
    await sleep(1.0); await log('after stick: speed ' + P.speed.toFixed(2) + ' device ' + G.input.device); await shot('moving');
    ev('touchend', 1, x0 + 40, y0 - 50, tc);
    const b = [...tc.querySelectorAll('.tb')].find((e) => e.textContent === 'Light'); const r = b.getBoundingClientRect();
    ev('touchstart', 2, r.left + r.width / 2, r.top + r.height / 2, tc); await sleep(0.12); ev('touchend', 2, r.left + r.width / 2, r.top + r.height / 2, tc);
    await sleep(0.25); await log('after Light: action ' + (P.action ? P.action.key : '-')); await shot('attack');
    // look drag on the right
    ev('touchstart', 3, innerWidth * 0.6, innerHeight * 0.4, tc); const y0c = G.rig.yaw; for (let i = 1; i <= 10; i++) { ev('touchmove', 3, innerWidth * 0.6 + i * 12, innerHeight * 0.4, tc); await frame(); } ev('touchend', 3, innerWidth * 0.72, innerHeight * 0.4, tc);
    await log('look drag: camera yaw change ' + (G.rig.yaw - y0c).toFixed(2));
  }
  let n = 0, t0 = performance.now(); while (performance.now() - t0 < 3000) { await frame(); n++; } await log('fps here ~' + (n / 3).toFixed(0));
}
