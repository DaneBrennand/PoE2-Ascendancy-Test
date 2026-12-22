// Impact radial blur: a short zoom blur + slight radial lens distortion around the player, laid on top of the finished
// (graded) frame, for the Berserk ignition. The centre stays untouched and the strength rises smoothly toward the screen
// edges. 8 taps from a half-res copy, their offsets dithered per pixel (interleaved gradient noise) so the low count
// reads as a continuous smear. The first 0.2 s also carry a faint shockwave ring that pushes the image outward.
// The pass is disabled (skipped by the composer) whenever no burst is running; it starts enabled so that the load-time
// warm-up frames compile both of its programs.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const ATTACK = 0.06, WAVE = 0.22;

export class RadialBurstPass extends Pass {
  constructor() {
    super();
    this.needsSwap = true;
    this.t = 0; this.dur = 0; this.strength = 0;
    this.half = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.down = new THREE.ShaderMaterial({ uniforms: { tIn: { value: null }, uTexel: { value: new THREE.Vector2() } }, vertexShader: VERT,
      fragmentShader: `uniform sampler2D tIn; uniform vec2 uTexel; varying vec2 vUv;
        void main(){ gl_FragColor = 0.25 * (texture2D(tIn, vUv + uTexel * vec2(-1.0, -1.0)) + texture2D(tIn, vUv + uTexel * vec2(1.0, -1.0))
          + texture2D(tIn, vUv + uTexel * vec2(-1.0, 1.0)) + texture2D(tIn, vUv + uTexel * vec2(1.0, 1.0))); }`, depthTest: false, depthWrite: false });
    this.mat = new THREE.ShaderMaterial({ uniforms: { tFull: { value: null }, tHalf: { value: this.half.texture }, uCentre: { value: new THREE.Vector2(0.5, 0.5) },
        uAspect: { value: 1 }, uAmt: { value: 0 }, uWave: { value: new THREE.Vector2(0, 0) } }, vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tFull, tHalf; uniform vec2 uCentre, uWave; uniform float uAspect, uAmt; varying vec2 vUv;
        void main(){
          vec2 asp = vec2(uAspect, 1.0);
          vec2 d = (vUv - uCentre) * asp; float r = length(d); vec2 dir = d / max(r, 1e-4) / asp;   // outward, in uv units per screen height
          float m = smoothstep(0.17, 0.95, r); m *= 0.45 + 0.55 * m;                                // 0 around the character, soft rise to the edges
          // shockwave: a thin ring at radius uWave.x that shoves the picture outward (sampling from further in)
          float q = (r - uWave.x) / 0.07; float ring = uWave.y * exp(-q * q) * smoothstep(0.08, 0.3, r);
          vec2 uv = vUv - dir * (uAmt * 0.012 * m + ring * 0.016);                                  // slight lens stretch + the wave
          float len = uAmt * 0.11 * m + ring * 0.014;                                              // smear length (screen heights)
          vec4 base = texture2D(tFull, uv);
          if (len < 0.0006) { gl_FragColor = base; return; }
          float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          vec3 acc = vec3(0.0);
          for (int i = 0; i < 8; i++) { float s = (float(i) + n) / 8.0 - 0.5; acc += texture2D(tHalf, uv - dir * len * s).rgb; }
          // dissolve from the sharp frame into the smear: no visible boundary of the effect
          gl_FragColor = vec4(mix(base.rgb, acc / 8.0, smoothstep(0.0006, 0.012, len)), base.a); }` });
    this.quad = new FullScreenQuad(this.mat);
  }
  burst(strength = 1, duration = 0.65) {
    this.strength = Math.max(0, Math.min(1.5, strength)); this.dur = Math.max(ATTACK * 2, duration); this.t = 0;
  }
  // real time (not game time): the burst plays through hit-stop and slow-mo. focus = world position kept crisp
  update(dt, camera, focus) {
    const U = this.mat.uniforms;
    if (this.strength <= 0) { this.enabled = false; return; }
    this.t += dt;
    if (this.t >= this.dur) { this.strength = 0; this.enabled = false; return; }
    this.enabled = true;
    const a = Math.min(1, this.t / ATTACK), u = Math.max(0, (this.t - ATTACK) / (this.dur - ATTACK));
    U.uAmt.value = this.strength * a * a * (3 - 2 * a) * Math.pow(1 - u, 2.2);
    const w = this.t / WAVE;
    if (w < 1) U.uWave.value.set(0.12 + 1.15 * (1 - (1 - w) * (1 - w)), this.strength * Math.min(1, w * 5) * (1 - w) * (1 - w * 0.4));
    else U.uWave.value.set(0, 0);
    this._v.copy(focus).applyMatrix4(camera.matrixWorldInverse);
    if (this._v.z < -0.2) { this._v.applyMatrix4(camera.projectionMatrix); U.uCentre.value.set(THREE.MathUtils.clamp(this._v.x * 0.5 + 0.5, 0.15, 0.85), THREE.MathUtils.clamp(this._v.y * 0.5 + 0.5, 0.15, 0.85)); }
    else U.uCentre.value.set(0.5, 0.5);
    U.uAspect.value = camera.aspect;
  }
  _v = new THREE.Vector3();
  render(r, writeBuffer, readBuffer) {
    const W = Math.max(4, readBuffer.width >> 1), H = Math.max(4, readBuffer.height >> 1);
    if (this.half.width !== W || this.half.height !== H) this.half.setSize(W, H);
    this.down.uniforms.tIn.value = readBuffer.texture; this.down.uniforms.uTexel.value.set(0.5 / readBuffer.width, 0.5 / readBuffer.height);
    this.quad.material = this.down; r.setRenderTarget(this.half); this.quad.render(r);
    this.mat.uniforms.tFull.value = readBuffer.texture;
    this.quad.material = this.mat; r.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(r);
  }
}
