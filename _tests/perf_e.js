// perf_e: what makes the main RenderPass ~1.5 ms more expensive in Berserk than in bone form? hide each object that is
// visible in Berserk idle but not in bone idle (grouped by top-level ancestor) and measure the main pass GPU time
import { installProf, helpers, report } from './perf_lib.js';
export default async function (T) {
  const { G, sleep, log } = T; const P = installProf(T), H = helpers(T), Pl = G.player, bz = G.bz;
  if (Pl.human) { G.char.setHuman(false); await sleep(1); }
  await sleep(1);
  const visSet = () => { const s = new Set(); G.scene.traverseVisible((o) => { if (o.isMesh || o.isPoints || o.isLine || o.isSprite) s.add(o); }); return s; };
  const b0 = visSet(); const st0 = await P.measure(2); await log('bone main', st0.gpu['01_RenderPass'], 'refl', st0.gpu['blood.refl'] || 0, 'avg', st0.avg);
  bz.ready = true; bz.meter = 1; Pl.startAction(Pl.stance + '/berserk', { blendIn: 0.15 }); await sleep(4);
  const keep = () => { if (bz.active) bz.timer = 10; }; keep();
  const b1 = visSet(); const extra = [...b1].filter((o) => !b0.has(o));
  const desc = (o) => `${o.name || o.type}[${o.material && (o.material.name || o.material.type)}${o.material && o.material.transparent ? ',T' : ''}${o.geometry ? ',' + ((o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 | 0) + 'tri' : ''}]`;
  await log('extra visible in Berserk:', extra.length, extra.map(desc).join(' '));
  const base = await P.measure(2, keep); await report(T, P, 'bz_idle_base', base);
  const res = [];
  for (const o of extra) { o.visible = false; const s = await P.measure(1.2, () => { keep(); o.visible = false; }); o.visible = true; res.push([desc(o), +(base.gpu['01_RenderPass'] - s.gpu['01_RenderPass']).toFixed(2), +(base.gpuAvg - s.gpuAvg).toFixed(2), +(base.cpuAvg - s.cpuAvg).toFixed(2)]); }
  res.sort((a, b) => b[2] - a[2]); for (const r of res) await log('HIDE', r[0], 'mainGPU-', r[1], 'totGPU-', r[2], 'cpu-', r[3]);
  for (const o of extra) o.visible = false; const sAll = await P.measure(1.5, () => { keep(); for (const o of extra) o.visible = false; }); for (const o of extra) o.visible = true;
  await report(T, P, 'bz_idle_all_extra_hidden', sAll);
  G.blood.reflEveryFrame = true; await report(T, P, 'bz_idle_reflall', await P.measure(2, keep)); G.blood.reflEveryFrame = false;
  await report(T, P, 'bz_idle_refl2', await P.measure(2, keep));
}
