// The Sanctum of the Arbiter: a fallen holy place inside the Grand Temple (world.js). Natural limestone with a gold sigil
// inlay (the corruption creeps through it as the fight turns), a ring of fluted pillars (some shattered), ruined
// arches on their piers, braziers of white-gold righteous fire, drifting motes of light.
// Lit by the one map-wide lighting setup (main.js LIGHTING) plus its own brazier fires; warping in/out fades through black.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { limeMat } from './limestone.js';
import { FogWall } from './fogwall.js';
import { addOccCut } from './limestone.js';
import { goldMaterial, coalBed } from './brazierfx.js';

export const ARENA_C = new THREE.Vector3(-24, 0, -58.6);   // north of the Temple of Trials, reached on foot (world.js MAP)
export const ARENA_R = 24;

const NOISE = /* glsl */`
  // (integer hash: stable across GPU shader variants - see limestone.js lh1)
  float ah(vec2 p){ uvec2 q = uvec2(ivec2(floor(p * 64.0 + 0.5))); uint h = (q.x * 0x9E3779B1u) ^ ((q.y + 0x7F4A7C15u) * 0x85EBCA77u); h ^= h >> 15; h *= 0x2C1B3C6Du; h ^= h >> 12; h *= 0x297A2D39u; h ^= h >> 15; return float(h >> 8) * (1.0 / 16777216.0); }
  float an(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ah(i), ah(i + vec2(1,0)), f.x), mix(ah(i + vec2(0,1)), ah(i + vec2(1,1)), f.x), f.y); }
  float afbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * an(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
  // band-limited fbm: octaves finer than ~2 pixels fade to their mean (fw = pixel footprint in p units)
  float afbmAA(vec2 p, float fw){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * mix(an(p), 0.5, smoothstep(0.25, 0.5, fw)); p = p * 2.03 + 7.1; a *= 0.5; fw *= 2.03; } return s; }
  // box-filtered line of half width w at signed distance d, filter width fw / box-filtered step at e
  float aaLine(float d, float w, float fw){ return (clamp(d + fw * 0.5, -w, w) - clamp(d - fw * 0.5, -w, w)) / fw; }
  float aaStep(float e, float x, float fw){ return clamp((x - e) / fw + 0.5, 0.0, 1.0); }
  float aSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
  // an engraved rune (the same futhark-like alphabet as the Arbiter's sigils, bossfx.js sgRune): a stem plus branch
  // strokes picked by the glyph's bits; p in metres (x along the band, y across it), s = half height. Returns distance.
  float aRune(vec2 p, float id, float s){
    uint b = uint(ah(vec2(id * 0.173, id * 0.311 + 5.0)) * 4095.0);
    float hx = s * 0.56, m1 = s * 0.34, m2 = -s * 0.34;
    bool twin = (b & 3u) == 0u;
    float dd = twin ? min(aSeg(p, vec2(-hx, s), vec2(-hx, -s)), aSeg(p, vec2(hx, s), vec2(hx, -s))) : aSeg(p, vec2(0.0, s), vec2(0.0, -s));
    if (twin) {
      if ((b & 4u) != 0u) dd = min(dd, aSeg(p, vec2(-hx, s), vec2(hx, m2)));
      if ((b & 8u) != 0u) dd = min(dd, aSeg(p, vec2(hx, s), vec2(-hx, m2)));
      if ((b & 12u) == 0u) dd = min(dd, aSeg(p, vec2(-hx, m1 * 0.3), vec2(hx, -m1 * 0.3)));
    } else {
      if ((b & 4u) != 0u) dd = min(dd, aSeg(p, vec2(0.0, m1), vec2(hx, s)));
      if ((b & 8u) != 0u) dd = min(dd, aSeg(p, vec2(0.0, m1), vec2(-hx, s)));
      if ((b & 16u) != 0u) dd = min(dd, aSeg(p, vec2(0.0, s), vec2(hx, m1 * 0.5)));
      if ((b & 32u) != 0u) dd = min(dd, aSeg(p, vec2(0.0, m2), vec2(hx, -s)));
      if ((b & 64u) != 0u) dd = min(dd, aSeg(p, vec2(0.0, m2), vec2(-hx, -s)));
      if ((b & 128u) != 0u) dd = min(dd, aSeg(p, vec2(hx, m1), vec2(0.0, 0.0)));
      if ((b & 256u) != 0u) dd = min(dd, aSeg(p, vec2(-hx, m2 * 0.2), vec2(0.0, m2)));
      if ((b & 252u) == 0u) { dd = min(dd, aSeg(p, vec2(0.0, m1), vec2(hx, 0.0))); dd = min(dd, aSeg(p, vec2(hx, 0.0), vec2(0.0, m2))); }
    }
    return dd;
  }`;

// the sanctum floor: natural limestone paving (src/limestone.js) cut in concentric courses and radial joints (warped
// and width-varied with noise), with the gold sigil inlaid as real metal
const SIGIL_PRE = /* glsl */`
  float goldMask = 0.0;
  {
    vec2 q = vLimeW.xz - uCenter.xz; float r = length(q); float ang = atan(q.y, q.x);
    float wob = (an(q * 0.9) - 0.5) * 0.05 + (an(q * 3.1 + 7.0) - 0.5) * 0.015;
    float rr = r + wob, aa = ang + (an(q * 0.7 + 3.0) - 0.5) * 0.004;
    float course = abs(fract(rr / 2.4) - 0.5); float nr = floor(6.0 + floor(rr / 2.4) * 4.8);
    float rad = abs(fract(aa / 6.28318 * nr + floor(rr / 2.4) * 0.37) - 0.5);
    float fwj = fwidth(rr) + 1e-4;
    float jwid = 0.006 + 0.006 * an(q * 2.3 + 11.0);
    float joint = max(1.0 - smoothstep(jwid, jwid + fwj, (0.5 - course) * 2.4), (1.0 - smoothstep(jwid, jwid + fwj * 1.5, (0.5 - rad) * 6.28318 * r / nr)) * step(1.5, r));
    joint *= clamp(0.025 / fwj - 0.4, 0.0, 1.0);
    limeAlb *= 1.0 - 0.45 * joint; limeAO *= 1.0 - 0.5 * joint; limeR = min(1.0, limeR + joint * 0.08);
    // the sigil: gold inlay rings + a sunburst of rays + a ring of runes. Every edge is box-filtered over the pixel's
    // footprint (fwP, metres) so thin inlay far away resolves to its true coverage instead of aliasing / crawling
    float fwP = max(length(fwidth(vLimeW.xz)), 1e-4);
    float ringA = aaLine(r - 6.5, 0.05, 0.04 + fwP), ringB = aaLine(r - 7.3, 0.035, 0.03 + fwP), ringC = aaLine(r - 15.5, 0.065, 0.05 + fwP);
    float rayD = abs(fract(ang / 6.28318 * 24.0) - 0.5) * 2.0 * r * 0.26;            // (metres-ish across the ray; its footprint is ~2 fwP)
    float rays = aaLine(rayD, 0.025, 0.05 + 2.0 * fwP) * aaStep(7.3, r, fwP) * (1.0 - aaStep(15.5, r, fwP)) * smoothstep(7.3, 8.5, r);
    // the rune band between the two inner rings: engraved glyphs (a stem + branch strokes, futhark-like) with a small
    // lozenge every ninth cell, set between fine border lines - real lettering instead of the old noise blocks
    float runeBand = aaStep(6.55, r, fwP) * (1.0 - aaStep(7.25, r, fwP));
    float rNc = 128.0, rU = (ang / 6.28318 + 0.5) * rNc, rC = floor(rU);
    vec2 rP = vec2((fract(rU) - 0.5) * 6.28318 * r / rNc, r - 6.9);
    float rS = 0.2, rD = mod(rC, 9.0) < 0.5 ? abs(abs(rP.x) * 1.4 + abs(rP.y) - rS * 0.45) : aRune(rP, rC + 11.0, rS);
    float rune = aaLine(rD, 0.016, 0.012 + fwP) * step(abs(rP.y), rS * 1.4) + aaLine(r - 6.62, 0.007, 0.01 + fwP) + aaLine(r - 7.18, 0.007, 0.01 + fwP);
    rune *= runeBand;
    float core = aaLine(r - 2.2, 0.045, 0.03 + fwP);
    goldMask = clamp(ringA + ringB + ringC + rays * 0.8 + rune + core, 0.0, 1.0) * uSigil;
    limeAlb = mix(limeAlb, vec3(1.0, 0.77, 0.34), goldMask);                 // gold F0
    limeR = mix(limeR, 0.2 + 0.08 * afbmAA(vLimeW.xz * 9.0, fwP * 9.0), goldMask);   // polished gold inlay: real metal, no glow (roughness noise band-limited)
    limeNW = normalize(mix(limeNW, normalize(vLimeN), goldMask * 0.85));       // the inlay is polished flat: the stone's grain stays in the stone
    limeMetal = goldMask * 0.95;
  }`;
export const ARENA_FLOOR_GLSL = { NOISE, SIGIL_PRE };   // (for tools/labs that render the sanctum floor alone)
export class Arena {
  constructor(scene, world, gp) {
    this.scene = scene; this.world = world; this.gp = gp; this.active = false;
    this.U = { uCorrupt: { value: 0 }, uTime: { value: 0 }, uSigil: { value: 1 }, uCenter: { value: ARENA_C.clone() } };
    this.group = new THREE.Group(); scene.add(this.group);
    this.build();
    // the fog wall across the south gate (between the gate posts' inner faces, x +-3.6; posts are 2.2 m, the wall
    // stands ~5.5 m and overlaps into the posts so no gap shows at its sides)
    const gz = ARENA_C.z + Math.sqrt((ARENA_R + 3.5) ** 2 - 4.4 * 4.4);
    this.fog = new FogWall(scene, world, new THREE.Vector3(ARENA_C.x, ARENA_C.y, gz), new THREE.Vector3(4.8, 3.3, 1.6));
  }
  build() {
    const C = ARENA_C, U = this.U, G = this.group;
    // floor: one big disc (fine radial tessellation so shadows / scorch read smoothly) + a stepped plinth edge
    this.floorMat = limeMat('floor', { top: [0, 0], tint: [0.5, 0.485, 0.47], extra: { key: 'sigil', uniforms: U, header: 'uniform float uCorrupt, uTime, uSigil; uniform vec3 uCenter;\n' + NOISE, pre: SIGIL_PRE } });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(ARENA_R + 6, 128, 0), this.floorMat); floor.rotation.x = -Math.PI / 2; floor.position.copy(C).y += 0.005;
    floor.receiveShadow = true; G.add(floor); this.floor = floor;
    const stone = limeMat('column', { tint: [0.56, 0.54, 0.52], seam: { course: 1.6, len: 0, y0: 0, jw: 0.01 } });   // limestone (drums every 1.6 m)
    const stone2 = limeMat('column', { tint: [0.56, 0.54, 0.52], seam: { course: 0, len: 0, jw: 0.01 } });     // (no joints: curved / rotated work)
    const dark = limeMat('dark', { tint: [0.34, 0.325, 0.31] });                                                 // weathered darker limestone
    this.stoneMats = [stone, stone2, dark];   // (main.js gives them the surface-damage layer: blade scuffs on pillars / walls)
    const gold = goldMaterial();   // (user 15:28) the one worn, grimy gold of the level (brazierfx.js), lit only by real light
    addOccCut(gold);   // (15:24) the pillar capitals are cut away with their shafts in the isometric view (never left floating)
    this.gold = gold;
    // outer terraces (the sanctum is a raised disc in a sea of darkness)
    // (the terraces step down to the temple's sunken court at y = -1.4, world.js MAP.courtY; each has its own riser -
    // the same 128-gon as the floor disc so the bridge from the doors meets the disc edge to edge)
    for (let k = 0; k < 3; k++) {
      const r0 = ARENA_R + 6 + k * 2.2, ring = new THREE.Mesh(new THREE.RingGeometry(r0, r0 + 2.2, 128, 1), k % 2 ? stone2 : dark);
      ring.rotation.x = -Math.PI / 2; ring.position.copy(C).y -= 0.35 * (k + 1); ring.receiveShadow = true; G.add(ring);
    }
    for (let k = 0; k < 4; k++) {
      const r = ARENA_R + 6 + k * 2.2, y1 = k === 0 ? 0.005 : -0.35 * k, y0 = -0.35 * (k + 1);
      const g = new THREE.CylinderGeometry(r, r, y1 - y0, 128, 1, true);
      const m = new THREE.Mesh(g, k % 2 ? dark : stone2); m.position.set(C.x, C.y + (y0 + y1) / 2, C.z); m.castShadow = m.receiveShadow = true; G.add(m);
    }
    // the balustrade wall (collision) - low, broken in places, so you can see out into the void
    // the sanctum floor itself (collision: the open floor of the map is the temple level, far below)
    this.world.addCollider({ x: C.x, z: C.z, y: C.y - 3, w: 2 * (ARENA_R + 6), d: 2 * (ARENA_R + 6), h: 3 });
    for (let i = 0; i < 48; i++) {
      const a = i / 48 * Math.PI * 2;
      if (i >= 11 && i <= 13) continue;   // the south gate: the causeway from the temple's great doors arrives here
      const x = C.x + Math.cos(a) * (ARENA_R + 3.5), z = C.z + Math.sin(a) * (ARENA_R + 3.5);
      const bc = this.world.addCollider({ x, z, w: 3.3, d: 0.6, h: 2.5, yaw: -a + Math.PI / 2 });   // (breaches stay open to the eye, not to the feet)
      if (i % 12 === 5 || i % 12 === 6) { bc.noContact = true; continue; }   // breaches (nothing there for a blade to strike)
      const h = 0.95 - (i % 7 === 3 ? 0.5 : 0); bc.vTop = C.y + h + 0.12;   // the blade meets the wall it can see
      const m = new THREE.Mesh(new THREE.BoxGeometry(3.25, h, 0.55), stone2); m.position.set(x, C.y + h / 2, z); m.rotation.y = -a + Math.PI / 2; m.castShadow = m.receiveShadow = true; G.add(m);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.12, 0.7), gold); cap.position.set(x, C.y + h + 0.06, z); cap.rotation.y = m.rotation.y; G.add(cap);
    }
    // gate posts flanking the south entrance (close the balustrade onto the causeway parapets)
    for (const sx of [-1, 1]) {
      const x = C.x + sx * 4.4, z = C.z + Math.sqrt((ARENA_R + 3.5) ** 2 - 4.4 * 4.4);
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 1.0), stone2); m.position.set(x, C.y + 1.1, z); m.castShadow = m.receiveShadow = true; G.add(m);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 1.15), gold); cap.position.set(x, C.y + 2.27, z); G.add(cap);
      this.world.addCollider({ x, z, w: 1.6, d: 1.0, h: 2.5 }).vTop = C.y + 2.34;
    }
    // pillars: fluted limestone shafts with gold capitals, some shattered mid-height
    const shaft = new THREE.CylinderGeometry(0.85, 0.95, 1, 48, 24, false);
    { const p = shaft.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); const a = Math.atan2(z, x); const r = Math.hypot(x, z); if (r < 0.5) continue; const k = 1 - 0.05 * Math.pow(Math.abs(Math.sin(a * 12)), 0.6); p.setX(i, x * k); p.setZ(i, z * k); } shaft.computeVertexNormals(); }
    const capG = new THREE.CylinderGeometry(1.35, 0.95, 0.9, 48); const baseG = new THREE.CylinderGeometry(1.25, 1.4, 0.8, 48);
    this.pillars = [];   // (ring turned half a bay so no pillar stands in the south entrance)
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2, R = ARENA_R + 1.2; const x = C.x + Math.cos(a) * R, z = C.z + Math.sin(a) * R;
      const broken = i % 4 === 1 || i === 6; const H = broken ? 3.5 + (i % 3) * 2.2 : 15 + (i % 2) * 1.5;
      const s = new THREE.Mesh(shaft, stone); s.scale.y = H; s.position.set(x, C.y + 0.8 + H / 2, z); s.castShadow = s.receiveShadow = true; G.add(s);
      const b = new THREE.Mesh(baseG, dark); b.position.set(x, C.y + 0.4, z); b.castShadow = b.receiveShadow = true; G.add(b);
      if (!broken) { const c = new THREE.Mesh(capG, gold); c.position.set(x, C.y + 0.8 + H + 0.45, z); c.castShadow = true; G.add(c); }
      else {   // the snapped-off drum lies in pieces nearby
        for (let k = 0; k < 3; k++) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.4 + k * 0.4, 32), stone2); d.rotation.set(Math.PI / 2, a + k, 0, 'YXZ');   // lying flat on the floor (along a line), not propped up at one end
          d.position.set(x + Math.cos(a + 1.2 + k) * (1.8 + k), C.y + 0.85, z + Math.sin(a + 1.2 + k) * (1.8 + k)); d.castShadow = d.receiveShadow = true; G.add(d);
          this.world.addCollider({ x: d.position.x, z: d.position.z, y: C.y, w: 1.7, d: 1.4 + k * 0.4, h: 1.7, yaw: a + k });   // (the fallen drums block: the body ran straight through them)
        }
      }
      // (15:24) the isometric cut-away's cap shapes (occlusion.js): this fluted shaft (12 flutes) and its base
      this.world.occShapes.push({ x, z, cyl: true, r0: 0.95, r1: 0.85, y0: C.y + 0.8, y1: C.y + 0.8 + H, fl: 12, fa: 0.05, fp: 0.6 });
      this.world.occShapes.push({ x, z, cyl: true, r0: 1.4, r1: 1.25, y0: C.y, y1: C.y + 0.8, fl: 1, fa: 0, fp: 1 });
      const pc = this.world.addCollider({ x, z, w: 2.0, d: 2.0, h: 1.6 + H });
      pc.cyl = { y0: C.y - 3, y1: C.y + 0.8 + H, r: 0.92 }; pc.vTop = C.y + 0.8 + H + (broken ? 0 : 0.9);   // blade contact: the round shaft (the base is wider: see cylBase)
      pc.cylBase = { y1: C.y + 0.8, r: 1.3 };
      this.pillars.push({ x, z, H, broken });
    }
    // arches behind (north): three gates on square piers. Each arch springs from its piers' tops: the springline is
    // the pier top and the ring runs a little past the half-circle at both ends, so it is seated INSIDE the piers
    // (no floating ring, no open tube end showing)
    for (const [ax, w, h] of [[-9, 6, 12], [0, 8, 17], [9, 6, 12]]) {
      const zA = C.z - ARENA_R - 9, yTop = C.y + h - 1, dl = 0.14;
      for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.6, h + 0.45, 1.8), stone); p.position.set(C.x + ax + sx * w / 2, yTop - (h + 0.45) / 2, zA); p.castShadow = true; G.add(p);
        this.world.occShapes.push({ x: C.x + ax + sx * w / 2, z: zA, hw: 0.8, hd: 0.9, c: 1, s: 0, y0: yTop - (h + 0.45), y1: yTop, h: h + 0.45, rise: 0 }); }   // (the cut-away's cap shape)   // (piers reach down into the sunken court)
      const arch = new THREE.Mesh(new THREE.TorusGeometry(w / 2, 0.75, 16, 48, Math.PI + 2 * dl), stone2); arch.position.set(C.x + ax, yTop, zA); arch.rotation.z = -dl; arch.castShadow = true; G.add(arch);
    }
    // braziers of righteous fire
    this.braziers = [];
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + 0.2, R = ARENA_R - 2.4; const x = C.x + Math.cos(a) * R, z = C.z + Math.sin(a) * R;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 1.5, 24), dark); stem.position.set(x, C.y + 0.75, z); stem.castShadow = true; G.add(stem);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.3, 0.42, 32, 1, true), gold); bowl.position.set(x, C.y + 1.65, z); bowl.material.side = THREE.DoubleSide; bowl.castShadow = true; G.add(bowl);
      // (user 15:41) the coal bed sits at the bowl's bottom and stays inside its cone
      { const bed = coalBed(0.3, 'holy', i + 1, 0.32 / 0.42); bed.position.set(x, C.y + 1.65 - 0.21, z); G.add(bed); }   // (user 15:28) a burning coal bed, not an empty bowl
      this.world.addCollider({ x, z, w: 1.2, d: 1.2, h: 1.9 });   // (the 1.24 m bowl: a 0.7 m box let the torso pass into it)
      this.braziers.push(new THREE.Vector3(x, C.y + 1.62, z));   // (the flames rise off the coals)
    }
    // brazier light (a few, flickering) - shadows off: the key light carries shadows
    this.lights = [];
    for (let i = 0; i < 4; i++) { const L = new THREE.PointLight(0xffc070, 0, 11, 2); L.position.copy(this.braziers[i * 2]).y += 0.6; this.scene.add(L); this.lights.push(L); }   // always in the scene (dark outside the Sanctum): a changing light count recompiles every shader
    // a column of holy light falling onto the centre from above
    // A real volume, not a shell: only the cone's back faces are drawn, and each pixel marches the view ray from the
    // camera (or the cone's near surface) to that back face, integrating density inside the cone - so it reads the same
    // from outside, at its edge, or standing in the light, with no bright wall where the camera meets the surface.
    const SH = { y0: C.y, y1: C.y + 16, r0: 8.0, r1: 0.35 };   // the key spotlight's cone: apex at the lamp, footprint on the floor
    const shaftMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
      uniforms: { uSteps: { value: 20 }, uTime: U.uTime, uI: { value: 1 }, uC: { value: new THREE.Vector3(C.x, 0, C.z) }, uY: { value: new THREE.Vector2(SH.y0, SH.y1) }, uR: { value: new THREE.Vector2(SH.r0, SH.r1) } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float uTime, uI; uniform int uSteps; uniform vec3 uC; uniform vec2 uY, uR; varying vec3 vW; ${NOISE}
        float h1(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float dens(vec3 p){
          float k = (p.y - uY.x) / (uY.y - uY.x); if (k < 0.0 || k > 1.0) return 0.0;
          float r = mix(uR.x, uR.y, k), d = length(p.xz - uC.xz) / r; if (d > 1.0) return 0.0;
          float radial = exp(-d * d * 3.2) * smoothstep(1.0, 0.7, d);                // gaussian core-to-rim: no visible edge, like the light
          float vert = smoothstep(0.0, 0.06, k) * smoothstep(1.0, 0.5, k);           // fades into the floor and up into the dark
          float ang = atan(p.z - uC.z, p.x - uC.x);
          vec2 q = vec2(ang * 3.0 + d * 2.0, p.y * 0.18 - uTime * 0.12); float n = 0.35 + 0.65 * (0.62 * an(q) + 0.38 * an(q * 2.3 + 5.1));   // drifting motes / god-ray striation
          return radial * vert * n;
        }
        void main(){
          vec3 ro = cameraPosition, rd = vW - ro; float tEnd = length(rd); rd /= tEnd;
          int N = uSteps; float dt = tEnd / float(N); float j = h1(gl_FragCoord.xy + fract(uTime) * 61.0);
          float acc = 0.0;
          for (int i = 0; i < N; i++) acc += dens(ro + rd * (float(i) + j) * dt);
          float a = acc * dt * 0.0016 * uI;                                          // optical depth -> in-scattered light
          gl_FragColor = vec4(vec3(1.0, 0.86, 0.6) * a, a); }` });
    this.shaft = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48, 1, true), shaftMat); this.shaft.position.set(C.x, C.y + 8, C.z); this.shaft.scale.set(8.5, 16.2, 8.5); this.shaft.renderOrder = 3; this.shaft.userData.noVelocity = true; G.add(this.shaft);
    this.shaftMat = shaftMat; this.shaft.visible = false;   // the volumetric lighting pass now provides the light shaft (real scattering, with shadows)
    // static architecture merged into one mesh per material (the sanctum is always in the scene now: few draw calls)
    const byMat = new Map(), drop = [];
    for (const m of G.children) {
      if (!m.isMesh || m === floor || m === this.shaft || ![stone, stone2, dark, gold].includes(m.material)) continue;
      m.updateMatrix(); const g = m.geometry.clone().applyMatrix4(m.matrix);
      // (user 16:15) every arena stone piece (arches, piers, steps of the dais...) is a cut-away shape too
      if (m.material.userData && m.material.userData.occ) { g.computeBoundingBox(); const bb = g.boundingBox.clone(); bb.min.add(G.position); bb.max.add(G.position); this.world.registerAuto(bb); }
      (byMat.get(m.material) || byMat.set(m.material, []).get(m.material)).push(g); drop.push(m);
    }
    for (const m of drop) G.remove(m);
    for (const [mat, list] of byMat) { const mm = new THREE.Mesh(mergeGeometries(list, false), mat); mm.castShadow = mm.receiveShadow = true; G.add(mm); for (const g of list) g.dispose(); }
  }
  // the volumetric beam follows the key spotlight (lamp ~16 m up, cone footprint radius rB on the floor)
  setShaft(x, z, rB, I = 1, H = 16) {
    const u = this.shaftMat.uniforms; u.uC.value.set(x, 0, z); u.uR.value.set(rB, 0.15); u.uY.value.set(ARENA_C.y, ARENA_C.y + H); u.uI.value = I;
    this.shaft.position.set(x, ARENA_C.y + H / 2, z); this.shaft.scale.set(rB + 0.5, H + 0.2, rB + 0.5);
    this.beam = { x, z, rB };
  }
  update(dt, t, playerPos) {
    this.fog.update(dt, t, playerPos);
    if (!this.active && !this.awake) return;   // awake: in view on the approach (main.js), so the fires already burn as you arrive
    this.U.uTime.value = t;
    for (let i = 0; i < this.lights.length; i++) this.lights[i].intensity = 3.2 + 1.3 * Math.sin(t * 9 + i * 1.7) * Math.sin(t * 4.3 + i);
    // righteous fire in the braziers + drifting motes of light
    const gp = this.gp; if (!gp) return;
    for (const b of this.braziers) {
      // flipbook flame tongues filling the bowl (denser and taller at the centre), plus a few rising embers
      for (let k = 0, n = Math.floor(dt * 70 + Math.random()); k < n; k++) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.27, c = 1 - r / 0.27;
        gp.emit(b.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.02, Math.sin(a) * r)), new THREE.Vector3(-Math.cos(a) * r * 0.4, 0.3 + 0.3 * c, -Math.sin(a) * r * 0.4), 0.55 + Math.random() * 0.45, 16, (0.022 + Math.random() * 0.014) * (0.75 + 0.35 * c));
      }
      if (Math.random() < dt * 5) gp.emit(b.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.15, (Math.random() - 0.5) * 0.3)), new THREE.Vector3((Math.random() - 0.5) * 0.5, 1.0 + Math.random() * 0.8, (Math.random() - 0.5) * 0.5), 0.8 + Math.random() * 0.8, 22, 0.0035 + Math.random() * 0.002);
      if (Math.random() < dt * 4) gp.emit(b.clone().setY(b.y + 0.5), new THREE.Vector3((Math.random() - 0.5) * 0.4, 1.2, (Math.random() - 0.5) * 0.4), 2 + Math.random() * 2, 17, 0.006 + Math.random() * 0.004);
    }
    // soft dust hanging in the beam: tiny, slow, drifting on the air - it only reads where the light catches it
    if (this.beam) for (let k = 0, n = Math.floor(dt * 40 + Math.random()); k < n; k++) {
      const a = Math.random() * Math.PI * 2, h = Math.random() * 7, r = Math.sqrt(Math.random()) * this.beam.rB * (1 - h / 16) * 0.8;
      gp.emit(new THREE.Vector3(this.beam.x + Math.cos(a) * r, ARENA_C.y + 0.3 + h, this.beam.z + Math.sin(a) * r),
        new THREE.Vector3((Math.random() - 0.5) * 0.12, (Math.random() - 0.45) * 0.08, (Math.random() - 0.5) * 0.12), 5 + Math.random() * 4, 17, 0.0025 + Math.random() * 0.0025);
    }
  }
}
