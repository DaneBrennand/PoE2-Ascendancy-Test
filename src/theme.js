// Two forms, two elements.
//   Bone form (default): frost & chill, spirit and ghostfire - black shadow, cyan ghost light, ectoplasm.
//   Berserk form:        fire & red flesh - blood red, abyssal crimson, black.
// Every effect is authored in the Berserk (red) palette; the shared uniform THEME.uThemeRed (0 = bone, 1 = berserk)
// drives ghostify(), which re-lights red energy as cyan ghostfire while black stays black and white-hot stays white
// (cooled to a blue-white). One uniform, so a transformation re-themes every effect in step with the transform.
import * as THREE from 'three';
// uThemeRed: 0 = bone (ghost cyan), 1 = berserk (red). Snaps to red the instant the transformation fires, so the
// transform burst itself is already red; eases back on exit. uReady: Berserk unlocked (bone form red accents).
export const THEME = { uThemeRed: { value: 0 }, uReady: { value: 0 } };
export const GHOST_GLSL = /* glsl */`
  vec3 ghostify(vec3 c, float g){
    // red-dominant energy -> cyan (r feeds g+b), orange -> pale cyan, white -> blue-white, black -> black
    vec3 cy = vec3(c.g * 0.3 + c.b * 0.15, c.r * 0.96 + c.g * 0.4, c.r * 1.0 + c.b * 0.5 + c.g * 0.12);   // the one bone-form cyan
    return mix(c, cy, g);
  }`;
export const ghostK = () => 1 - THEME.uThemeRed.value;
export function themeColor(hex, out = new THREE.Color(), red = null) {   // red: force the element (true/false) instead of the live theme
  out.set(hex); const g = red === null || red === undefined ? ghostK() : (red ? 0 : 1); const r = out.r, gg = out.g, b = out.b;
  return out.setRGB(r + (gg * 0.3 + b * 0.15 - r) * g, gg + (r * 0.96 + gg * 0.4 - gg) * g, b + (r + b * 0.5 + gg * 0.12 - b) * g);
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
    // Berserk ready (uReady, bone form): the hottest parts of the energy turn back to their authored red, the rest stays
    // frost. Each side fades on its square: a half-and-half mix of red and cyan reads as washed-out white.
    fs += '\nvoid main(){ main_themed_inner(); vec3 raw = gl_FragColor.rgb; float g = 1.0 - uThemeRed;'
      + ' float w = uReady * g * smoothstep(0.42, 0.95, raw.r);'
      + ' gl_FragColor.rgb = ghostify(raw, g) * (1.0 - w) * (1.0 - w) + raw * vec3(1.0, 0.035, 0.035) * w * w; }\n';
    mat.fragmentShader = fs; mat.userData.themed = true; mat.needsUpdate = true;
  }
  mat.uniforms.uThemeRed = THEME.uThemeRed; mat.uniforms.uReady = THEME.uReady;
  return mat;
}

// The element an effect is born with. Systems that spawn on behalf of something with its own element (a wave launched in
// Berserk, a flame wall laid in bone form) set ELEMENT.force while they spawn; otherwise it is the live form.
export const ELEMENT = { force: null };
export const elementRed = () => ELEMENT.force ?? (THEME.uThemeRed.value > 0.5);
