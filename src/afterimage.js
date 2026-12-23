// Berserk afterimages (NieR-style): while moving fast, real posed copies of the character are left along the path.
// Each copy is a frozen snapshot of the live skinned pose (bone matrices copied into its own skeleton, so it shares the
// character's geometry at zero extra skinning cost), drawn as a flat blood-red silhouette that smears and warps along
// the motion with organic 3D noise and erodes away in soft wisps.
import * as THREE from 'three';

const SLOTS = 10;

// 3D simplex noise (Ashima / Gustavson, permutation polynomial: no visible period) + a tilted frame so no lattice
// direction lines up with the world's horizontals
const NOISE = /* glsl */ `
  const mat3 GROT = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
  vec4 gperm(vec4 x){ return mod((x * 34.0 + 1.0) * x, 289.0); }
  float gn(vec3 v){
    vec3 i = floor(v + dot(v, vec3(1.0 / 3.0))), x0 = v - i + dot(i, vec3(1.0 / 6.0));
    vec3 g = step(x0.yzx, x0.xyz), l = 1.0 - g, i1 = min(g, l.zxy), i2 = max(g, l.zxy);
    vec3 x1 = x0 - i1 + 1.0 / 6.0, x2 = x0 - i2 + 1.0 / 3.0, x3 = x0 - 0.5;
    i = mod(i, 289.0);
    vec4 p = gperm(gperm(gperm(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    vec4 j = p - 49.0 * floor(p / 49.0), gx = floor(j / 7.0), gy = floor(j - 7.0 * gx);
    vec4 x = (gx * 2.0 + 0.5) / 7.0 - 1.0, y = (gy * 2.0 + 0.5) / 7.0 - 1.0, h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy), b1 = vec4(x.zw, y.zw), sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + (floor(b0) * 2.0 + 1.0).xzyw * sh.xxyy, a1 = b1.xzyw + (floor(b1) * 2.0 + 1.0).xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x), p1 = vec3(a0.zw, h.y), p2 = vec3(a1.xy, h.z), p3 = vec3(a1.zw, h.w);
    vec4 nr = 1.79284291400159 - 0.85373472095314 * vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3));
    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0); m *= m;
    return 42.0 * dot(m * m, nr * vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }
  vec3 gn3(vec3 p){ return vec3(gn(p), gn(p + vec3(31.4, 17.1, 5.7)), gn(p + vec3(8.3, 47.2, 23.9))); }`;

// layering: the skirt's Layering (layering.js). It rewrites the live BodyOpaque / BodyDouble bind-space positions EVERY
// frame through the inverse of that frame's skin matrices, so those positions are only valid with the live pose. A copy
// drawn with its frozen (older) bone matrices maps them elsewhere - where the blended skin matrix is near-singular, tens
// of metres away: one-frame bright red slivers shooting across the screen. The copies therefore draw their own static
// geometry: every attribute shared with the source except the positions, which are the authored (uncorrected) ones.
export class Afterimages {
  constructor(char, scene, layering = null) {
    this.scene = scene; this.slots = []; this.t = 0; this.spawnT = 0; this.prev = null;
    const sources = []; char.root.traverse((o) => { if (o.isSkinnedMesh) sources.push(o); });
    this.sources = sources;
    const L = layering, geos = new Map();
    for (const src of sources) {
      const sg = src.geometry, base = L && src === L.opaque ? L.O.P0 : L && src === L.cloth ? L.C.P0 : null;
      if (!base && !(L && (src === L.opaque || src === L.cloth))) { geos.set(src, sg); continue; }   // never rewritten: share it
      const g = new THREE.BufferGeometry(); g.setIndex(sg.index);
      for (const [k, a] of Object.entries(sg.attributes)) g.setAttribute(k, k === 'position' ? new THREE.BufferAttribute(Float32Array.from(base || a.array), 3) : a);
      for (const gr of sg.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
      g.drawRange = { ...sg.drawRange }; geos.set(src, g);
    }
    for (let s = 0; s < SLOTS; s++) {
      const uni = { uFade: { value: 0 }, uTime: { value: 0 }, uDir: { value: new THREE.Vector3() }, uSmear: { value: 0 }, uSeed: { value: Math.random() * 10 } };
      const mat = new THREE.MeshBasicMaterial({ color: 0xff1a10, transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth, side: THREE.FrontSide });
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uni);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
          uniform float uTime, uSmear, uSeed; uniform vec3 uDir; varying vec3 vGP, vGN, vGV;
          ${NOISE}`)
          .replace('#include <project_vertex>', `
          vec4 wpos = modelMatrix * vec4(transformed, 1.0);
          // smear: every point of the silhouette trails back along the motion by its own smoothly varying amount (warped
          // 3D simplex noise in a tilted frame: no bands, no repeats), with a slow organic drift across the motion
          vec3 q = GROT * wpos.xyz + uSeed * vec3(7.13, 3.71, 5.29);
          vec3 w = gn3(q * 0.9 + vec3(0.0, -uTime * 0.7, uTime * 0.3));
          float amt = 0.78 * gn(q * 1.15 + w * 0.35 + uTime * 0.9) + 0.22 * gn(GROT * q * 2.3 + w * 0.5 - uTime * 1.3);
          wpos.xyz -= uDir * uSmear * (0.6 + 0.5 * amt);
          wpos.xyz += (w - uDir * dot(w, uDir)) * uSmear * 0.08;
          vGP = wpos.xyz;
          transformed = (inverse(modelMatrix) * wpos).xyz;
          #include <project_vertex>
          vGN = transformedNormal; vGV = -mvPosition.xyz;`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
          uniform float uFade, uTime, uSeed; varying vec3 vGP, vGN, vGV;
          ${NOISE}`)
          .replace('#include <opaque_fragment>', `
          // dissolve: domain-warped fractal noise eats the copy away in soft wisps; grazing (silhouette) angles erode first
          vec3 q = GROT * vGP + uSeed * vec3(3.17, 9.41, 1.93);
          vec3 w = gn3(q * 2.0 + vec3(uTime * 0.8, -uTime * 1.3, 0.0));
          vec3 r = q * 3.6 + w * 0.8 + vec3(0.0, -uTime * 1.6, uTime * 0.7);
          float f = 0.66 * gn(r) + 0.25 * gn(GROT * r * 2.13) + 0.09 * gn(r.zxy * 4.37);
          float n = clamp(0.5 + 0.75 * f, 0.0, 1.0);
          float life = clamp(uFade / 0.42, 0.0, 1.0);   // 1 = fresh, 0 = gone (dissolve driven by life, opacity by uFade)
          float edge = smoothstep(0.05, 0.65, abs(dot(normalize(vGN), normalize(vGV))));
          float th = mix(1.0, -0.36, life);
          float a = uFade * smoothstep(th, th + 0.62, n - (1.0 - edge) * 0.45) * (0.8 + 0.22 * w.x + 0.14 * f);
          if (a < 0.006) discard;
          gl_FragColor = vec4(outgoingLight * 1.6, a);`);
      };
      // depth pre-pass with the identical (smeared) geometry: each afterimage then shades only its front-most surface,
      // one clean translucent layer instead of overlapping body parts stacking up to near-solid
      const pre = mat.clone(); pre.onBeforeCompile = mat.onBeforeCompile; pre.colorWrite = false; pre.depthWrite = true; pre.transparent = true;
      const group = new THREE.Group(); const parts = [];
      for (const src of sources) {
        const skel = new THREE.Skeleton(src.skeleton.bones, src.skeleton.boneInverses);
        skel.update = () => {};   // frozen: matrices are copied in at spawn
        const m = new THREE.SkinnedMesh(geos.get(src), mat);
        m.bind(skel, src.bindMatrix); m.frustumCulled = false; m.userData.noVelocity = true; m.renderOrder = 41 + s * 2;
        const d = new THREE.SkinnedMesh(geos.get(src), pre);
        d.bind(skel, src.bindMatrix); d.frustumCulled = false; d.userData.noVelocity = true; d.renderOrder = 40 + s * 2;
        group.add(d); group.add(m); parts.push({ m, d, src, skel });
      }
      // (perf) main.js skips its matrix walk while hidden
      group.visible = false; group.userData.mwSkip = true; scene.add(group);
      this.slots.push({ group, parts, uni, t: 9, life: 0.38 });
    }
    this.si = 0;
  }
  spawn(dir) {
    const s = this.slots[this.si++ % SLOTS];
    for (const p of s.parts) {
      const src = p.src.skeleton;
      if (!p.skel.boneTexture) p.skel.computeBoneTexture();
      const n = Math.min(p.skel.boneMatrices.length, src.boneMatrices.length); p.skel.boneMatrices.set(src.boneMatrices.subarray(0, n));
      p.skel.boneTexture.needsUpdate = true;
      p.m.visible = p.d.visible = !!(p.src.visible && p.src.parent && p.src.parent.visible !== false);
      for (const mm of [p.m, p.d]) { mm.bindMatrix.copy(p.src.bindMatrix); mm.bindMatrixInverse.copy(p.src.bindMatrixInverse); }
    }
    s.uni.uDir.value.copy(dir); s.uni.uSeed.value = Math.random() * 10; s.t = 0; s.group.visible = true;
  }
  update(dt, player, active) {
    this.t += dt;
    const pos = player.pos.clone(); const v = this.prev ? pos.clone().sub(this.prev).divideScalar(Math.max(dt, 1e-3)) : new THREE.Vector3(); this.prev = pos;
    const sp = Math.hypot(v.x, v.z);
    // only on dashes: dodges/dashes and attacks with a real dash (big travel or a streak) - never from plain running
    const a = player.action; const mv = a && a.mv;
    const dashy = mv && (mv.roll || mv.backstep || mv.bzDash || mv.sideStep || mv.streak || /dodge|dash/.test(a.key) || (mv.travel && mv.travel.some((tr) => tr[2] >= 2.5)));
    const fast = !!(dashy && a.travelling && sp > 2.5);
    if (active && fast) { this.spawnT -= dt; if (this.spawnT <= 0) { this.spawnT = 0.045; this.spawn(v.clone().setY(0).normalize()); } }
    for (const s of this.slots) {
      if (!s.group.visible) continue;
      s.t += dt; const k = s.t / s.life;
      if (k >= 1) { s.group.visible = false; continue; }
      s.uni.uFade.value = 0.42 * Math.pow(1 - k, 1.6); s.uni.uTime.value = this.t; s.uni.uSmear.value = 0.05 + k * 0.55;
    }
  }
}
