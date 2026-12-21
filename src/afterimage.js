// Berserk afterimages (NieR-style): while moving fast, real posed copies of the character are left along the path.
// Each copy is a frozen snapshot of the live skinned pose (bone matrices copied into its own skeleton, so it shares the
// character's geometry at zero extra skinning cost), drawn as a flat blood-red silhouette that smears and warps along
// the motion with noise and dissolves away like light.
import * as THREE from 'three';

const SLOTS = 10;

export class Afterimages {
  constructor(char, scene) {
    this.scene = scene; this.slots = []; this.t = 0; this.spawnT = 0; this.prev = null;
    const sources = []; char.root.traverse((o) => { if (o.isSkinnedMesh) sources.push(o); });
    this.sources = sources;
    for (let s = 0; s < SLOTS; s++) {
      const uni = { uFade: { value: 0 }, uTime: { value: 0 }, uDir: { value: new THREE.Vector3() }, uSmear: { value: 0 }, uSeed: { value: Math.random() * 10 } };
      const mat = new THREE.MeshBasicMaterial({ color: 0xff1a10, transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth, side: THREE.FrontSide });
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uni);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
          uniform float uTime, uSmear, uSeed; uniform vec3 uDir; varying vec3 vGP;
          float gh(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
          float gn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(gh(i), gh(i + vec3(1,0,0)), f.x), mix(gh(i + vec3(0,1,0)), gh(i + vec3(1,1,0)), f.x), f.y),
                       mix(mix(gh(i + vec3(0,0,1)), gh(i + vec3(1,0,1)), f.x), mix(gh(i + vec3(0,1,1)), gh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
          .replace('#include <project_vertex>', `
          vec4 wpos = modelMatrix * vec4(transformed, 1.0);
          // smear: horizontal bands of the silhouette slide back along the motion by different amounts, warping like light
          float band = gn(vec3(wpos.y * 7.0, uSeed, uTime * 3.0));
          wpos.xyz -= uDir * uSmear * (0.25 + 0.75 * band);
          wpos.x += (gn(wpos.xyz * 4.0 + uTime * 2.0) - 0.5) * uSmear * 0.12;
          vGP = wpos.xyz;
          transformed = (inverse(modelMatrix) * wpos).xyz;
          #include <project_vertex>`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
          uniform float uFade, uTime, uSeed; varying vec3 vGP;
          float gh(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }`)
          .replace('#include <opaque_fragment>', `
          float scan = 0.75 + 0.25 * sin(vGP.y * 90.0 + uTime * 30.0);                       // faint light-interference bands
          float dis = gh(floor(vGP * 38.0) + uSeed);                                         // dissolves into fragments as it fades
          float life = clamp(uFade / 0.42, 0.0, 1.0);   // 1 = fresh, 0 = gone (dissolve driven by life, opacity by uFade)
          float a = uFade * smoothstep(1.0 - life * 1.25, 1.0 - life * 1.25 + 0.2, dis) * scan;
          if (a < 0.01) discard;
          gl_FragColor = vec4(outgoingLight * 1.6, a);`);
      };
      // depth pre-pass with the identical (smeared) geometry: each afterimage then shades only its front-most surface,
      // one clean translucent layer instead of overlapping body parts stacking up to near-solid
      const pre = mat.clone(); pre.onBeforeCompile = mat.onBeforeCompile; pre.colorWrite = false; pre.depthWrite = true; pre.transparent = true;
      const group = new THREE.Group(); const parts = [];
      for (const src of sources) {
        const skel = new THREE.Skeleton(src.skeleton.bones, src.skeleton.boneInverses);
        skel.update = () => {};   // frozen: matrices are copied in at spawn
        const m = new THREE.SkinnedMesh(src.geometry, mat);
        m.bind(skel, src.bindMatrix); m.frustumCulled = false; m.userData.noVelocity = true; m.renderOrder = 41 + s * 2;
        const d = new THREE.SkinnedMesh(src.geometry, pre);
        d.bind(skel, src.bindMatrix); d.frustumCulled = false; d.userData.noVelocity = true; d.renderOrder = 40 + s * 2;
        group.add(d); group.add(m); parts.push({ m, d, src, skel });
      }
      group.visible = false; scene.add(group);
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
