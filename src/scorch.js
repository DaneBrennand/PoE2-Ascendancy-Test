// Scorch marks burned by the World Splitter rend: a charred trench ribbon on the ground following the wave, and
// scorch patches on every surface it cut through. Fresh scorch glows with molten ember cracks that cool over a few
// seconds; the char lingers, then fades. Premultiplied blending: char darkens, embers emit.
import * as THREE from 'three';

const NOISE = /* glsl */`
  // (integer hash: stable across GPU shader variants - see limestone.js lh1)
  float h(vec2 p){ uvec2 q = uvec2(ivec2(floor(p * 64.0 + 0.5))); uint h = (q.x * 0x9E3779B1u) ^ ((q.y + 0x7F4A7C15u) * 0x85EBCA77u); h ^= h >> 15; h *= 0x2C1B3C6Du; h ^= h >> 12; h *= 0x297A2D39u; h ^= h >> 15; return float(h >> 8) * (1.0 / 16777216.0); }
  float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ return n2(p)*0.5 + n2(p*2.03+7.1)*0.27 + n2(p*4.1+3.7)*0.15 + n2(p*8.3+1.3)*0.08; }
  vec4 scorch(float across, float along, float age, float seed){
    float n = fbm(vec2(along * 1.3, across * 1.7) + seed);
    float edge = 1.0 - smoothstep(0.45, 1.0, abs(across) + (n - 0.5) * 0.6);
    float life = 1.0 - smoothstep(16.0, 26.0, age);
    float charA = edge * life * (0.75 + 0.25 * n);
    float rid = 1.0 - abs(2.0 * fbm(vec2(along * 3.2, across * 2.6) + seed * 3.0) - 1.0);
    float heat = exp(-age / 2.2);
    float cracks = pow(rid, 9.0) * edge * (0.4 + 0.6 * exp(-age / 6.0));
    float core = exp(-across * across * 14.0) * exp(-age / 1.2);
    vec3 ember = vec3(2.6, 0.32, 0.06) * (cracks * (0.35 + heat * 1.8) + core * 1.6) * life;
    vec3 charC = vec3(0.018, 0.009, 0.007);
    return vec4(charC * charA + ember, charA * 0.88);
  }`;

export class Scorch {
  constructor(scene, maxSeg = 900) {
    this.max = maxSeg; this.n = 0; this.time = 0; this.last = null; this.along = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(maxSeg * 2 * 3); this.attr = new Float32Array(maxSeg * 2 * 3);   // across, along, birth
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aS', new THREE.BufferAttribute(this.attr, 3).setUsage(THREE.DynamicDrawUsage));
    const idx = []; for (let i = 0; i < maxSeg - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
    g.setDrawRange(0, 0); this.geo = g;
    this.uTime = { value: 0 };
    const common = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
    this.mat = new THREE.ShaderMaterial({ ...common, uniforms: { uTime: this.uTime },
      vertexShader: 'attribute vec3 aS; varying vec3 vS; void main(){ vS = aS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uTime; varying vec3 vS;' + NOISE + 'void main(){ gl_FragColor = scorch(vS.x, vS.y, uTime - vS.z, 0.0); }' });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.userData.noVelocity = true; scene.add(this.mesh);
    // wall patches
    this.patchMat = new THREE.ShaderMaterial({ ...common, uniforms: { uTime: this.uTime, uBirth: { value: 0 }, uSeed: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uTime, uBirth, uSeed; varying vec2 vUv;' + NOISE + `void main(){ vec2 q = vUv * 2.0 - 1.0;
        float r = length(q * vec2(0.8, 1.0)); gl_FragColor = scorch(r, atan(q.y, q.x) * 1.5 + r * 2.0, uTime - uBirth, uSeed); }` });
    this.patches = [];
    for (let i = 0; i < 32; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.patchMat.clone()); m.material.uniforms.uTime = this.uTime; m.visible = false; m.userData.noVelocity = true; m.renderOrder = 2; scene.add(m); this.patches.push(m); }
    this.pi = 0;
  }
  begin() { this.last = null; }   // start a new trench (a gap from the previous one)
  // extend the trench to point p (on the ground), direction fwd, half-width w
  extend(p, fwd, w, world) {
    if (this.last && p.distanceTo(this.last) < 0.22) return;
    if (this.n >= this.max) { this.n = 0; this.wrapped = true; }   // ring: oldest is overwritten
    const side = new THREE.Vector3(fwd.z, 0, -fwd.x).normalize();
    if (this.last) this.along += p.distanceTo(this.last);
    for (let s = 0; s < 2; s++) {
      const q = p.clone().addScaledVector(side, (s ? 1 : -1) * w);
      q.y = world.groundAt(q.x, q.z, p.y + 0.6).y + 0.012;
      const k = (this.n * 2 + s) * 3; this.pos[k] = q.x; this.pos[k + 1] = q.y; this.pos[k + 2] = q.z;
      this.attr[k] = s ? 1 : -1; this.attr[k + 1] = this.along; this.attr[k + 2] = this.last ? this.time : -999;   // first pair of a new trench is invisible (no bridge)
    }
    if (this.wrapped && this.n + 1 < this.max) for (let s = 0; s < 2; s++) this.attr[((this.n + 1) * 2 + s) * 3 + 2] = -999;   // cut the seam to older scorch
    this.n++; this.last = p.clone();
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aS.needsUpdate = true;
    this.geo.setDrawRange(0, (this.wrapped ? this.max - 1 : Math.max(0, this.n - 1)) * 6);
  }
  patch(p, normal, size) {
    const m = this.patches[this.pi++ % this.patches.length];
    m.position.copy(p).addScaledVector(normal, 0.01); m.lookAt(p.clone().add(normal)); m.scale.set(size, size, 1);
    m.material.uniforms.uBirth.value = this.time; m.material.uniforms.uSeed.value = Math.random() * 10; m.visible = true;
  }
  update(dt) { this.time += dt; this.uTime.value = this.time; }
}
