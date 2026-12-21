// contact3: (c) the contact sounds really play (audio.log during a wall strike and a floor grind), (a) the Sanctum
// pillar's single curved stroke - gameplay camera looking at the struck face, then a lit close-up (test lamp), (d) the
// stairs mark from a gameplay camera off to the side, so the character doesn't cover it
import { lib } from './contact2_lib.js';
export default async function (T) {
  const { G, sleep, frame, cap, log } = T; const P = G.player, C = G.contact, A = G.audio; const L = lib(T);
  await L.form('h');
  A.log = [];
  await log('audio ok', A.ok, 'ctx', A.ctx && A.ctx.state, 'has clang', A.has('blade_clang_stone'), 'has scrape', A.has('blade_scrape'));
  const strike = async (tag, S, move, x, z, yaw) => {
    await L.stance(S); L.tp(x, z, yaw, yaw + Math.PI); await sleep(0.6);
    const l0 = C.log.length, a0 = A.log.length; P.startAction(move); const a = P.action;
    let vmax = 0; for (let f = 0; f < 600 && P.action === a; f++) { await frame(); vmax = Math.max(vmax, A.voices.filter((v) => /^blade_/.test(v.name)).length); }
    await log(tag, 'contacts', JSON.stringify(C.log.slice(l0).map((e) => [e.hard, e.p, e.n])), 'audio', JSON.stringify(A.log.slice(a0).filter((e) => /blade_/.test(e[1]))), 'blade voices max', vmax, 'ctx', A.ctx && A.ctx.state);
    return C.log.slice(l0);
  };
  await strike('wall', 'dual', 'dual/light_a', 11, 37.2, Math.PI);
  await strike('floor', 'gs', 'gs/lacerate', -24, 30, 0);
  // stairs: camera off to the side and high (camera offset = (sin yaw, cos yaw))
  const es = await strike('stairs', 'dual', 'dual/light_b', -24, 9.4, Math.PI);
  await sleep(0.6); L.tp(-24, 9.4, Math.PI, Math.PI / 2 + 0.35, 0.55, 4.75); await sleep(1.0); await cap('stairs_side');
  L.tp(-24, 9.4, Math.PI, -Math.PI / 2 - 0.35, 0.55, 4.75); await sleep(1.0); await cap('stairs_side2');
  // Sanctum pillar
  G.startWarp(); for (let i = 0; i < 40 && !(G.arena.active && +document.getElementById('veil').style.opacity < 0.05); i++) await sleep(0.5);
  if (G.boss) G.boss.update = () => {};
  const px = -24 + 25.2 - 1.75, pz = -58.6;
  const ep = await strike('pillar', 'gs', 'gs/light_a', px, pz, Math.PI / 2);
  await log('scuff slots', JSON.stringify(G.fx.cx.scorchField.slots.map((s, k) => s && s.scuff ? [k, !!s.cyl, +s.bend.toFixed(2), +G.fx.cx.scorchField.constructor && 0] : null).filter(Boolean)));
  if (ep.length) {
    const e = ep[0], n = e.n;
    await sleep(0.5); L.tp(px, pz, Math.PI / 2, Math.atan2(n[0], n[2]) - 0.5, 0.15, 4.2); await sleep(1.0); await cap('pillar_game');
    L.tp(px, pz, Math.PI / 2, Math.atan2(n[0], n[2]) + 0.5, 0.15, 4.2); await sleep(1.0); await cap('pillar_game2');
    const ph = G.photo; ph.enter(); ph.target.set(...e.p); ph.yaw = Math.atan2(n[0], n[2]) + 0.3; ph.pitch = 0.2; ph.dist = 1.4; ph.updateCamera();
    const Lm = C.lights[0].L; Lm.position.set(e.p[0] + n[0] * 1.0 + 0.3, e.p[1] + 0.6, e.p[2] + n[2] * 1.0); Lm.color.setRGB(1, 0.95, 0.88); Lm.distance = 5; Lm.intensity = 5;
    await sleep(0.5); await cap('pillar_close');
    ph.dist = 2.4; ph.updateCamera(); await sleep(0.3); await cap('pillar_close_wide');
    Lm.intensity = 0; ph.exit();
  }
  await log('audio log total', A.log.length);
}
