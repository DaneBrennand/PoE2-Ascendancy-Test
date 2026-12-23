// (user 15:28) shared surface work for the braziers and every gold piece in the level:
//  - goldMaterial(): one gold for all gold (the Sanctum's capitals, balustrade caps, gate caps, the brazier bowls): worn,
//    grimy gold - tarnish and soot gathering in broad patches, fine scratches and pitting, roughness that varies from
//    polished rubs to dull grime, and a slight hammered / pitted normal. All procedural in world space (3D value noise:
//    no UVs needed, no texture memory, no seams), so every piece shares one program.
//  - coalBed(): a pile of small jagged coals in the bottom of a brazier bowl (below).
import * as THREE from 'three';

export const FIRE_T = { value: 0 };   // advanced each frame (main.js)

const NOISE = /* glsl */`
  float bfH(vec3 p){ p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float bfN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(bfH(i), bfH(i + vec3(1,0,0)), f.x), mix(bfH(i + vec3(0,1,0)), bfH(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(bfH(i + vec3(0,0,1)), bfH(i + vec3(1,0,1)), f.x), mix(bfH(i + vec3(0,1,1)), bfH(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float bfF(vec3 p){ return bfN(p) * 0.5 + bfN(p * 2.07 + 3.1) * 0.25 + bfN(p * 4.3 + 7.7) * 0.15 + bfN(p * 9.1 + 1.3) * 0.1; }`;

let _gold = null;
export function goldMaterial() {
  if (_gold) return _gold;
  const m = new THREE.MeshStandardMaterial({ color: 0xd2ab62, metalness: 1, roughness: 0.3, envMapIntensity: 1, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGW;\n' + NOISE)
      .replace('#include <map_fragment>', `#include <map_fragment>
        // grime: broad tarnish / soot patches + fine pitting; scratches: thin bright streaks along a drifting direction
        float gBroad = bfF(vGW * 1.6), gFine = bfN(vGW * 38.0), gPit = smoothstep(0.72, 0.9, bfN(vGW * 90.0));
        float grime = clamp(smoothstep(0.5, 0.85, gBroad) * 0.7 + gPit * 0.3 + (1.0 - gFine) * 0.1, 0.0, 1.0);
        float scratch = smoothstep(0.93, 0.99, bfN(vec3(vGW.x * 140.0 + vGW.z * 25.0, vGW.y * 6.0, vGW.z * 140.0 - vGW.x * 25.0)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.3, 0.15), grime * 0.55);   // tarnished patches (still gold)
        diffuseColor.rgb *= 0.92 + 0.16 * bfN(vGW * 6.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.8, 0.5), scratch * 0.35 * (1.0 - grime));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(mix(0.1, 0.34, grime) - scratch * 0.05 + (bfN(vGW * 14.0) - 0.5) * 0.06, 0.06, 0.45);   // (15:30) shiny: polished, with duller tarnish`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(1.0, 0.85, grime * grime);`)
      // a slight hammered / pitted surface: the normal tilted by the gradient of a fine noise field (world space -> view)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float e = 0.012, k = 0.09; vec3 q = vGW * 22.0;
          float c0 = bfN(q), gx = bfN(q + vec3(e * 22.0, 0, 0)) - c0, gy = bfN(q + vec3(0, e * 22.0, 0)) - c0, gz = bfN(q + vec3(0, 0, e * 22.0)) - c0;
          vec3 gW = vec3(gx, gy, gz) / (e * 22.0) * (1.0 + gPit * 2.0);
          vec3 gV = (viewMatrix * vec4(gW, 0.0)).xyz; normal = normalize(normal - (gV - dot(gV, normal) * normal) * k); }`);
  };
  m.customProgramCacheKey = () => 'goldworn';
  _gold = m; return m;
}

// (user 15:35) a pile of small jagged coals lying in the bottom of a bowl: ~70 rough, faceted lumps (jittered
// low-poly rocks, 3-8 cm) heaped in a shallow cone well below the rim, one merged mesh. Each lump has its own heat;
// they are charred near-black with thin glowing cracks, the glow strongest low in the pile and in the crevices, and it
// breathes. r: the bowl's radius at the pile's height; `hot` picks the fire's colour.
function rnd(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
export function coalBed(r, hot = 'orange', seed = 1, slope = 0.75) {
  // (user 15:41) r = the bowl's inner radius at its bottom (the bed sits there); slope = how fast the cone widens per metre
  // up. Every lump is kept inside the cone at its own height (centre + its size), so nothing pokes through the wall.
  const R = rnd(seed * 7919 + 13), parts = [];
  const n = Math.round(70 * (r / 0.5) * (r / 0.5) * 1.3);
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2, size = 0.03 + R() * 0.045, u = Math.sqrt(R());
    const g = new THREE.IcosahedronGeometry(size, 0); const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const f = 0.65 + R() * 0.6; p.setXYZ(k, p.getX(k) * f, p.getY(k) * f * (0.6 + R() * 0.3), p.getZ(k) * f); }   // jagged, flattish
    g.rotateX(R() * 6.28); g.rotateY(R() * 6.28);
    const h = size * 0.5 + (1 - u) * 0.06 + R() * 0.03;   // a low heap: highest in the middle
    const dMax = Math.max(0, r + slope * Math.max(0, h - size) - size * 1.25);   // inside the cone wall at this height
    const d = u * dMax;
    g.translate(Math.cos(a) * d, h, Math.sin(a) * d);
    const heat = new Float32Array(p.count).fill(0.25 + R() * 0.75); g.setAttribute('aHeat', new THREE.BufferAttribute(heat, 1));
    parts.push(g.index ? g.toNonIndexed() : g);
  }
  { const g = new THREE.CircleGeometry(r * 0.98, 24).rotateX(-Math.PI / 2).translate(0, 0.004, 0);   // charred floor under the lumps (closes the open-bottomed bowl)
    const nn = g.attributes.position.count; g.setAttribute('aHeat', new THREE.BufferAttribute(new Float32Array(nn).fill(0.15), 1));
    parts.push(g.index ? g.toNonIndexed() : g); }
  const geo = mergeAll(parts); geo.computeVertexNormals();
  const holy = hot === 'holy';
  const m = new THREE.MeshStandardMaterial({ color: 0x0d0b0a, roughness: 0.92, metalness: 0, flatShading: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFireT = FIRE_T;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHeat; varying float vHeat; varying vec3 vCL;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeat = aHeat; vCL = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHeat; varying vec3 vCL; uniform float uFireT;\n' + NOISE)
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb *= 0.55 + 0.9 * bfN(vCL * 60.0);   // charred, uneven`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float crack = smoothstep(0.62, 0.7, bfN(vCL * 45.0)) * (1.0 - smoothstep(0.7, 0.82, bfN(vCL * 45.0)));   // thin glowing seams
          float under = 1.0 - smoothstep(-0.2, 0.6, normal.y * -1.0 + 0.2);   // faces turned away (crevices, undersides) glow more
          float low = 1.0 - smoothstep(0.0, 0.1, vCL.y);
          float breathe = 0.6 + 0.4 * bfN(vec3(vCL.xz * 8.0, uFireT * 1.6));
          float heat = vHeat * breathe * (crack * 1.2 + low * 0.35 + (1.0 - under) * 0.1);
          ${holy ? 'vec3 hc = mix(vec3(1.4, 0.5, 0.1), vec3(3.0, 2.2, 1.0), smoothstep(0.35, 0.9, heat));'
                 : 'vec3 hc = mix(vec3(1.1, 0.16, 0.03), vec3(2.8, 0.95, 0.2), smoothstep(0.35, 0.9, heat));'}
          totalEmissiveRadiance += hc * heat; }`);
  };
  m.customProgramCacheKey = () => 'coals_' + hot;
  const mesh = new THREE.Mesh(geo, m); mesh.receiveShadow = true; mesh.castShadow = false;
  return mesh;
}
function mergeAll(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), heat = new Float32Array(n); let o = 0;
  for (const g of list) { const p = g.attributes.position, h = g.attributes.aHeat; for (let i = 0; i < p.count; i++) { pos[(o + i) * 3] = p.getX(i); pos[(o + i) * 3 + 1] = p.getY(i); pos[(o + i) * 3 + 2] = p.getZ(i); heat[o + i] = h.getX(i); } o += p.count; g.dispose(); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aHeat', new THREE.BufferAttribute(heat, 1));
  return geo;
}
