// shader programs created during play (motion blur on), with no test-owned materials in the scene
export default async function (T) {
  const { G, sleep, frame, log, key } = T;
  const { player: P, renderer: R, ascend: A, bz } = G;
  await sleep(1); A.start(); while (A.active) await frame(); await sleep(3);
  const k0 = new Set(R.info.programs.map((p) => p.cacheKey));
  const run = async () => { P.startAction('dual/light_a', { blendIn: 0.08 }); await sleep(1.5); key('KeyW'); await sleep(2); key('KeyW', false); P.jump(); await sleep(1.5); };
  await run(); bz.toggle(P); await sleep(6); await run();
  const nw = R.info.programs.filter((p) => !k0.has(p.cacheKey)).map((p) => p.name);
  await log('new programs during play', nw.length, JSON.stringify(nw));
}
