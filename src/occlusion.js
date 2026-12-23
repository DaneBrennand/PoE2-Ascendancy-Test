// (user 14:31-16:57) the isometric camera's cut-away, like the user's Unreal demo: in world space by how near a point is
// to the camera, culling DOWNWARD (limestone.js OCC_GLSL: a height that lowers from the top down as stone nears the
// camera, flat at ~1.6 m once 4 m+ nearer the camera than the player). The cut stone's insides are black and unlit; the stone darkens toward the cut; basic black
// smoke streams up off the cut. This module drives the shared uniforms each frame and emits the smoke.
import * as THREE from 'three';
import { OCC, OCC_H } from './limestone.js';

export class OccLens {
  constructor(world, camera, distortScene, distDepth, scene, gp) {
    this.world = world; this.camera = camera; this.gp = gp; this.t = 0; this.groundY = null;
    this._vp = new THREE.Vector3(); this._vv = new THREE.Vector3(); this._g = { y: 0, nx: 0, ny: 1, nz: 0, solid: null }; this._near = [];
  }
  update(dt, player, isoBlend) {
    this.t += dt; const cam = this.camera.position, P = player.pos;
    const isoK = THREE.MathUtils.smoothstep(isoBlend || 0, 0.15, 0.95);
    // (user 15:11) the target follows the GROUND under the player (eased over steps), never the jump
    const gy = this.world.groundAt(P.x, P.z, P.y + 0.6, this._g).y;
    this.groundY = this.groundY === null ? gy : this.groundY + (gy - this.groundY) * Math.min(1, dt * 4);
    OCC.uOccCam.value.copy(cam); OCC.uOccTgt.value.set(P.x, this.groundY, P.z); OCC.uOccK.value = isoK; OCC.uOccT.value = this.t;
    // (user 15:00 / 15:03) basic black smoke streaming up off the cut (gpuparticles kind 10.4): random points on the
    // pillars / walls on the camera's side where the cut crosses them
    if (!this.gp || isoK < 0.5) return;
    const Lh = Math.hypot(P.x - cam.x, P.z - cam.z);
    const sst = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    if (!this._nearT || this.t > this._nearT) {   // shapes on the camera's side of the player, refreshed ~4 times a second
      this._nearT = this.t + 0.25; this._near.length = 0;
      for (const sh of this.world.occShapes) if (Math.hypot(sh.x - cam.x, sh.z - cam.z) < Lh && Math.hypot(sh.x - P.x, sh.z - P.z) < 26) this._near.push(sh);
    }
    const near = this._near; if (!near.length) return;
    let budget = Math.floor(dt * 60 * isoK + Math.random());
    for (let tries = 0; budget > 0 && tries < 40; tries++) {
      const sh = near[Math.floor(Math.random() * near.length)]; let x, z;
      if (sh.cyl) { const a = Math.random() * 6.2832, rr = Math.sqrt(Math.random()) * sh.r1 * 0.9; x = sh.x + Math.cos(a) * rr; z = sh.z + Math.sin(a) * rr; }
      else { const lx = (Math.random() * 2 - 1) * sh.hw * 0.95, lz = (Math.random() * 2 - 1) * sh.hd * 0.95; x = sh.x + lx * sh.c + lz * sh.s; z = sh.z - lx * sh.s + lz * sh.c; }
      // (the shader's height, without its small noise)
      const qx = x - cam.x, qz = z - cam.z, ux = (P.x - cam.x) / Lh, uz = (P.z - cam.z) / Lh;
      const xn = Lh - Math.hypot(qx, qz), rr = Math.abs(qx * uz - qz * ux), x0 = 0.6 + 0.6 * rr;
      const y = this.groundY + OCC_H + 28 * (1 - sst(x0, x0 + 1.5, xn));
      if (y < sh.y0 + 0.05 || y > sh.y1 - 0.02) continue;
      budget--;
      this.gp.emit(this._vp.set(x, y + 0.04, z), this._vv.set((Math.random() - 0.5) * 0.2, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 0.2), 1.4 + Math.random() * 1.0, 10.4, 0.03 + Math.random() * 0.03);
    }
  }
}
