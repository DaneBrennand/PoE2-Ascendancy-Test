// icons: HUD skill icons in human / bone / Berserk, both stances; composite (game + HUD canvas) + HUD-only captures
export default async function (T) {
  const { G, sleep, frame, log, key, run } = T;
  const H = G.hud.frame, F = H.f, P = G.player;
  const up = (name, c, type = 'image/jpeg') => new Promise((res) => c.toBlob((b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${name}`, { method: 'POST', body: b }).then(res, res), type, 0.92));
  const shot = (n) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null;
    F.render();
    const dpr = devicePixelRatio, c = document.createElement('canvas'); c.width = innerWidth * dpr; c.height = innerHeight * dpr; const g = c.getContext('2d');
    for (const cv of [G.renderer.domElement, F.canvas]) { const r = cv.getBoundingClientRect(); g.drawImage(cv, r.left * dpr, r.top * dpr, r.width * dpr, r.height * dpr); }
    const r = F.canvas.getBoundingClientRect(), h = document.createElement('canvas'); h.width = F.canvas.width; h.height = F.canvas.height;
    const hg = h.getContext('2d'); hg.drawImage(G.renderer.domElement, r.left * dpr, r.top * dpr, r.width * dpr, r.height * dpr, 0, 0, h.width, h.height); hg.drawImage(F.canvas, 0, 0);
    Promise.all([up(n + '.jpg', c), up(n + '_hud.png', h, 'image/png')]).then(res); }; });
  const icons = () => H.slots.filter((s) => s.icon && /^(lb|lt|a|x|b|y|rb|rt)$/.test(s.id)).map((s) => s.id + ':' + s.icon).join(' ');
  const info = () => `hudTex ${F.r.info.memory.textures} hudProg ${F.r.info.programs.length} mainProg ${G.renderer.info.programs.length}`;
  await sleep(2.0);
  await log('start human', P.human, 'stance', P.stance, info());
  const swap = async () => { key('KeyF'); await sleep(0.12); key('KeyF', false); await sleep(1.6); };
  const both = async (tag) => {
    await sleep(0.6); await log(tag, P.stance, icons(), info()); await shot(tag + '_' + P.stance);
    await swap(); await log(tag, P.stance, icons(), info()); await shot(tag + '_' + P.stance);
    await swap();
  };
  if (!P.human) { G.char.setHuman(true); P.human = true; }
  await both('1human');
  G.char.setHuman(false); P.human = false; await sleep(1.0);
  await both('2bone');
  G.bz.meter = 1; G.bz.ready = true; key('KeyV'); await sleep(0.12); key('KeyV', false);
  for (let i = 0; i < 40 && !G.bz.active; i++) await sleep(0.25);
  await sleep(2.0); await log('bz active', G.bz.active);
  await both('3bz');
  // modifier held (Sword Arts): rb / rt show their execute / splitter variants
  P.modifier = true; await frame(); await log('mod', icons()); await shot('4bz_mod'); P.modifier = false;
  await log('end', info(), 'tex textures total main', G.renderer.info.memory.textures);
}
