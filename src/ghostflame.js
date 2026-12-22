// GHOSTFLAME toolkit (user 18:52 paint-over: "we need this very ghost-flamey look"). One reusable set of pieces that every
// bone-form effect is now made of - cold fire, never ribbons / flat gradients / ring lines:
//  (a) GF_GLSL: a flame-SHEET field for ribbons / arcs / rings / beams. Domain-warped multi-octave value noise scrolling
//      along a flow direction with a flame-shaped falloff: a bright root/core that breaks up into many thin licking
//      tongues (ragged ridged filaments, varying tongue heights along the sheet) with soft flowing edges. Periodic in x
//      on request (closed rings have no seam). All loops are fixed-count (no uniform loop bounds, no texture reads) -
//      cheap, ANGLE/D3D friendly, compiled at load with the effect that includes it.
//      gfFlame(x, y, t, per) -> flame value f (> 0 inside the flame; ~1 at the hot root). x: across the sheet (tongue
//      coordinate, already scaled to tongue frequency), y: 0 root .. 1 tongue tips (the flow direction), per: x period
//      (0 = not periodic).  gfHeat(f) -> 0..1 heat.  gfRampRed(h): the ramp authored in the Berserk (red) palette - the
//      themed shaders' ghostify() re-lights it onto theme.js GHOST (deep -> mid -> hot -> mint-white core).
//  (b) fine-point FLAME TONGUES (GPU particle kind 20.6): emitted as short coherent streams (a few cm of points sharing
//      a velocity) that rise and curl in a tight curl field, each stretched along its velocity (per-particle motion
//      blur), coloured by age mint-white core -> aqua body -> deep emerald edge: many of them read as licking tongues.
//  (c) EMBER SPARKS (kind 20.75): sparse, tiny, bright points flicking up out of the fire.
// Colour is never set here: the locked ghostflame palette (theme.js) is the only source.
import * as THREE from 'three';

export const GF_GLSL = /* glsl */`
  float gfH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // value noise; per > 0: periodic in x with that period (integer lattice)
  float gfN(vec2 p, float per){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    vec2 i1 = i + vec2(1.0, 0.0);
    if (per > 0.5) { i.x = mod(i.x, per); i1.x = mod(i1.x, per); }
    return mix(mix(gfH(i), gfH(vec2(i1.x, i.y)), f.x), mix(gfH(vec2(i.x, i.y + 1.0)), gfH(vec2(i1.x, i.y + 1.0)), f.x), f.y); }
  float gfF(vec2 p, float per){   // 4 octaves (the period doubles with the frequency, so the sum stays periodic)
    return gfN(p, per) * 0.5 + gfN(p * 2.0 + vec2(0.0, 7.3), per * 2.0) * 0.27 + gfN(p * 4.0 + vec2(0.0, 3.1), per * 4.0) * 0.15 + gfN(p * 8.0 + vec2(0.0, 11.9), per * 8.0) * 0.08; }
  // THE FIRE: returns vec2(body, core). x: across the sheet (already in tongue units), y: 0 root .. 1 tips (flow), t: time,
  // per: x period (0 = none; else an EVEN integer - the warp / height octaves run at x / 2, so closed rings have no seam).
  //  body: the translucent flame bodies (tongues of varying height, broken into wisps by a streak noise stretched along
  //        the flow, separated by dark gaps); core: thin bright licking filaments inside them + the hot root.
  vec2 gfFireS(float x, float y, float t, float per, float uGfSharp){
    float ph = per * 0.5;
    vec2 q = vec2(x, y * 1.3 - t * 1.6);
    vec2 w = vec2(gfF(vec2(q.x * 0.5, q.y * 0.7 + t * 0.3), ph), gfF(vec2(q.x * 0.5 + 17.0 * step(per, 0.5), q.y * 0.7 + 5.2 - t * 0.2), ph)) - 0.5;
    vec2 qw = q + w * vec2(1.4 + 1.2 * y, 0.6 + 0.8 * y);              // curling grows toward the tips
    float n = gfF(qw, per);
    float hgt = 0.3 + 0.85 * gfF(vec2(x * 0.5 + w.x * 0.6, t * 0.5 + 2.0), ph);   // tongue heights along the sheet
    float f = (1.0 - y / hgt) + (n - 0.5) * 1.5;
    float body = smoothstep(0.0, 1.0, f);
    float st = gfF(vec2(qw.x * 2.0, qw.y * 0.45 - t * 0.5), per * 2.0);   // wisps: streaks along the flow
    body *= 0.15 + 0.85 * smoothstep(0.35, 0.8, st);
    float r = 1.0 - abs(2.0 * gfF(vec2(qw.x * 1.5 + 3.1 * step(per, 0.5), qw.y * 0.55), per * 1.5) - 1.0);
    float core = pow(r, uGfSharp) * smoothstep(-0.15, 0.4, f) + smoothstep(0.8, 1.6, f) * 0.5;
    return vec2(body, core);
  }
  float gfHeat(float f){ return clamp(f, 0.0, 1.4); }
  // authored in the Berserk palette (ghostify maps it onto theme.js GHOST): deep crimson -> blood red -> hot rose -> white
  vec3 gfRampRed(float h){
    vec3 c = mix(vec3(0.10, 0.0, 0.01), vec3(0.85, 0.02, 0.03), smoothstep(0.0, 0.3, h));
    c = mix(c, vec3(1.5, 0.35, 0.22), smoothstep(0.3, 0.75, h));
    return mix(c, vec3(1.9, 1.35, 1.25), smoothstep(0.75, 1.25, h)); }
  vec2 gfFire(float x, float y, float t, float per){ return gfFireS(x, y, t, per, 10.0); }
  // premultiplied colour of the fire in the Berserk-authored ramp (ghostify -> GHOST palette)
  vec3 gfColor(vec2 bc){ return gfRampRed(bc.x * 0.5 + bc.y * 0.9) * (bc.x * 0.6 + bc.y); }
  // legacy scalar form (heat-like): > 0 inside
  float gfFlame(float x, float y, float t, float per){ vec2 bc = gfFire(x, y, t, per); return bc.x * 0.6 + bc.y; }
`;

// ---- (b) / (c): particle helpers. gp = GPUParticles. All rates are per call; callers scale by dt.
const _q = new THREE.Vector3(), _v = new THREE.Vector3();
const rnd = (s = 1) => (Math.random() * 2 - 1) * s;
export const GF = {
  TONGUE: 20.6, EMBER: 20.75,
  // one licking tongue: n points strung a few cm along 'vel' (sharing it, tiny jitter) -> the curl field bends them
  // together into one curling lick. len: m of strand; size: point size (m)
  tongue(gp, p, vel, { n = 10, len = 0.07, life = 0.45, size = 0.0022, jitter = 0.08 } = {}) {
    if (!gp) return;
    const vl = vel.length() || 1;
    for (let i = 0; i < n; i++) {
      const k = i / Math.max(1, n - 1);
      _q.copy(p).addScaledVector(vel, -k * len / vl);
      _q.x += rnd(0.006); _q.y += rnd(0.006); _q.z += rnd(0.006);
      _v.copy(vel).multiplyScalar(1 - 0.35 * k); _v.x += rnd(jitter); _v.y += rnd(jitter); _v.z += rnd(jitter);
      gp.emit(_q, _v, life * (0.75 + 0.5 * Math.random()) * (1 - 0.3 * k), GF.TONGUE, size * (0.7 + 0.6 * Math.random()));
    }
  },
  // (19:09 next-gen layering) a flipbook flame (kind 12: the offline fluid-sim fire atlas, assets/tex/flame_flipbook.webp via
  // tools/flame_flipbook.py, random start frame / mirror / tilt per particle, drawn crisp in the flame pass), stamped with the
  // live element (bone: ghostify -> GHOST). Flame height = size * 40 m
  flame(gp, p, vel, size = 0.009, life = 0.4) { if (gp) gp.emit(p, vel, life * (0.75 + 0.5 * Math.random()), 12, size * (0.75 + 0.5 * Math.random())); },
  // noise-modulated emission rate (never a constant stream): ~0.45 .. 1.55, smooth in time, per-emitter seed
  nmod(t, seed = 0) { return 1 + 0.55 * Math.sin(t * 7.3 + seed * 3.1) * Math.sin(t * 2.9 + seed * 1.7 + Math.sin(t * 1.3 + seed)); },
  ember(gp, p, vel, life = 0.8, size = 0.0016) { if (gp) gp.emit(p, vel, life * (0.6 + 0.8 * Math.random()), GF.EMBER, size * (0.7 + 0.6 * Math.random())); },
};
