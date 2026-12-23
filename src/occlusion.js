// (user 14:31-16:32) the isometric camera's cut-away. ONE smooth, large, round mask around the player as the camera
// sees it (limestone.js OCC_GLSL: stretched downward on screen, a gently wobbling rim): every wall, roof and pillar on
// the camera's side of the player inside it is cut low, the cut rising smoothly toward the rim. The cut stone's insides
// are black and unlit (they close every cut piece - no separate cap geometry); the stone darkens downward from the cut,
// and basic black smoke streams up off the cut. This module drives the shared uniforms each frame and emits the smoke.
import * as THREE from 'three';
import { OCC, OCC_H, OCC_R0, OCC_R1, OCC_DOWN, OCC_RISE } from './limestone.js';

// CPU twin of limestone.js occHeightAt (same hash / value noise), for placing the smoke on the cut
const fr = (x) => x - Math.floor(x);
function h2(x, y) { let px = fr(x * 0.1031), py = fr(y * 0.1030); const d = px * (py + 33.33) + py * (px + 33.33); px += d; py += d; return fr((px + py) * px); }
function n2(x, y) { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = h2(ix, iy), b = h2(ix + 1, iy), c = h2(ix, iy + 1), d = h2(ix + 1, iy + 1); const ab = a + (b - a) * fx; return ab + ((c + (d - c) * fx) - ab) * fy; }
const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const _v4 = new THREE.Vector4();
function occHeightJS(x, y, z) {
  const U = OCC, cam = U.uOccCam.value, tgt = U.uOccTgt.value, T = U.uOccT.value;
  _v4.set(x, y, z, 1).applyMatrix4(U.uOccVP.value); const w = Math.max(_v4.w, 1e-3);
  let qx = _v4.x / w - U.uOccPS.value.x, qy = _v4.y / w - U.uOccPS.value.y; qx *= U.uOccAsp.value; if (qy < 0) qy *= OCC_DOWN;
  const r = Math.hypot(qx, qy) + (n2(x * 0.45 + T * 0.05, z * 0.45 - T * 0.04) - 0.5) * 0.08 + (n2(x * 1.3 + 3.1, z * 1.3 + T * 0.03) - 0.5) * 0.03;
  const dx = tgt.x - cam.x, dz = tgt.z - cam.z, L = Math.max(Math.hypot(dx, dz), 1e-3), along = ((x - cam.x) * dx + (z - cam.z) * dz) / L;
  const front = sst(-1.0, 1.5, L - along), m = sst(OCC_R0, OCC_R1, r);
  return tgt.y + OCC_H + OCC_RISE * m * Math.sqrt(m) + (1 - front) * 30 + (1 - U.uOccK.value) * 60;
}

export class OccLens {
  constructor(world, camera, distortScene, distDepth, scene, gp) {
    this.world = world; this.camera = camera; this.gp = gp; this.t = 0; this.groundY = null;
    this._vp = new THREE.Vector3(); this._vv = new THREE.Vector3(); this._g = { y: 0, nx: 0, ny: 1, nz: 0, solid: null }; this._near = [];
  }
  update(dt, player, isoBlend) {
    this.t += dt; const cam = this.camera, P = player.pos;
    const isoK = THREE.MathUtils.smoothstep(isoBlend || 0, 0.15, 0.95);
    // (user 15:11) the cut follows the GROUND under the player (eased over steps), never the jump
    const gy = this.world.groundAt(P.x, P.z, P.y + 0.6, this._g).y;
    this.groundY = this.groundY === null ? gy : this.groundY + (gy - this.groundY) * Math.min(1, dt * 4);
    OCC.uOccCam.value.copy(cam.position); OCC.uOccTgt.value.set(P.x, this.groundY, P.z); OCC.uOccK.value = isoK; OCC.uOccT.value = this.t;
    cam.updateMatrixWorld(); OCC.uOccVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    // the mask is centred on the player's body on screen (ground-following, so a jump never moves it)
    this._vp.set(P.x, this.groundY + 1.0, P.z).applyMatrix4(OCC.uOccVP.value); OCC.uOccPS.value.set(this._vp.x, this._vp.y);
    OCC.uOccAsp.value = cam.aspect || 1;
    // (user 15:00 / 15:03) basic black smoke streaming up off the cut (gpuparticles kind 10.4): random points on the
    // pillars / walls near the player where the cut crosses them
    if (!this.gp || isoK < 0.5) return;
    if (!this._nearT || this.t > this._nearT) {   // nearby shapes, refreshed ~4 times a second
      this._nearT = this.t + 0.25; this._near.length = 0;
      for (const sh of this.world.occShapes) if (Math.hypot(sh.x - P.x, sh.z - P.z) < 24 && sh.y1 > this.groundY + 1) this._near.push(sh);
    }
    const near = this._near; if (!near.length) return;
    let budget = Math.floor(dt * 60 * isoK + Math.random());
    for (let tries = 0; budget > 0 && tries < 40; tries++) {
      const sh = near[Math.floor(Math.random() * near.length)]; let x, z;
      if (sh.cyl) { const a = Math.random() * 6.2832, rr = Math.sqrt(Math.random()) * sh.r1 * 0.9; x = sh.x + Math.cos(a) * rr; z = sh.z + Math.sin(a) * rr; }
      else { const lx = (Math.random() * 2 - 1) * sh.hw * 0.95, lz = (Math.random() * 2 - 1) * sh.hd * 0.95; x = sh.x + lx * sh.c + lz * sh.s; z = sh.z - lx * sh.s + lz * sh.c; }
      // the cut height there (it depends on the point's own height on screen: a few fixed-point steps)
      let y = this.groundY + OCC_H; for (let k = 0; k < 3; k++) y = occHeightJS(x, y, z);
      if (y < sh.y0 + 0.05 || y > sh.y1 - 0.02) continue;
      budget--;
      this.gp.emit(this._vp.set(x, y + 0.04, z), this._vv.set((Math.random() - 0.5) * 0.2, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 0.2), 1.4 + Math.random() * 1.0, 10.4, 0.03 + Math.random() * 0.03);
    }
  }
}
