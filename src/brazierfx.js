// (user 15:28) shared surface work for the braziers and every gold piece in the level:
//  - goldMaterial(): one gold for all gold (the Sanctum's capitals, balustrade caps, gate caps, the brazier bowls): worn,
//    grimy gold - tarnish and soot gathering in broad patches, fine scratches and pitting, roughness that varies from
//    polished rubs to dull grime, and a slight hammered / pitted normal. All procedural in world space (3D value noise:
//    no UVs needed, no texture memory, no seams), so every piece shares one program.
//  - coalBed(): the burning bed inside a brazier: a lumpy mound of coals (displaced hemisphere, Voronoi lumps) with
//    glowing cracks between dark charred lumps, hot spots that breathe and flicker - not a flat disc. `hot` picks the
//    fire's colour (torch: orange; the Sanctum's righteous fire: white-gold).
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

// a burning coal bed filling a bowl of rim radius r (sits a few cm under the rim)
export function coalBed(r, hot = 'orange') {
  const g = new THREE.SphereGeometry(r, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(1, 0.32, 1);
  const holy = hot === 'holy';
  const m = new THREE.MeshStandardMaterial({ color: 0x141110, roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFireT = FIRE_T;
    const VOR = NOISE + /* glsl */`
      // Voronoi on the mound: distance to the nearest lump centre and the edge distance (for the glowing cracks)
      vec3 bfVor(vec3 p){ vec3 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0; float id = 0.0;
        for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 o = vec3(x, y, z);
          vec3 c = o + vec3(bfH(i + o), bfH(i + o + 11.0), bfH(i + o + 23.0)) * 0.8; float d = length(c - f);
          if (d < d1) { d2 = d1; d1 = d; id = bfH(i + o + 5.0); } else if (d < d2) d2 = d; }
        return vec3(d1, d2 - d1, id); }`;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCL;\n' + VOR)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 v = bfVor(position * ${(6 / r).toFixed(2)}); transformed += normal * ((0.5 - v.x) * ${(0.05 * r / 0.5).toFixed(3)} + bfN(position * 20.0) * ${(0.015 * r / 0.5).toFixed(3)}); }
        vCL = position;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCL; uniform float uFireT;\n' + VOR)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 cv = bfVor(vCL * ${(6 / r).toFixed(2)});
        float crack = (1.0 - smoothstep(0.0, 0.06, cv.y)) * smoothstep(0.25, 0.7, bfN(vCL * 22.0 + 4.0));   // glowing seams between lumps, broken and uneven
        float ash = smoothstep(0.55, 0.9, bfN(vCL * 30.0));                    // grey ash dusting the tops
        diffuseColor.rgb = mix(vec3(0.05, 0.04, 0.035), vec3(0.32, 0.3, 0.28), ash * (1.0 - crack)) * (0.7 + 0.6 * cv.z);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float centre = 1.0 - smoothstep(0.0, ${(r * 0.95).toFixed(3)}, length(vCL.xz));
          float breathe = 0.65 + 0.35 * bfN(vec3(vCL.xz * 9.0, uFireT * 1.7)) * (0.75 + 0.25 * sin(uFireT * 7.0 + cv.z * 20.0));
          float spot = smoothstep(0.6, 0.95, bfN(vec3(vCL.xz * 14.0, uFireT * 0.9 + cv.z * 3.0))) * (1.0 - smoothstep(0.0, 0.25, cv.x));
          float heat = (crack * 0.75 + spot * 0.6) * breathe * (0.3 + 0.7 * centre);
          ${holy
            ? 'vec3 hc = mix(vec3(1.6, 0.55, 0.12), vec3(3.2, 2.4, 1.2), smoothstep(0.4, 1.0, heat));'
            : 'vec3 hc = mix(vec3(1.2, 0.18, 0.03), vec3(3.0, 1.1, 0.25), smoothstep(0.45, 1.0, heat));'}
          totalEmissiveRadiance += hc * heat * 1.1; }`);
  };
  m.customProgramCacheKey = () => 'coalbed_' + hot + '_' + r.toFixed(3);
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true;
  return mesh;
}
