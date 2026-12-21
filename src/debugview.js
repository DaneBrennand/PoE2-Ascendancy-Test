// Debug views (F4 cycles): render the scene directly (no post) with every mesh swapped to a diagnostic material.
//   material  - "clown pass": one flat colour per material (fixed colours for the character's layers), legend on screen
//   mesh      - one flat colour per mesh object
//   normals   - world-space normals
//   lighting  - white surfaces under the scene's lights (lighting / shadows only)
//   wireframe - material colours as wireframe
// Alpha cutouts and double-sided surfaces are kept (so torn cloth reads correctly); particles, lines and transparent
// effects are hidden. The ID views are lit by a matcap (no scene lights needed), so they read in the dark arena too.
import * as THREE from 'three';

const MODES = ['off', 'material', 'mesh', 'normals', 'lighting', 'wireframe'];
// fixed colours for the character's layers (legs < skirt < plates)
const FIXED = { BeastShellBody_Opaque: 0xd01818, BeastShellBody_Double: 0x1f4fe0, BeastShellBottom: 0x18b030 };

function hashColor(str) {
  let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return new THREE.Color().setHSL(((h >>> 0) % 360) / 360, 0.65, 0.5);
}
function makeMatcap() {
  const N = 128, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1, r2 = u * u + v * v; const i = (y * N + x) * 4;
    const z = Math.sqrt(Math.max(0, 1 - r2)); const l = Math.max(0, u * -0.35 + v * 0.55 + z * 0.75);   // key from upper left
    const c = Math.min(255, Math.round(255 * (0.28 + 0.72 * l + 0.25 * Math.pow(l, 24))));
    d[i] = d[i + 1] = d[i + 2] = c; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N); t.needsUpdate = true; return t;
}
const cutout = (m, src) => {   // keep the source's alpha cutout, never its colour
  if (!(src.alphaTest > 0) || !src.map) return m;
  m.map = src.map; m.alphaTest = src.alphaTest;
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a *= texture2D( map, vMapUv ).a;'); };
  m.customProgramCacheKey = () => 'dbgcut';
  return m;
};

export class DebugViews {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera; this.mode = 'off';
    this.matcap = makeMatcap(); this.cache = new Map(); this._swap = [];
    this.legend = document.createElement('div');
    Object.assign(this.legend.style, { position: 'fixed', right: '14px', top: '60px', font: '12px/1.5 monospace', color: '#ddd', background: 'rgba(0,0,0,0.55)', padding: '8px 10px', zIndex: 50, display: 'none', pointerEvents: 'none', maxHeight: '80vh', overflow: 'hidden' });
    document.body.appendChild(this.legend);
    addEventListener('keydown', (e) => { if (e.code === 'F4') { e.preventDefault(); this.cycle(); } });
  }
  get active() { return this.mode !== 'off'; }
  cycle() { this.set(MODES[(MODES.indexOf(this.mode) + 1) % MODES.length]); }
  set(mode) { this.mode = MODES.includes(mode) ? mode : 'off'; this.legend.style.display = this.active ? 'block' : 'none'; this._legendKey = null; }
  colorFor(o, m) {
    if (this.mode === 'mesh') return hashColor(o.name || o.uuid);
    const n = m.name || m.type + ':' + m.uuid.slice(0, 6); return FIXED[n] !== undefined ? new THREE.Color(FIXED[n]) : hashColor(n);
  }
  matFor(o, src) {
    const key = this.mode + '|' + src.uuid + (this.mode === 'mesh' ? '|' + o.uuid : '');
    let m = this.cache.get(key); if (m) return m;
    const side = src.side;
    if (this.mode === 'normals') m = cutout(new THREE.MeshNormalMaterial({ side }), src);
    else if (this.mode === 'lighting') m = cutout(new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.75, metalness: 0, side }), src);
    else m = cutout(new THREE.MeshMatcapMaterial({ matcap: this.matcap, color: this.colorFor(o, src), side, wireframe: this.mode === 'wireframe' }), src);
    if (src.defines && src.defines.DEPTH_LAYER) m.defines = Object.assign({}, m.defines, { DEPTH_LAYER: src.defines.DEPTH_LAYER });   // same armour depth layering as the shaded pass
    this.cache.set(key, m); return m;
  }
  render() {
    const R = this.renderer, S = this.scene, sw = this._swap; sw.length = 0; const legend = new Map();
    S.traverseVisible((o) => {
      const m = o.material; if (!m) return;
      const fx = o.isPoints || o.isLine || o.isSprite || Array.isArray(m) || (m.transparent && !(m.alphaTest > 0)) || m.depthWrite === false || m.colorWrite === false || !o.isMesh;
      if (fx) { sw.push(o, m, 1); o.visible = false; return; }
      sw.push(o, m, 0); o.material = this.matFor(o, m);
      if (this.mode === 'material' || this.mode === 'wireframe' || this.mode === 'mesh') { const n = this.mode === 'mesh' ? (o.name || o.uuid.slice(0, 8)) : (m.name || m.type); if (!legend.has(n)) legend.set(n, '#' + o.material.color.getHexString()); }
    });
    const bg = S.background, fog = S.fog; S.background = this._bg || (this._bg = new THREE.Color(0x202020)); S.fog = null;
    R.setRenderTarget(null); R.render(S, this.camera);
    S.background = bg; S.fog = fog;
    for (let i = 0; i < sw.length; i += 3) { const o = sw[i]; if (sw[i + 2]) o.visible = true; else o.material = sw[i + 1]; }
    // legend (rebuilt only when its content changes)
    const items = [...legend].sort((a, b) => a[0].localeCompare(b[0])); const k = this.mode + items.map((e) => e[0]).join();
    if (k !== this._legendKey) { this._legendKey = k;
      this.legend.innerHTML = `<b>DEBUG VIEW: ${this.mode.toUpperCase()}</b> (F4)<br>` + items.slice(0, 40).map(([n, c]) => `<span style="display:inline-block;width:10px;height:10px;background:${c};margin-right:6px"></span>${n}`).join('<br>'); }
  }
}
export const DEBUG_VIEW_MODES = MODES;
