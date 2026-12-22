// Bone form ambience: ghostflame (cold fire), spirit and ectoplasm.
//  - cyan ghostfire eyes burning inside the skull's sockets: soft volumetric glow spheres (depth-tested, the skull
//    occludes them), a faint cyan light on the face, no lens flares
//  - spirit wisps (ectoplasm, particle kind 13) streaming from the eyes and trailing behind the head as it moves
//  - ghostfire on the blades (bladefire.js), shadow mist and wisps falling off the body
//  - Berserk unlocked: red embers (kind 14, never re-themed) mix into the eye wisps and off the blades
// Everything fades out as the Berserk transformation takes over (bone = 1 - bz.k).
import * as THREE from 'three';
import { HeadAnchor } from './headanchor.js';
import { ghostArr, ghostHex } from './theme.js';
import { GF } from './ghostflame.js';
const GHOST_LIGHT = ghostHex(0x3cf2ff), EYE_O = ghostArr(0.22, 2.05, 2.2), EYE_I = ghostArr(0.25, 1.5, 2.3);   // socket glow on the GHOST palette

const GLOW_VS = 'varying vec3 vN; varying vec3 vV; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
// a ball of light seen through itself: brightness ~ optical depth through a sphere (thickest at the centre, zero at
// the silhouette), so it reads as a soft volumetric glow from every angle instead of a flat sprite
const GLOW_FS = `uniform vec3 uCol; uniform float uI, uPow; varying vec3 vN; varying vec3 vV;
  void main(){ float mu = max(dot(normalize(vN), normalize(vV)), 0.0); float depth = pow(mu, uPow);
    gl_FragColor = vec4(uCol * depth * uI, 0.0); }`;

export class Spirit {
  constructor(scene, char, fx, weapons, bz) {
    this.fx = fx; this.weapons = weapons; this.bz = bz; this.t = 0; this.acc = {}; this.char = char;
    // skull socket centres (bind pose) -> head-bone local space
    const helm = char.root.getObjectByName('Helmet');
    const hm = helm && (helm.isSkinnedMesh ? helm : helm.children.find((c) => c.isSkinnedMesh));
    this.head = char.bones[char.meta.joints.indexOf('head_jntBnd')];
    // (00:34) locked to the skull's actual skinned socket surface (headanchor.js), the head-bone offset only as a fallback
    this.eyeAnchor = [-1, 1].map((s) => (hm ? new HeadAnchor(hm, new THREE.Vector3(0.034 * s, 1.778, 0.095).applyMatrix4(hm.bindMatrix), this.head, 14, 0.028) : null));
    this.eyeLocal = [-1, 1].map((s) => {
      const p = new THREE.Vector3(0.034 * s, 1.778, 0.095);   // socket centres (verified on a front + 3/4 render: sits inside each socket, visible past the rim)
      if (hm) { const hi = hm.skeleton.bones.indexOf(this.head); if (hi >= 0) return p.applyMatrix4(hm.bindMatrix).applyMatrix4(hm.skeleton.boneInverses[hi]); }
      return p.applyMatrix4(new THREE.Matrix4().copy(this.head.matrixWorld).invert());
    });
    const mk = (pow) => new THREE.ShaderMaterial({ vertexShader: GLOW_VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.AdditiveBlending, uniforms: { uCol: { value: new THREE.Color(...ghostArr(0.22, 2.05, 2.2)) }, uI: { value: 0 }, uPow: { value: pow } } });
    const geo = new THREE.SphereGeometry(1, 20, 14);
    this.eyes = [0, 1].map(() => {
      const outer = new THREE.Mesh(geo, mk(1.6)), inner = new THREE.Mesh(geo, mk(3.0));
      for (const m of [outer, inner]) { m.frustumCulled = false; m.userData.noVelocity = true; m.renderOrder = 6; scene.add(m); }
      outer.scale.setScalar(0.013); inner.scale.setScalar(0.0062);
      return { outer, inner, p: new THREE.Vector3(), prev: null };
    });
    this.eyeLight = new THREE.PointLight(GHOST_LIGHT, 0, 1.0, 2); scene.add(this.eyeLight);
    this.bladeLight = new THREE.PointLight(GHOST_LIGHT, 0, 1.6, 2); scene.add(this.bladeLight);
    bz.boneEyes = [new THREE.Vector3(), new THREE.Vector3()];
  }
  // fractional-rate emission without per-frame jitter in the count
  rate(key, perSec, dt) { const a = (this.acc[key] || 0) + perSec * dt; const n = Math.floor(a); this.acc[key] = a - n; return n; }

  update(dt, player) {
    this.t += dt;
    const bz = this.bz, gp = this.fx.gp;
    const bone = Math.max(0, 1 - bz.k * 1.6) * (this.formK ?? 1);   // formK: 0 in the human base form (transform.js), rises with the ascension
    this.head.updateWorldMatrix(true, true);   // (the head's children too: the anchors skin the skull with them)
    bz.formK = this.formK ?? 1;
    const ready = (bz.eyeK || 0) * bone;   // eyes: cyan -> red while Berserk is ready
    // cyan and red are complements: a straight blend passes through white, so each fades on its own square
    const rk = bz.eyeK || 0, a = (1 - rk) * (1 - rk), b = rk * rk;
    // ---- eyes
    const flick = 0.85 + 0.15 * Math.sin(this.t * 13.0) * Math.sin(this.t * 7.3 + 1.0);
    this.eyes.forEach((e, i) => {
      const an = this.eyeAnchor[i]; if (!(an && an.get(e.p))) e.p.copy(this.eyeLocal[i]).applyMatrix4(this.head.matrixWorld);
      bz.boneEyes[i].copy(e.p);
      for (const m of [e.outer, e.inner]) { m.position.copy(e.p); m.visible = bone > 0.01; }
      e.outer.material.uniforms.uI.value = 2.6 * bone * flick * (1 - 0.3 * b);
      e.outer.material.uniforms.uCol.value.setRGB(EYE_O[0] * a + 1.5 * b, EYE_O[1] * a + 0.012 * b, EYE_O[2] * a + 0.006 * b);
      e.inner.material.uniforms.uI.value = 5.5 * bone * flick * (1 - 0.45 * b);   // HDR: blooms like a real light source, but stays cyan (9.0 clipped to a white-hot point, visible past the skull from behind)
      // (the glint itself comes from the lens pass, Berserk.eyeData)
      e.inner.material.uniforms.uCol.value.setRGB(EYE_I[0] * a + 1.7 * b, EYE_I[1] * a + 0.025 * b, EYE_I[2] * a + 0.012 * b);
      // head velocity (for the trailing lag), clamped: a pose snap or a tiny hitstop dt must never fling wisps/embers
      // into long streaks across the screen
      const v = e.prev && dt > 1e-4 ? e.p.clone().sub(e.prev).divideScalar(dt) : new THREE.Vector3(); e.prev = e.p.clone();
      if (v.length() > 3) v.setLength(3);
      const kf = 1 / (1 + v.length() / 1.2);   // fast head (roll / dash): eye streams shorter + sparser
      // wisps leave through the socket opening (not the skull): born at the rim, eased out along the face, then rise.
      // Each is born across the socket at a random sub-frame offset with a loose, mostly rising velocity, so they gather
      // into a soft rising veil; a tight fast forward jet strung them out into bright dotted streaks off the head.
      const out = player.facingVec(new THREE.Vector3()), rim = e.p.clone().addScaledVector(out, 0.03);
      const born = (vv, r) => rim.clone().add(new THREE.Vector3((Math.random() - 0.5) * r, (Math.random() - 0.5) * r * 0.7, (Math.random() - 0.5) * r)).addScaledVector(vv, Math.random() * dt);
      const wispV = (lag) => v.clone().multiplyScalar(-lag).addScaledVector(out, 0.05 + Math.random() * 0.1).add(new THREE.Vector3((Math.random() - 0.5) * 0.16, 0.08 + Math.random() * 0.14, (Math.random() - 0.5) * 0.16));
      if (gp && bone > 0.05) {
        // spirit wisps pouring from the sockets, left behind as the head moves (they lag the motion: ghostly trails)
        // Berserk ready: the same wisps pour from the sockets in blood red, mixed into (and partly replacing) the cyan
        for (let k = this.rate('rw' + i, 16 * ready, dt); k > 0; k--) {
          const vv = wispV(0.15); gp.emit(born(vv, 0.02), vv, 0.6 + Math.random() * 0.6, 15.25, 0.0012 + Math.random() * 0.0012);
        }
        for (let k = this.rate('ew' + i, 15 * bone * kf * (1 - (bz.eyeK || 0)), dt); k > 0; k--) {
          const vv = wispV(0.15 * kf); gp.emit(born(vv, 0.02), vv, (0.6 + Math.random() * 0.6) * (0.35 + 0.65 * kf), 13.25, 0.0011 + Math.random() * 0.0011);   // (21:24: short-lived while the head moves fast)
        }
        for (let k = this.rate('gf' + i, 46 * bone * kf * (1 - (bz.eyeK || 0)), dt); k > 0; k--) {   // GHOSTFLAME (21:24): a short subtle glow stream off each socket (~10-25 cm), born just in front of
          // the socket, drifting back / up off the head; shorter and dimmer while the head moves fast (never smeared across the body)
          const vv = v.clone().multiplyScalar(-0.04).addScaledVector(out, -0.06 - Math.random() * 0.06).add(new THREE.Vector3((Math.random() - 0.5) * 0.05, 0.14 + Math.random() * 0.14, (Math.random() - 0.5) * 0.05));
          GF.tongue(gp, born(vv, 0.01), vv, { n: 5, len: 0.02, life: (0.14 + Math.random() * 0.12) * (0.4 + 0.6 * kf), size: 0.001 + Math.random() * 0.0006, jitter: 0.02 });
        }
        for (let k = this.rate('er' + i, 5 * ready, dt); k > 0; k--) {   // Berserk ready: a few smouldering red embers (14.25: deep red, never white-hot) rise from the sockets
          const vv = v.clone().multiplyScalar(-0.1).addScaledVector(out, 0.06 + Math.random() * 0.08).add(new THREE.Vector3((Math.random() - 0.5) * 0.12, 0.12 + Math.random() * 0.16, (Math.random() - 0.5) * 0.12));
          gp.emit(born(vv, 0.015), vv, 0.35 + Math.random() * 0.4, 14.25, 0.0009 + Math.random() * 0.0007);
        }
      }
    });
    const mid = this.eyes[0].p.clone().add(this.eyes[1].p).multiplyScalar(0.5);
    const fwd = player.facingVec(new THREE.Vector3());
    this.eyeLight.position.copy(mid).addScaledVector(fwd, 0.08);
    this.eyeLight.color.setHex(GHOST_LIGHT).multiplyScalar(a); this.eyeLight.color.r += 0.45 * b; this.eyeLight.color.g += 0.01 * b;   // (red light held low: the frost on the bones stays)
    this.eyeLight.intensity = 0.55 * bone * flick;   // a faint socket light only (it was blowing out the brow)   // lights the socket rims, cheekbones and brow
    this.glowData = this.eyes.map((e) => ({ p: e.p, I: bone * flick }));   // soft screen glow (main.js grade pass, depth-occluded)
    // ---- blades: ghostfire licking off the edges, a cold light on the steel, shadow mist sinking off them
    const blades = this.weapons.bladeSamples(7);
    // fire / ghostfire / embers on the blades ONLY while the blade buff is active (user: never there by default;
    // the buff itself drives the coat via bladebuff.js) - the cold shadow mist sinking off the steel stays
    const bladeFireK = 0;
    let lp = null;
    for (const b of blades) {
      if (!gp || bone < 0.05) break;
      lp = b.pts[3];
      // (blade fire burns only while the Blade Buff is on: bladefire.js, driven by bladebuff.js)
      for (let k = this.rate('bw' + b.key, 4 * bone * bladeFireK, dt); k > 0; k--) {
        const p = b.pts[2 + Math.floor(Math.random() * 5)].clone();
        gp.emit(p, new THREE.Vector3((Math.random() - 0.5) * 0.15, 0.12 + Math.random() * 0.2, (Math.random() - 0.5) * 0.15), 0.9 + Math.random() * 0.6, 13, 0.0016 + Math.random() * 0.0014);
      }
      for (let k = this.rate('bs' + b.key, 5 * bone, dt); k > 0; k--) {
        const p = b.pts[1 + Math.floor(Math.random() * 6)].clone();
        gp.emit(p, new THREE.Vector3((Math.random() - 0.5) * 0.2, -0.15 - Math.random() * 0.2, (Math.random() - 0.5) * 0.2), 1.0 + Math.random() * 0.7, 10, 0.006 + Math.random() * 0.005);
      }
      for (let k = this.rate('br' + b.key, 10 * ready * bladeFireK, dt); k > 0; k--) {
        const p = b.pts[2 + Math.floor(Math.random() * 5)].clone();
        gp.emit(p, new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.3 + Math.random() * 0.4, (Math.random() - 0.5) * 0.2), 0.3 + Math.random() * 0.3, 14.25, 0.001 + Math.random() * 0.001);   // 14.25: smouldering red, never white-hot
      }
    }
    if (lp) this.bladeLight.position.copy(lp);
    this.bladeLight.intensity = lp ? 0.6 * bone * (0.85 + 0.15 * Math.sin(this.t * 17.0)) : 0;
    // ---- body: cold shadow mist pooling off the bones toward the ground
    if (gp && bone > 0.05) {
      for (let k = this.rate('mist', 6 * bone, dt); k > 0; k--) {
        const p = player.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.15 + Math.random() * 1.2, (Math.random() - 0.5) * 0.5));
        gp.emit(p, new THREE.Vector3((Math.random() - 0.5) * 0.3, -0.05 - Math.random() * 0.12, (Math.random() - 0.5) * 0.3), 1.4 + Math.random() * 0.8, 10, 0.008 + Math.random() * 0.006);
      }
    }
  }
}
