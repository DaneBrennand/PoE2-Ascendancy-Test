// The Sanctum of the Arbiter: a fallen holy place far from the training grounds. Polished marble with a gold sigil
// inlay (the corruption creeps through it as the fight turns), a ring of fluted pillars (some shattered), ruined
// arches, a vast broken halo hanging in the dark, braziers of white-gold righteous fire, drifting motes of light.
// Has its own lighting/fog/sky profile; warping in/out fades through black.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const ARENA_C = new THREE.Vector3(-24, 0, -58.6);   // north of the Temple of Trials, reached on foot (world.js MAP)
export const ARENA_R = 24;

const NOISE = /* glsl */`
  float ah(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float an(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ah(i), ah(i + vec2(1,0)), f.x), mix(ah(i + vec2(0,1)), ah(i + vec2(1,1)), f.x), f.y); }
  float afbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * an(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }`;

// marble: veined, polished; gold inlay + corruption are layered by the floor only
function marble(mat, { floor = false, tint = [0.82, 0.8, 0.76], U = null } = {}) {
  mat.onBeforeCompile = (sh) => {
    if (U) Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;\nuniform float uCorrupt, uTime, uSigil; uniform vec3 uCenter;\n${NOISE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 mp = vWP.xz * 0.35 + vWP.y * 0.21;
        float vein = afbm(mp * 1.3 + afbm(mp * 0.7) * 2.2);
        float vl = 1.0 - smoothstep(0.0, 0.035, abs(vein - 0.5));          // thin grey veins
        vec3 base = vec3(${tint.join(',')}) * (0.92 + 0.12 * afbm(mp * 3.0));
        diffuseColor.rgb = mix(base, base * vec3(0.42, 0.4, 0.42), vl * 0.6);
        float goldMask = 0.0; float redMask = 0.0;
        ${floor ? `
        vec2 q = vWP.xz - uCenter.xz; float r = length(q); float ang = atan(q.y, q.x);
        // slab joints: concentric courses + radial joints
        float course = abs(fract(r / 2.4) - 0.5); float rad = abs(fract(ang / 6.28318 * floor(6.0 + r * 2.0)) - 0.5);
        float joint = (1.0 - smoothstep(0.0, 0.012, 0.5 - course)) + (1.0 - smoothstep(0.0, 0.008 * (1.0 + r * 0.05), 0.5 - rad)) * step(1.5, r);
        diffuseColor.rgb *= 1.0 - 0.45 * clamp(joint, 0.0, 1.0);
        // the sigil: gold inlay rings + a sunburst of rays + a ring of runes
        float ringA = 1.0 - smoothstep(0.03, 0.07, abs(r - 6.5)), ringB = 1.0 - smoothstep(0.02, 0.05, abs(r - 7.3)), ringC = 1.0 - smoothstep(0.04, 0.09, abs(r - 15.5));
        float rays = (1.0 - smoothstep(0.0, 0.05, abs(fract(ang / 6.28318 * 24.0) - 0.5) * 2.0 * r * 0.26)) * step(7.3, r) * (1.0 - step(15.5, r)) * smoothstep(7.3, 8.5, r);
        float runeBand = step(6.55, r) * (1.0 - step(7.25, r)); float rune = step(0.62, an(vec2(ang * 40.0, 3.0)) ) * step(0.35, fract(ang * 40.0 / 6.28318 * 3.0)) * runeBand;
        float core = 1.0 - smoothstep(0.03, 0.06, abs(r - 2.2));
        goldMask = clamp(ringA + ringB + ringC + rays * 0.8 + rune + core, 0.0, 1.0) * uSigil;
        // corruption: veins of red creep outward from the centre as the fight turns
        float cv = afbm(q * 0.45 + 13.0); float creep = smoothstep(uCorrupt * 26.0, uCorrupt * 26.0 - 6.0, r + cv * 6.0);
        float crack = 1.0 - smoothstep(0.0, 0.05, abs(afbm(q * 0.6 + afbm(q * 1.4) * 1.5) - 0.5));
        redMask = 0.0;   // the red corruption crack-spread is removed (read as lava all over the floor)
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.77, 0.34), goldMask);   // gold F0
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.01, 0.01), redMask * 0.85);
        ` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(${floor ? '0.32 + 0.18' : '0.16 + 0.22'} * afbm(vWP.xz * 1.7), 0.2 + 0.08 * afbm(vWP.xz * 9.0), goldMask);   // polished gold inlay: real metal, no glow roughnessFactor = mix(roughnessFactor, 0.85, redMask);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = goldMask * 0.95;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.8, 0.12, 0.05) * redMask * (0.6 + 0.4 * sin(uTime * 3.1 + vWP.x * 2.0)) * 1.4;`);
  };
  mat.customProgramCacheKey = () => 'marble' + (floor ? 'F' : '');
  return mat;
}

export class Arena {
  constructor(scene, world, gp) {
    this.scene = scene; this.world = world; this.gp = gp; this.active = false;
    this.U = { uCorrupt: { value: 0 }, uTime: { value: 0 }, uSigil: { value: 1 }, uCenter: { value: ARENA_C.clone() } };
    this.group = new THREE.Group(); scene.add(this.group);
    this.build();
  }
  build() {
    const C = ARENA_C, U = this.U, G = this.group;
    // floor: one big disc (fine radial tessellation so shadows / scorch read smoothly) + a stepped plinth edge
    this.floorMat = marble(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0 }), { floor: true, U, tint: [0.2, 0.19, 0.18] });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(ARENA_R + 6, 128, 0), this.floorMat); floor.rotation.x = -Math.PI / 2; floor.position.copy(C).y += 0.005;
    floor.receiveShadow = true; G.add(floor); this.floor = floor;
    const stone = marble(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }), { tint: [0.17, 0.16, 0.155], U });
    const dark = marble(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }), { tint: [0.07, 0.065, 0.065], U });
    const gold = new THREE.MeshStandardMaterial({ color: 0xd9b26a, metalness: 1, roughness: 0.24, envMapIntensity: 1 });   // polished gold, lit only by real light
    this.gold = gold;
    // outer terraces (the sanctum is a raised disc in a sea of darkness)
    for (let k = 0; k < 3; k++) {
      const r0 = ARENA_R + 6 + k * 2.2, ring = new THREE.Mesh(new THREE.RingGeometry(r0, r0 + 2.2, 128, 1), k % 2 ? stone : dark);
      ring.rotation.x = -Math.PI / 2; ring.position.copy(C).y -= 0.35 * (k + 1); ring.receiveShadow = true; G.add(ring);
    }
    // the balustrade wall (collision) - low, broken in places, so you can see out into the void
    // the sanctum floor itself (collision: the open floor of the map is the temple level, far below)
    this.world.addCollider({ x: C.x, z: C.z, y: C.y - 3, w: 2 * (ARENA_R + 6), d: 2 * (ARENA_R + 6), h: 3 });
    for (let i = 0; i < 48; i++) {
      const a = i / 48 * Math.PI * 2;
      if (i >= 11 && i <= 13) continue;   // the south gate: the causeway from the temple's great doors arrives here
      const x = C.x + Math.cos(a) * (ARENA_R + 3.5), z = C.z + Math.sin(a) * (ARENA_R + 3.5);
      this.world.addCollider({ x, z, w: 3.3, d: 0.6, h: 2.5, yaw: -a + Math.PI / 2 });   // (breaches stay open to the eye, not to the feet)
      if (i % 12 === 5 || i % 12 === 6) continue;   // breaches
      const h = 0.95 - (i % 7 === 3 ? 0.5 : 0);
      const m = new THREE.Mesh(new THREE.BoxGeometry(3.25, h, 0.55), stone); m.position.set(x, C.y + h / 2, z); m.rotation.y = -a + Math.PI / 2; m.castShadow = m.receiveShadow = true; G.add(m);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.12, 0.7), gold); cap.position.set(x, C.y + h + 0.06, z); cap.rotation.y = m.rotation.y; G.add(cap);
    }
    // gate posts flanking the south entrance (close the balustrade onto the causeway parapets)
    for (const sx of [-1, 1]) {
      const x = C.x + sx * 4.4, z = C.z + Math.sqrt((ARENA_R + 3.5) ** 2 - 4.4 * 4.4);
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 1.0), stone); m.position.set(x, C.y + 1.1, z); m.castShadow = m.receiveShadow = true; G.add(m);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 1.15), gold); cap.position.set(x, C.y + 2.27, z); G.add(cap);
      this.world.addCollider({ x, z, w: 1.6, d: 1.0, h: 2.5 });
    }
    // pillars: fluted marble shafts with gold capitals, some shattered mid-height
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
        for (let k = 0; k < 3; k++) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.4 + k * 0.4, 32), stone); d.rotation.set(Math.PI / 2 + (k - 1) * 0.2, a + k, 0); d.position.set(x + Math.cos(a + 1.2 + k) * (1.8 + k), C.y + 0.85, z + Math.sin(a + 1.2 + k) * (1.8 + k)); d.castShadow = d.receiveShadow = true; G.add(d); }
      }
      this.world.addCollider({ x, z, w: 2.0, d: 2.0, h: 1.6 + H });
      this.pillars.push({ x, z, H, broken });
    }
    // ruined arches behind (north): a great gate with its keystone gone
    for (const [ax, w, h] of [[-9, 6, 12], [0, 8, 17], [9, 6, 12]]) {
      const zA = C.z - ARENA_R - 9;
      for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.6, h, 1.8), stone); p.position.set(C.x + ax + sx * w / 2, C.y + h / 2 - 1, zA); p.castShadow = true; G.add(p); }
      const arch = new THREE.Mesh(new THREE.TorusGeometry(w / 2, 0.75, 16, 48, Math.PI * (ax === 0 ? 0.78 : 1)), stone); arch.position.set(C.x + ax, C.y + h - 1, zA); arch.rotation.z = ax === 0 ? 0.35 : 0; arch.castShadow = true; G.add(arch);
    }
    // the broken halo: a colossal gold ring hanging over the sanctum, cracked through, slowly turning
    this.halo = new THREE.Group(); this.halo.position.set(C.x, C.y + 22, C.z); G.add(this.halo);
    const haloMat = new THREE.MeshStandardMaterial({ color: 0xe0b86a, metalness: 1, roughness: 0.2 });
    this.haloMat = haloMat;
    for (const [a0, a1] of [[0.1, 2.6], [2.75, 4.4], [4.55, 6.1]]) { const seg = new THREE.Mesh(new THREE.TorusGeometry(13, 0.55, 20, 128, a1 - a0), haloMat); seg.rotation.z = a0; this.halo.add(seg); }
    const inner = new THREE.Mesh(new THREE.TorusGeometry(11.6, 0.12, 8, 160), haloMat); this.halo.add(inner);
    this.halo.rotation.x = Math.PI / 2 - 0.18;
    // braziers of righteous fire
    this.braziers = [];
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + 0.2, R = ARENA_R - 2.4; const x = C.x + Math.cos(a) * R, z = C.z + Math.sin(a) * R;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 1.5, 24), dark); stem.position.set(x, C.y + 0.75, z); stem.castShadow = true; G.add(stem);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.3, 0.42, 32, 1, true), gold); bowl.position.set(x, C.y + 1.65, z); bowl.material.side = THREE.DoubleSide; bowl.castShadow = true; G.add(bowl);
      this.world.addCollider({ x, z, w: 0.7, d: 0.7, h: 1.9 });
      this.braziers.push(new THREE.Vector3(x, C.y + 1.75, z));
    }
    // brazier light (a few, flickering) - shadows off: the key light carries shadows
    this.lights = [];
    for (let i = 0; i < 4; i++) { const L = new THREE.PointLight(0xffc070, 0, 11, 2); L.position.copy(this.braziers[i * 2]).y += 0.6; this.scene.add(L); this.lights.push(L); }   // always in the scene (dark outside the Sanctum): a changing light count recompiles every shader
    // a column of holy light falling onto the centre from the broken halo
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
      if (!m.isMesh || m === floor || m === this.shaft || ![stone, dark, gold].includes(m.material)) continue;
      m.updateMatrix(); const g = m.geometry.clone().applyMatrix4(m.matrix);
      (byMat.get(m.material) || byMat.set(m.material, []).get(m.material)).push(g); drop.push(m);
    }
    for (const m of drop) G.remove(m);
    for (const [mat, list] of byMat) { const mm = new THREE.Mesh(mergeGeometries(list, false), mat); mm.castShadow = mm.receiveShadow = true; G.add(mm); for (const g of list) g.dispose(); }
  }
  // lighting / atmosphere profile while inside
  profile() {
    // dark sanctum: a faint high fill and near-black sky; the key is the overhead shaft (main.js drives the focus spot
    // from ~16 m above the fight), so the duel sits in a pool of top-down light and the rest falls into shadow
    // neutral darkness: no orange wash anywhere - the fill, rim, sky and fog are near-black greys; the environment is
    // kept only faintly so polished marble and armour still catch reflections
    return { sun: { color: 0xcfd2d8, intensity: 0.06, dir: new THREE.Vector3(-4, 30, 6) }, hemi: { sky: 0x2a2a2e, ground: 0x030303, intensity: 0.025 }, rim: { color: 0xb8bcc8, intensity: 0.05 },
      focus: { color: 0xfff3e2, intensity: 110 }, fog: { color: 0x020202, density: 0.02 }, bg: 0x010101,
      sky: { a: [0.0008, 0.0008, 0.0009], b: [0.0025, 0.0025, 0.0028], c: [0.006, 0.006, 0.0065] }, envI: 0.03 };
  }
  // the volumetric beam follows the key spotlight (lamp ~16 m up, cone footprint radius rB on the floor)
  setShaft(x, z, rB, I = 1, H = 16) {
    const u = this.shaftMat.uniforms; u.uC.value.set(x, 0, z); u.uR.value.set(rB, 0.15); u.uY.value.set(ARENA_C.y, ARENA_C.y + H); u.uI.value = I;
    this.shaft.position.set(x, ARENA_C.y + H / 2, z); this.shaft.scale.set(rB + 0.5, H + 0.2, rB + 0.5);
    this.beam = { x, z, rB };
  }
  update(dt, t, playerPos) {
    if (!this.active && !this.awake) return;   // awake: in view on the approach (main.js), so the fires already burn as you arrive
    this.U.uTime.value = t;
    this.halo.rotation.z += dt * 0.02;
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
