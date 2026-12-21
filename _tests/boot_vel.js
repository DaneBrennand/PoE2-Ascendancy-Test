// boot_vel: what motion blur does to the static floor while walking at the display's real frame rate. Per frame:
// the game dt and the mean / max blur length (px) motion blur assigns to a strip of floor (velocity buffer readback).
// ?legacy=1 emulates the old camera gate (raw per-frame displacement) for the A/B.
export default async function (T) {
  const { G, sleep, log, key } = T;
  const P = new URLSearchParams(location.search); const legacy = P.get('legacy') === '1';
  const mb = G.mblur, cu = mb.combQuad.material.uniforms;
  if (legacy) { let s = 1, c = 1; Object.defineProperty(cu.uShutter, 'value', { get: () => 1, set: (v) => { s = v; } });
    Object.defineProperty(cu.uCamScale, 'value', { get: () => mb.cameraStrength * mb.scale, set: (v) => { c = v; } }); }
  await sleep(1.5);
  const r = G.renderer, rt = mb.velC; const W = rt.width, H = rt.height;
  const x0 = Math.floor(W * 0.05), y0 = Math.floor(H * +(P.get('y') || 0.3)), w = Math.floor(W * 0.25), h = 8; const buf = new Uint16Array(w * h * 4);
  const f16 = (u) => { const e = (u >> 10) & 31, m = u & 1023, s = u >> 15 ? -1 : 1; return e === 0 ? s * m * 5.96e-8 : e === 31 ? NaN : s * (1 + m / 1024) * Math.pow(2, e - 15); };
  const rows = [];
  const rec = () => { r.readRenderTargetPixels(rt, x0, y0, w, h, buf); let sum = 0, mx = 0, n = 0;
    let zs = 0; for (let i = 0; i < buf.length; i += 4) { const l = Math.hypot(f16(buf[i]), f16(buf[i + 1])); sum += l; mx = Math.max(mx, l); zs += f16(buf[i + 2]); n++; }
    rows.push([+(1000 / 60 / mb.scale).toFixed(1), +(sum / n).toFixed(2), +mx.toFixed(2), +(zs / n).toFixed(1)]);
    if (P.get('stall') && rows.length % 3 === 0) { const t = performance.now(); while (performance.now() - t < 22); }
    window.__afterRender = rows.length < 300 ? rec : null; };   // (stall: a hitch every 3rd frame)
  key('KeyW'); await sleep(1.0); window.__afterRender = rec; await sleep(2.0); window.__afterRender = null; key('KeyW', false);
  const on = rows.filter((q) => q[1] > 0.5).length;
  await log('legacy', legacy, 'frames', rows.length, 'frames with floor blur > 0.5 px', on, 'mean blur px', +(rows.reduce((a, q) => a + q[1], 0) / rows.length).toFixed(2));
  await log('rows dt_ms:meanBlurPx:maxBlurPx:dist_m', rows.slice(0, 120).map((q) => q.join(':')).join(' '));
}
