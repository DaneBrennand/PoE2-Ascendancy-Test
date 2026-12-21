// contact2 diag: the gs/lacerate finishing wave (bone form, then Berserk) - which source floods the screen: the wave's
// point light, its glow shell, its core, or bloom. Frozen at the same frame, each source toggled.
import { lib } from './contact2_lib.js';
export default async function (T) {
  const { G, sleep, frame, cap, lum, log } = T; const P = G.player; const L = lib(T); const cx = G.fx.cx;
  for (const f of ['b', 'z']) {
    await L.form(f); await L.stance('gs'); L.tp(-24, 30, 0, Math.PI - 0.9, 0.3, 4.2); await sleep(0.6);
    L.hold(true); P.startAction('gs/lacerate'); const a = P.action;
    for (let i = 0; i < 400 && a.t < 2.85; i++) await L.step();
    const w = cx.waves && cx.waves[cx.waves.length - 1]; const sl = w && w.slot;
    await log(f, 'a.t', a.t.toFixed(2), 'wave', !!w, sl ? 'light I ' + sl.light.intensity.toFixed(1) + ' dist ' + sl.light.distance.toFixed(1) + ' scale ' + sl.m.scale.x.toFixed(2) : '');
    const shot = async (tag) => { await frame(); await frame(); const l = await lum(); await cap(`d_${f}_${tag}`); await log(f, tag, 'lum', l.toFixed(1)); };
    await shot('all');
    if (sl) {
      const I = sl.light.intensity; sl.light.intensity = 0; await shot('nolight'); sl.light.intensity = I;
      sl.glow.visible = false; await shot('noglow'); sl.glow.visible = true;
      sl.m.visible = false; await shot('nowave'); sl.m.visible = true;
    }
    for (const nm of ['VolumetricLightPass', 'SSSPass']) { const vp = G.composer.passes.find((p) => p.constructor.name === nm); if (vp && vp.enabled) { vp.enabled = false; await shot('no' + nm); vp.enabled = true; } }
    const bp = G.composer.passes.find((p) => /bloom/i.test(p.constructor.name)); if (bp) { bp.enabled = false; await shot('nobloom'); bp.enabled = true; }
    await log(f, 'passes', G.composer.passes.map((p) => p.constructor.name + (p.enabled ? '' : '(off)')).join(','));
    L.hold(false); for (let i = 0; i < 200 && P.action === a; i++) await frame(); await sleep(0.5);
  }
}
