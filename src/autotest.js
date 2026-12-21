// Autotest mode (?autotest=<name>&run=<id>): runs _tests/<name>.js against the live game and sends frames / logs to the
// local test server (tools/testsrv.py). Used to test on the user's own GPU; inert unless the URL asks for it.
import * as THREE from 'three';
export async function runAutotest(name, run) {
  const post = (path, body) => fetch(`${path}?run=${encodeURIComponent(run)}${path === '/cap' ? '' : ''}`, { method: 'POST', body }).catch(() => {});
  const log = (...a) => post('/log', a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n');
  const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
  addEventListener('error', (e) => log('PAGE ERROR', e.message, (e.filename || '') + ':' + (e.lineno || '')));
  addEventListener('unhandledrejection', (e) => log('UNHANDLED', String(e.reason && e.reason.stack || e.reason)));
  const ce = console.error.bind(console);
  console.error = (...a) => { ce(...a); log('CONSOLE ERROR', String(a[0]).slice(0, 3000)); };
  const t0 = performance.now();
  // a test module may export boot(T): it runs right away (during the load), e.g. to record the curtain lifting
  let mod = null; try { mod = await import(`../_tests/${name}.js?v=${Date.now()}`); } catch (e) { await log('TEST FAIL import', String(e && e.stack || e)); await post('/done', 'done'); return; }
  if (mod.boot) { try { mod.boot({ THREE, sleep, log, run, post }); } catch (e) { log('BOOT FAIL', String(e && e.stack || e)); } }
  while (!(window.GAME && document.getElementById('loading') == null)) await sleep(0.1);
  await log('loaded in', ((performance.now() - t0) / 1000).toFixed(2), 's');
  const G = window.GAME;
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  // capture the very next rendered frame (grabbed right after composer.render, before the buffer is cleared)
  const cap = (n, q = 0.9) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null;
    G.renderer.domElement.toBlob((b) => { fetch(`/cap?run=${encodeURIComponent(run)}&name=${encodeURIComponent(n)}.jpg`, { method: 'POST', body: b }).then(res, res); }, 'image/jpeg', q); }; });
  // mean luminance of the next frame (small readback)
  const lum = () => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null;
    const gl = G.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let s = 0, n = 0; for (let i = 0; i < px.length; i += 4 * 97) { s += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; n++; } res(s / n); }; });
  // frame-time stats over n seconds
  const perf = async (secs) => { const ts = []; let last = performance.now(); const end = last + secs * 1000;
    while (performance.now() < end) { await frame(); const n = performance.now(); ts.push(n - last); last = n; }
    ts.sort((a, b) => a - b); return { frames: ts.length, avgMs: +(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(2), p95Ms: +ts[Math.floor(ts.length * 0.95)].toFixed(2), maxMs: +ts[ts.length - 1].toFixed(2) }; };
  const key = (code, down = true) => { const I = G.input; if (down) { I.keys.add(code); I.latch.add(code); } else I.keys.delete(code); };
  const T = { G, THREE, sleep, frame, cap, lum, perf, log, key, run };
  try { await mod.default(T); await log('TEST END ok'); }
  catch (e) { await log('TEST FAIL', String(e && e.stack || e)); }
  await post('/done', 'done');
}
