// hud_flare: (14:06) no red glow in bone form until Berserk is ready; ready = the red flare on the bar end. Was bz_hud: Berserk meter + HUD through the real flow in the test area: swings build it (human, then bone), D-up enters
// Berserk (the real move), the bar / D-up icon captured at each step; logs the state every step. Muted.
export default async function (T) {
  const { G, sleep, log, run } = T; const C = G.combat, P = G.player, H = G.hud, bz = G.bz;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const shot = (name) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null;
    const gc = G.renderer.domElement, s = gc.width / innerWidth, F = H.frame.f, r = F.el.getBoundingClientRect();
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = F.pxW; c.height = F.pxH;
    g.drawImage(gc, r.left * s, r.top * s, r.width * s, r.height * s, 0, 0, c.width, c.height); F.render(); g.drawImage(F.canvas, 0, 0);
    c.toBlob((b) => fetch(`/cap?run=${encodeURIComponent(run)}&name=${name}.jpg`, { method: 'POST', body: b }).then(res, res), 'image/jpeg', 0.9); }; });
  const S = H.frame.slots.find((s) => s.id === 'du').u, B = H.frame.hpBar.material.uniforms;
  const st = async (tag) => { await log(tag, '| human', P.human, 'meter', (bz.meter || 0).toFixed(3), 'ready', bz.ready, 'active', bz.active, 'timer', (bz.timer || 0).toFixed(2), 'arenaRules', bz.arenaRules,
    '| bar fill', B.fill.value.toFixed(3), 'icon fill', S.uFill.value.toFixed(3), 'icon', H.frame.slots.find((s) => s.id === 'du').icon, 'action', P.action && P.action.key); };
  C.grace = 99; await sleep(1.0); await st('start'); await shot('a_human_empty');
  G.char.setHuman(false); P.human = false; await sleep(0.6);
  for (let i = 0; i < 4; i++) { P.onSwing(); } await sleep(0.6); await st('bone, half meter'); await shot('b_bone_half');
  for (let i = 0; i < 12; i++) { P.onSwing(); } await sleep(1.2); await st('bone, full'); await shot('c_bone_ready');
  await sleep(0.7); await shot('c_bone_ready2');
}
