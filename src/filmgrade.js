// Film-print emulation for the final grade pass (user 14:43: "more filmic colour grading - Cineon/DPX, Fuji film...").
// The looks are 33^3 display LUTs built offline by tools/filmlut.py from an analytic negative + print model (no
// third-party LUT data), packed in one atlas (assets/lut/film.png, a preset per 33-row band). One sampler, two taps per
// pixel; switching looks or strength is a uniform change (no recompiles). Until the atlas is on the GPU the look stays
// off, so the frame is never sampled from an empty texture.
// Choice: ?look=<id>&lookk=<0..1>, the debug panel (~), persisted in localStorage.
import * as THREE from 'three';

export const LOOKS = [
  { id: 'off', name: 'Off (AgX only)' },
  { id: 'kodak2383', name: 'Cineon/DPX \u2192 Kodak 2383 print', row: 0 },
  { id: 'fuji3513', name: 'Fuji Eterna \u2192 3513 print', row: 1 },
  { id: 'vision500t', name: 'Kodak Vision3 500T \u2192 print', row: 2 },
];
const ROWS = 3, N = 33;
export const DEFAULT_LOOK = 'kodak2383', DEFAULT_K = 0.7;

const tex = new THREE.Texture();   // replaced by the loaded atlas
export const filmUniforms = { tFilm: { value: tex }, uFilmRow: { value: 0 }, uFilmK: { value: 0 }, uVig: { value: 0.13 }, uCAPx: { value: 0.75 } };

// c: display-encoded colour. Two atlas taps (adjacent blue slices), bilinear within each - trilinear overall.
export const FILM_GLSL = /* glsl */`
  uniform sampler2D tFilm; uniform float uFilmRow, uFilmK, uVig, uCAPx;
  vec3 filmLook(vec3 c){
    if (uFilmK <= 0.0) return c;
    vec3 x = clamp(c, 0.0, 1.0) * ${N - 1}.0;
    float b0 = floor(x.b), bf = x.b - b0, b1 = min(b0 + 1.0, ${N - 1}.0);
    vec2 uv = vec2((x.r + 0.5) / ${N * N}.0, (x.g + 0.5 + uFilmRow * ${N}.0) / ${N * ROWS}.0);
    vec3 s0 = texture2D(tFilm, uv + vec2(b0 * ${N}.0 / ${N * N}.0, 0.0)).rgb, s1 = texture2D(tFilm, uv + vec2(b1 * ${N}.0 / ${N * N}.0, 0.0)).rgb;
    return mix(c, mix(s0, s1, bf) + (c - clamp(c, 0.0, 1.0)), uFilmK); }`;

const store = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } };
const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };

export class FilmGrade {
  constructor(renderer, params) {
    this.ready = false;
    const q = params.get('look'), qk = parseFloat(params.get('lookk'));
    this.look = LOOKS.some((l) => l.id === q) ? q : (LOOKS.some((l) => l.id === read('bs_look')) ? read('bs_look') : DEFAULT_LOOK);
    const sk = parseFloat(read('bs_lookK'));
    this.k = Number.isFinite(qk) ? THREE.MathUtils.clamp(qk, 0, 1) : (Number.isFinite(sk) ? THREE.MathUtils.clamp(sk, 0, 1) : DEFAULT_K);
    new THREE.TextureLoader().load('assets/lut/film.png', (t) => {
      t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.generateMipmaps = false;
      t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      this.tex = t; renderer.initTexture(t); this.ready = true; this.apply();
    });
    this.apply();
  }
  set(look, k = this.k, persist = true) {
    if (LOOKS.some((l) => l.id === look)) this.look = look;
    this.k = THREE.MathUtils.clamp(+k || 0, 0, 1);
    if (persist) { store('bs_look', this.look); store('bs_lookK', String(this.k)); }
    this.apply(); if (this.el) this.syncUI();
  }
  apply() {
    const L = LOOKS.find((l) => l.id === this.look), U = this.U || filmUniforms;   // ShaderPass clones its uniforms: attach() binds the pass's own
    if (this.tex) U.tFilm.value = this.tex;
    U.uFilmRow.value = L && L.row !== undefined ? L.row : 0;
    U.uFilmK.value = this.ready && L && L.row !== undefined ? this.k : 0;
  }
  attach(pass) { this.U = pass.uniforms; this.apply(); this.mountUI(); }
  // a small persistent block under the debug panel (the panel itself is re-rendered every frame)
  mountUI() {
    const dbg = document.getElementById('debug'); if (!dbg || this.el) return;
    const el = this.el = document.createElement('div'); el.id = 'gradeui';
    el.style.cssText = 'position:absolute;left:28px;font:11px/1.6 Consolas,monospace;color:#cfc;background:rgba(0,0,0,.6);padding:6px 10px;display:none;pointer-events:auto;z-index:5';
    el.innerHTML = `film look <select data-look>${LOOKS.map((l) => `<option value="${l.id}">${l.name}</option>`).join('')}</select>
      strength <input data-lookk type="range" min="0" max="1" step="0.05" style="width:90px;vertical-align:middle"> <span data-kv></span>`;
    dbg.parentNode.appendChild(el);
    el.addEventListener('input', (e) => { if (e.target.dataset && 'lookk' in e.target.dataset) this.set(this.look, parseFloat(e.target.value)); });
    el.addEventListener('change', (e) => { if (e.target.dataset && 'look' in e.target.dataset) this.set(e.target.value); });
    for (const t of ['keydown', 'keyup']) el.addEventListener(t, (e) => e.stopPropagation());   // arrow keys on the controls don't steer the player
    const place = () => { const on = dbg.classList.contains('on'); el.style.display = on ? 'block' : 'none'; if (on) el.style.top = (dbg.offsetTop + dbg.offsetHeight + 6) + 'px'; };
    new MutationObserver(place).observe(dbg, { attributes: true, childList: true });
    this.syncUI(); place();
  }
  syncUI() { this.el.querySelector('[data-look]').value = this.look; this.el.querySelector('[data-lookk]').value = this.k; this.el.querySelector('[data-kv]').textContent = this.k.toFixed(2); }
}
