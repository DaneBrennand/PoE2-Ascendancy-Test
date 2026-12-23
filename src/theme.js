// Two forms, two elements.
//   Bone form (default): GHOSTFLAME - cold fire (never frost/snow imagery, 18:27): black shadow, aqua-green ghost light, ectoplasm.
//   Berserk form:        fire & red flesh - blood red, abyssal crimson, black.
// Every effect is authored in the Berserk (red) palette; the shared uniform THEME.uThemeRed (0 = bone, 1 = berserk)
// drives ghostify(), which re-lights red energy as aqua-green ghostflame (GHOST palette below) while black stays black and white-hot
// cools to a mint-white. One uniform, so a transformation re-themes every effect in step with the transform.
import * as THREE from 'three';
// uThemeRed: 0 = bone (ghost cyan), 1 = berserk (red). Snaps to red the instant the transformation fires, so the
// transform burst itself is already red; eases back on exit. uReady: Berserk unlocked (bone form red accents).
export const THEME = { uThemeRed: { value: 0 }, uReady: { value: 0 }, uIrisRed: { value: 0 } };
// ---- THE bone-form ghostflame palette (18:25, measured from the user's PoE ghostflame references): every bone-form
// ghostflame / frost / spirit colour comes from here. Body = spring-green aqua (r ~0.3, g 1, b ~0.8), white-hot = mint-white
// (never blue-white), edges sink into deep emerald-teal and a near-black teal-green.
export const GHOST = {
  core:   [0.80, 1.00, 0.93],   // near-white mint (the hottest heart)
  hot:    [0.55, 1.00, 0.88],   // pale aqua-mint
  mid:    [0.30, 1.00, 0.80],   // spring-green teal / aqua - the dominant body colour
  deep:   [0.00, 0.35, 0.25],   // emerald-teal edges
  shadow: [0.00, 0.08, 0.065],  // very dark teal-green
};
// ghostify's matrix (columns: what red / green / blue energy becomes). Red -> (0.06, 0.95, 0.74) = between deep and mid
// (same luminance as the old blue-cyan), orange -> mid aqua-green, white -> (0.86, 1.35, 1.24) mint-white = core.
const GM = { r: [0.06, 0.95, 0.74], g: [0.60, 0.35, 0.20], b: [0.20, 0.05, 0.30] };
const f3 = (x) => (+x).toFixed(4);
// (00:22) Berserk counterpart of GHOST for effects authored in the ghostflame palette (the red World Splitter's wall + arms):
// black-crimson edges -> blood red body -> hot red -> pale red-white heart. Never yellow / orange (standing order).
export const BZ_PAL = {
  core:   [1.00, 0.42, 0.36],
  hot:    [1.00, 0.16, 0.10],
  mid:    [0.85, 0.035, 0.03],
  deep:   [0.30, 0.0, 0.012],
};
export const GHOST_GLSL = /* glsl */`
  vec3 ghostify(vec3 c, float g){
    // red-dominant energy -> ghostflame aqua-green (theme.js GHOST), orange -> pale aqua-mint, white -> mint-white, black -> black
    vec3 cy = c.r * vec3(${GM.r.map(f3)}) + c.g * vec3(${GM.g.map(f3)}) + c.b * vec3(${GM.b.map(f3)});
    return mix(c, cy, g);
  }`;
// Project any authored cyan onto the palette: its whiteness (r / max) picks the palette shade (deep -> mid -> hot -> core ->
// white) and its Rec.709 luminance is kept, so effects keep their levels and only the hue is unified.
const LUM = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const nrm = (c) => { const m = Math.max(...c); return c.map((v) => v / m); };
const KN = [[0, nrm(GHOST.deep)], [0.12, GHOST.mid], [0.4, GHOST.hot], [0.65, GHOST.core], [1, [1, 1, 1]]];
export function ghostArr(r, g, b) {
  const L = LUM([r, g, b]); if (L <= 0) return [0, 0, 0];
  const w = Math.min(1, Math.max(0, r / Math.max(r, g, b)));
  let k = 1; while (k < KN.length - 1 && w > KN[k][0]) k++;
  const t = (w - KN[k - 1][0]) / (KN[k][0] - KN[k - 1][0]), a = KN[k - 1][1], c = KN[k][1];
  const h = [0, 1, 2].map((i) => a[i] + (c[i] - a[i]) * t), s = L / LUM(h);
  return h.map((v) => v * s);
}
export const gv = (r, g, b) => `vec3(${ghostArr(r, g, b).map(f3).join(', ')})`;   // GLSL literal of a palette colour
export const ghostHex = (hex) => { const c = new THREE.Color(hex); return new THREE.Color(...ghostArr(c.r, c.g, c.b)).getHex(); };
export const ghostK = () => 1 - THEME.uThemeRed.value;
export function themeColor(hex, out = new THREE.Color(), red = null) {   // red: force the element (true/false) instead of the live theme
  out.set(hex); const g = red === null || red === undefined ? ghostK() : (red ? 0 : 1); const r = out.r, gg = out.g, b = out.b;
  return out.setRGB(...[0, 1, 2].map((i) => { const c = [r, gg, b][i]; return c + (GM.r[i] * r + GM.g[i] * gg + GM.b[i] * b - c) * g; }));
}
// Re-theme any ShaderMaterial (after cloning): its main() is wrapped so the final colour passes through ghostify.
// The shared uniform object is linked in (clone() snapshots uniforms, so this must run on each clone).
export function themeShader(mat) {
  if (!mat || !mat.isShaderMaterial) return mat;
  if (!mat.userData.themed) {
    let fs = mat.fragmentShader;
    const i = fs.search(/void\s+main\s*\(\s*\)/);
    if (i < 0) return mat;
    fs = fs.slice(0, i) + 'uniform float uThemeRed, uReady;\n' + GHOST_GLSL + '\nvoid main_themed_inner()' + fs.slice(fs.indexOf(')', i) + 1);
    // (18:12: the Berserk-ready red core that this used to put back into the bone-form energy read as a pink/salmon streak
    // in the wave arcs - removed; bone energy is pure frost, the ready state is the red fine-point streams that follow it)
    fs += '\nvoid main(){ main_themed_inner(); gl_FragColor.rgb = ghostify(gl_FragColor.rgb, 1.0 - uThemeRed); }\n';
    mat.fragmentShader = fs; mat.userData.themed = true; mat.needsUpdate = true;
  }
  mat.uniforms.uThemeRed = THEME.uThemeRed; mat.uniforms.uReady = THEME.uReady;
  return mat;
}

// The element an effect is born with. Systems that spawn on behalf of something with its own element (a wave launched in
// Berserk, a flame wall laid in bone form) set ELEMENT.force while they spawn; otherwise it is the live form.
export const ELEMENT = { force: null };
export const elementRed = () => ELEMENT.force ?? (THEME.uThemeRed.value > 0.5);
