// (user 14:31-15:12) the isometric camera's cut-away, after the user's Unreal ViewFade: the stone standing between
// the camera and the scene is cut off above one smooth height field (limestone.js occHeight: OCC_H above the ground
// under the player, across the view on the camera's side), and the cut is CAPPED with real geometry - a grid lifted
// to the same height field, kept only inside the solid shapes the world is built from (world.js occShapes: exact
// boxes, sloped ramps and fluted shafts; the Unreal version bakes a 96^3 voxel occupancy per mesh for this). The cap is
// an abyssal near-black void, the stone darkens downward from the cut, and basic black smoke streams up off it.
// This module drives the uniforms each frame, picks the shapes the cut crosses in view, and emits the smoke. The cap
// draws into the motion-blur velocity pass with its own material (motionblur.js velVariant), so the camera blur sees
// exactly what is on screen.
import * as THREE from 'three';
import { OCC, OCC_H, OCC_R0, OCC_R1, OCC_GLSL, OCC_MAXS } from './limestone.js';
import { velVariant } from './motionblur.js';

const MAXS = OCC_MAXS;
const CAP_PARS = OCC_GLSL + /* glsl */`
  varying vec3 vCapW;
  // inside any registered solid? boxes (yaw-rotated, with a sloped top for ramps) and fluted, tapering shafts
  bool occInside(vec3 p){
    for (int i = 0; i < ${MAXS}; i++) { if (i >= uOccN) break; vec4 a = uOS[i], b = uOR[i];
      if (p.y < b.z || p.y > b.w) continue;
      vec2 q = p.xz - a.xy;
      if (a.z < 0.0) {   // shaft (world.js flutedShaft): radius tapers r0 -> r1 up its height, 20 flutes
        float r = mix(-a.z, a.w, clamp((p.y - b.z) / max(b.w - b.z, 1e-3), 0.0, 1.0)); vec4 e = uOE[i];   // e: flutes, depth, sharpness
        r *= 1.0 - e.y * pow(abs(sin(atan(q.y, q.x) * e.x)), e.z);
        if (dot(q, q) < r * r) return true;
      } else {
        vec2 l = vec2(q.x * b.x - q.y * b.y, q.x * b.y + q.y * b.x);
        if (abs(l.x) <= a.z && abs(l.y) <= a.w) { vec4 e = uOE[i]; if (e.z > 0.5) continue;   // e.x = h, e.y = rise (a ramp's top climbs along local +z); e.z: bounding box only (no cap)
          if (p.y <= b.z + e.x + e.y * (l.y / (2.0 * a.w) + 0.5)) return true; }
      }
    }
    return false; }`;

function capMaterial(shapes) {
  const m = new THREE.MeshStandardMaterial({ color: 0x0c0b0d, roughness: 1.0, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, OCC);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + CAP_PARS)
      .replace('#include <beginnormal_vertex>', `vec3 occWp = (modelMatrix * vec4(position, 1.0)).xyz;
        float cO = occOff(occWp, 0.45, false); cO = cO < 1e3 ? cO : 0.0; float hC = occBase(occWp.xz) + cO, hX = occBase(occWp.xz + vec2(0.3, 0.0)) + cO, hZ = occBase(occWp.xz + vec2(0.0, 0.3)) + cO;
        vec3 objectNormal = normalize(vec3(-(hX - hC) / 0.3, 1.0, -(hZ - hC) / 0.3));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, hC - 0.01 - modelMatrix[3].y, position.z); vCapW = vec3(occWp.x, hC, occWp.z);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + CAP_PARS)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (uOccK < 0.001 || !occInside(vCapW)) discard;')
      // (user 15:59) the cut face is pure black and unlit, the same as the insides it covers
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);')
  };
  m.customProgramCacheKey = () => 'occcap';
  return m;
}

// CPU twin of limestone.js occHeight (same hash / value noise / octaves), for placing the smoke
const fr = (x) => x - Math.floor(x);
function h2(x, y) { let px = fr(x * 0.1031), py = fr(y * 0.1030); const d = px * (py + 33.33) + py * (px + 33.33); px += d; py += d; return fr((px + py) * px); }
function n2(x, y) { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = h2(ix, iy), b = h2(ix + 1, iy), c = h2(ix, iy + 1), d = h2(ix + 1, iy + 1); const ab = a + (b - a) * fx; return ab + ((c + (d - c) * fx) - ab) * fy; }
const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function occHeightJS(x, z, cam, tgt, k, T) {
  const dx = tgt.x - cam.x, dz = tgt.z - cam.z, L2 = Math.max(dx * dx + dz * dz, 1e-3);
  const t = ((x - cam.x) * dx + (z - cam.z) * dz) / L2, r = Math.hypot((x - cam.x) - dx * t, (z - cam.z) - dz * t);
  const n = n2(x * 0.3 + T * 0.06, z * 0.3 - T * 0.04) * 0.65 + n2(x * 0.85 + 7.1, z * 0.85 + T * 0.05) * 0.35;
  return tgt.y + OCC_H + (n - 0.5) * 1.0 + sst(OCC_R0, OCC_R1, r) * 40 + (1 - k) * 60;   // occBase (the picked shapes are cut at it)
}

export class OccLens {
  constructor(world, camera, distortScene, distDepth, scene, gp) {
    this.world = world; this.camera = camera; this.gp = gp; this.t = 0; this.groundY = null;
    this.SU = OCC;   // the picked shapes live in the shared cut uniforms (the stone's front test and the cap both read them)
    const cg = new THREE.PlaneGeometry(72, 72, 240, 240); cg.rotateX(-Math.PI / 2);   // 30 cm cells over the whole view
    this.cap = new THREE.Mesh(cg, capMaterial(this.SU)); this.cap.frustumCulled = false; this.cap.castShadow = false; this.cap.receiveShadow = true;
    this.cap.userData.noPrepass = true; this.cap.visible = false;
    // its own velocity material: the same lifted, masked grid (static in the world: no object motion of its own)
    this.cap.userData.velMat = velVariant(
      (v) => v.replace('#include <common>', '#include <common>\n' + CAP_PARS)
        .replace('vec3 transformed = vec3( position );', 'vec3 occWp = ( modelMatrix * vec4( position, 1.0 ) ).xyz; float cO = occOff( occWp, 0.45, false ); float hC = occBase( occWp.xz ) + ( cO < 1e3 ? cO : 0.0 );\n    vec3 transformed = vec3( position.x, hC - 0.01 - modelMatrix[3].y, position.z ); vCapW = vec3( occWp.x, hC, occWp.z );')
        .replace('vec3 prevT = vec3( position );', 'vec3 prevT = transformed;')
        .replace('vPrev = uPrevViewProj * uPrevModel * vec4( prevT, 1.0 );', 'vPrev = uPrevViewProj * modelMatrix * vec4( prevT, 1.0 );'),
      (f) => f.replace('varying vec4 vCur;', CAP_PARS + '\n  varying vec4 vCur;').replace('  void main(){', '  void main(){\n    if ( uOccK < 0.001 || !occInside( vCapW ) ) discard;'),
      { ...OCC });
    if (scene) scene.add(this.cap);
    this._cand = []; this._dist = []; this._vp = new THREE.Vector3(); this._vv = new THREE.Vector3(); this._g = { y: 0, nx: 0, ny: 1, nz: 0, solid: null };
  }
  update(dt, player, isoBlend) {
    this.t += dt; const cam = this.camera.position, P = player.pos;
    const isoK = THREE.MathUtils.smoothstep(isoBlend || 0, 0.15, 0.95);
    // (user 15:11) the cut follows the GROUND under the player (eased over steps), never the jump
    const gy = this.world.groundAt(P.x, P.z, P.y + 0.6, this._g).y;
    this.groundY = this.groundY === null ? gy : this.groundY + (gy - this.groundY) * Math.min(1, dt * 4);
    OCC.uOccCam.value.copy(cam); OCC.uOccTgt.value.set(P.x, this.groundY, P.z); OCC.uOccK.value = isoK; OCC.uOccT.value = this.t;
    this.cap.visible = isoK > 0.001;
    if (!this.cap.visible) return;
    this.cap.position.set(Math.round(P.x / 0.3) * 0.3, 0, Math.round(P.z / 0.3) * 0.3);   // snapped to its cells: the grid never swims
    // (user 15:58-16:15) per shape, from the camera: a shape standing wholly between the camera and the player (its FAR
    // edge along the camera -> player line at least 0.3 m nearer the camera than the player) eases its cut in, sinking from
    // its top down over ~0.4 s; anything level with / beside / behind the player eases back out. Never a one-frame pop.
    const tgt = OCC.uOccTgt.value, dx = tgt.x - cam.x, dz = tgt.z - cam.z, L2 = Math.max(dx * dx + dz * dz, 1e-3), L = Math.sqrt(L2);
    const cy = tgt.y + OCC_H, C = this._cand, D = this._dist; C.length = 0; D.length = 0; const ax = dx / L, az = dz / L;
    const rate = dt / 0.4;
    for (const sh of this.world.occShapes) {
      let front = false;
      if (sh.y1 > cy - 0.7 && sh.y0 < cy + 1.5) {
        const ext = sh.cyl ? Math.max(sh.r0, sh.r1) : sh.hw * Math.abs(ax * sh.c - az * sh.s) + sh.hd * Math.abs(ax * sh.s + az * sh.c);
        const t = ((sh.x - cam.x) * dx + (sh.z - cam.z) * dz) / L2, rad = sh.cyl ? sh.r0 : Math.hypot(sh.hw, sh.hd);
        const r = Math.abs((sh.x - cam.x) * dz - (sh.z - cam.z) * dx) / L;
        front = t > -0.15 && t * L + ext < L - 0.3 && r - rad < OCC_R1;
      }
      sh.k = Math.min(1, Math.max(0, (sh.k || 0) + (front ? rate : -rate)));
      if (sh.k > 0.001) { C.push(sh); D.push(sh.k); }
    }
    const order = C.map((_, i) => i).sort((a, b) => D[b] - D[a]), n = Math.min(MAXS, order.length);
    for (let k = 0; k < n; k++) { const sh = C[order[k]];
      const sk = sh.k * sh.k * (3 - 2 * sh.k), off = (1 - sk) * Math.max(0, sh.y1 - cy + 1.5);   // the cut sinks from the shape's top down to the base height
      if (sh.cyl) { this.SU.uOS.value[k].set(sh.x, sh.z, -sh.r0, sh.r1); this.SU.uOR.value[k].set(1, 0, sh.y0, sh.y1); this.SU.uOE.value[k].set(sh.fl || 10, sh.fa ?? 0.045, sh.fp || 0.7, off); }
      else { this.SU.uOS.value[k].set(sh.x, sh.z, sh.hw, sh.hd); this.SU.uOR.value[k].set(sh.c, sh.s, sh.y0, sh.y1); this.SU.uOE.value[k].set(sh.h, sh.rise, sh.noCap ? 1 : 0, off); } }
    this.SU.uOccN.value = n;
    // (user 15:00 / 15:03) basic black smoke streaming up off the cut faces (gpuparticles kind 10.4)
    if (this.gp && n > 0 && isoK > 0.5) {
      let budget = Math.floor(dt * 60 * isoK + Math.random());
      for (let tries = 0; budget > 0 && tries < 40; tries++) {
        const sh = C[order[Math.floor(Math.random() * n)]]; if (sh.k < 0.6 || sh.noCap) continue; let x, z, lz = 0;
        if (sh.cyl) { const a = Math.random() * 6.2832, rr = Math.sqrt(Math.random()) * sh.r1 * 0.9; x = sh.x + Math.cos(a) * rr; z = sh.z + Math.sin(a) * rr; }
        else { const lx = (Math.random() * 2 - 1) * sh.hw * 0.95; lz = (Math.random() * 2 - 1) * sh.hd * 0.95; x = sh.x + lx * sh.c + lz * sh.s; z = sh.z - lx * sh.s + lz * sh.c; }
        const y = occHeightJS(x, z, cam, tgt, isoK, this.t) + (1 - sh.k * sh.k * (3 - 2 * sh.k)) * Math.max(0, sh.y1 - cy + 1.5);
        if (y < sh.y0 + 0.05 || y > sh.y1 - 0.02) continue;
        if (!sh.cyl && sh.rise && y > sh.y0 + sh.h + sh.rise * (lz / (2 * sh.hd) + 0.5)) continue;   // above a ramp's slope
        budget--;
        this.gp.emit(this._vp.set(x, y + 0.04, z), this._vv.set((Math.random() - 0.5) * 0.2, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 0.2), 1.4 + Math.random() * 1.0, 10.4, 0.03 + Math.random() * 0.03);
      }
    }
  }
}
