// Film look + lens controls for the final grade pass (user 14:43: "more filmic colour grading - Cineon/DPX, Fuji
// film... slight vignette, very slight chromatic aberration"; 15:12: controls in the Escape / photo mode window).
// The looks are 33^3 display LUTs built offline by tools/filmlut.py from an analytic negative + print model (no
// third-party LUT data), packed in one atlas (assets/lut/film.png, a preset per 33-row band). One sampler, two taps per
// pixel. Every control is a uniform (no recompiles). Until the atlas is on the GPU the look stays off, so the frame is
// never sampled from an empty texture.
// Settings: the "Look" panel in photo mode (mouse, or D-pad on a gamepad), URL ?look=<id>&lookk=<0..1>, persisted in
// localStorage ('bs_grade').
import * as THREE from 'three';

export const LOOKS = [
  { id: 'off', name: 'Off (AgX)' },
  { id: 'kodak2383', name: 'Kodak 2383 \u00b7 Cineon', row: 0 },
  { id: 'fuji3513', name: 'Fuji Eterna \u00b7 3513', row: 1 },
  { id: 'vision500t', name: 'Kodak Vision3 500T', row: 2 },
];
const ROWS = 3, N = 33;
export const DEFAULTS = { look: 'fuji3513', k: 0.9, ev: 0.2, con: 1.25, sat: 1, vig: 0.44, ca: 4.0 };   // user's chosen defaults (14:17 23 Dec: Fuji Eterna 3513, 90%, +0.2 EV, contrast 1.25, sat 1.00, vignette 44%, CA 4 px)
// panel rows: key, label, min, max, step, display
const CONTROLS = [
  ['look', 'Film'],
  ['k', 'Strength', 0, 1, 0.05, (v) => Math.round(v * 100) + '%'],
  ['ev', 'Exposure', -1.5, 1.5, 0.1, (v) => (v > 0 ? '+' : '') + v.toFixed(1) + ' EV'],
  ['con', 'Contrast', 0.6, 1.5, 0.05, (v) => v.toFixed(2)],
  ['sat', 'Saturation', 0, 2, 0.05, (v) => v.toFixed(2)],
  ['vig', 'Vignette', 0, 0.5, 0.01, (v) => Math.round(v * 100) + '%'],
  ['ca', 'Chromatic aberration', 0, 4, 0.05, (v) => v.toFixed(2) + ' px'],
];

const tex = new THREE.Texture();   // replaced by the loaded atlas
export const filmUniforms = { tFilm: { value: tex }, uFilmRow: { value: 0 }, uFilmK: { value: 0 }, uVig: { value: DEFAULTS.vig }, uCAPx: { value: DEFAULTS.ca },
  uExpo: { value: 1 }, uContrast: { value: 1 }, uSat: { value: 1 } };

// c: display-encoded colour. Exposure / contrast / saturation first (so the film responds to them like a print would),
// then the LUT: two atlas taps (adjacent blue slices), bilinear within each - trilinear overall. At the defaults the
// first three are identities.
export const FILM_GLSL = /* glsl */`
  uniform sampler2D tFilm; uniform float uFilmRow, uFilmK, uVig, uCAPx, uExpo, uContrast, uSat;
  vec3 filmLook(vec3 c){
    c = pow(pow(max(c, 0.0), vec3(2.2)) * uExpo, vec3(1.0 / 2.2));                      // exposure in (approx.) linear light
    c = 0.45 * pow(c / 0.45, vec3(uContrast));                                            // contrast around mid grey
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(mix(vec3(l), c, uSat), 0.0);
    if (uFilmK <= 0.0) return c;
    vec3 x = clamp(c, 0.0, 1.0) * ${N - 1}.0;
    float b0 = floor(x.b), bf = x.b - b0, b1 = min(b0 + 1.0, ${N - 1}.0);
    vec2 uv = vec2((x.r + 0.5) / ${N * N}.0, (x.g + 0.5 + uFilmRow * ${N}.0) / ${N * ROWS}.0);
    vec3 s0 = texture2D(tFilm, uv + vec2(b0 * ${N}.0 / ${N * N}.0, 0.0)).rgb, s1 = texture2D(tFilm, uv + vec2(b1 * ${N}.0 / ${N * N}.0, 0.0)).rgb;
    return mix(c, mix(s0, s1, bf) + (c - clamp(c, 0.0, 1.0)), uFilmK); }`;

const CSS = `
  #gradeui{position:absolute;right:3%;bottom:112px;width:360px;padding:14px 18px 12px;font-family:var(--caps);color:var(--silver);
    background:linear-gradient(180deg,rgba(14,12,17,.78),rgba(8,7,10,.9));border:1px solid var(--line2);border-radius:2px;box-shadow:0 6px 24px rgba(0,0,0,.5)}
  #gradeui .hd{display:flex;justify-content:space-between;align-items:baseline;font-weight:600;font-size:15px;letter-spacing:.3em;color:var(--silver2);
    padding-bottom:8px;margin-bottom:6px;border-bottom:1px solid var(--line2)}
  #gradeui .hd small{font-size:11px;letter-spacing:.12em;color:var(--mute);font-weight:500}
  #gradeui .r{display:grid;grid-template-columns:124px 1fr 62px;align-items:center;gap:8px;padding:3px 6px;margin:0 -6px;font-size:14px;letter-spacing:.06em;border-left:2px solid transparent}
  #gradeui .r.sel{border-left-color:rgba(226,64,75,.85);background:rgba(226,64,75,.07)}
  #gradeui .v{text-align:right;font-size:13px;color:var(--silver2);font-variant-numeric:tabular-nums}
  #gradeui input[type=range]{width:100%;accent-color:#b8434d;height:14px;margin:0}
  #gradeui .lk{display:flex;align-items:center;gap:6px;grid-column:2 / 4}
  #gradeui .lk span{flex:1;text-align:center;font-size:14px;color:#efe8f2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #gradeui .lk button,#gradeui .ft button{padding:1px 9px;font-size:13px;letter-spacing:.06em}
  #gradeui .ft{display:flex;justify-content:space-between;align-items:center;margin-top:9px;padding-top:8px;border-top:1px solid var(--line2);font-size:12px;color:var(--mute);letter-spacing:.08em}`;

const store = (v) => { try { localStorage.setItem('bs_grade', JSON.stringify(v)); } catch (e) { /* private mode */ } };
const read = () => { try { return JSON.parse(localStorage.getItem('bs_grade') || 'null'); } catch (e) { return null; } };
const clamp = THREE.MathUtils.clamp;

export class FilmGrade {
  constructor(renderer, params) {
    this.ready = false; this.s = { ...DEFAULTS };
    const saved = read(); if (saved && typeof saved === 'object') this.merge(saved);
    const q = params.get('look'), qk = parseFloat(params.get('lookk'));
    if (q) this.merge({ look: q });
    if (Number.isFinite(qk)) this.merge({ k: qk });
    new THREE.TextureLoader().load('assets/lut/film.png', (t) => {
      t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.generateMipmaps = false;
      t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      this.tex = t; renderer.initTexture(t); this.ready = true; this.apply();
    });
    this.apply();
  }
  get look() { return this.s.look; }
  get k() { return this.s.k; }
  merge(o) {   // validated copy into the settings
    if (LOOKS.some((l) => l.id === o.look)) this.s.look = o.look;
    for (const [key, , lo, hi] of CONTROLS) if (key !== 'look' && o[key] !== null && o[key] !== '' && o[key] !== undefined && Number.isFinite(+o[key])) this.s[key] = clamp(+o[key], lo, hi);
  }
  // set('kodak2383', 0.7) or set({ vig: 0.2 })
  set(a, k, persist = true) {
    this.merge(typeof a === 'object' ? a : { look: a, ...(k !== undefined ? { k } : {}) });
    if (persist) store(this.s);
    this.apply(); if (this.el) this.syncUI();
  }
  reset() { this.s = { ...DEFAULTS }; store(this.s); this.apply(); if (this.el) this.syncUI(); }
  apply() {
    const S = this.s, L = LOOKS.find((l) => l.id === S.look), U = this.U || filmUniforms;   // ShaderPass clones its uniforms: attach() binds the pass's own
    if (this.tex) U.tFilm.value = this.tex;
    U.uFilmRow.value = L && L.row !== undefined ? L.row : 0;
    U.uFilmK.value = this.ready && L && L.row !== undefined ? S.k : 0;
    U.uExpo.value = Math.pow(2, S.ev); U.uContrast.value = S.con; U.uSat.value = S.sat; U.uVig.value = S.vig; U.uCAPx.value = S.ca;
  }
  attach(pass, photoEl) { this.U = pass.uniforms; this.apply(); if (photoEl) this.mountUI(photoEl); }

  // ---- photo mode panel --------------------------------------------------------------------------------------------
  mountUI(photoEl) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const el = this.el = document.createElement('div'); el.id = 'gradeui';
    el.innerHTML = `<div class="hd">LOOK<small>D-pad: select / adjust</small></div>` + CONTROLS.map(([key, label, lo, hi, step], i) => key === 'look'
      ? `<div class="r" data-i="${i}"><span>${label}</span><div class="lk"><button data-step="-1">\u2039</button><span data-name></span><button data-step="1">\u203a</button></div></div>`
      : `<div class="r" data-i="${i}"><span>${label}</span><input type="range" data-k="${key}" min="${lo}" max="${hi}" step="${step}"><span class="v" data-v="${key}"></span></div>`).join('')
      + `<div class="ft"><span>Kept between sessions</span><button data-reset>Reset</button></div>`;
    photoEl.appendChild(el);
    el.addEventListener('input', (e) => { const k = e.target.dataset && e.target.dataset.k; if (k) this.set({ [k]: parseFloat(e.target.value) }); });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return; e.stopPropagation();
      if ('reset' in b.dataset) this.reset(); else if (b.dataset.step) this.cycle(+b.dataset.step);
    });
    el.addEventListener('pointerdown', (e) => { const r = e.target.closest('.r'); if (r) this.select(+r.dataset.i); });
    for (const t of ['keydown', 'keyup']) el.addEventListener(t, (e) => { if (e.code !== 'Escape') e.stopPropagation(); });   // arrows on a focused slider don't reach the game
    this.sel = 0; this.select(0); this.syncUI();
    // gamepad: polled only while photo mode is open (the game itself is frozen then). D-pad up/down picks a row,
    // left/right changes it (held: repeats); X / Square resets.
    this.padPrev = {}; this.padHeld = 0;
    const poll = () => {
      requestAnimationFrame(poll);
      if (!document.body.classList.contains('photo')) { this.padPrev = {}; return; }
      const pads = navigator.getGamepads ? navigator.getGamepads() : []; let gp = null;
      for (const p of pads) if (p && p.connected) { gp = p; break; }
      if (!gp) return;
      const bt = (i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5));
      const now = { u: bt(12), d: bt(13), l: bt(14), r: bt(15), x: bt(2) }, P = this.padPrev, t = performance.now();
      if (now.u && !P.u) this.select(this.sel - 1);
      if (now.d && !P.d) this.select(this.sel + 1);
      const dir = now.r ? 1 : now.l ? -1 : 0;
      if (dir && !(P.l || P.r)) { this.nudge(dir); this.padHeld = t + 380; }
      else if (dir && t > this.padHeld) { this.nudge(dir); this.padHeld = t + 70; }
      if (now.x && !P.x) this.reset();
      this.padPrev = now;
    };
    requestAnimationFrame(poll);
  }
  select(i) { this.sel = (i + CONTROLS.length) % CONTROLS.length; this.el.querySelectorAll('.r').forEach((r) => r.classList.toggle('sel', +r.dataset.i === this.sel)); }
  cycle(d) { const i = LOOKS.findIndex((l) => l.id === this.s.look); this.set({ look: LOOKS[(i + d + LOOKS.length) % LOOKS.length].id }); }
  nudge(d) { const [key, , lo, hi, step] = CONTROLS[this.sel]; if (key === 'look') this.cycle(d); else this.set({ [key]: clamp(Math.round((this.s[key] + d * step) / step) * step, lo, hi) }); }
  syncUI() {
    const el = this.el; el.querySelector('[data-name]').textContent = LOOKS.find((l) => l.id === this.s.look).name;
    for (const [key, , , , , fmt] of CONTROLS) {
      if (key === 'look') continue;
      const r = el.querySelector(`[data-k="${key}"]`); if (document.activeElement !== r) r.value = this.s[key];
      el.querySelector(`[data-v="${key}"]`).textContent = fmt(this.s[key]);
    }
  }
}
