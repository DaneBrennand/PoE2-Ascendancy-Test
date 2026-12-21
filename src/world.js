// Greybox arena: analytic collision primitives (oriented boxes, ramps, stairs) shared by the character
// controller, foot IK and the skirt cloth, plus their rendered meshes.
import * as THREE from 'three';
const DUMMY_STAIN = new THREE.Color(0.05, 0.003, 0.003);

function gridTexture(base = '#8a8a8e', line = '#6c6c72', major = '#56565c', size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  // subtle noise
  const id = g.getImageData(0, 0, size, size);
  for (let i = 0; i < id.data.length; i += 4) { const n = (Math.random() - 0.5) * 10; id.data[i] += n; id.data[i + 1] += n; id.data[i + 2] += n; }
  g.putImageData(id, 0, 0);
  g.strokeStyle = line; g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { const p = i * size / 4; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, size); g.stroke(); g.beginPath(); g.moveTo(0, p); g.lineTo(size, p); g.stroke(); }
  g.strokeStyle = major; g.lineWidth = 5; g.strokeRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// A solid: oriented box with optional sloped top (ramp along local +z)
class Solid {
  constructor({ x, z, y = 0, w, d, h, yaw = 0, rise = 0, kind = 'box' }) {
    // (x,z) centre, y = base height, w (local x), d (local z), h = height at low end, rise = extra height at +z end
    Object.assign(this, { x, z, y, w, d, h, yaw, rise, kind });
    this.c = Math.cos(yaw); this.s = Math.sin(yaw);
    const r = Math.hypot(w, d) / 2; this.bounds = [x - r, x + r, z - r, z + r];
    this.top = y + h + Math.max(rise, 0);
  }
  local(px, pz) { const dx = px - this.x, dz = pz - this.z; return [dx * this.c - dz * this.s, dx * this.s + dz * this.c]; }
  toWorldDir(lx, lz) { return [lx * this.c + lz * this.s, -lx * this.s + lz * this.c]; }
  inside2D(lx, lz, m = 0) { return Math.abs(lx) <= this.w / 2 + m && Math.abs(lz) <= this.d / 2 + m; }
  topAt(lz) { return this.y + this.h + this.rise * (lz / this.d + 0.5); }
}

export class World {
  constructor(scene) {
    this.scene = scene; this.solids = []; this.meshes = []; this.dummies = []; this.hitListeners = [];
    this.group = new THREE.Group(); scene.add(this.group);
    this.matFloor = new THREE.MeshStandardMaterial({ map: gridTexture('#5e5c5e', '#4c4a4e', '#3e3c40'), roughness: 0.88, metalness: 0 });
    this.matFloor.map.repeat.set(30, 30);
    this.matBlock = new THREE.MeshStandardMaterial({ map: gridTexture('#747478', '#606066', '#505056', 256), roughness: 0.82 });
    this.matAccent = new THREE.MeshStandardMaterial({ map: gridTexture('#6c6e74', '#5a5c62', '#4a4c52', 256), roughness: 0.75 });
    this.matDark = new THREE.MeshStandardMaterial({ map: gridTexture('#6a6a72', '#56565e', '#46464e', 256), roughness: 0.85 });
    this.build();
  }
  // collision only (the visible geometry is built elsewhere, e.g. the arena)
  addCollider(o) { const s = new Solid(o); this.solids.push(s); return s; }
  addSolid(o, mat = this.matBlock) {
    const s = new Solid(o); this.solids.push(s);
    // mesh
    let geo;
    if (!s.rise) {
      geo = new THREE.BoxGeometry(s.w, s.h, s.d); geo.translate(0, s.h / 2, 0);
    } else {
      // ramp prism: low end at -z (height h), high end at +z (height h+rise)
      const w = s.w / 2, d = s.d / 2, h0 = s.h, h1 = s.h + s.rise;
      const P = [[-w, 0, -d], [w, 0, -d], [w, 0, d], [-w, 0, d], [-w, h0, -d], [w, h0, -d], [w, h1, d], [-w, h1, d]];
      const F = [[4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]]; // no bottom face (sits on the ground)
      const cen = new THREE.Vector3(0, (h0 + h1) / 4, 0);
      const pos = [], uv = [], idx = [];
      for (const f of F) {
        const b = pos.length / 3; let pts = f.map((i) => P[i]);
        let n = new THREE.Vector3().crossVectors(new THREE.Vector3(...pts[1]).sub(new THREE.Vector3(...pts[0])), new THREE.Vector3(...pts[2]).sub(new THREE.Vector3(...pts[0]))).normalize();
        const fc = pts.reduce((acc, p) => acc.add(new THREE.Vector3(...p)), new THREE.Vector3()).divideScalar(pts.length);
        if (n.dot(fc.sub(cen)) < 0) { pts = pts.slice().reverse(); n.negate(); } // outward winding
        for (const p of pts) { pos.push(...p); const ax = Math.abs(n.x) > 0.7 ? [p[2], p[1]] : Math.abs(n.y) > 0.7 ? [p[0], p[2]] : [p[0], p[1]]; uv.push(ax[0] / 2, ax[1] / 2); }
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    }
    if (!s.rise) { // world-scaled UVs for boxes
      const uvA = geo.attributes.uv, pA = geo.attributes.position, nA = geo.attributes.normal;
      for (let i = 0; i < uvA.count; i++) {
        const px = pA.getX(i), py = pA.getY(i), pz = pA.getZ(i);
        const nx = Math.abs(nA.getX(i)), ny = Math.abs(nA.getY(i));
        if (ny > 0.5) uvA.setXY(i, px / 2, pz / 2); else if (nx > 0.5) uvA.setXY(i, pz / 2, py / 2); else uvA.setXY(i, px / 2, py / 2);
      }
    }
    const m = new THREE.Mesh(geo, mat); m.position.set(s.x, s.y + (s.rise ? 0.002 : 0), s.z); m.rotation.y = s.yaw;
    m.castShadow = true; m.receiveShadow = true; this.group.add(m); this.meshes.push(m);
    return s;
  }
  stairs(x, z, yaw, steps, stepH, stepD, width, mat) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = 0; i < steps; i++) {
      const lz = -steps * stepD / 2 + (i + 0.5) * stepD;
      this.addSolid({ x: x + lz * s, z: z + lz * c, w: width, d: stepD, h: stepH * (i + 1), yaw }, mat);
    }
  }
  build() {
    // ground
    const g = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), this.matFloor); g.rotation.x = -Math.PI / 2; g.receiveShadow = true;
    this.group.add(g); this.meshes.push(g);
    const A = this.matAccent, D = this.matDark;
    // --- stairs course (north)
    this.stairs(-6, 10, 0, 6, 0.15, 0.4, 3.0, A);            // gentle 15cm steps
    this.addSolid({ x: -6, z: 13.6, w: 3, d: 2.8, h: 0.9 }, A); // landing
    this.stairs(-6, 17.0, 0, 5, 0.25, 0.4, 3.0, A);          // steep 25cm steps (from landing up)
    for (const s of this.solids.slice(-5)) { s.h += 0.9; s.top += 0.9; }
    this.rebuildLast(5);
    this.addSolid({ x: -6, z: 20.6, w: 6, d: 4, h: 2.15 }, A);  // top platform
    this.stairs(-1.5, 20.6, -Math.PI / 2, 8, 0.27, 0.45, 2.4, D); // side descent, steep
    // --- ramps (east)
    this.addSolid({ x: 8, z: 6, w: 4, d: 8, h: 0.02, rise: 1.4, yaw: 0 }, this.matBlock);      // ~10 deg
    this.addSolid({ x: 8, z: 12, w: 4, d: 4, h: 1.42 }, this.matBlock);
    this.addSolid({ x: 13, z: 12, w: 4, d: 6, h: 0.02, rise: 1.40, yaw: -Math.PI / 2 }, D);    // ~13 deg side
    this.addSolid({ x: 2.5, z: 12, w: 3, d: 7, h: 0.02, rise: 1.40, yaw: Math.PI / 2 }, A);    // other side
    this.addSolid({ x: 14, z: 2, w: 3, d: 4.5, h: 0.02, rise: 2.0, yaw: Math.PI }, this.matBlock); // 24 deg steep
    this.addSolid({ x: 14, z: -2.6, w: 3, d: 1.5, h: 2.02 }, this.matBlock);
    // --- uneven stepping stones (west)
    const rnd = (a, b, s) => a + (b - a) * (Math.sin(s * 12.9898) * 43758.5453 % 1 + 1) % 1;
    for (let i = 0; i < 16; i++) {
      const x = -14 + (i % 4) * 1.6 + rnd(-0.3, 0.3, i), z = -2 + Math.floor(i / 4) * 1.6 + rnd(-0.3, 0.3, i + 50);
      this.addSolid({ x, z, w: rnd(0.9, 1.4, i + 7), d: rnd(0.9, 1.4, i + 9), h: rnd(0.05, 0.45, i + 3), yaw: rnd(-0.6, 0.6, i + 11) }, i % 2 ? D : this.matBlock);
    }
    // tilted slabs
    this.addSolid({ x: -9, z: -9, w: 3, d: 3, h: 0.02, rise: 0.5, yaw: 0.7 }, D);
    this.addSolid({ x: -5, z: -10, w: 3, d: 3, h: 0.02, rise: 0.7, yaw: -2.2 }, this.matBlock);
    // low curbs / kerbs to step over
    this.addSolid({ x: 3, z: -6, w: 6, d: 0.35, h: 0.18 }, A);
    this.addSolid({ x: 3, z: -8, w: 6, d: 0.35, h: 0.28 }, A);
    this.addSolid({ x: 3, z: -10, w: 6, d: 0.6, h: 0.38 }, A);
    // pillars & walls
    for (const [x, z] of [[-11, 8], [-11, 14], [11, -9], [17, 8], [0, 26], [-16, -12]]) this.addSolid({ x, z, w: 1.2, d: 1.2, h: 5.5 }, D);
    this.addSolid({ x: 0, z: -18, w: 26, d: 1, h: 3.5 }, D);
    this.addSolid({ x: -20, z: 2, w: 1, d: 26, h: 3.5 }, D);
    this.addSolid({ x: 22, z: 4, w: 1, d: 30, h: 2.0 }, D);
    // arena circle (low ring) for combat practice
    for (let i = 0; i < 20; i++) {
      const a = i / 20 * Math.PI * 2; const r = 7.5;
      if (i % 5 === 0) continue;
      this.addSolid({ x: Math.cos(a) * r + 2, z: Math.sin(a) * r - 32 + 20, w: 1.0, d: 2.2, h: 0.4, yaw: -a }, this.matBlock);
    }
    // training dummies (inert lock-on / hit targets)
    for (const [x, z] of [[2, -12], [5, -13.5], [-1, -14.5], [2, -15.5]]) this.addDummy(x, z);
  }
  rebuildLast(n) {
    // re-mesh the last n solids after manual height edits
    const sl = this.solids.slice(-n);
    for (let i = 0; i < n; i++) {
      const m = this.meshes.pop(); this.group.remove(m); m.geometry.dispose(); this.solids.pop();
    }
    for (const s of sl) this.addSolid({ x: s.x, z: s.z, y: s.y, w: s.w, d: s.d, h: s.h, yaw: s.yaw, rise: s.rise }, this.matAccent);
  }
  addDummy(x, z) {
    const grp = new THREE.Group(); grp.position.set(x, 0, z);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.7 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.0, 10), this.matDark); post.position.y = 0.5;
    const pivot = new THREE.Group(); pivot.position.y = 0.95; grp.add(pivot);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.6, 6, 12), mat); body.position.y = 0.45;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), mat); head.position.y = 1.0;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), mat); arm.rotation.z = Math.PI / 2; arm.position.y = 0.65;
    pivot.add(body, head, arm);
    for (const m of [post, body, head, arm]) { m.castShadow = true; m.receiveShadow = true; }
    grp.add(post); this.scene.add(grp);
    this.solids.push(new Solid({ x, z, w: 0.22, d: 0.22, h: 1.0 }));
    const d = { group: grp, pivot, pos: new THREE.Vector3(x, 1.25, z), radius: 0.38, wob: new THREE.Vector2(), wobV: new THREE.Vector2(), flash: 0, mat, hitCooldown: 0 };
    this.dummies.push(d);
    return d;
  }
  // every landed blow, from any source (melee, waves, slashes, nova, explosions), goes through here: the target takes it
  // (the boss loses health / poise) and listeners hear it (Berserk is built by hits that land, not by swings)
  hitTarget(d, dmg, pos, kind = 'melee', src = null) {
    if (d.dead) return;
    if (kind !== 'melee' && kind !== 'beam') dmg *= this.artsMul || 1;   // Berserk boosts its corruption arts (melee carries its own multiplier)
    if (d.onHit) d.onHit(dmg, pos || d.pos, kind, src);
    for (const f of this.hitListeners) f(d, dmg, pos || d.pos, kind, src);
  }
  update(dt) {
    for (const d of this.dummies) {
      if (d.isBoss) continue;
      // damped spring wobble
      d.wobV.x += (-d.wob.x * 60 - d.wobV.x * 5) * dt; d.wobV.y += (-d.wob.y * 60 - d.wobV.y * 5) * dt;
      d.wob.addScaledVector(d.wobV, dt);
      d.pivot.rotation.set(d.wob.y, 0, -d.wob.x);
      d.flash = Math.max(0, d.flash - dt * 4); d.corrupt = Math.max(0, (d.corrupt || 0) - dt * 0.6);
      const pulse = d.corrupt * (0.6 + 0.4 * Math.sin(performance.now() * 0.025 + d.pos.x));
      d.mat.emissive.setRGB(d.flash * 0.45 + pulse * 0.22, 0, 0);
      const ck = Math.min(1, d.corrupt * 0.8 + d.flash * 0.3); d.baseCol = d.baseCol || d.mat.color.clone(); d.mat.color.copy(d.baseCol).lerp(DUMMY_STAIN, ck);   // corruption stains the dummy
      d.hitCooldown -= dt;
    }
  }
  // highest walkable surface under (x,z) not higher than maxY (+step tolerance). Returns {y, nx, ny, nz}
  groundAt(x, z, maxY = 1e9, out = { y: 0, nx: 0, ny: 1, nz: 0, solid: null }) {
    out.y = 0; out.nx = 0; out.ny = 1; out.nz = 0; out.solid = null;
    for (const s of this.solids) {
      if (x < s.bounds[0] || x > s.bounds[1] || z < s.bounds[2] || z > s.bounds[3]) continue;
      const [lx, lz] = s.local(x, z);
      if (!s.inside2D(lx, lz)) continue;
      const ty = s.topAt(lz);
      if (ty <= maxY && ty > out.y) {
        out.y = ty; out.solid = s;
        if (s.rise) {
          const slope = s.rise / s.d; const [wx, wz] = s.toWorldDir(0, -slope);
          const l = Math.hypot(wx, 1, wz); out.nx = wx / l; out.ny = 1 / l; out.nz = wz / l;
        } else { out.nx = 0; out.ny = 1; out.nz = 0; }
      }
    }
    return out;
  }
  // push a vertical capsule/circle (x,z,radius) at height range [y0,y1] out of solids whose top > y0+stepH.
  // returns corrected [x,z] and whether blocked
  collideCircle(x, z, r, y0, y1, stepH = 0.45) {
    let blocked = false;
    for (let it = 0; it < 2; it++) {
      for (const s of this.solids) {
        if (x < s.bounds[0] - r || x > s.bounds[1] + r || z < s.bounds[2] - r || z > s.bounds[3] + r) continue;
        if (s.y > y1) continue;
        const [lx, lz] = s.local(x, z);
        const cx = Math.max(-s.w / 2, Math.min(s.w / 2, lx)), cz = Math.max(-s.d / 2, Math.min(s.d / 2, lz));
        const top = s.topAt(cz);
        if (top <= y0 + stepH) continue; // walkable / step-up-able
        let dx = lx - cx, dz = lz - cz; let dist = Math.hypot(dx, dz);
        if (dist >= r) continue;
        if (dist < 1e-5) { // centre inside: push along smallest axis
          const px = s.w / 2 - Math.abs(lx), pz = s.d / 2 - Math.abs(lz);
          if (px < pz) { dx = Math.sign(lx) || 1; dz = 0; dist = 0; lx > 0 ? (dx = 1) : (dx = -1); const push = px + r; const [wx, wz] = s.toWorldDir(dx * push, 0); x += wx; z += wz; }
          else { dz = Math.sign(lz) || 1; const push = pz + r; const [wx, wz] = s.toWorldDir(0, dz * push); x += wx; z += wz; }
        } else {
          const push = r - dist; const [wx, wz] = s.toWorldDir(dx / dist * push, dz / dist * push); x += wx; z += wz;
        }
        blocked = true;
      }
    }
    return [x, z, blocked];
  }
  // cloth particle collision: push point out of solids (top or sides). Returns ground contact flag.
  // true only if the point is inside a solid (walls, blocks, steps) - never for merely touching the open ground
  hitSolid(p) {
    for (const s of this.solids) {
      if (p.x < s.bounds[0] || p.x > s.bounds[1] || p.z < s.bounds[2] || p.z > s.bounds[3]) continue;
      if (p.y < s.y || p.y > s.top) continue;
      const [lx, lz] = s.local(p.x, p.z);
      if (!s.inside2D(lx, lz, 0)) continue;
      if (p.y <= s.topAt(Math.max(-s.d / 2, Math.min(s.d / 2, lz)))) return true;
    }
    return false;
  }
  collidePoint(p, r) {
    let contact = false;
    if (p.y < r) { p.y = r; contact = true; }
    for (const s of this.solids) {
      if (p.x < s.bounds[0] - r || p.x > s.bounds[1] + r || p.z < s.bounds[2] - r || p.z > s.bounds[3] + r) continue;
      if (p.y > s.top + r || p.y < s.y - r) continue;
      const [lx, lz] = s.local(p.x, p.z);
      if (!s.inside2D(lx, lz, r)) continue;
      const top = s.topAt(Math.max(-s.d / 2, Math.min(s.d / 2, lz)));
      if (p.y > top + r) continue;
      // penetration depths
      const dTop = top + r - p.y;
      const dx = s.w / 2 + r - Math.abs(lx), dz = s.d / 2 + r - Math.abs(lz);
      if (dTop <= dx && dTop <= dz) { p.y = top + r; contact = true; }
      else if (dx < dz) { const [wx, wz] = s.toWorldDir(Math.sign(lx) * dx, 0); p.x += wx; p.z += wz; }
      else { const [wx, wz] = s.toWorldDir(0, Math.sign(lz) * dz); p.x += wx; p.z += wz; }
    }
    return contact;
  }
}
