// The ornate HUD frames (art from the user's mockup, assets/ui/hud/): the PLAYER HUD at the bottom centre (12 skill
// slots in 4 groups - LB LT | D-pad | A B X Y | RB RT - every one bound, with live input prompts, the yellow stun bar on top and the
// red Berserk bar along the bottom; health / mana are the globes, GlobeHUD) and the BOSS HUD at the top centre (name + red HP bar). Each frame is ONE small WebGL
// canvas of its own (back plate -> icons / liquid bars -> front plate -> Berserk light-up -> prompts), drawn at the
// device pixel ratio from the full-resolution art (mipmapped, slightly sharpened LOD) so it stays crisp at 4K.
// Bars are animated liquid (flowing domain-warped texture, caustics, scrolling shimmer, meniscus at the fill end and a
// trailing ghost of recent loss that catches up). Berserk readiness is shown by the HUD lighting up red, never text.
import * as THREE from 'three';

const DIR = 'assets/ui/hud/';
const GOLD = 'rgb(221,196,128)';
// slots: LB Ready Stance · LT Sword Arts | D↑ Berserk · D→ debug panel · D↓ camera · D← warp | A Jump · B Roll · X Blade Buff ·
// Y Weapon Swap | RB light · RT heavy
// slot windows in frame units (2356 x 424 art): x of each 115 x 116 window
const SLOT_X = [288, 430, 607, 749, 889, 1031, 1210, 1351, 1492, 1634, 1811, 1953];
const SLOT_ID = ['lb', 'lt', 'du', 'dr', 'dd', 'dl', 'a', 'b', 'x', 'y', 'rb', 'rt'];
const SLOT_Y = 135, SLOT_W = 115, SLOT_H = 116, PROMPT_Y = 283, PROMPT_K = 0.77;

// ---------------------------------------------------------------- shaders
const VERT = `varying vec2 vUv; varying vec2 vPos;
void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vPos = vec2(wp.x, -wp.y); gl_Position = projectionMatrix * viewMatrix * wp; }`;
const NOISE = `
vec3 _m289(vec3 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; } vec2 _m289(vec2 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 _perm(vec3 x){ return _m289(((x * 34.0) + 1.0) * x); }
float snoise(vec2 v){ const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy)); vec2 x0 = v - i + dot(i, C.xx); vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz; x12.xy -= i1; i = _m289(i);
  vec3 p = _perm(_perm(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0); m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0; vec3 h = abs(x) - 0.5; vec3 ox = floor(x + 0.5); vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g; g.x = a0.x * x0.x + h.x * x0.y; g.yz = a0.yz * x12.xz + h.yz * x12.yw; return 130.0 * dot(m, g); }
float fbm2(vec2 p){ return 0.5 + 0.5 * (0.65 * snoise(p) + 0.35 * snoise(p * 2.03 + 7.1)); }`;
// a plain premultiplied image layer (LOD biased slightly sharp: the art is minified 0.35-0.85x)
const IMG_FRAG = `uniform sampler2D map; uniform float uA; varying vec2 vUv;
void main(){ gl_FragColor = texture2D(map, vUv, -0.45) * uA; }`;
// 1:1 device-pixel overlay (the prompt layer, drawn by a 2D canvas at the exact canvas resolution)
const OVR_FRAG = `uniform sampler2D map; varying vec2 vUv; void main(){ gl_FragColor = texture2D(map, vUv); }`;
// skill icon: cross-fade on change, optional meter (Berserk build-up: unlit part ashen, a liquid red level line),
// window rim light when the slot is held, red light-up (Berserk ready / active)
const ICON_FRAG = `uniform sampler2D map; uniform sampler2D map0; uniform float uMix, uLit, uFill, uRed, uTime, uDim, uHold; uniform vec3 uLitCol, uFillCol;
varying vec2 vUv;
void main(){
  vec2 uv = vUv;
  vec3 c = mix(texture2D(map0, uv).rgb, texture2D(map, uv).rgb, uMix);
  if (uFill >= 0.0) {
    float lvl = uFill * 0.96 + 0.02 + 0.010 * sin(uv.x * 13.0 + uTime * 3.1) + 0.006 * sin(uv.x * 29.0 - uTime * 4.7);
    float below = smoothstep(lvl + 0.012, lvl - 0.012, uv.y);
    float g = dot(c, vec3(0.3, 0.59, 0.11));
    c = mix(vec3(g) * vec3(0.30, 0.27, 0.27), c * 0.92, below);
    float line = exp(-abs(uv.y - lvl) * 110.0) * step(0.001, uFill);
    c += uFillCol * line * 0.9;
  }
  c *= uDim;
  vec2 e = min(uv, 1.0 - uv); float ed = min(e.x, e.y);
  float rim = exp(-max(ed - 0.02, 0.0) * 26.0);
  c += uLitCol * (rim * 0.75 + 0.07) * uLit;
  c = c * (1.0 + uRed * 0.22) + vec3(1.0, 0.09, 0.04) * (rim * 1.25 + 0.05) * uRed;
  if (uHold > 0.0) {   // hold-to-revert: a ring filling clockwise from the top (no text)
    vec2 d = uv - 0.5; float r = length(d), a01 = fract(atan(d.x, d.y) / 6.2831853 + 1.0);
    float band = 1.0 - smoothstep(0.012, 0.03, abs(r - 0.43));
    float on = smoothstep(uHold + 0.004, uHold - 0.004, a01);
    c = c * (1.0 - 0.35 * smoothstep(0.5, 0.0, r) * min(1.0, uHold * 3.0)) + vec3(0.85, 0.95, 1.0) * band * (on * 1.6 + 0.12);
  }
  gl_FragColor = vec4(c, 1.0);
}`;
// liquid bar
const BAR_FRAG = NOISE + `
uniform sampler2D map; uniform vec4 rect; uniform vec2 win; uniform vec2 texSize;
uniform float fill, ghost, time, low, seed; uniform vec3 hiCol, ghostCol, glowCol;
varying vec2 vPos;
void main(){
  float hgt = rect.w, v = clamp((vPos.y - rect.y) / hgt, 0.0, 1.0);
  vec2 p = vPos / hgt + seed; float t = time;
  // flowing liquid: the fill texture is carried by a slow domain warp
  vec2 q = vec2(fbm2(p * vec2(0.32, 0.8) + vec2(-t * 0.21, t * 0.05)), fbm2(p * vec2(0.32, 0.8) + vec2(4.3 - t * 0.14, 1.7 - t * 0.06)));
  vec2 tuv = (vPos + (q - 0.5) * vec2(hgt * 0.45, hgt * 0.16)) / texSize; tuv.y = 1.0 - tuv.y;
  vec3 base = texture2D(map, tuv).rgb;
  // the surface at the fill end wobbles (a meniscus, not a hard cut)
  float x0 = win.x, span = win.y - win.x;
  float wob = (snoise(vec2(v * 2.2, t * 1.5 + seed)) * 0.09 + sin(v * 5.5 + t * 4.6) * 0.035) * hgt;
  float live = step(0.002, fill) * step(fill, 0.998);
  float xe = x0 + fill * span + wob * live + (fill >= 0.998 ? hgt * 2.0 : 0.0);
  float d = xe - vPos.x;
  float inL = smoothstep(-0.7, 0.7, d) * step(0.0005, fill);
  // caustics: two ridged noise layers drifting at different speeds through the warped field
  // (broad, soft and patchy: thin ridges read as contour-line squiggles at 4K)
  vec2 cp = p * vec2(0.3, 0.85) + q * 1.3;
  float c1 = 1.0 - abs(snoise(cp + vec2(-t * 0.36, 0.0)));
  float c2 = 1.0 - abs(snoise(cp * 1.6 + vec2(-t * 0.62, t * 0.15) + 3.1));
  float patchK = smoothstep(0.35, 0.8, fbm2(p * vec2(0.18, 0.5) + vec2(-t * 0.12, 2.0)));
  float caus = (pow(c1, 4.0) * 0.55 + pow(c2, 5.0) * 0.3) * (0.25 + 0.75 * patchK);
  // tube shading: lit upper lip, a glassy sheen band, deep lower half
  float shade = mix(1.12, 0.5, smoothstep(0.3, 1.0, v)) * (0.86 + 0.28 * q.x);
  float sheen = smoothstep(0.46, 0.16, v) * smoothstep(0.02, 0.14, v) * (0.25 + 0.6 * fbm2(vec2(p.x * 0.22 - t * 0.28, seed)));
  // scrolling shimmer: a slanted glint sweeping along the bar every few seconds, broken up by noise
  float sx = vPos.x - (vPos.y - rect.y) * 1.4;
  float period = span + hgt * 40.0;
  float bc = x0 - hgt * 16.0 + mod(t * hgt * 9.0 + seed * 300.0, period);
  float sw = exp(-pow((sx - bc) / (hgt * 1.4), 2.0)) * (0.55 + 0.45 * snoise(vec2(p.x * 0.6, t * 0.7)));
  // tiny bright motes drifting in the liquid
  vec2 mp = p * vec2(1.0, 1.0) * 2.2 + vec2(-t * 0.9, 0.0);
  float mote = smoothstep(0.82, 0.98, snoise(mp * 1.7 + q * 2.0)) * 0.6;
  vec3 col = base * shade;
  col += hiCol * (caus * 0.5 + sheen * 0.85 + sw * 0.9 + mote * 0.5);
  float men = exp(-max(d, 0.0) / (hgt * 0.2)) * live;
  col += hiCol * men * (1.0 + 0.25 * sin(t * 6.0 + v * 8.0));
  col *= 1.0 + low * (0.25 + 0.25 * sin(t * 6.5));
  // ghost of recent loss: pale and translucent, flowing too
  float xg = x0 + ghost * span;
  float inG = (1.0 - inL) * smoothstep(-0.7, 0.7, xg - vPos.x) * step(fill + 0.0005, ghost);
  vec3 gc = mix(base * 0.7, ghostCol, 0.5) * (0.8 + 0.4 * caus);
  float ga = inG * 0.62;
  // light spilling past the meniscus into the empty tube
  float spill = exp(-max(-d, 0.0) / (hgt * 0.25)) * (1.0 - inL) * live;
  vec3 pc = col * inL + gc * ga + glowCol * spill * 0.55;
  float a = clamp(inL + ga + spill * 0.25, 0.0, 1.0);
  gl_FragColor = vec4(pc, a);
}`;
// (user 14:06) the Berserk meter full / ready: a small anamorphic red lens flare on the end of the bar - a thin
// horizontal streak through a hot core (additive: premultiplied with alpha 0)
const FLARE_FRAG = `uniform float uK, uTime; uniform vec2 uC, uAsp; varying vec2 vUv;
void main(){ vec2 d = (vUv - uC) * uAsp; float ax = abs(d.x), ay = abs(d.y);
  float shimmer = 0.92 + 0.08 * sin(uTime * 5.3) * sin(uTime * 3.1 + 1.7);
  float streak = exp(-ay * ay / 9.0) * (exp(-ax / 260.0) * 0.55 + exp(-ax / 70.0) * 0.6);
  float halo = exp(-dot(d, d) / 900.0) * 0.55;
  float core = exp(-dot(d, d) / 60.0);
  vec3 c = vec3(1.0, 0.12, 0.05) * (streak + halo) + vec3(1.0, 0.55, 0.42) * core * 0.9;
  gl_FragColor = vec4(c * uK * shimmer, 0.0); }`;
// Berserk light-up of the frame: the gold trim glows red (R = trim, G = its bloom), a red halo around the silhouette (B)
const RIM_FRAG = `uniform sampler2D map; uniform float uRim, uTime; varying vec2 vUv;
void main(){ vec3 m = texture2D(map, vUv, -0.4).rgb;
  float flick = 0.9 + 0.1 * sin(uTime * 2.3 + vUv.x * 9.0) * sin(uTime * 1.7 - vUv.x * 5.0);
  vec3 c = (vec3(1.0, 0.16, 0.07) * m.r * 1.35 + vec3(0.9, 0.05, 0.03) * m.g * 0.55) * uRim * flick;
  gl_FragColor = vec4(c, 0.0); }`;   // additive (premultiplied with alpha 0)
const HALO_FRAG = `uniform sampler2D map; uniform float uHalo; varying vec2 vUv;
void main(){ float h = texture2D(map, vUv).b; float a = h * h * uHalo * 0.6; gl_FragColor = vec4(vec3(0.55, 0.02, 0.02) * a, a); }`;

const PREMUL = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };

// ---------------------------------------------------------------- a frame: one canvas, its own little ortho scene
const _loader = new THREE.TextureLoader();
const _tex = new Map();
function tex(name, { mip = true, r = null } = {}) {
  if (_tex.has(name)) return _tex.get(name);
  const t = _loader.load(DIR + name, r ? (tt) => r.initTexture(tt) : undefined); t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true;
  t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  _tex.set(name, t); return t;
}
const _img = new Map();
function img(name) {   // HTMLImage for the 2D prompt layer
  if (_img.has(name)) return _img.get(name);
  const i = new Image(); i.src = DIR + name; _img.set(name, i); return i;
}

class Frame {
  constructor(el, W, H) {
    this.W = W; this.H = H; this.el = el;
    this.canvas = document.createElement('canvas'); el.appendChild(this.canvas);
    this.r = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
    this.r.setClearColor(0x000000, 0); this.r.outputColorSpace = THREE.LinearSRGBColorSpace; this.r.toneMapping = THREE.NoToneMapping;
    this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(0, W, 0, -H, -10, 10);
    this.order = 0;
    // overlay drawn by a 2D canvas at the exact device resolution (prompts, names)
    this.c2 = document.createElement('canvas'); this.g2 = this.c2.getContext('2d');
    this.ovr = new THREE.CanvasTexture(this.c2); this.ovr.colorSpace = THREE.NoColorSpace; this.ovr.premultiplyAlpha = true;
    this.ovr.generateMipmaps = false; this.ovr.minFilter = THREE.LinearFilter; this.ovr.magFilter = THREE.LinearFilter;
    this.pxW = 0; this.pxH = 0; this.dirty = true; this.needFit = true; this.lastPr = 0;
    addEventListener('resize', () => { this.needFit = true; });
  }
  // compile every program now (behind the loading screen), hidden meshes included
  warm() { const hid = []; this.scene.traverse((o) => { if (o.isMesh && !o.visible) { hid.push(o); o.visible = true; } }); this.r.compile(this.scene, this.cam); hid.forEach((o) => { o.visible = false; }); }
  mat(frag, uniforms, extra = {}) { return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, ...PREMUL, ...extra }); }
  quad(x, y, w, h, mat) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x + w / 2, -(y + h / 2), 0);
    m.renderOrder = this.order++; m.frustumCulled = false; this.scene.add(m); return m;
  }
  image(name, a = 1) { return this.quad(0, 0, this.W, this.H, this.mat(IMG_FRAG, { map: { value: tex(name) }, uA: { value: a } })); }
  overlay() { return this.quad(0, 0, this.W, this.H, this.mat(OVR_FRAG, { map: { value: this.ovr } })); }
  // size the canvas to its CSS box at the device pixel ratio (crisp at any DPI); returns true if it changed
  fit(pr) {
    if (!this.needFit && pr === this.lastPr) return false;
    this.needFit = false; this.lastPr = pr;
    const w = this.el.clientWidth, h = this.el.clientHeight; if (!w || !h) { this.needFit = true; return false; }
    const pw = Math.round(w * pr), ph = Math.round(h * pr);
    if (pw === this.pxW && ph === this.pxH) return false;
    this.pxW = pw; this.pxH = ph; this.r.setPixelRatio(1); this.r.setSize(pw, ph, false);
    this.canvas.style.width = '100%'; this.canvas.style.height = '100%';
    this.c2.width = pw; this.c2.height = ph; this.ovr.dispose(); this.ovr.needsUpdate = true; this.dirty = true;
    return true;
  }
  get k() { return this.pxW / this.W; }   // device px per frame unit
  render() { this.r.render(this.scene, this.cam); }
}

// ---------------------------------------------------------------- input prompts (drawn into the 2D overlay)
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
// nine-slice a square plate image to any width (keycaps: Space)
function plate9(g, im, cx, cy, w, h, src = 119, cut = 40) {
  const x = cx - w / 2, y = cy - h / 2, s = h / src, c = cut * s, mw = Math.max(0, w - 2 * c);
  g.drawImage(im, 0, 0, cut, src, x, y, c, h); g.drawImage(im, cut, 0, src - 2 * cut, src, x + c, y, mw, h); g.drawImage(im, src - cut, 0, cut, src, x + c + mw, y, c, h);
}
function textCaps(g, s, cx, cy, size, col = GOLD, spacing = 0.02) {
  g.save(); g.font = `700 ${size}px 'Cormorant SC','Cormorant Garamond',serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = (size * spacing).toFixed(1) + 'px';
  g.shadowColor = 'rgba(0,0,0,0.85)'; g.shadowBlur = size * 0.12; g.shadowOffsetY = size * 0.04;
  g.fillStyle = col; g.fillText(s, cx, cy + size * 0.04); g.restore();
}
// mouse glyph (vector, in the plates' style: dark body, gold rim, the pressed button lit gold)
function mouse(g, cx, cy, h, which) {
  const w = h * 0.66, x = cx - w / 2, y = cy - h / 2, r = w * 0.5, lw = Math.max(1, h * 0.055);
  g.save(); g.shadowColor = 'rgba(0,0,0,0.8)'; g.shadowBlur = h * 0.1; g.shadowOffsetY = h * 0.03;
  roundRect(g, x, y, w, h, r); const bg = g.createLinearGradient(0, y, 0, y + h); bg.addColorStop(0, '#2c2a27'); bg.addColorStop(1, '#141312'); g.fillStyle = bg; g.fill(); g.restore();
  g.save(); roundRect(g, x, y, w, h, r); g.clip();
  const by = y + h * 0.42, gold = g.createLinearGradient(0, y, 0, by); gold.addColorStop(0, '#ffe7a6'); gold.addColorStop(1, '#d1a654');
  g.fillStyle = gold; if (which === 'l') g.fillRect(x, y, w / 2, by - y); else if (which === 'r') g.fillRect(cx, y, w / 2, by - y);
  g.restore();
  g.save(); g.strokeStyle = '#bfae84'; g.lineWidth = lw;
  roundRect(g, x + lw / 2, y + lw / 2, w - lw, h - lw, r - lw / 2); g.stroke();
  g.lineWidth = lw * 0.8; g.beginPath(); g.moveTo(x + lw, by); g.lineTo(x + w - lw, by); g.moveTo(cx, y + lw); g.lineTo(cx, by); g.stroke();
  roundRect(g, cx - w * 0.09, y + h * 0.15, w * 0.18, h * 0.17, w * 0.09); g.fillStyle = '#1b1a18'; g.fill(); g.stroke();
  g.restore();
}
function psGlyph(g, kind, cx, cy, s) {   // PlayStation face symbols, drawn crisp
  const C = { cross: '#8fa8e6', circle: '#e0645a', square: '#e08cc4', triangle: '#5cc4ac' }[kind];
  g.save(); g.strokeStyle = C; g.lineWidth = s * 0.16; g.lineCap = 'round'; g.lineJoin = 'round'; g.shadowColor = C; g.shadowBlur = s * 0.25;
  const r = s * 0.42; g.beginPath();
  if (kind === 'cross') { g.moveTo(cx - r, cy - r); g.lineTo(cx + r, cy + r); g.moveTo(cx + r, cy - r); g.lineTo(cx - r, cy + r); }
  else if (kind === 'circle') g.arc(cx, cy, r * 1.05, 0, Math.PI * 2);
  else if (kind === 'square') g.rect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);
  else { g.moveTo(cx, cy - r * 1.1); g.lineTo(cx + r * 1.08, cy + r * 0.75); g.lineTo(cx - r * 1.08, cy + r * 0.75); g.closePath(); }
  g.stroke(); g.restore();
}
// which glyph each slot shows, per device
const PAD_XB = { lb: 'shoulderbuttonleft', lt: 'triggerleft', du: 'dpadup', dr: 'dpadright', dd: 'dpaddown', dl: 'dpadleft', a: 'button4', b: 'button3', x: 'button1', y: 'button2', rb: 'shoulderbuttonright', rt: 'triggerright' };
const PS_FACE = { a: 'cross', b: 'circle', x: 'square', y: 'triangle' };
const KBM = { lb: 'Q', lt: 'E', du: 'V', dr: '~', dd: 'C', dl: 'B', a: 'X', b: 'Space', x: 'R', y: 'F', rb: 'mouse:l', rt: 'mouse:r' };

// ---------------------------------------------------------------- icons per slot (both forms, both weapon stances)
// combat icons come in three graded sets (tools/icon_grade.py): _h human (beige), _b bone (cyan magic), _z Berserk (red)
const COMBAT = new Set(['lb', 'lt', 'a', 'x', 'b', 'y', 'rb', 'rt']);
const ICON_SETS = { h: ['parry', 'twohandparry', 'swordstormrain', 'jump', 'buff_frost', 'dash', 'coatedinsand', 'slicingwinds', 'swordcyclone',
  'dashreadied', 'plungingblade', 'engage', 'readiedattackwave', 'shieldthrowcharge', 'bigswordworldcutterbase'] };
ICON_SETS.b = [...ICON_SETS.h, 'xnova']; ICON_SETS.h = [...ICON_SETS.h, 'bloodrage', 'warcry'];   // (18:45 X slot: xnova_b / warcry_h / xnova_bz_z, user art graded by tools/icon_grade.py)   // bloodrage_h: the human War Cry (X) - the roaring figure, human grade (tools/icon_grade.py g_human)
ICON_SETS.z = ['parry', 'twohandparry', 'swordstormrain', 'engage', 'jump_bz', 'buff_flame', 'bloodychannelleddash', 'coatedinblood', 'bloodlossslash',
  'bloodlossslashreadied', 'perforate', 'readiedattackwaveblood', 'bigswordworldcutterblood', 'shieldthrowchargemorphed', 'xnova_bz'];
function iconFor(id, st) {
  const n = iconBase(id, st);
  return n && COMBAT.has(id) ? n + (st.bz ? '_z' : st.human ? '_h' : '_b') : n;
}
function iconBase(id, st) {
  const bz = st.bz, gs = st.stance === 'gs';
  switch (id) {
    case 'lb': return gs ? 'twohandparry' : 'parry';                    // Ready Stance (hold)
    case 'lt': return 'swordstormrain';                                  // Sword Arts (hold: R-buttons become the arts)
    case 'du': return st.human ? 'ascend_b' : 'bloodrage_z';   // Ascend into the bone form = cyan; Berserk (demon form) = red (user 17:06)                // Ascend (human base form, transform.js) / Berserk
    case 'dr': return 'debug';                                           // debug panel (toggle; lit while open)
    case 'dd': return 'camera';                                          // camera: third-person / isometric
    case 'dl': return st.inArena ? 'warp_hub' : 'warp_sanctum';          // warp: shows where it takes you (Sanctum portal / recall to the test area)
    case 'a': return bz ? 'jump_bz' : 'jump';                            // Jump
    case 'x': return st.human ? 'warcry' : bz ? 'xnova_bz' : 'xnova';   // X: human War Cry / bone-form ghostflame nova / Berserk red nova (user art, 18:45)
    case 'b': return bz ? 'bloodychannelleddash' : 'dash';               // Roll / Backstep (Berserk: dash attack)
    case 'y': return bz ? 'coatedinblood' : 'coatedinsand';              // Weapon Swap
    case 'rb':
      if (st.mod) return bz ? 'perforate' : 'plungingblade';            // Execute
      if (st.ready) return bz ? 'bloodlossslashreadied' : 'dashreadied'; // Readied Dash
      return bz ? 'bloodlossslash' : gs ? 'swordcyclone' : 'slicingwinds';   // light chain
    case 'rt':
      if (st.mod) return gs ? (bz ? 'bigswordworldcutterblood' : 'bigswordworldcutterbase') : (bz ? 'shieldthrowchargemorphed' : 'shieldthrowcharge');   // World Splitter / Lunging Strike
      if (st.ready) return bz ? 'readiedattackwaveblood' : 'readiedattackwave';   // Unleash
      return 'engage';                                                   // Dashing Thrust
  }
  return null;
}

// ---------------------------------------------------------------- the player HUD
export class PlayerHUD {
  constructor(root) {
    this.el = document.createElement('div'); this.el.id = 'phud'; root.appendChild(this.el);
    const F = this.f = new Frame(this.el, 2356, 424);
    const glow = tex('glow.webp');
    this.halo = F.quad(0, 0, F.W, F.H, F.mat(HALO_FRAG, { map: { value: glow }, uHalo: { value: 0 } }));
    F.image('back.webp');
    // icons cover their window and tuck 2 units under the front rim on every side (no seams)
    const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
    this.slots = SLOT_ID.map((id, i) => {
      const u = { map: { value: blank }, map0: { value: blank }, uMix: { value: 1 }, uLit: { value: 0 }, uFill: { value: -1 }, uRed: { value: 0 }, uTime: { value: 0 }, uDim: { value: 1 }, uHold: { value: 0 }, uLitCol: { value: new THREE.Color(0.75, 0.93, 1.0) }, uFillCol: { value: new THREE.Color(1.0, 0.18, 0.08) } };
      const m = F.quad(SLOT_X[i] - 2, SLOT_Y - 2, SLOT_W + 4, SLOT_H + 4, F.mat(ICON_FRAG, u));
      m.visible = false;
      return { id, i, mesh: m, u, icon: null, cx: SLOT_X[i] + SLOT_W / 2 };
    });
    const bars = tex('bars.webp');
    const bar = (x, y, w, h, win, hi, gh, gl, seed) => F.quad(x, y, w, h, F.mat(BAR_FRAG + '', { map: { value: bars }, rect: { value: new THREE.Vector4(x, y, w, h) }, win: { value: new THREE.Vector2(...win) },
      texSize: { value: new THREE.Vector2(F.W, F.H) }, fill: { value: 0 }, ghost: { value: 0 }, time: { value: 0 }, low: { value: 0 }, seed: { value: seed },   // (12:23) start empty: no drain-down animation at load
      hiCol: { value: new THREE.Color(...hi) }, ghostCol: { value: new THREE.Color(...gh) }, glowCol: { value: new THREE.Color(...gl) } }));
    // (user 23 Dec) the top bar is the STUN meter (yellow; stamina is gone), the long bottom bar the BERSERK meter (red;
    // health moved to the left globe)
    this.stBar = bar(688, 63, 974, 29, [698, 1648], [1.0, 0.86, 0.38], [1.0, 0.95, 0.75], [0.95, 0.72, 0.15], 3.7);
    this.hpBar = bar(256, 351, 1847, 30, [265, 2091], [1.0, 0.42, 0.36], [1.0, 0.82, 0.7], [1.0, 0.15, 0.08], 0.0);
    F.image('front.webp');
    this.rim = F.quad(0, 0, F.W, F.H, F.mat(RIM_FRAG, { map: { value: glow }, uRim: { value: 0 }, uTime: { value: 0 } }));
    // the ready flare at the end of the Berserk meter (bar end x 2091, centre y 366 in art units)
    this.flare = F.quad(2091 - 900, 366 - 60, 1160, 120, F.mat(FLARE_FRAG, { uK: { value: 0 }, uTime: { value: 0 }, uC: { value: new THREE.Vector2(900 / 1160, 0.5) }, uAsp: { value: new THREE.Vector2(1160, 120) } }));
    F.overlay(); F.warm();
    // state
    // (user 13:45) the stun bar starts empty (it used to start full and drain)
    this.t = 0; this.dev = null; this.stGhost = 0; this.stGhostT = 0; this.redK = 0; this.readyFlash = 0; this.wasReady = false;
    this.fontReady = false;
    (document.fonts ? document.fonts.load("700 40px 'Cormorant SC'") : Promise.resolve()).then(() => { this.fontReady = true; F.dirty = true; });
    for (const n of new Set([...Object.values(PAD_XB), 'shoulderleft', 'shoulderright', 'blank_round', 'blank_key', 'blank_trig_l', 'blank_trig_r'])) img('inputs/' + n + '.webp').addEventListener('load', () => { F.dirty = true; });
    this.pr = 0;
    // preload + upload every icon of all three form sets during the load, so a form / stance swap never decodes or uploads
    for (const [k, names] of Object.entries(ICON_SETS)) for (const n of names) tex('icons/' + n + '_' + k + '.webp', { r: F.r });
    for (const n of ['ascend_b', 'bloodrage_z', 'debug', 'camera', 'warp_hub', 'warp_sanctum']) tex('icons/' + n + '.webp', { r: F.r });
  }
  setIcon(s, name) {
    if (s.icon === name) return;
    if (!name) { s.mesh.visible = false; s.icon = null; return; }
    const t = tex('icons/' + name + '.webp');
    s.u.map0.value = s.icon ? s.u.map.value : t; s.u.map.value = t; s.u.uMix.value = s.icon ? 0 : 1;
    s.icon = name; s.mesh.visible = true; this.f.dirty = true;
  }
  drawPrompts() {
    const F = this.f, g = F.g2, k = F.k, dev = this.dev;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, F.pxW, F.pxH); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    const box = 119 * PROMPT_K * k;
    for (const s of this.slots) {
      if (!s.icon) continue;
      const cx = s.cx * k, cy = PROMPT_Y * k, id = s.id;
      const draw = (name, sc = 1, dx = 0) => { const im = img('inputs/' + name + '.webp'); if (im.complete && im.naturalWidth) g.drawImage(im, cx - box * sc / 2 + dx, cy - box * sc / 2, box * sc, box * sc); };
      if (dev === 'kbm') {
        const key = KBM[id]; if (!key) continue;
        if (key.startsWith('mouse:')) { mouse(g, cx, cy + 3 * k, 64 * k, key.slice(6)); continue; }
        const im = img('inputs/blank_key.webp'); const h = box * 0.98, wide = key.length > 2;
        if (im.complete && im.naturalWidth) plate9(g, im, cx, cy, wide ? h * 1.75 : h, h);
        if (this.fontReady) textCaps(g, wide ? key.toUpperCase() : key, cx, cy, (wide ? 21 : key.length > 1 ? 27 : 32) * k, GOLD, wide ? 0.08 : 0.02);
      } else if (dev === 'ps') {
        if (PS_FACE[id]) { draw('blank_round'); psGlyph(g, PS_FACE[id], cx, cy, 40 * k); }
        else if (id === 'lb' || id === 'rb') draw(id === 'lb' ? 'shoulderleft' : 'shoulderright', 1.12);
        else if (id === 'lt' || id === 'rt') { draw(id === 'lt' ? 'blank_trig_l' : 'blank_trig_r'); if (this.fontReady) textCaps(g, id === 'lt' ? 'L2' : 'R2', cx + (id === 'lt' ? 3 : -3) * k, cy - 2 * k, 33 * k); }
        else draw(PAD_XB[id]);
      } else draw(PAD_XB[id]);
    }
    F.ovr.needsUpdate = true;
  }
  update(dt, st) {
    // st: { dev, stance, bz, bzReady, bzMeter, bzTimer, mod, ready, hp, hpGhost, stam, low, pr }
    const F = this.f; this.t += dt;
    if (F.fit(st.pr)) this.dev = null;
    if (st.dev !== this.dev) { this.dev = st.dev; F.dirty = true; }
    for (const s of this.slots) {
      this.setIcon(s, iconFor(s.id, st));
      const u = s.u; u.uTime.value = this.t; u.uMix.value = Math.min(1, u.uMix.value + dt / 0.14);
      u.uLitCol.value.setRGB(...(st.bz ? [1.0, 0.25, 0.16] : [0.72, 0.93, 1.0]));
    }
    const S = Object.fromEntries(this.slots.map((s) => [s.id, s]));
    const ease = (u, to, r) => u.value + (to - u.value) * Math.min(1, dt * r);
    S.lt.u.uLit.value = ease(S.lt.u.uLit, st.mod ? 1 : 0, 18);
    S.lb.u.uLit.value = ease(S.lb.u.uLit, st.ready ? 1 : 0, 18);
    S.rb.u.uLit.value = ease(S.rb.u.uLit, st.mod || st.ready ? 0.45 : 0, 18); S.rt.u.uLit.value = S.rb.u.uLit.value;
    S.dr.u.uLit.value = ease(S.dr.u.uLit, st.debugOn ? 0.8 : 0, 12);   // debug panel open
    S.dd.u.uLit.value = ease(S.dd.u.uLit, st.iso ? 0.5 : 0, 12);        // isometric camera active
    S.a.u.uLit.value = ease(S.a.u.uLit, st.jumping ? 1 : 0, 18); S.x.u.uLit.value = ease(S.x.u.uLit, st.buffed ? 0.8 : 0, 12);
    // X slot level line: the War Cry's remaining health-regen boost (human, warm parchment) / the nova's cooldown (frost cyan / Berserk red)
    S.x.u.uFill.value = st.buffFrac > 0 ? st.buffFrac : -1; S.x.u.uFillCol.value.setRGB(...(st.bz ? [1.0, 0.18, 0.08] : st.human ? [0.95, 0.82, 0.55] : [0.45, 0.95, 1.0]));
    // R2 slot while it shows World Splitter (modifier + greatsword): its cooldown draining, like the X slot's (22:04)
    S.rt.u.uFill.value = st.mod && st.stance === 'gs' && st.splitFrac > 0 ? st.splitFrac : -1; S.rt.u.uFillCol.value.copy(S.x.u.uFillCol.value);
    // Berserk: the slot fills with the meter (ashen above the level), lights up red when ready (a breathing pulse and
    // the whole frame's gold trim glowing red), burns strongly while active (the level drains with the timer)
    const B = S.du.u;
    if (st.bzReady && !this.wasReady) this.readyFlash = 1;
    this.wasReady = st.bzReady; this.readyFlash = Math.max(0, this.readyFlash - dt * 1.1);
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 2.6);
    // (user 14:07) the UI glows red only IN Berserk; ready shows only on the bar (its flare + shimmer)
    const red = st.bz ? 0.95 + 0.05 * Math.sin(this.t * 7.0) : 0;
    this.redK += (red - this.redK) * Math.min(1, dt * 8);
    B.uFill.value = st.human ? -1 : st.bz ? Math.max(0, st.bzTimer) : st.bzReady ? -1 : Math.min(1, st.bzMeter);   // human form: Ascend is always available (no meter)
    if (st.human) S.du.u.uLit.value = ease(S.du.u.uLit, st.ascending ? 1 : 0.25 + 0.15 * Math.sin(this.t * 2.2), 10);   // a slow cold pulse: the power waiting under the skin
    B.uRed.value = Math.min(1.4, this.redK);
    B.uHold.value = st.revertHold > 0 ? Math.min(1, st.revertHold) : 0;   // hold D-up / V in bone form: Revert to human
    B.uDim.value = 1;
    const rimTo = st.bz ? 0.9 : 0;
    this.rim.material.uniforms.uRim.value += (rimTo - this.rim.material.uniforms.uRim.value) * Math.min(1, dt * 6);
    this.rim.material.uniforms.uTime.value = this.t;
    this.halo.material.uniforms.uHalo.value += ((st.bz ? 0.7 : 0) - this.halo.material.uniforms.uHalo.value) * Math.min(1, dt * 6);
    // bars: Berserk meter (bottom, red: builds with landed hits, lights up when ready, drains with the timer while
    // active) and stun (top, yellow: builds as you are hit, ebbs away; full = a heavy stun, the bar flashes)
    const bb = this.hpBar.material.uniforms, sb = this.stBar.material.uniforms;
    const bzF = st.bz ? Math.max(0, st.bzTimer) : st.bzReady ? 1 : Math.min(1, st.bzMeter);
    if (bzF < (this.bzGhost ?? 0)) { this.bzGhostT = (this.bzGhostT || 0) + dt; if (this.bzGhostT > 0.5) this.bzGhost = Math.max(bzF, this.bzGhost - dt * 0.9); } else { this.bzGhost = bzF; this.bzGhostT = 0; }
    bb.fill.value = bzF; bb.ghost.value = st.bz ? bzF : this.bzGhost; bb.time.value = this.t;
    // ready: the full bar shimmers (a gentle pulse; the flare sits on its end)
    bb.low.value += ((st.bz ? 0.6 : st.bzReady ? 0.2 + 0.25 * pulse : 0) + this.readyFlash * 0.6 - bb.low.value) * Math.min(1, dt * 6);
    bb.low.value = Math.max(bb.low.value, (st.notchFlash || 0) * 1.4);   // a notch knocked off by a hit: the bar flares
    // the ready flare: shown only while the meter is full and Berserk is waiting (not in Berserk itself), with a burst
    // the moment it fills
    { const fu = this.flare.material.uniforms; fu.uTime.value = this.t;
      fu.uK.value += ((st.bzReady ? 0.8 + 0.2 * pulse : 0) + this.readyFlash * 1.2 - fu.uK.value) * Math.min(1, dt * 7); }
    if (st.stun < (this.stGhost ?? 0)) { this.stGhostT += dt; if (this.stGhostT > 0.35) this.stGhost = Math.max(st.stun, this.stGhost - dt * 0.6); } else { this.stGhost = st.stun; this.stGhostT = 0; }
    sb.fill.value = st.stun; sb.ghost.value = this.stGhost; sb.time.value = this.t; sb.low.value = st.stunFlash * 1.5;
    if (st.stunFlash > 0.9) { this.stGhost = 1; this.stGhostT = -0.3; }   // the moment it fills: the whole bar flashes, then drains
    if (F.dirty) { F.dirty = false; this.drawPrompts(); }
    F.render();
  }
}

// ---------------------------------------------------------------- the globes (user art 23 Dec, tools/hud_src): health +
// energy shield (left), mana + spirit (right). Each is its own canvas (750 x 560 art units): back plate -> the liquid
// orb -> the arc bar -> front plate (statue, ring, the dark glass over the orb and the tile windows over the arc).
// The orb is liquid: its level rises and falls with the value - a wavy, sloshing surface with a bright meniscus, a
// slowly swirling body (the art carried by a domain warp), drifting caustics, motes rising, a film of recent loss
// streaking down the glass. The arc bar fills from its bottom end like the frame's bars.
const SURF_N = 48;   // surface wave simulation columns across the orb (GlobeHUD)
const GLOBE_FRAG = `#define SURF_N ${SURF_N}
` + NOISE + `
uniform sampler2D map; uniform vec2 texSize, c; uniform float R, fill, ghost, time, low, seed, blink, glow, kind; uniform float uH[SURF_N];
uniform vec3 hiCol, glowCol;
varying vec2 vPos;
// 3D simplex noise (Ashima / Gustavson) - the liquid's detail lives on the sphere, so it moves AROUND it
vec4 _p4(vec4 x){ return mod(((x * 34.0) + 1.0) * x, 289.0); }
float snoise3(vec3 v){
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0); const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy)); vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz); vec3 l = 1.0 - g; vec3 i1 = min(g.xyz, l.zxy); vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx; vec3 x2 = x0 - i2 + C.yyy; vec3 x3 = x0 - D.yyy;
  i = mod(i, 289.0);
  vec4 p = _p4(_p4(_p4(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  vec3 ns = 0.142857142857 * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z); vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy; vec4 y = y_ * ns.x + ns.yyyy; vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy); vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0; vec4 s1 = floor(b1) * 2.0 + 1.0; vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy; vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x); vec3 p1 = vec3(a0.zw, h.y); vec3 p2 = vec3(a1.xy, h.z); vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = inversesqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3))); p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0); m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
vec3 hash33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
// (11:00) sharp refracted-light caustics: an iterated warp whose 1/x response gives fine bright filaments that knot into a web
float wcaus(vec2 uv, float t){
  vec2 p = uv - 250.0; vec2 i = p; float c = 1.0;
  for (int n = 0; n < 5; n++) { float tt = t * (1.0 - 3.5 / float(n + 1)); i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / 0.005), p.y / (cos(i.y + tt) / 0.005))); }
  c /= 5.0; c = 1.17 - pow(c, 1.4); return pow(abs(c), 8.0);
}
vec2 hash22(vec2 p){ vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
// (11:10) pool-style caustics: the light network of a moving cell pattern - bright where neighbouring cells meet, so it
// forks into a web of fine branching filaments; warped so the strands curve, and two layers at different scales and
// speeds laid together so the junctions flare and the web shimmers as they slide over each other
float vlayer(vec2 p, float t, float k){
  vec2 i = floor(p), f = p - i; float f1 = 8.0, f2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)), o = hash22(i + g); o = 0.5 + 0.42 * sin(t * (0.6 + 0.5 * o) + 6.2832 * o);
    float d = length(g + o - f); if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  return exp(-(f2 - f1) * k);
}
float vcaus(vec2 p, float t, float k){
  p += 0.35 * vec2(snoise(p * 0.45 + vec2(t * 0.07, 0.0)), snoise(p * 0.45 + vec2(5.2, -t * 0.06)));
  float a = vlayer(p, t, k), b = vlayer(mat2(0.8, -0.6, 0.6, 0.8) * p * 1.6 + 3.7, t * 1.3, k);
  return a * 0.75 + b * 0.45 + a * b * 1.6;
}
// particles suspended in the liquid: jittered 3D cells around a point of a turning sphere (S, unit), each cell maybe
// holding one particle that bobs on its own; returns (disc coverage, its rim, a per-particle random, the nearest
// particle's centre-distance 0..1)
vec4 motes(vec3 S, float sc, float t, float occ, float sz){
  vec3 p = S * sc + vec3(0.0, -t * 0.06, 0.0); vec3 ip = floor(p), fp = p - ip;
  float cov = 0.0, rim = 0.0, rnd = 0.0, dn = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(float(x), float(y), float(z)); vec3 h = hash33(ip + o);
    if (h.x > occ) continue;
    vec3 h2 = hash33(ip + o + 17.3);
    vec3 cp = o + 0.2 + 0.6 * h2 + 0.12 * sin(t * (0.25 + 0.3 * h) + h * 6.2832);
    float rr = sz * (0.55 + 0.7 * h.y);
    float dd = length(cp - fp) / rr;
    if (dd < dn) { dn = dd; rnd = h.z; }
  }
  cov = 1.0 - smoothstep(0.3, 1.0, dn); rim = exp(-pow((dn - 0.78) / 0.12, 2.0));
  return vec4(cov, rim, rnd, dn);
}
mat3 rotY(float a){ float c0 = cos(a), s0 = sin(a); return mat3(c0, 0.0, -s0, 0.0, 1.0, 0.0, s0, 0.0, c0); }
mat3 rotX(float a){ float c0 = cos(a), s0 = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c0, s0, 0.0, -s0, c0); }
// the orb's art wrapped on a turning sphere: a point of the ball (P, y up) is turned, then read back from the art
// at its turned x / y (front and back hemispheres share the disc, so it is continuous across the limb) - detail
// sweeps across the face and bunches up as it rolls round the edge, like a real ball of liquid seen from the front
vec3 shell(sampler2D map, vec3 P, mat3 M, float k, float tw, float t, float s){
  vec3 Q = M * P;
  Q.xy += vec2(snoise3(Q * 1.3 + vec3(s, t * 0.04, 0.0)), snoise3(Q * 1.3 + vec3(7.1 + s, 0.0, t * 0.04))) * tw;   // gentle inner turbulence
  vec2 a = Q.xy * vec2(1.0, -1.0); a *= min(1.0, 0.98 / max(length(a), 1e-4));
  vec2 ua = (c + a * R * k) / texSize; ua.y = 1.0 - ua.y;
  vec4 A = texture2D(map, ua); return A.rgb / max(A.a, 0.08);
}
void main(){
  vec2 d = (vPos - c) / R; float r = length(d);
  if (r > 1.03) discard;
  float t = time;
  vec2 uv0 = vPos / texSize; uv0.y = 1.0 - uv0.y;
  float mask = texture2D(map, uv0).a * (1.0 - smoothstep(0.985, 1.0, r));
  // the surface (d.y grows downward: level 0 sits at d.y = 1, level 1 at d.y = -1): a real 1D wave simulation across
  // the liquid's width (GlobeHUD: a loss drops a dent in where the blow lands, the waves run out, bounce off the glass
  // and die away; draining stirs it a little); at rest it lies still (09:58 / 10:07), the meniscus creeping up the glass
  float live = smoothstep(0.0, 0.03, fill) * (1.0 - smoothstep(0.97, 1.0, fill));
  float yl = 1.0 - 2.0 * fill, hw = sqrt(max(0.02, 1.0 - yl * yl)), xn = clamp(d.x / hw, -1.0, 1.0);
  float fx = (xn * 0.5 + 0.5) * float(SURF_N - 1); int i0 = int(floor(fx)); int i1 = min(i0 + 1, SURF_N - 1); float fr = fx - float(i0);
  float hs = mix(uH[i0], uH[i1], smoothstep(0.0, 1.0, fr)) * hw; float slope = (uH[i1] - uH[i0]) * float(SURF_N - 1) * 0.5;
  float wave = hs - 0.016 * hw * pow(smoothstep(0.7, 1.0, abs(xn)), 2.0) + 0.0012 * snoise(vec2(d.x * 3.0 + t * 0.2, t * 0.3 + seed));
  float ys = 1.0 - 2.0 * fill + wave * live;
  float depth = d.y - ys;
  float px = 1.3 / R;
  float inL = smoothstep(-px, px, depth) * step(0.0005, fill);
  // the liquid body (09:42 real liquid filling the space; 10:00 not spirally / distorted: a SPHERICAL motion that moves
  // around towards the edges, giving it frontal depth): two shells of the orb's art on turning spheres - the outer one
  // turning one way, a smaller inner one slower the other way and seen through it - plus 3D-noise billows, dark
  // tendrils and glowing veins that all live on the same turning sphere, light from the core and a fresnel rim
  float z = sqrt(max(0.0, 1.0 - r * r));
  vec3 P = vec3(d.x, -d.y, z);
  mat3 Mo = rotY(t * 0.11 + seed) * rotX(0.3 + 0.08 * sin(t * 0.05 + seed));
  float ri = 0.82, zi = sqrt(max(0.0, ri * ri - r * r));
  vec3 Pi = vec3(d.x, -d.y, zi) / ri;
  mat3 Mi = rotY(-t * 0.06 + seed * 2.0) * rotX(-0.2);
  vec3 outerL = shell(map, P, Mo, 0.88, 0.07, t, seed);
  vec3 innerL = shell(map, Pi, Mi, 0.85, 0.05, t, seed + 4.0);
  float inner = smoothstep(ri, ri - 0.12, r);
  vec3 base = mix(outerL, mix(outerL, innerL * 0.85, 0.45), inner);
  vec3 So = Mo * P, Si = Mi * Pi;
  float dens = 0.5 + 0.5 * snoise3(So * 0.9 + vec3(0.0, t * 0.03, seed));                              // big slow billows
  float tend = smoothstep(0.25, 0.75, snoise3(Si * 1.5 + vec3(seed, -t * 0.03, 0.0)) * 0.5 + 0.5);       // dark folds deeper in
  float vein = pow(1.0 - abs(snoise3(So * 2.0 + vec3(t * 0.05, 0.0, seed))), 9.0) * smoothstep(0.45, 0.8, dens);
  float isHp = 1.0 - kind;
  vein = 0.0;                                                                // (11:00 / 11:10) no traced vein lines in either globe
  float body = mix(0.42, 1.08, smoothstep(0.0, 0.65, z)) * (1.0 - 0.38 * tend * inner) * (0.86 + 0.22 * dens);   // soft billows only
  float under = exp(-max(depth, 0.0) * 4.5);
  float c1 = 1.0 - abs(snoise3(So * 2.6 + vec3(0.0, t * 0.12, 1.0)));
  float c2 = 1.0 - abs(snoise3(So * 4.1 - vec3(t * 0.1, 0.0, 3.0)));
  float caus = (pow(c1, 5.0) * 0.5 + pow(c2, 6.0) * 0.32) * smoothstep(0.35, 0.75, dens) * 0.0;   // (11:10) the old noise-ridge caustics are gone from both
  // (11:00) health: detailed caustics - light from above refracted through the surface into a fine filament web that
  // rides the turning sphere (two webs at different depths, the deeper one finer and dimmer)
  float wc = 0.0, wc2 = 0.0;
  {
    wc = isHp > 0.5 ? vcaus(So.xy * 3.0 + So.z * 0.9 + seed * 3.0, t * 0.25 + 23.0, 4.0) : vcaus(So.xy * 2.5 + So.z * 0.7 + seed * 3.0, t * 0.4 + 23.0, 11.0);   // (11:33) larger scale
    wc2 = isHp > 0.5 ? 0.0 : vcaus(Si.xy * 3.6 - Si.z * 0.6 + seed * 7.0, t * 0.32 + 51.0, 12.0);
  }
  // fine motes riding the turning sphere, drifting up
  float mote = smoothstep(0.88, 0.98, snoise3(So * 11.0 + vec3(0.0, -t * 0.35, seed * 3.0))) * smoothstep(0.0, 0.25, depth) * z;
  vec3 col = base * body;
  {
    float lit = (0.35 + 0.65 * under) * (0.55 + 0.45 * smoothstep(-0.2, 0.7, -d.y + 0.3)) * smoothstep(0.0, 0.5, z);
    col += mix(hiCol, isHp > 0.5 ? vec3(1.0, 0.78, 0.7) : vec3(0.75, 0.95, 1.0), 0.35) * (min(wc, 2.0) * (isHp > 0.5 ? 0.1 : 0.55) + min(wc2, 2.0) * 0.2) * lit;   // (11:18) health: only a faint, soft light through the plasma
  }
  if (isHp > 0.5) {
    // blood cells drifting in the plasma at three depths: deep-red discs with a lit rim and the pale dished centre of a
    // red cell; the deeper layers smaller, softer and dimmer (seen through more blood)
    for (int L = 0; L < 3; L++) {
      float rk = 1.0 - 0.17 * float(L); if (r >= rk) continue;
      vec3 PL = vec3(d.x, -d.y, sqrt(rk * rk - r * r)) / rk;
      mat3 ML = rotY(t * (0.09 - 0.05 * float(L)) + seed + float(L) * 1.7) * rotX(0.25 - 0.2 * float(L));
      vec4 m = motes(ML * PL, 6.5 + 2.5 * float(L), t + float(L) * 9.0, 0.62, 0.32);
      float fade = (1.0 - 0.3 * float(L)) * smoothstep(0.0, 0.35, PL.z) * smoothstep(0.0, 0.03, depth);
      float dish = exp(-m.w * m.w * 9.0);
      vec3 cell = base * (1.05 + 0.3 * m.z) * (1.0 - 0.4 * dish) * (0.8 + 0.4 * under);
      col = mix(col, cell, m.x * m.x * 0.85 * fade);
      col += mix(hiCol, vec3(1.0, 0.7, 0.62), 0.3) * m.y * (0.12 - 0.03 * float(L)) * fade * (0.6 + 0.4 * under);
    }
    // (11:41) spherical depth: the ball of blood darkens toward its curved edge, glows from a core lifted toward the
    // light (upper left), with slow darker depths turning on the inner sphere and a soft lit rim just inside the glass
    { float lim = pow(z, 0.55);
      vec2 lc = d - vec2(-0.22, -0.28);
      float core = exp(-dot(lc, lc) * 2.4);
      vec3 Sn = Si * 1.3 + vec3(0.0, t * 0.02, seed);
      float dk = smoothstep(0.35, 0.85, snoise3(Sn) * 0.5 + 0.5);
      col *= mix(0.7, 1.0, lim) * (1.0 - 0.28 * dk * inner);
      col += base * core * 0.38 * smoothstep(0.0, 0.05, depth);
      col += mix(base, hiCol, 0.5) * pow(1.0 - z, 4.0) * 0.35 * smoothstep(-0.2, 0.6, -d.x - d.y * 0.6 + 0.2); }
    // fine plasma specks catching the light
    vec4 sp = motes(So, 18.0, t * 1.3, 0.35, 0.12);
    col += vec3(1.0, 0.72, 0.62) * (1.0 - smoothstep(0.0, 1.0, sp.w)) * 0.6 * smoothstep(0.0, 0.03, depth) * z;
  } else {
    // (11:00) mana: a magical glimmer - glitter suspended through the orb at three depths, each fleck its own shade
    // of the blue spectrum (ice cyan -> sapphire -> violet), twinkling as it turns past the light
    // (11:33) depth: luminous arcane mist deep inside - soft veils of shifting cyan / violet light drifting on the inner
    // sphere, so the glitter hangs in a glowing volume rather than on a flat field
    { vec3 Sn = Si * 1.4 + vec3(0.0, t * 0.025, seed);
      float n1 = snoise3(Sn) * 0.5 + 0.5, n2 = snoise3(Sn * 2.1 + vec3(t * 0.03, 3.0, 0.0)) * 0.5 + 0.5;
      float neb = smoothstep(0.45, 0.95, n1 * 0.7 + n2 * 0.45) * inner * smoothstep(0.0, 0.05, depth);
      vec3 nc = mix(vec3(0.25, 0.65, 1.0), vec3(0.55, 0.35, 1.0), smoothstep(0.3, 0.8, n2));
      col += nc * neb * 0.22; col *= 1.0 - 0.18 * (1.0 - n1) * inner; }
    for (int L = 0; L < 4; L++) {
      float rk = 1.0 - 0.13 * float(L); if (r >= rk) continue;
      vec3 PL = vec3(d.x, -d.y, sqrt(rk * rk - r * r)) / rk;
      mat3 ML = rotY(t * (0.13 - 0.07 * float(L)) + seed + float(L) * 2.3) * rotX(-0.15 + 0.25 * float(L));
      vec4 m = motes(ML * PL, 9.0 + 4.0 * float(L), t * 1.4 + float(L) * 5.0, 0.85, 0.16);
      float tw = pow(0.5 + 0.5 * sin(t * (1.6 + 2.6 * m.z) + m.z * 40.0), 5.0);
      vec3 hue = m.z < 0.4 ? mix(vec3(0.55, 0.95, 1.0), vec3(0.35, 0.6, 1.0), m.z / 0.4) : mix(vec3(0.35, 0.6, 1.0), vec3(0.68, 0.5, 1.0), (m.z - 0.4) / 0.6);
      float pt = exp(-m.w * m.w * 9.0), halo = exp(-m.w * m.w * 2.2) * 0.25;
      float fade = (1.0 - 0.2 * float(L)) * smoothstep(0.0, 0.4, PL.z) * smoothstep(0.0, 0.03, depth);
      col += hue * (pt * (0.5 + 2.8 * tw) + halo * tw * 1.8) * 0.9 * fade;
    }
  }
  col += base * exp(-r * r * 2.6) * 0.45;                                  // light scattered out of the core
  col += hiCol * (vein * 0.5 + caus * 0.38 * (0.45 + 0.55 * under) + under * 0.2 + mote * 0.55);
  col += hiCol * pow(1.0 - z, 3.0) * 0.3;                                  // the curved wall's fresnel rim
  // (user 11:51) spherical shading over the whole ball: lit from the top left, shadowed to the bottom right, darker at
  // the base, with a broad soft sheen where the light meets the curve
  { vec3 N = normalize(vec3(d.x, -d.y, z + 0.05)), Ld = normalize(vec3(-0.55, 0.6, 0.6));
    float lam = dot(N, Ld);
    col *= mix(mix(0.3, 0.58, kind), 1.15, smoothstep(-0.7, 0.85, lam)) * mix(1.0, mix(0.6, 0.9, kind), smoothstep(0.15, 1.0, d.y));   // (12:06) mana: much lighter shadowing than health
    col += mix(hiCol, vec3(1.0), 0.4) * pow(max(lam, 0.0), 10.0) * 0.12; }
  col *= 1.0 + low * (0.28 + 0.28 * sin(t * 6.5));
  // the surface cross-section (10:07): just under the surface a thin oily film rides on the liquid - lighter, marbled
  // streaks drawn out along the surface with a faint thin-film sheen - parted from the body by a fine dark line
  float fd = depth - 0.004;
  float fb = 0.024 + 0.004 * snoise(vec2(d.x * 3.0 + seed, t * 0.08));   // (11:20) a thin film, not a foamy band          // the film's lower edge, gently uneven
  float film = smoothstep(0.0, 0.003, fd) * (1.0 - smoothstep(fb - 0.005, fb, fd)) * live;
  float oil = fbm2(vec2(d.x * 4.0 + 0.8 * snoise(vec2(d.x * 1.2, t * 0.05 + seed)) - t * 0.025, fd * 70.0 + seed));
  float oil2 = smoothstep(0.35, 0.75, fbm2(vec2(d.x * 9.0 - t * 0.04 + 3.0, fd * 140.0 - seed)));
  vec3 sheen = 0.5 + 0.5 * cos(6.2832 * (oil * 1.4 + fd * 6.0 + vec3(0.0, 0.33, 0.67)));
  vec3 filmC = mix(base * 1.3, hiCol, 0.16) * (0.85 + 0.3 * oil) + hiCol * oil2 * 0.1 + sheen * 0.05;
  col = mix(col, filmC, film * 0.6);
  float sep = exp(-abs(fd - fb - 0.004) / (1.1 * px)) * live;               // the fine dark parting line under it
  col *= 1.0 - 0.5 * sep;
  col += hiCol * exp(-abs(fd - fb - 0.016) / (2.5 * px)) * live * 0.06;     // and a faint light seam just below
  // the meniscus line (brighter where a wave face tilts to the light), and the far side of the surface seen from just
  // above it (a lighter sheet)
  float men = exp(-abs(depth) / (1.1 * px)) * live * (1.0 + 2.5 * clamp(-slope, 0.0, 0.6));
  float sheet = smoothstep(0.0, 0.01, depth) * (1.0 - smoothstep(0.01, 0.035, depth)) * live * 0.5 * (0.6 + 0.4 * snoise(vec2(d.x * 5.0 - t * 0.8, seed)));
  col += hiCol * (men * 1.0 + sheet * 0.3);
  // recent loss: a translucent film still clinging to the glass, streaking down
  float yg = 1.0 - 2.0 * ghost;
  float inG = smoothstep(yg - px, yg + px, d.y) * (1.0 - inL) * step(fill + 0.002, ghost);
  // (user 12:08) the residue runs down the curved glass: the streaks follow the sphere's meridians (x over the chord's
  // half-width, so they bow in toward the top and bottom) and slide down in latitude, bunching where the glass curves away
  float mer = d.x / sqrt(max(0.04, 1.0 - d.y * d.y)), lat = asin(clamp(d.y, -1.0, 1.0));
  float streak = smoothstep(0.35, 0.85, fbm2(vec2(mer * 6.0 + seed, lat * 1.1 - t * 0.5)));
  vec3 gc = mix(base * 0.8, glowCol, 0.3);
  float ga = inG * (0.12 + 0.3 * streak) * smoothstep(0.0, 0.35, d.y - yg + 0.05);
  // light spilling up the glass above the surface
  float spill = exp(-max(-depth, 0.0) * 10.0) * (1.0 - inL) * live;
  vec3 pc = col * inL + gc * ga + glowCol * spill * 0.3 + glowCol * (blink * 0.55 + glow * 0.4) * inL;
  float a = clamp(inL + ga + spill * 0.12, 0.0, 1.0);
  gl_FragColor = vec4(pc, a) * mask;
}`;
const ARC_FRAG = NOISE + `
uniform sampler2D map; uniform vec2 texSize, c; uniform float R, rIn, rOut, a0, a1, wrap, fill, ghost, time, seed, flash;
uniform vec3 hiCol, ghostCol, glowCol;
varying vec2 vPos;
void main(){
  vec2 dv = vPos - c; float r = length(dv);
  if (r < R + 3.0) discard;
  vec2 uv0 = vPos / texSize; uv0.y = 1.0 - uv0.y;
  float mask = texture2D(map, uv0).a; if (mask < 0.003) discard;
  float t = time;
  float th = degrees(atan(dv.y, dv.x)); if (wrap > 0.5 && th < 0.0) th += 360.0;
  float u = (th - a0) / (a1 - a0);                    // 0 at the bottom end, 1 at the top end
  float span = abs(a1 - a0) * 0.01745 * (rIn + rOut) * 0.5, s = u * span, v = clamp((r - rIn) / (rOut - rIn), 0.0, 1.0);
  float w = rOut - rIn;
  // flowing liquid: the bar's own art carried along the arc by a domain warp
  vec2 p = vec2(s, v * w) / w + seed;
  vec2 q = vec2(fbm2(p * vec2(0.32, 0.8) + vec2(-t * 0.21, t * 0.05)), fbm2(p * vec2(0.32, 0.8) + vec2(4.3 - t * 0.14, 1.7 - t * 0.06)));
  float da = (q.x - 0.5) * w * 0.5 / r * sign(a1 - a0);
  float ca = cos(da), sa = sin(da); vec2 sp = c + mat2(ca, sa, -sa, ca) * dv * (1.0 + (q.y - 0.5) * 0.02);
  vec2 tuv = sp / texSize; tuv.y = 1.0 - tuv.y;
  vec4 sm = texture2D(map, tuv); vec3 base = sm.rgb / max(sm.a, 0.08);
  float wob = (snoise(vec2(v * 2.2, t * 1.5 + seed)) * 0.09 + sin(v * 5.5 + t * 4.6) * 0.035) * w;
  float live = step(0.002, fill) * step(fill, 0.998);
  float se = fill * span + wob * live + (fill >= 0.998 ? w * 2.0 : 0.0);
  float dd = se - s;
  float inL = smoothstep(-0.7, 0.7, dd) * step(0.0005, fill);
  vec2 cp = p * vec2(0.3, 0.85) + q * 1.3;
  float c1 = 1.0 - abs(snoise(cp + vec2(-t * 0.36, 0.0)));
  float c2 = 1.0 - abs(snoise(cp * 1.6 + vec2(-t * 0.62, t * 0.15) + 3.1));
  float caus = pow(c1, 4.0) * 0.5 + pow(c2, 5.0) * 0.3;
  float shade = mix(1.1, 0.62, abs(v - 0.4) * 1.6) * (0.86 + 0.28 * q.x);
  float period = span + w * 30.0, bc = -w * 12.0 + mod(t * w * 7.0 + seed * 300.0, period);
  float sw = exp(-pow((s - bc) / (w * 1.2), 2.0)) * (0.55 + 0.45 * snoise(vec2(p.x * 0.6, t * 0.7)));
  vec3 col = base * shade + hiCol * (caus * 0.45 + sw * 0.8) + hiCol * flash * 0.8;
  float men = exp(-max(dd, 0.0) / (w * 0.2)) * live;
  col += hiCol * men * (1.0 + 0.25 * sin(t * 6.0 + v * 8.0));
  float sg = ghost * span;
  float inG = (1.0 - inL) * smoothstep(-0.7, 0.7, sg - s) * step(fill + 0.0005, ghost);
  vec3 gc = mix(base * 0.7, ghostCol, 0.5);
  float ga = inG * 0.55;
  float spill = exp(-max(-dd, 0.0) / (w * 0.25)) * (1.0 - inL) * live;
  vec3 pc = col * inL + gc * ga + glowCol * spill * 0.5;
  float a = clamp(inL + ga + spill * 0.22, 0.0, 1.0);
  gl_FragColor = vec4(pc, a) * mask;
}`;
// art geometry (measured from the art, tools/hud_src): the orb's centre + radius, the arc's radii and end angles
// (degrees, 0 = right, 90 = down; a0 = the bottom end where it fills from, a1 = the top end)
const GLOBES = {
  hp: { pre: 'globe_hp', c: [433.8, 312.8], R: 193.6, arc: { rIn: 199, rOut: 240, a0: 111, a1: -93, wrap: 0 }, seed: 1.3,
    hi: [1.0, 0.45, 0.38], glow: [1.0, 0.16, 0.08], arcHi: [0.55, 1.0, 0.95], arcGhost: [0.8, 1.0, 1.0], arcGlow: [0.2, 0.9, 0.85] },
  mp: { pre: 'globe_mp', c: [313.5, 313.7], R: 198.3, arc: { rIn: 204, rOut: 231, a0: 88, a1: 273, wrap: 1 }, seed: 7.9,
    hi: [0.45, 0.72, 1.0], glow: [0.15, 0.45, 1.0], arcHi: [1.0, 0.93, 0.72], arcGhost: [1.0, 0.97, 0.85], arcGlow: [0.95, 0.8, 0.45] },
};
export class GlobeHUD {
  constructor(root, side) {
    const G = this.G = GLOBES[side];
    this.el = document.createElement('div'); this.el.id = side + 'globe'; this.el.className = 'globe'; root.appendChild(this.el);
    const F = this.f = new Frame(this.el, 750, 560);
    F.image(G.pre + '_back.webp');
    const map = tex(G.pre + '_bars.webp'), V2 = (a) => new THREE.Vector2(...a), C = (a) => new THREE.Color(...a);
    this.orb = F.quad(0, 0, F.W, F.H, F.mat(GLOBE_FRAG, { map: { value: map }, texSize: { value: V2([F.W, F.H]) }, c: { value: V2(G.c) }, R: { value: G.R },
      fill: { value: 1 }, ghost: { value: 1 }, time: { value: 0 }, uH: { value: new Float32Array(SURF_N) }, low: { value: 0 }, seed: { value: G.seed }, blink: { value: 0 }, glow: { value: 0 }, kind: { value: side === 'mp' ? 1 : 0 },
      hiCol: { value: C(G.hi) }, glowCol: { value: C(G.glow) } }));
    this.arc = F.quad(0, 0, F.W, F.H, F.mat(ARC_FRAG, { map: { value: map }, texSize: { value: V2([F.W, F.H]) }, c: { value: V2(G.c) }, R: { value: G.R },
      rIn: { value: G.arc.rIn }, rOut: { value: G.arc.rOut }, a0: { value: G.arc.a0 }, a1: { value: G.arc.a1 }, wrap: { value: G.arc.wrap },
      fill: { value: 0 }, ghost: { value: 0 }, time: { value: 0 }, seed: { value: G.seed + 3.3 }, flash: { value: 0 },
      hiCol: { value: C(G.arcHi) }, ghostCol: { value: C(G.arcGhost) }, glowCol: { value: C(G.arcGlow) } }));
    F.image(G.pre + '_front.webp');
    F.warm();
    this.t = 0; this.lvl = 1; this.vel = 0; this.sh = new Float32Array(SURF_N); this.sv = new Float32Array(SURF_N); this.acc = 0; this.prevFill = 1; this.arcGhost = null; this.arcGhostT = 0;   // (12:23) the arc's trailing ghost snaps to the first value (no drain-down at load)
  }
  // v: { fill, ghost, arc, arcOn, low, blink, glow, flash }
  update(dt, v, pr) {
    const F = this.f; this.t += dt; F.fit(pr);
    // the level pours: a critically damped approach (no bounce - a loss drains away over ~0.6 s, regeneration creeps up)
    const h = Math.min(dt, 0.05), k = 30, damp = 2 * Math.sqrt(k);
    this.vel += ((v.fill - this.lvl) * k - this.vel * damp) * h; this.lvl += this.vel * h;
    // the surface: a 1D wave equation over SURF_N columns (reflecting at the glass, damped, volume kept), stepped at a
    // fixed 240 Hz. A loss drops a dent in where the blow 'lands' (off centre), waves run out, bounce back and die
    // away in ~2 s; while it drains the outflow stirs it a little; at rest it is flat.
    const drop = this.prevFill - v.fill; this.prevFill = v.fill;
    const H = this.sh, Vv = this.sv, N = SURF_N;
    if (drop > 0.004) {
      const j = Math.min(1, 0.3 + drop * 3), at = (0.2 + Math.random() * 0.6) * (N - 1), wd = 2.0 + Math.random() * 1.5;
      for (let i = 0; i < N; i++) Vv[i] -= j * 0.8 * Math.exp(-(((i - at) / wd) ** 2));
    }
    if (Math.abs(this.vel) > 0.02 && Math.random() < h * 30) { const i = (Math.random() * N) | 0; Vv[i] += (Math.random() - 0.5) * Math.min(0.1, Math.abs(this.vel) * 0.2); }
    this.acc = Math.min(this.acc + h, 0.05); const st = 1 / 240, c2 = (N * 0.6) ** 2, dmp = 2.2;
    while (this.acc >= st) {
      this.acc -= st;
      for (let i = 0; i < N; i++) { const l = H[i > 0 ? i - 1 : 1], r = H[i < N - 1 ? i + 1 : N - 2]; Vv[i] += (c2 * (l + r - 2 * H[i]) - dmp * Vv[i]) * st; }
      let m = 0; for (let i = 0; i < N; i++) { H[i] += Vv[i] * st; m += H[i]; } m /= N; for (let i = 0; i < N; i++) H[i] = Math.max(-0.1, Math.min(0.1, H[i] - m));
    }
    const o = this.orb.material.uniforms;
    o.fill.value = Math.max(0, Math.min(1, this.lvl)); o.ghost.value = Math.max(o.fill.value, v.ghost); o.time.value = this.t;
    o.uH.value.set(H); o.low.value += ((v.low ? 1 : 0) - o.low.value) * Math.min(1, dt * 4);
    o.blink.value = v.blink || 0; o.glow.value = v.glow || 0;
    const a = this.arc.material.uniforms, af = v.arcOn ? v.arc : 0;
    if (this.arcGhost === null) this.arcGhost = af;
    if (af < this.arcGhost) { this.arcGhostT += dt; if (this.arcGhostT > 0.5) this.arcGhost = Math.max(af, this.arcGhost - dt * 0.9); } else { this.arcGhost = af; this.arcGhostT = 0; }
    a.fill.value = af; a.ghost.value = this.arcGhost; a.time.value = this.t; a.flash.value = v.flash || 0;
    F.render();
  }
}

// ---------------------------------------------------------------- the boss HUD (top centre)
export class BossHUD {
  constructor(root) {
    this.el = document.createElement('div'); this.el.id = 'bhud'; root.appendChild(this.el);
    const F = this.f = new Frame(this.el, 1332, 230);
    F.image('boss_back.webp');
    const bt = tex('boss_bar.webp');
    this.bar = F.quad(75, 103, 1185, 28, F.mat(BAR_FRAG, { map: { value: bt }, rect: { value: new THREE.Vector4(75, 103, 1185, 28) }, win: { value: new THREE.Vector2(83, 1250) },
      texSize: { value: new THREE.Vector2(F.W, F.H) }, fill: { value: 1 }, ghost: { value: 1 }, time: { value: 0 }, low: { value: 0 }, seed: { value: 9.1 },
      hiCol: { value: new THREE.Color(1.0, 0.4, 0.33) }, ghostCol: { value: new THREE.Color(1.0, 0.85, 0.7) }, glowCol: { value: new THREE.Color(1.0, 0.15, 0.08) } }));
    F.image('boss_front.webp');
    F.overlay(); F.warm();
    this.t = 0; this.name = ''; this.on = false; this.offT = 9; this.fontReady = false;
    (document.fonts ? document.fonts.load("600 40px 'Cormorant SC'") : Promise.resolve()).then(() => { this.fontReady = true; F.dirty = true; });
  }
  drawName() {
    const F = this.f, g = F.g2, k = F.k; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, F.pxW, F.pxH);
    if (!this.fontReady || !this.name) return void (F.ovr.needsUpdate = true);
    const size = 40 * k; g.save(); g.font = `600 ${size}px 'Cormorant SC','Cormorant Garamond',serif`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    if ('letterSpacing' in g) g.letterSpacing = (size * 0.14).toFixed(1) + 'px';
    g.shadowColor = 'rgba(0,0,0,0.9)'; g.shadowBlur = size * 0.18; g.shadowOffsetY = size * 0.05; g.fillStyle = '#e7e0ea';
    g.fillText(this.name, 92 * k, 86 * k); g.restore(); F.ovr.needsUpdate = true;
  }
  update(dt, b, pr) {   // b: { name, hp, ghost } or null
    const on = !!b; if (on !== this.on) { this.on = on; this.el.classList.toggle('on', on); }
    this.offT = on ? 0 : this.offT + dt; if (this.offT > 1.5) return;   // faded out (CSS 1.2 s): stop drawing
    const F = this.f; this.t += dt;
    F.fit(pr);
    if (b && b.name !== this.name) { this.name = b.name; F.dirty = true; }
    if (F.dirty) { F.dirty = false; this.drawName(); }
    if (b) { const u = this.bar.material.uniforms; u.fill.value = b.hp; u.ghost.value = Math.max(b.hp, b.ghost); u.time.value = this.t; u.low.value = b.hp < 0.25 ? 0.5 : 0; }
    F.render();
  }
}
