// smoke: spawn view at native res, frame timing, camera orbit with per-step brightness (lighting pops), a short walk
export default async function (T) {
  const { G, sleep, cap, lum, perf, log, key } = T;
  await log('loadT', JSON.stringify(window.__loadT || {}));
  await log('canvas', G.renderer.domElement.width + 'x' + G.renderer.domElement.height, 'dpr', devicePixelRatio, 'pr', G.renderer.getPixelRatio(), 'window', innerWidth + 'x' + innerHeight);
  await log('programs start', G.renderer.info.programs.length);
  await sleep(1.5); await cap('00_spawn');
  await log('perf idle', await perf(3));
  const L = [];
  for (let i = 0; i < 48; i++) { G.input.mouseDX += 7.5 / 0.0022 * Math.PI / 180; await T.frame(); L.push(+(await lum()).toFixed(1)); if (i % 12 === 0) await cap('orbit_' + String(i).padStart(2, '0')); }
  await log('orbit lum (7.5 deg steps)', L);
  key('KeyW'); await sleep(2.5); await cap('10_walk'); key('KeyW', false);
  await log('perf walk', await perf(2));
  await log('programs end', G.renderer.info.programs.length);
}
