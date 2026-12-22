// The fog wall (Elden Ring style): when the Arbiter's fight starts a wall of holy fog rises across the Sanctum's south
// gate and seals the player in until he falls. A real volume, not a sprite: the gate's box is ray-marched per pixel
// (camera -> min(box exit, scene depth from the GTAO prepass)) through a churning density field - two layers of
// tiling 3D gradient noise, domain-warped by a third slowly drifting field and advected upward/sideways at different
// rates, so it rolls and boils in place - shaped into a billowing sheet with a ragged rising top. Emission + absorption
// are integrated along the ray (pale gold to white, brighter where it is thick), so it fades softly where it meets the
// floor, the gate posts or the player (the march simply ends at the surface). A pooled point light lets it cast a faint
// glow on the stone around it. Collision: a solid across the gate while the fight runs; pushing into it makes it shimmer.
import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';

const RISE = 1.8, FADE = 3.2;   // seconds: the rise, the dissolve
// tiling 3D gradient noise (Perlin), 64^3, four channels at different lattice frequencies (2-octave fbm in R/G/B)
function noiseTex(N = 64) {
  const data = new Uint8Array(N * N * N * 4);
  const grads = (F, seed) => { const g = new Float32Array(F * F * F * 3); let s = seed >>> 0; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
    for (let i = 0; i < F * F * F; i++) { let x, y, z, l; do { x = r(); y = r(); z = r(); l = x * x + y * y + z * z; } while (l > 1 || l < 0.01); l = Math.sqrt(l); g[i * 3] = x / l; g[i * 3 + 1] = y / l; g[i * 3 + 2] = z / l; } return g; };
  const layers = [[4, 11], [8, 23], [4, 37], [8, 41], [16, 53], [2, 67]].map(([F, s]) => ({ F, g: grads(F, s) }));
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const perlin = (L, x, y, z) => {   // x, y, z in lattice units, wraps at F
    const F = L.F, g = L.g, xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
    const u = fade(xf), v = fade(yf), w = fade(zf); let acc = 0;
    for (let c = 0; c < 8; c++) { const dx = c & 1, dy = (c >> 1) & 1, dz = c >> 2;
      const gi = ((((zi + dz) % F) * F + ((yi + dy) % F)) * F + ((xi + dx) % F)) * 3;
      const d = g[gi] * (xf - dx) + g[gi + 1] * (yf - dy) + g[gi + 2] * (zf - dz);
      acc += d * (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w); }
    return acc; };
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4) {
    const P = (L) => perlin(L, x / N * L.F, y / N * L.F, z / N * L.F);
    const ch = [P(layers[0]) + 0.5 * P(layers[1]), P(layers[1]) + 0.5 * P(layers[4]), P(layers[2]) + 0.5 * P(layers[3]), P(layers[5])];
    for (let c = 0; c < 4; c++) data[o + c] = Math.max(0, Math.min(255, Math.round((0.5 + ch[c] * (c < 3 ? 0.62 : 0.9)) * 255)));
  }
  const t = new THREE.Data3DTexture(data, N, N, N); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

const FRAG = /* glsl */`
  #include <packing>
  uniform sampler3D tNoise; uniform sampler2D tDepth; uniform vec2 uScreen; uniform float uNear, uFar;
  uniform vec3 uC, uHalf, uFwd; uniform float uTime, uTop, uDens, uRiseGlow, uFade, uGlow, uExt; uniform int uSteps; uniform vec4 uTouch;
  varying vec3 vW;
  float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  // density at a point in the wall's frame (x across the gate, y up from the floor, z through the wall)
  float dens(vec3 p, out float detail){
    float T = uTime;
    vec4 w = textureLod(tNoise, p * vec3(0.09, 0.075, 0.12) + vec3(T * 0.011, -T * 0.035, T * 0.007), 0.0);       // slow warp field
    vec3 q = p + (w.xyz - 0.5) * vec3(2.2, 2.6, 1.3);
    float n1 = textureLod(tNoise, q * vec3(0.16, 0.13, 0.2) + vec3(-T * 0.018, -T * 0.07, 0.0), 0.0).r;           // big billows rolling up
    float n2 = textureLod(tNoise, q * vec3(0.42, 0.36, 0.45) + vec3(T * 0.05, -T * 0.16, T * 0.02), 0.0).g;        // finer churn, faster
    float n = n1 * 0.62 + n2 * 0.38; detail = n2;
    float zc = (w.a - 0.5) * 1.1 + (n1 - 0.5) * 0.5;                                                                // the sheet billows in and out
    float sheet = exp(-pow((p.z - zc) / (uHalf.z * 0.5), 2.0));
    float top = uTop + (n - 0.5) * 2.4 + (w.b - 0.5) * 1.2;                                                         // ragged, boiling top edge (stays inside the box)
    float vert = 1.0 - smoothstep(top - 2.2, top, p.y);
    float floorK = smoothstep(0.0, 0.45, p.y + (n2 - 0.5) * 0.3);
    float side = 1.0 - smoothstep(uHalf.x - 2.6, uHalf.x - 0.2, abs(p.x) + (n1 - 0.5) * 1.6);
    float thr = mix(0.95, 0.42, uFade);                                                                              // dissolving: eaten into wisps
    float body = smoothstep(thr, thr + 0.38, n + 0.12 * sheet);                                                      // gaps and wisps, not a solid slab
    return sheet * vert * floorK * side * body * uDens;
  }
  void main(){
    vec3 ro = cameraPosition - uC, rd = normalize(vW - cameraPosition);
    vec3 inv = mix(vec3(-1.0), vec3(1.0), step(0.0, rd)) / max(abs(rd), vec3(1e-5)), ta = (-uHalf * vec3(1.0, 0.0, 1.0) - ro) * inv, tb = (uHalf * vec3(1.0, 2.0, 1.0) - ro) * inv;
    vec3 tmn = min(ta, tb), tmx = max(ta, tb);
    float t0 = max(max(tmn.x, tmn.y), max(tmn.z, 0.0)), t1 = min(min(tmx.x, tmx.y), tmx.z);
    float sd = texture2D(tDepth, gl_FragCoord.xy / uScreen).r;
    float sceneT = -perspectiveDepthToViewZ(sd, uNear, uFar) / max(dot(rd, uFwd), 1e-3);
    t1 = min(t1, sceneT);
    if (t1 <= t0) discard;
    float dt = (t1 - t0) / float(uSteps), j = ign(gl_FragCoord.xy);
    vec3 acc = vec3(0.0); float Tr = 1.0;
    for (int i = 0; i < uSteps; i++) {
      vec3 p = ro + rd * (t0 + (float(i) + j) * dt);
      float det; float d = dens(p, det);
      if (d > 0.002) {
        // touch shimmer: a soft ripple where the player presses into the wall
        float r = length(p.xy - uTouch.xy); float rip = uTouch.z * exp(-r * r * 0.9) * (0.65 + 0.35 * sin(r * 8.0 - uTime * 7.0));
        float lead = uRiseGlow * smoothstep(uTop - 2.2, uTop, p.y);                                                 // the rising front glows hot
        vec3 col = mix(vec3(1.0, 0.84, 0.6), vec3(1.0, 0.96, 0.9), smoothstep(0.3, 0.8, det)) * (0.45 + 0.65 * smoothstep(0.0, 1.5, d) + 1.2 * lead + 1.4 * rip) * uGlow;   // pale gold -> white, self-lit (scattering albedo ~1: thin fog glows, never muddies)
        float a = 1.0 - exp(-d * uExt * dt);
        acc += Tr * a * col; Tr *= 1.0 - a;
        if (Tr < 0.02) break;
      }
    }
    gl_FragColor = vec4(acc, 1.0 - Tr);
  }`;

export class FogWall {
  // c: floor centre of the wall; half: half extents (x across, y = height / 2, z through)
  constructor(scene, world, c, half) {
    this.world = world; this.c = c.clone(); this.half = half.clone();
    this.state = 'off'; this.t = 0; this.k = 0; this.vis = 0; this.touch = 0; this.touchP = new THREE.Vector2();
    this.scene = new THREE.Scene();   // drawn by FogWallPass (after the depth prepass), not with the opaque scene
    this.U = { tNoise: { value: noiseTex() }, tDepth: { value: null }, uScreen: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.05 }, uFar: { value: 600 },
      uC: { value: this.c.clone() }, uHalf: { value: this.half.clone() }, uFwd: { value: new THREE.Vector3(0, 0, -1) }, uTime: { value: 0 }, uTop: { value: 0 }, uDens: { value: 0 },
      uRiseGlow: { value: 0 }, uFade: { value: 1 }, uGlow: { value: 0.42 }, uExt: { value: 0.55 }, uSteps: { value: 40 }, uTouch: { value: new THREE.Vector4() } };
    const mat = new THREE.ShaderMaterial({ uniforms: this.U, transparent: true, depthTest: false, depthWrite: false, side: THREE.BackSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: FRAG });
    const g = new THREE.BoxGeometry(2 * half.x, 2 * half.y, 2 * half.z); g.translate(0, half.y, 0);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.position.copy(c); this.mesh.frustumCulled = false; this.mesh.userData.noVelocity = true; this.scene.add(this.mesh);
    // the faint glow it throws on the stone (a pooled light: the light count never changes)
    this.light = new THREE.PointLight(0xffd29a, 0, 9, 2); this.light.position.copy(c).add(new THREE.Vector3(0, 1.4, -0.9)); scene.add(this.light);
    // the barrier: the gate's full width, far taller than any jump; blades pass through fog (no contact)
    this.solid = world.addCollider({ x: c.x, z: c.z, y: c.y - 0.5, w: 2 * half.x, d: 1.1, h: 12 }); this.solid.noContact = true; this.solid.fog = true;
    this._setSolid(false);
  }
  _setSolid(on) { const S = this.world.solids, i = S.indexOf(this.solid); if (on && i < 0) S.push(this.solid); else if (!on && i >= 0) S.splice(i, 1); this.solidOn = on; }
  get blocking() { return this.solidOn; }
  // the fight starts: the wall rises (anyone standing in the gate is put on the arena side first)
  raise() {
    if (this.state === 'rising' || this.state === 'up') return;
    this.state = 'rising'; this.t = 0; this._setSolid(true);
    if (this.player) { const p = this.player.pos, h = this.solid; if (Math.abs(p.x - h.x) < h.w / 2 + 0.5 && Math.abs(p.z - h.z) < h.d / 2 + 0.6) p.z = h.z - h.d / 2 - 0.65; }
  }
  // the boss is felled: the fog thins into wisps and is gone; the way is open at once
  dissolve() { if (this.state === 'off' || this.state === 'fading') return; this.state = 'fading'; this.t = 0; this._setSolid(false); }
  // fight reset (retry / leaving): gone at once
  drop() { this.state = 'off'; this.t = 0; this.k = 0; this.vis = 0; this._setSolid(false); }
  get visible() { return this.vis > 0.001; }
  update(dt, time, playerPos) {
    this.t += dt; const U = this.U, H = this.half.y * 2;
    if (this.state === 'rising') { const k = Math.min(1, this.t / RISE); this.k = 1 - Math.pow(1 - k, 2.2); if (k >= 1) this.state = 'up'; }
    let fade = 1; if (this.state === 'fading') { fade = Math.max(0, 1 - this.t / FADE); if (fade <= 0) this.drop(); }
    if (this.state === 'off') this.k = 0;
    this.vis = this.state === 'off' ? 0 : fade;
    U.uTime.value = time; U.uTop.value = 0.3 + this.k * (H * 0.66 - 0.3) + (this.state === 'fading' ? (1 - fade) * 1.5 : 0); U.uDens.value = 2.0 * Math.min(1, 0.25 + this.k) * (0.4 + 0.6 * fade);
    U.uRiseGlow.value = this.state === 'rising' ? 0.6 * (1 - this.k) + 0.25 : 0; U.uFade.value = fade;
    // pressing into it: a ripple where the player meets it
    let want = 0;
    if (this.solidOn && playerPos) { const s = this.solid; const dz = (s.z - s.d / 2) - playerPos.z; if (Math.abs(playerPos.x - s.x) < s.w / 2 && dz < 0.75 && dz > -0.2) { want = 1 - Math.max(0, dz) / 0.75; this.touchP.set(playerPos.x - this.c.x, playerPos.y - this.c.y + 1.1); } }
    this.touch += (want - this.touch) * Math.min(1, dt * 6); U.uTouch.value.set(this.touchP.x, this.touchP.y, this.touch, 0);
    this.light.intensity = this.vis * this.k * (1.1 + 0.15 * Math.sin(time * 1.7)) + this.touch * 0.8;
  }
}

// draws the fog volume over the lit frame, right after the depth-based passes (needs this frame's depth)
export class FogWallPass extends Pass {
  constructor(wall, camera, depthTex) { super(); this.wall = wall; this.camera = camera; this.depthTex = depthTex; this.needsSwap = false; this.warm = false; }
  render(r, writeBuffer, readBuffer) {
    const W = this.wall; if (!W || !(W.visible || this.warm)) return;
    const U = W.U, cam = this.camera; U.tDepth.value = this.depthTex; U.uScreen.value.set(readBuffer.width, readBuffer.height); U.uNear.value = cam.near; U.uFar.value = cam.far;
    cam.getWorldDirection(U.uFwd.value);
    const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(readBuffer); r.render(W.scene, cam); r.autoClear = ac;
  }
}
