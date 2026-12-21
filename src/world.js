// Greybox arena: analytic collision primitives (oriented boxes, ramps, stairs) shared by the character
// controller, foot IK and the skirt cloth, plus their rendered meshes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA_C } from './arena.js';
// Layout of the unified map (metres). The sanctum floor is y = 0 (the boss fight's ground); the Temple of Trials
// floor is MAP.F below it. Rotunda centre / door threshold / causeway are placed so everything connects physically.
export const MAP = {
  F: -6.4,                                   // temple floor height
  rise: 0.16, rotN: 39,                      // spiral: 39 steps of 16 cm + the landing riser = 6.4 m
  rot: new THREE.Vector3(-24, 0, 0), rotRI: 2.6, rotRO: 7.6,
  rotA0: 0.36, rotDA: (3 * Math.PI / 2 - 0.5 - 0.36) / 39,   // from just south of the east arch round to before the north door
  landA1: 3 * Math.PI / 2 + 0.85,            // gallery landing spans to here (railed edge)
  doorA: 3 * Math.PI / 2,                    // north door in the rotunda wall
  doorZ: -20,                                // the great doors' threshold (inner face): the rules switch here
  causewayEnd: 27.3,                         // causeway meets the balustrade gate posts at ARENA_C.z + this
};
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
    this.scene = scene; this.floorY = MAP.F; this._batch = new Map(); this.solids = []; this.meshes = []; this.dummies = []; this.hitListeners = [];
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
  addSolid(o, mat = this.matBlock, opts = {}) {
    const s = new Solid(o); if (!opts.meshOnly) this.solids.push(s);
    // mesh (batched per material, merged in flush())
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
    if (!s.rise) World.worldUV(geo);   // 2 m tiles over each block's faces
    this.addMesh(geo, mat, new THREE.Vector3(s.x, s.y + (s.rise ? 0.002 : 0), s.z), s.yaw); geo.dispose();
    return s;
  }
  stairs(x, z, yaw, steps, stepH, stepD, width, mat, y0 = this.floorY) {
    // full-height blocks from the floor (no undersides to see, no gap between a step and the next riser)
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = 0; i < steps; i++) {
      const lz = -steps * stepD / 2 + (i + 0.5) * stepD;
      this.addSolid({ x: x + lz * s, z: z + lz * c, y: y0, w: width, d: stepD, h: stepH * (i + 1), yaw }, mat);
    }
  }
  // static meshes are batched per material and merged into one draw call each (flush() at the end of build)
  addMesh(geo, mat, pos, yaw = 0, scale = null) {
    const m = new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), scale || new THREE.Vector3(1, 1, 1));
    const g = geo.clone(); g.applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    (this._batch.get(mat) || this._batch.set(mat, []).get(mat)).push(g);
  }
  flush() {
    for (const [mat, list] of this._batch) {
      const geo = mergeGeometries(list, false); for (const g of list) g.dispose();
      const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
      this.group.add(m); this.meshes.push(m);
    }
    this._batch.clear();
  }
  // world-scaled UVs on a box-like geometry (2 m texture tiles in world space, so merged pieces line up)
  static worldUV(geo, ofs = new THREE.Vector3()) {
    const uvA = geo.attributes.uv, pA = geo.attributes.position, nA = geo.attributes.normal;
    for (let i = 0; i < uvA.count; i++) {
      const px = pA.getX(i) + ofs.x, py = pA.getY(i) + ofs.y, pz = pA.getZ(i) + ofs.z;
      const nx = Math.abs(nA.getX(i)), ny = Math.abs(nA.getY(i));
      if (ny > 0.5) uvA.setXY(i, px / 2, pz / 2); else if (nx > 0.5) uvA.setXY(i, pz / 2, py / 2); else uvA.setXY(i, px / 2, py / 2);
    }
    return geo;
  }
  // ------------------------------------------------------------------ the unified map
  // One continuous place: the Temple of Trials (the enclosed, colonnaded test hall, sunk MAP.F below the sanctum
  // level), a rotunda with a great spiral stair winding up 6.4 m around a central column, a roofed gate hall ending
  // in a pair of huge doors standing open, and a causeway over the void into the Sanctum of the Arbiter (arena.js).
  // Crossing the door threshold switches the rules (test -> real gameplay) and blends the lighting (main.js).
  build() {
    const F = this.floorY, A = this.matAccent, D = this.matDark, B = this.matBlock;
    const box = (x0, x1, z0, z1, y0, y1, mat, collide = true) => {   // axis-aligned block from extents
      const o = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, y: y0, w: x1 - x0, d: z1 - z0, h: y1 - y0 };
      return collide ? this.addSolid(o, mat) : this.addSolid(o, mat, { meshOnly: true });
    };
    // --- floor: the temple hall and the rotunda (the sanctum level has its own floors)
    {
      const g = new THREE.PlaneGeometry(52, 44); g.rotateX(-Math.PI / 2); g.translate(-8.5, F, 0);
      const uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 160, -p.getZ(i) / 160);   // same 5.3 m grid as before (repeat 30)
      const m = new THREE.Mesh(g, this.matFloor); m.receiveShadow = true; this.group.add(m); this.meshes.push(m);
    }
    // --- the hall: 30 x 40 m inside, 14 m walls, open to the night sky
    const HX = 15, HZ = 20, T = 1.5, HH = 14;
    box(-HX - T, HX + T, -HZ - T, -HZ, F, F + HH, D);                     // north
    box(-HX - T, HX + T, HZ, HZ + T, F, F + HH, D);                       // south
    box(-HX - T, -HX, -HZ, -2.4, F, F + HH, D); box(-HX - T, -HX, 2.4, HZ, F, F + HH, D);   // west, with the arch into the rotunda
    box(-HX - T, -HX, -2.4, 2.4, F + 7, F + HH, D, false);                // (lintel: overhead, no collision needed)
    // east wall: tall windows between piers - the moonlight falls through them across the floor in bars
    box(HX, HX + T, -HZ, HZ, F, F + 2.5, D); box(HX, HX + T, -HZ, HZ, F + 10.5, F + HH, D, false);
    for (let z = -HZ + 1; z <= HZ - 1 + 1e-6; z += 4) box(HX, HX + T, z - 1, z + 1, F + 2.5, F + 10.5, D);
    // colonnade: two rows of columns down the long axis (plinth, shaft, capital)
    const shaft = new THREE.CylinderGeometry(0.72, 0.8, 1, 32, 1, false), capG = new THREE.BoxGeometry(2.0, 0.7, 2.0), plinth = new THREE.BoxGeometry(2.1, 0.6, 2.1);
    for (const x of [-10, 10]) for (let z = -15; z <= 15; z += 6) {
      this.addMesh(shaft, B, new THREE.Vector3(x, F + 0.6 + 5.2, z), 0, new THREE.Vector3(1, 10.4, 1));
      this.addMesh(World.worldUV(capG.clone(), new THREE.Vector3(x, 0, z)), A, new THREE.Vector3(x, F + 11.35, z));
      this.addMesh(World.worldUV(plinth.clone(), new THREE.Vector3(x, 0, z)), A, new THREE.Vector3(x, F + 0.3, z));
      this.addCollider({ x, z, y: F, w: 2.1, d: 2.1, h: 0.6 }); this.addCollider({ x, z, y: F, w: 1.5, d: 1.5, h: 11.7 });
    }
    // architrave beams along the colonnades (overhead)
    for (const x of [-10, 10]) box(x - 0.9, x + 0.9, -16, 16, F + 11.7, F + 12.6, D, false);
    // --- the great staircase (foot IK test piece): one straight flight, 14 risers of 17 cm, 38 cm treads, 7 m wide,
    // up onto a dais. Every block stands on the floor; the top step meets the dais face exactly (no gap)
    const SR = 0.17, ST = 0.38, SN = 14, SZ = 8;
    for (let i = 0; i < SN; i++) box(-3.5, 3.5, SZ - (i + 1) * ST, SZ - i * ST, F, F + (i + 1) * SR, A);
    box(-5, 5, SZ - SN * ST - 7, SZ - SN * ST, F, F + (SN + 1) * SR, A);
    // a slope and some kerbs (kept: slope / step-over foot tests)
    this.addSolid({ x: -7, z: 10, y: F, w: 3.5, d: 7, h: 0.02, rise: 1.4, yaw: Math.PI }, B);   // ~11 deg
    box(-8.75, -5.25, 3.5, 6.5, F, F + 1.42, B);
    box(4.5, 9.5, -6.2, -5.85, F, F + 0.18, A); box(4.5, 9.5, -8.2, -7.85, F, F + 0.28, A); box(4.5, 9.5, -10.3, -9.7, F, F + 0.38, A);
    // --- the rotunda + spiral stair
    const R = MAP.rot, RI = MAP.rotRI, RO = MAP.rotRO, RW = 1.2, RTOP = F + 18;
    {
      // central column (octagonal collision), capital up above the gallery level
      const col = new THREE.CylinderGeometry(RI, RI, RTOP - F, 48, 1, false);
      this.addMesh(col, B, new THREE.Vector3(R.x, (F + RTOP) / 2, R.z));
      this.addMesh(new THREE.CylinderGeometry(RI + 0.5, RI, 0.9, 48), A, new THREE.Vector3(R.x, RTOP + 0.45, R.z));
      for (const yw of [0, Math.PI / 4]) this.addCollider({ x: R.x, z: R.z, y: F, w: 2 * RI * 0.94, d: 2 * RI * 0.94, h: RTOP - F, yaw: yw });
      // the ring wall: east arch (floor level, into the hall) and north door (gallery level, to the gate hall)
      const NW = 44;
      for (let k = 0; k < NW; k++) {
        const a = (k + 0.5) / NW * Math.PI * 2, rm = RO + RW / 2;
        const o = { x: R.x + Math.cos(a) * rm, z: R.z + Math.sin(a) * rm, w: 2 * Math.PI * (RO + RW) / NW + 0.12, d: RW, yaw: -a + Math.PI / 2 };
        const ad = (b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
        const spans = ad(0) < 0.3 ? [[F + 7, RTOP]] : ad(MAP.doorA) < 0.42 ? [[F, 0], [9, RTOP]] : [[F, RTOP]];
        for (const [y0, y1] of spans) this.addSolid({ ...o, y: y0, h: y1 - y0 }, D);
      }
      box(-HX - T - 0.2, -HX + 0.01, -2.9, -2.4, F, F + 7, D); box(-HX - T - 0.2, -HX + 0.01, 2.4, 2.9, F, F + 7, D);   // arch jambs
      // the spiral: MAP.rotN steps of MAP.rise climbing counter-clockwise (east -> south -> west -> north) from the
      // hall arch to the gallery landing at the sanctum level. Each step is a stone slab built from three radial
      // blocks fanned around the column (rotated boxes): each block is as deep as the wedge's outer arc, so the
      // treads cover the whole annulus with no gaps, and what you see is exactly what the feet stand on
      const N = MAP.rotN, dA = MAP.rotDA, a0 = MAP.rotA0, nb = 3, bw = (RO - RI) / nb, slab = 0.45;
      const stepBlock = (am, b, top, depthA, th, mat) => {
        const r0 = RI + b * bw, r1 = r0 + bw, rm = (r0 + r1) / 2, d = 2 * r1 * Math.tan(depthA / 2) + 0.01;
        this.addSolid({ x: R.x + Math.cos(am) * rm, z: R.z + Math.sin(am) * rm, y: top - th, w: bw + 0.01, d, h: th, yaw: -am }, mat);
      };
      for (let i = 0; i < N; i++) for (let b = 0; b < nb; b++) stepBlock(a0 + (i + 0.5) * dA, b, F + (i + 1) * MAP.rise, dA, slab, A);
      // the gallery landing (sanctum level) in front of the north door, its open edge railed
      const aL0 = a0 + N * dA, aL1 = MAP.landA1, nL = Math.ceil((aL1 - aL0) / 0.16), dL = (aL1 - aL0) / nL;
      for (let i = 0; i < nL; i++) for (let b = 0; b < nb; b++) stepBlock(aL0 + (i + 0.5) * dL, b, 0, dL, 0.6, A);
      { const rm = (RI + RO) / 2, am = aL1 - 0.06;
        this.addSolid({ x: R.x + Math.cos(am) * rm, z: R.z + Math.sin(am) * rm, y: 0, w: RO - RI + 0.2, d: 0.4, h: 1.05, yaw: -am }, D); }
    }
    // --- the gate hall: rotunda north door -> the great doors (MAP.doorZ), roofed, floor at the sanctum level
    const GX0 = R.x - 4.5, GX1 = R.x + 4.5, GZ0 = MAP.doorZ, GZ1 = R.z - RO + 0.3;   // (floor runs 30 cm into the rotunda under the landing: no seam at the threshold)
    box(GX0, GX1, GZ0, GZ1, F, 0, B);                                         // floor slab
    box(GX0 - 1.2, GX0, GZ0, GZ1 + 1.0, F, 12, D); box(GX1, GX1 + 1.2, GZ0, GZ1 + 1.0, F, 12, D);   // side walls
    box(GX0 - 1.2, GX1 + 1.2, GZ0, GZ1 + 1.0, 12, 13, D, false);              // roof
    for (let z = GZ0 + 2.5; z < GZ1 - 1; z += 3.2) for (const x of [GX0 + 0.3, GX1 - 0.3]) box(x - 0.3, x + 0.3, z - 0.5, z + 0.5, 0, 12, B);   // pilasters
    // the doorway: a façade with a 6 x 9 m opening; both door leaves stand wide open, swung out over the causeway
    const DZ = MAP.doorZ, FT = 1.2, DW = 3;
    box(GX0 - 1.8, R.x - DW, DZ - FT, DZ, F, 14, D); box(R.x + DW, GX1 + 1.8, DZ - FT, DZ, F, 14, D);
    box(R.x - DW, R.x + DW, DZ - FT, DZ, F, 0, D); box(R.x - DW, R.x + DW, DZ - FT, DZ, 9, 14, D, false);
    box(R.x - DW - 0.5, R.x + DW + 0.5, DZ - FT - 0.3, DZ + 0.3, 9, 9.8, A, false);   // lintel moulding
    for (const sx of [-1, 1]) {   // leaves: 3 m wide, 9 m tall, 35 cm thick, opened ~95 degrees (slightly splayed outward)
      const dl = 0.09, ux = sx * Math.sin(dl), uz = -Math.cos(dl), yaw = Math.atan2(Math.cos(dl), sx * Math.sin(dl));   // local +x = leaf direction
      const hx = R.x + sx * DW - sx * 0.22, hz = DZ - FT;
      this.addSolid({ x: hx + ux * DW / 2, z: hz + uz * DW / 2, y: 0, w: DW, d: 0.35, h: 9, yaw }, A);
    }
    // --- the causeway over the void into the sanctum (parapets both sides, gate posts at the balustrade)
    const CZ1 = DZ - FT, CZ0 = ARENA_C.z + MAP.causewayEnd, CW = 3.6;
    box(R.x - CW, R.x + CW, CZ0, CZ1, F, 0, B, true);
    for (const sx of [-1, 1]) box(R.x + sx * CW - (sx > 0 ? 0.5 : 0), R.x + sx * CW + (sx < 0 ? 0.5 : 0), CZ0, CZ1, 0, 1.0, D);
    for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) {   // a few low steps would read as stairs: keep the deck flat; posts mark the span
      const z = CZ1 - 1.5 - i * (CZ1 - CZ0 - 2) / 3; box(R.x + sx * (CW - 0.25) - 0.45, R.x + sx * (CW - 0.25) + 0.45, z - 0.45, z + 0.45, 0, 1.6, D);
    }
    this.flush();
    // training dummies (inert lock-on / hit targets)
    for (const [x, z] of [[7, 12], [9.5, 13.5], [5, 14.5], [7.5, 16]]) this.addDummy(x, z);
  }
  addDummy(x, z) {
    const y = this.floorY; const grp = new THREE.Group(); grp.position.set(x, y, z);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.7 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.0, 10), this.matDark); post.position.y = 0.5;
    const pivot = new THREE.Group(); pivot.position.y = 0.95; grp.add(pivot);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.6, 6, 12), mat); body.position.y = 0.45;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), mat); head.position.y = 1.0;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), mat); arm.rotation.z = Math.PI / 2; arm.position.y = 0.65;
    pivot.add(body, head, arm);
    for (const m of [post, body, head, arm]) { m.castShadow = true; m.receiveShadow = true; }
    grp.add(post); this.scene.add(grp);
    this.solids.push(new Solid({ x, z, y, w: 0.22, d: 0.22, h: 1.0 }));
    const d = { group: grp, pivot, pos: new THREE.Vector3(x, y + 1.25, z), radius: 0.38, wob: new THREE.Vector2(), wobV: new THREE.Vector2(), flash: 0, mat, hitCooldown: 0 };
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
    out.y = this.floorY; out.nx = 0; out.ny = 1; out.nz = 0; out.solid = null;   // the open floor (temple level) under everything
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
    if (p.y < this.floorY + r) { p.y = this.floorY + r; contact = true; }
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
