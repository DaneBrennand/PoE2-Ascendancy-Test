// boss_clips (22:48): a gallery of the Arbiter's clips (AI off), front three-quarter view, a frame every 0.2 s
import { lib } from './boss2_lib.js';

// contact sheets: frames drawn small into one canvas, posted as one jpeg per sheet
function sheets(T, G) {
  const S = { cv: document.createElement('canvas'), n: 0, cols: 6, w: 320, h: 180 };
  S.cx = S.cv.getContext('2d');
  S.begin = (name, count) => { S.name = name; S.n = 0; const rows = Math.ceil(count / S.cols); S.cv.width = S.cols * S.w; S.cv.height = rows * S.h; S.cx.fillStyle = '#000'; S.cx.fillRect(0, 0, S.cv.width, S.cv.height); };
  S.grab = (label) => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null; const src = G.renderer.domElement, x = (S.n % S.cols) * S.w, y = Math.floor(S.n / S.cols) * S.h;
    S.cx.drawImage(src, x, y, S.w, S.h); S.cx.fillStyle = '#ff0'; S.cx.font = '14px monospace'; S.cx.fillText(label, x + 4, y + 16); S.n++; res(); }; });
  S.flush = () => new Promise((res) => S.cv.toBlob((b) => { fetch(`/cap?run=${encodeURIComponent(T.run)}&name=${encodeURIComponent(S.name)}.jpg`, { method: 'POST', body: b }).then(res, res); }, 'image/jpeg', 0.82));
  return S;
}
export default async function (T) {
  const { G, THREE, sleep, log } = T; const L = lib(T);
  await L.warp(); L.god(true); const B = L.B = G.boss; await sleep(1.0);
  const S = sheets(T, G); const C = L.C; const key = new THREE.PointLight(0xfff2e0, 60, 18, 2); key.position.set(C.x + 3, C.y + 4.5, C.z + 5); G.scene.add(key); const fill = new THREE.PointLight(0xc8d8ff, 25, 16, 2); fill.position.set(C.x - 4, C.y + 3, C.z + 2); G.scene.add(fill); B.force('thrust'); B.act = null; B.state = 'neutral'; B.think = () => {};
  const only = (new URLSearchParams(location.search).get('clips') || '').split(',').filter(Boolean);
  const clips = only.length ? only : Object.keys(B.model.clips).filter((c) => !/death_(dot|fwd|left|move|right)|hit_reaction|cine_02/.test(c)) || ['spellcast_01', 'ascended_spellcast_01', 'orbit_totem_01', 'storm_blink_start_01', 'triangulate_start_01', 'triangulate_01', 'triangulate_end_01', 'unleash_divine_start_01', 'soul_release_01', 'swooping_dash_01', 'summon_clones_01'];
  L.place(C.x + 3, C.z + 14, Math.PI);
  for (const c of clips) {
    if (!B.model.clips[c]) { await log('no clip ' + c); continue; }
    B.pos.set(C.x, C.y, C.z); B.yaw = 0; B.hover = 0;
    L.view = { eye: new THREE.Vector3(C.x + 2.6, C.y + 2.6, C.z + 5.2), at: new THREE.Vector3(C.x, C.y + 1.9, C.z), fov: 55 };
    B.model.play(c, { fade: 0.01 }); const dur = B.model.clips[c].dur, N = Math.ceil(dur * 60), every = dur > 8 ? 18 : 12;
    S.begin(c, Math.ceil(N / every));
    for (let n = 1; n <= N; n++) { await L.step(1); if (n % every === 0) { window.__fixedDt = 1e-6; const p = S.grab((n / 60).toFixed(2)); await T.frame(); await p; } }
    await S.flush();
  }
  L.view = null;
}
