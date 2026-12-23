// Greybox arena: analytic collision primitives (oriented boxes, ramps, stairs) shared by the character
// controller, foot IK and the skirt cloth, plus their rendered meshes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA_C, ARENA_R } from './arena.js';
import { limeMat } from './limestone.js';
import { buildDummy, DummyImpacts } from './dummy.js';
// Layout of the unified map (metres). The sanctum floor is y = 0 (the boss fight's ground); the Temple Grounds
// terrace is MAP.F below it. Everything is placed so the whole route connects physically (walked, never warped).
const X0 = ARENA_C.x;
export const MAP = {
  F: -6.4,                                   // terrace (test area) floor height
  X0,                                        // the temple's axis (x)
  doorZ: -18.6,                              // the great doors' threshold (inner face of the façade): the rules switch here
  wallT: 2.4, wallTop: 16, courtY: -1.4,     // enclosure walls; the sunken court inside
  doorHalfW: 4, doorH: 12,
  inner: { x0: X0 - 40, x1: X0 + 40, z0: ARENA_C.z - 46, z1: -18.6 },   // inside faces of the enclosure walls
  // the terrace (inside its walls): the forecourt in front of the temple (~30% smaller each way than the old open
  // terrace); its north edge is the temple façade, its side walls meet the enclosure's front corners
  plaza: { x0: X0 - 48, x1: X0 + 48, z0: -18.6 + 2.4, z1: 47 },
  perim: { t: 1.2, top: 5.8, cope: 0.6, colIn: 2.4, colH: 11.5 },     // terrace walls: thickness, top above F, coping; colonnade
  stylo: { hw: 23, z0: -16.2, z1: -8.2 },                               // portico floor (y = 0)
  landing: { hw: 9, z0: ARENA_C.z + 34 },                               // inner landing behind the doors (y = 0)
  bridgeHalfW: 30 * Math.sin(3 * 2 * Math.PI / 128),                    // = a vertex of the sanctum disc's 128-gon
  stair: { n: 39, rise: 0.16, tread: 0.42, hw: 12, zFoot: -8.2 + 39 * 0.42 },
  test: { x: X0 - 31, z: 30 },
  dummies: [[X0 + 24, 27], [X0 + 27, 29.5], [X0 + 22, 31], [X0 + 25.5, 34]],
  spawn: new THREE.Vector3(X0, -6.4, 39),
};
// the temple interior (where the real rules apply): inside the enclosure, north of the door threshold
MAP.inTemple = (p, hyst = 0) => p.x > MAP.inner.x0 && p.x < MAP.inner.x1 && p.z > MAP.inner.z0 && p.z < MAP.doorZ + hyst;

// fluted column shaft (unit height, centred): shallow concave flutes, 20 of them
function flutedShaft(r0, r1, h) {
  const g = new THREE.CylinderGeometry(r1, r0, h, 80, 1, false);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); if (r < 0.3) continue; const a = Math.atan2(z, x); const k = 1 - 0.045 * Math.pow(Math.abs(Math.sin(a * 10)), 0.7); p.setX(i, x * k); p.setZ(i, z * k); }
  g.computeVertexNormals(); return g;
}
// A solid: oriented box with optional sloped top (ramp along local +z)
// (?stoneold: the all-shapes point-in-stone test, A/B only)
const STONE_OLD = typeof location !== 'undefined' && /[?&]stoneold\b/.test(location.search);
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
    this.scene = scene; this.floorY = MAP.F; this._batch = new Map(); this.solids = []; this.occShapes = []; this.meshes = []; this.dummies = []; this.hitListeners = [];
    this.group = new THREE.Group(); scene.add(this.group);
    // natural limestone everywhere (src/limestone.js): one shared program, variants are uniforms
    this.matFloor = limeMat('floor'); this.matWall = limeMat('wall'); this.matStep = limeMat('step'); this.matCol = limeMat('column');
    this.matDark = limeMat('dark'); this.matGround = limeMat('ground');
    this.matStep17 = limeMat('step', { seam: { course: -0.17, len: 1.9, y0: -6.4, jw: 0.01 } });   // the test flight's 17 cm risers
    this.matBlock = this.matWall;   // (old name)
    this.limeMats = [this.matFloor, this.matWall, this.matStep, this.matCol, this.matDark, this.matGround, this.matStep17];
    this.build();
  }
  // (user 15:15) is a point inside any stone (colliders AND the mesh-only pieces: roofs, entablatures, capitals),
  // within a margin m? Used to keep the floating key light out of walls, pillars and roofs.
  // (perf) point-in-stone through a 4 m grid over the ground plane: only the shapes whose footprint (+1 m, the largest
  // margin asked for) touches the point's cell are tested - the same answer as testing them all (the key light's
  // search asks ~1600 times at once: it was a 20-70 ms hitch ten times a second). Rebuilt when the shape lists change.
  _stoneGrid() {
    const G = this._sg;
    if (G && G.sol === this.solids && G.ns === this.solids.length && G.occ === this.occShapes && G.no === this.occShapes.length) return G;
    const cell = 4, pad = 1.0, map = new Map(), key = (i, j) => i * 73856093 ^ j * 19349663;
    const put = (x0, x1, z0, z1, kind, o) => { for (let i = Math.floor((x0 - pad) / cell); i <= Math.floor((x1 + pad) / cell); i++) for (let j = Math.floor((z0 - pad) / cell); j <= Math.floor((z1 + pad) / cell); j++) {
      const k = key(i, j); let c = map.get(k); if (!c) map.set(k, c = { s: [], o: [] }); c[kind].push(o); } };
    for (const s of this.solids) put(s.bounds[0], s.bounds[1], s.bounds[2], s.bounds[3], 's', s);
    for (const o of this.occShapes) {
      let ex, ez; if (o.cyl) ex = ez = Math.max(o.r0, o.r1); else { const c = Math.abs(o.c), sn = Math.abs(o.s); ex = o.hw * c + o.hd * sn; ez = o.hw * sn + o.hd * c; }
      put(o.x - ex, o.x + ex, o.z - ez, o.z + ez, 'o', o); }
    return (this._sg = { sol: this.solids, ns: this.solids.length, occ: this.occShapes, no: this.occShapes.length, map, cell, key, pad, empty: { s: [], o: [] } });
  }
  inStone(x, y, z, m = 0.3) {
    if (STONE_OLD || m > 1.0) return this._inStoneAll(x, y, z, m);
    const G = this._stoneGrid(), c = G.map.get(G.key(Math.floor(x / G.cell), Math.floor(z / G.cell))) || G.empty;
    for (const s of c.s) {
      if (s.dummy || x < s.bounds[0] - m || x > s.bounds[1] + m || z < s.bounds[2] - m || z > s.bounds[3] + m || y < s.y - m || y > s.top + m) continue;
      const [lx, lz] = s.local(x, z); if (s.inside2D(lx, lz, m) && y <= s.topAt(lz) + m) return true;
    }
    for (const o of c.o) {
      if (y < o.y0 - m || y > o.y1 + m) continue;
      const dx = x - o.x, dz = z - o.z;
      if (o.cyl) { const r = Math.max(o.r0, o.r1) + m; if (dx * dx + dz * dz < r * r) return true; continue; }
      const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
      if (Math.abs(lx) <= o.hw + m && Math.abs(lz) <= o.hd + m && y <= o.y0 + o.h + o.rise * (lz / (2 * o.hd) + 0.5) + m) return true;
    }
    return false;
  }
  _inStoneAll(x, y, z, m = 0.3) {
    for (const s of this.solids) {
      if (s.dummy || x < s.bounds[0] - m || x > s.bounds[1] + m || z < s.bounds[2] - m || z > s.bounds[3] + m || y < s.y - m || y > s.top + m) continue;
      const [lx, lz] = s.local(x, z); if (s.inside2D(lx, lz, m) && y <= s.topAt(lz) + m) return true;
    }
    for (const o of this.occShapes) {
      if (y < o.y0 - m || y > o.y1 + m) continue;
      const dx = x - o.x, dz = z - o.z;
      if (o.cyl) { const r = Math.max(o.r0, o.r1) + m; if (dx * dx + dz * dz < r * r) return true; continue; }
      const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
      if (Math.abs(lx) <= o.hw + m && Math.abs(lz) <= o.hd + m && y <= o.y0 + o.h + o.rise * (lz / (2 * o.hd) + 0.5) + m) return true;
    }
    return false;
  }
  // collision only (the visible geometry is built elsewhere, e.g. the arena)
  addCollider(o) { const s = new Solid(o); this.solids.push(s); return s; }
  addSolid(o, mat = this.matBlock, opts = {}) {
    const s = new Solid(o); if (!opts.meshOnly) this.solids.push(s);
    if (mat && mat.userData && mat.userData.occ) this.occShapes.push({ x: s.x, z: s.z, hw: s.w / 2, hd: s.d / 2, c: s.c, s: s.s, y0: s.y, y1: s.top, h: s.h, rise: s.rise || 0 });   // (14:50) the clearance cut's cap: solid shapes (occlusion.js)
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
  // (user 16:15) a stone piece with no exact shape gets its bounding box as a cut-away shape (decision only: no cap - its
  // black insides close the cut). Huge pieces (the podium) are left to the per-pixel rule. finalizeOcc() drops boxes
  // that an exact shape (column shaft, solid block) already covers.
  registerAuto(bb) {
    const w = bb.max.x - bb.min.x, d = bb.max.z - bb.min.z;
    if (w > 14 || d > 14 || bb.max.y - bb.min.y < 0.05) return;
    this.occShapes.push({ x: (bb.min.x + bb.max.x) / 2, z: (bb.min.z + bb.max.z) / 2, hw: w / 2, hd: d / 2, c: 1, s: 0, y0: bb.min.y, y1: bb.max.y, h: bb.max.y - bb.min.y, rise: 0, noCap: true });
  }
  finalizeOcc() {
    const exact = this.occShapes.filter((o) => !o.noCap);
    const inExact = (x, y, z) => exact.some((o) => { if (y < o.y0 - 0.05 || y > o.y1 + 0.05) return false; const dx = x - o.x, dz = z - o.z;
      if (o.cyl) return dx * dx + dz * dz <= Math.max(o.r0, o.r1) ** 2 + 0.01; const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c; return Math.abs(lx) <= o.hw + 0.05 && Math.abs(lz) <= o.hd + 0.05; });
    this.occShapes = this.occShapes.filter((o) => !o.noCap || !inExact(o.x, (o.y0 + o.y1) / 2, o.z));
    return this.occShapes.length;
  }
  addMesh(geo, mat, pos, yaw = 0, scale = null) {
    const m = new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), scale || new THREE.Vector3(1, 1, 1));
    let g = geo.clone(); g.applyMatrix4(m); if (g.index) { const n = g.toNonIndexed(); g.dispose(); g = n; }   // (extruded pieces are non-indexed)
    // (user 16:15) every piece of cut-away stone (pillar, wall, roof, lintel, tympanum, drum...) is a registered shape
    if (mat && mat.userData && mat.userData.occ) { g.computeBoundingBox(); this.registerAuto(g.boundingBox); }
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
  // An open moonlit terrace (the Temple Grounds: test rules) and, on its north side, the Grand Temple: a walled,
  // roofless sanctuary on a podium, reached by ONE monumental staircase (39 steps + the stylobate riser = 6.4 m) up
  // to a columned portico and a pair of great doors standing open. Inside, a short bridge/landing crosses the sunken
  // court onto the Sanctum of the Arbiter (arena.js). Crossing the door threshold switches the rules (main.js).
  // Z-fighting rule: no two faces of the same orientation ever overlap on the same plane. Pieces that meet either
  // abut edge-to-edge (one owns the corner) or interpenetrate so that the hidden face lies INSIDE the other volume;
  // insets are real steps (>= 16 cm), never millimetre offsets.
  build() {
    const F = this.floorY, X0 = MAP.X0, W = this.matWall, ST = this.matStep, CO = this.matCol, DK = this.matDark;
    const box = (x0, x1, z0, z1, y0, y1, mat, collide = true) => {   // axis-aligned block from extents
      const o = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, y: y0, w: x1 - x0, d: z1 - z0, h: y1 - y0 };
      if (!mat) return this.addCollider(o);
      return collide ? this.addSolid(o, mat) : this.addSolid(o, mat, { meshOnly: true });
    };
    const plane = (x0, x1, z0, z1, y, mat) => {
      const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 1, 1); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; this.group.add(m); this.meshes.push(m); return m;
    };
    const P = MAP.plaza, I = MAP.inner, T = MAP.wallT, WT = MAP.wallTop, WB = F - 6;
    // --- ground: the terrace paving, and the natural ground 6 m below it (seen over the parapets, lost in the fog)
    plane(P.x0 - 0.6, P.x1 + 0.6, P.z0 - 0.6, P.z1 + 0.6, F, this.matFloor);          // edges tucked into the retaining walls
    plane(X0 - 400, X0 + 400, -400, 400, WB, this.matGround);
    // the terrace walls: high limestone walls with a projecting coping, standing on their own foundations on the
    // natural ground (west / east own the south corners; the north stubs close onto the enclosure's front corners).
    // The wall runs 20 cm up into its coping, so the only top face is the coping's.
    const PW = MAP.perim, PT = PW.t, wTop = F + PW.top, cO = 0.25;
    box(P.x0 - PT, P.x0, P.z0 - PT, P.z1 + PT, WB, wTop + 0.2, W); box(P.x1, P.x1 + PT, P.z0 - PT, P.z1 + PT, WB, wTop + 0.2, W);
    box(P.x0, P.x1, P.z1, P.z1 + PT, WB, wTop + 0.2, W);
    box(P.x0, I.x0 - T, P.z0 - PT, P.z0, WB, wTop + 0.2, W); box(I.x1 + T, P.x1, P.z0 - PT, P.z0, WB, wTop + 0.2, W);
    box(P.x0 - PT - cO, P.x0 + cO, P.z0 - PT - cO, P.z1 + PT + cO, wTop, wTop + PW.cope, W, false);
    box(P.x1 - cO, P.x1 + PT + cO, P.z0 - PT - cO, P.z1 + PT + cO, wTop, wTop + PW.cope, W, false);
    box(P.x0 + cO, P.x1 - cO, P.z1 - cO, P.z1 + PT + cO, wTop, wTop + PW.cope, W, false);
    box(P.x0 + cO, I.x0 - T, P.z0 - PT - cO, P.z0 + cO, wTop, wTop + PW.cope, W, false); box(I.x1 + T, P.x1 - cO, P.z0 - PT - cO, P.z0 + cO, wTop, wTop + PW.cope, W, false);
    // --- the Grand Temple: enclosure walls (down to the natural ground, so the rear stands on its own foundations)
    const DX = MAP.doorHalfW, DH = MAP.doorH;
    box(I.x0 - T, I.x0, I.z0 - T, I.z1 + T, WB, WT, W); box(I.x1, I.x1 + T, I.z0 - T, I.z1 + T, WB, WT, W);   // west / east (own the corners)
    box(I.x0, I.x1, I.z0 - T, I.z0, WB, WT, W);                                                                   // north
    box(I.x0, X0 - DX, I.z1, I.z1 + T, WB, WT, W); box(X0 + DX, I.x1, I.z1, I.z1 + T, WB, WT, W);                 // south, either side of the doorway
    box(X0 - DX, X0 + DX, I.z1, I.z1 + T, DH, WT, W, false);                                                       // lintel
    // exterior pilasters (embedded 0.3 m in the wall; their tops stop 0.6 m under the wall top - no shared top plane)
    const pil = (x, z, nx, nz) => {   // (nx, nz): outward normal of the face
      const a = 0.8, out = 0.7, inn = 0.3;
      if (nx) box(nx > 0 ? x - inn : x - out, nx > 0 ? x + out : x + inn, z - a, z + a, WB, WT - 0.6, W);
      else box(x - a, x + a, nz > 0 ? z - inn : z - out, nz > 0 ? z + out : z + inn, WB, WT - 0.6, W);
    };
    for (let z = I.z0 + 4; z < I.z1 - 2; z += 9.5) { pil(I.x0 - T, z, -1, 0); pil(I.x1 + T, z, 1, 0); }
    for (let x = I.x0 + 5; x < I.x1 - 3; x += 9.5) pil(x, I.z0 - T, 0, -1);
    for (const x of [I.x0 + 4, I.x0 + 13.5, I.x1 - 4, I.x1 - 13.5]) pil(x, I.z1 + T, 0, 1);   // façade, outside the portico
    // the sunken court inside the enclosure (the sanctum's terraces step down to it - arena.js)
    plane(I.x0 - 0.3, I.x1 + 0.3, I.z0 - 0.3, I.z1 + 0.3, MAP.courtY, W);
    this.addCollider({ x: X0, z: (I.z0 + I.z1) / 2, y: WB, w: I.x1 - I.x0, d: I.z1 - I.z0, h: MAP.courtY - WB });
    // --- the platform at the sanctum level: stylobate (portico floor) + door threshold + inner landing + bridge onto
    // the sanctum disc - ONE extruded polygon, so there are no internal faces and no overlapping tops. Its north end
    // follows the sanctum floor disc's own polygon (same 128-gon vertices), so the two meet edge to edge.
    const S = MAP.stylo, L = MAP.landing, BH = MAP.bridgeHalfW, AR = ARENA_R + 6, NSEG = 128;
    {
      const pts = [[X0 - S.hw, S.z1], [X0 + S.hw, S.z1], [X0 + S.hw, S.z0], [X0 + DX, S.z0], [X0 + DX, I.z1], [X0 + L.hw, I.z1], [X0 + L.hw, L.z0], [X0 + BH, L.z0]];
      const kB = Math.round(Math.asin(BH / AR) / (2 * Math.PI / NSEG));
      for (let k = kB; k >= -kB; k--) { const a = k * 2 * Math.PI / NSEG; pts.push([ARENA_C.x + AR * Math.sin(a), ARENA_C.z + AR * Math.cos(a)]); }
      pts.push([X0 - BH, L.z0], [X0 - L.hw, L.z0], [X0 - L.hw, I.z1], [X0 - DX, I.z1], [X0 - DX, S.z0], [X0 - S.hw, S.z0]);
      const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0 - F, bevelEnabled: false, steps: 1, curveSegments: 1 });
      g.rotateX(-Math.PI / 2); g.translate(0, F, 0);
      this.addMesh(g, W, new THREE.Vector3()); g.dispose();
      box(X0 - S.hw, X0 + S.hw, S.z0, S.z1, F, 0, null);                 // (colliders only: the mesh above is the visual)
      box(X0 - DX, X0 + DX, I.z1, S.z0, F, 0, null);
      box(X0 - L.hw, X0 + L.hw, L.z0, I.z1, F, 0, null);
      box(X0 - BH, X0 + BH, ARENA_C.z + AR - 0.4, L.z0, F, 0, null);
    }
    // parapets: along the bridge (from the sanctum's gate posts) and round the landing's open edges
    const gpZ = ARENA_C.z + Math.sqrt((ARENA_R + 3.5) ** 2 - 4.4 * 4.4);
    for (const sx of [-1, 1]) {
      const xi = X0 + sx * 3.6, xo = X0 + sx * (BH + 0.25);
      box(Math.min(xi, xo), Math.max(xi, xo), gpZ, L.z0 + 0.55, 0, 1.0, DK);                       // bridge rail (overhangs the edge 25 cm)
      const xa = X0 + sx * (BH + 0.25), xb = X0 + sx * (L.hw - 0.55);
      box(Math.min(xa, xb), Math.max(xa, xb), L.z0 - 0.25, L.z0 + 0.55, 0, 1.0, DK);               // landing north rail
      const xc = X0 + sx * (L.hw - 0.55), xd = X0 + sx * (L.hw + 0.25);
      box(Math.min(xc, xd), Math.max(xc, xd), L.z0 - 0.25, I.z1 + 0.2, 0, 1.0, DK);               // landing side rail (owns the corner, runs into the wall)
    }
    // the great doors: two 4 x 12 m leaves standing open INTO the temple, splayed a little past square
    for (const sx of [-1, 1]) {
      const sp = 0.14, len = 2 * DX / 2, th = 0.4;
      const yaw = -sx * sp;   // local +z runs north along the leaf
      const hx = X0 + sx * (DX - th / 2), hz = I.z1;
      const cx = hx + sx * Math.sin(sp) * len / 2, cz = hz - Math.cos(sp) * len / 2;
      this.addSolid({ x: cx, z: cz, y: 0, w: th, d: len, h: DH - 0.05, yaw }, DK);
    }
    // --- the portico: eight columns on the stylobate, entablature / porch roof, pediment
    const colX = [5.4, 10.6, 15.8, 21.0], colZ = (S.z0 + S.z1) / 2 + 1.0, CH = 13.0;
    const shaft = flutedShaft(0.95, 0.85, 1);
    for (const ox of colX) for (const sx of [-1, 1]) {
      const x = X0 + sx * ox;
      box(x - 1.2, x + 1.2, colZ - 1.2, colZ + 1.2, 0, 0.45, DK, false);
      this.addMesh(shaft, CO, new THREE.Vector3(x, 0.45 + (CH - 0.45) / 2, colZ), 0, new THREE.Vector3(1, CH - 0.45, 1));
      box(x - 1.25, x + 1.25, colZ - 1.25, colZ + 1.25, CH, CH + 0.6, DK, false);
      this.addCollider({ x, z: colZ, y: 0, w: 2.4, d: 2.4, h: CH + 0.6 }).cyl = { y0: 0.45, y1: CH, r: 0.92 };   // (blade contact: the shaft is round)
      this.occShapes.push({ x, z: colZ, cyl: true, r0: 0.95, r1: 0.85, y0: 0.45, y1: CH });   // (the clearance cut's cap: the tapering shaft)
    }
    const eT = CH + 0.6, eB = eT + 1.6;
    box(X0 - S.hw - 0.4, X0 + S.hw + 0.4, I.z1 + T - 0.4, S.z1 - 1.4, eT, eB, W, false);            // entablature + porch roof (0.4 m into the wall)
    {
      const hw = S.hw + 0.4, ph = 4.2, sh = new THREE.Shape([new THREE.Vector2(-hw, 0), new THREE.Vector2(hw, 0), new THREE.Vector2(0, ph)]);
      const d = (S.z1 - 1.4 - 0.35) - (I.z1 + T - 0.4);
      const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 1 });
      this.addMesh(g, W, new THREE.Vector3(X0, eB, I.z1 + T - 0.4)); g.dispose();               // tympanum recessed 35 cm behind the entablature face
    }
    // --- the grand staircase: one flight, 24 m wide, 39 steps of 16 cm x 42 cm + the stylobate riser. Each step is a
    // full-height block from the terrace (no undersides, no gaps); tops are all at different heights
    const G = MAP.stair;
    for (let i = 0; i < G.n; i++) box(X0 - G.hw, X0 + G.hw, G.zFoot - (i + 1) * G.tread, G.zFoot - i * G.tread, F, F + (i + 1) * G.rise, ST);
    // cheek walls: sloped copings parallel to the nosing line, 0.8 m above it; they overlap the stair's ends by 20 cm
    // and run 40 cm into the stylobate (hidden faces inside volumes, never coplanar)
    {
      const slope = G.rise / G.tread, z1 = G.zFoot + 0.6, z0 = S.z1 - 0.4, d = z1 - z0;
      const hLow = G.rise + 0.8 - slope * 0.6;   // top runs 0.8 m above the nosing line
      for (const sx of [-1, 1]) this.addSolid({ x: X0 + sx * (G.hw + 1.1), z: (z0 + z1) / 2, y: F, w: 2.6, d, h: hLow, rise: slope * d, yaw: Math.PI }, W);
    }
    // --- the Temple Grounds (test area): a processional avenue of columns (some fallen), test pieces in the west,
    // open ground and training dummies in the east, a couple of ruined walls for scale
    const avShaft = flutedShaft(0.8, 0.72, 1);
    const column = (x, z, H) => {   // base on the paving, fluted shaft, square capital (free-standing)
      box(x - 1.05, x + 1.05, z - 1.05, z + 1.05, F, F + 0.5, DK, false);
      this.addMesh(avShaft, CO, new THREE.Vector3(x, F + 0.5 + H / 2, z), 0, new THREE.Vector3(1, H, 1));
      box(x - 1.1, x + 1.1, z - 1.1, z + 1.1, F + 0.5 + H, F + 1.1 + H, DK, false);
      this.addCollider({ x, z, y: F, w: 2.1, d: 2.1, h: 1.1 + H }).cyl = { y0: F + 0.5, y1: F + 0.5 + H, r: 0.78 };
      this.occShapes.push({ x, z, cyl: true, r0: 0.8, r1: 0.72, y0: F + 0.5, y1: F + 0.5 + H });
    };
    // the terrace colonnade: tall columns standing 2.4 m in front of the walls (west, south, east), ~8.3 m bays
    {
      const ci = PW.colIn, xw = P.x0 + ci, xe = P.x1 - ci, zs = P.z1 - ci, zn = P.z0 + ci;
      const nz = Math.round((zs - zn) / 8.3), nx = Math.round((xe - xw) / 8.3);
      for (let k = 0; k <= nz; k++) { const z = zn + (zs - zn) * k / nz; column(xw, z, PW.colH); column(xe, z, PW.colH); }
      for (let k = 1; k < nx; k++) column(xw + (xe - xw) * k / nx, zs, PW.colH);
    }
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) {
      const x = X0 + sx * 15, z = 15 + i * 7, broken = (sx < 0 && i === 3) || (sx > 0 && i === 1), H = broken ? 3.1 + (i % 2) * 1.4 : 9.5;
      if (!broken) { column(x, z, H); continue; }
      box(x - 1.05, x + 1.05, z - 1.05, z + 1.05, F, F + 0.5, DK, false);
      this.addMesh(avShaft, CO, new THREE.Vector3(x, F + 0.5 + H / 2, z), 0, new THREE.Vector3(1, H, 1));
      this.addCollider({ x, z, y: F, w: 2.1, d: 2.1, h: 0.5 + H }).cyl = { y0: F + 0.5, y1: F + 0.5 + H, r: 0.78 };
      // (user 16:14) the broken stumps are cut-away shapes too (they had none: no cap, see-through)
      this.occShapes.push({ x, z, cyl: true, r0: 0.8, r1: 0.72, y0: F + 0.5, y1: F + 0.5 + H });
      // the fallen drums: lying on the paving (their curved sides touch it only along a line)
      for (let k = 0; k < 2; k++) {
        const a = 0.6 + k * 1.9 + sx, len = 1.45, dx = x + sx * (2.6 + k * 1.6), dz = z + (k ? 1.8 : -1.4);
        const m4 = new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
        const g = new THREE.CylinderGeometry(0.76, 0.76, len, 40); g.applyMatrix4(m4);
        this.addMesh(g, CO, new THREE.Vector3(dx, F + 0.76, dz)); g.dispose();
        this.addCollider({ x: dx, z: dz, y: F, w: 1.5, d: len, h: 1.52, yaw: a }).hcyl = { cy: F + 0.76, r: 0.76 };   // a drum lying along its local z
      }
    }
    // west: foot-IK test pieces (all stand on the paving; every top at its own height)
    {
      const ox = MAP.test.x, oz = MAP.test.z;
      // a straight flight of 14 risers x 17 cm / 38 cm treads onto a dais
      const SR = 0.17, STd = 0.38, SN = 14;
      for (let i = 0; i < SN; i++) box(ox - 3.5, ox + 3.5, oz - (i + 1) * STd, oz - i * STd, F, F + (i + 1) * SR, this.matStep17);
      box(ox - 5, ox + 5, oz - SN * STd - 7, oz - SN * STd, F, F + (SN + 1) * SR, W);
      // slopes: ~11 deg up onto a block, ~20 deg up onto a second block
      this.addSolid({ x: ox - 10, z: oz - 3.5, y: F, w: 3.5, d: 7, h: 0.02, rise: 1.4, yaw: Math.PI }, ST);
      box(ox - 11.75, ox - 8.25, oz - 10.5, oz - 7, F, F + 1.42, W);
      this.addSolid({ x: ox + 10, z: oz - 3, y: F, w: 4, d: 6, h: 0.02, rise: 2.18, yaw: Math.PI }, ST);
      box(ox + 8, ox + 12, oz - 10, oz - 6, F, F + 2.2, W);
      // kerbs to step over / onto
      box(ox - 3, ox + 3, oz + 4.0, oz + 4.35, F, F + 0.18, ST); box(ox - 3, ox + 3, oz + 6.0, oz + 6.35, F, F + 0.28, ST); box(ox - 3, ox + 3, oz + 8.0, oz + 8.6, F, F + 0.38, ST);
    }
    // ruined walls (scale) - stepped broken tops, each block its own height
    const ruin = (x, z, along, n, h0) => {
      for (let k = 0; k < n; k++) {
        const h = h0 - k * 0.55 - (k % 2) * 0.3;
        if (along === 'x') box(x + k * 1.7, x + (k + 1) * 1.7, z - 0.45, z + 0.45, F, F + h, W);
        else box(x - 0.45, x + 0.45, z + k * 1.7, z + (k + 1) * 1.7, F, F + h, W);
      }
    };
    ruin(X0 + 33, 36, 'x', 4, 3.4); ruin(X0 + 33 - 0.45, 36.45, 'z', 3, 3.0);
    ruin(X0 - 42, 42, 'x', 5, 3.8);
    for (const [x, z, a, s] of [[X0 + 38, 31, 0.4, 1.0], [X0 + 40, 40.5, 1.2, 0.8], [X0 - 38, 39.5, 2.0, 0.9]])
      this.addSolid({ x, z, y: F, w: 1.6 * s, d: 0.9 * s, h: 0.8 * s, yaw: a }, W);
    this.flush();
    // training dummies (inert lock-on / hit targets) in the open east of the avenue
    for (const [x, z] of MAP.dummies) this.addDummy(x, z);
  }
  // a medieval pell (src/dummy.js): oak post in a braced cross foot, straw-stuffed burlap torso and sack head, padded
  // crossbar arms (some with a battered shield). Hit volume / collider are unchanged (radius 0.38, post solid 0.22).
  addDummy(x, z) {
    const y = this.floorY; const i = this.dummies.length;
    if (!this.dummyFx) this.dummyFx = new DummyImpacts(this.scene, this);
    const b = buildDummy(i % 4, i + 1); const grp = b.grp; grp.position.set(x, y, z);
    // face the avenue (toward the test area's centre line), each turned a little differently
    grp.rotation.y = Math.atan2(MAP.X0 + 8 - x, 33 - z) + Math.sin(i * 2.3) * 0.35;
    this.scene.add(grp);
    const post = new Solid({ x, z, y, w: 0.22, d: 0.22, h: 1.0 }); post.dummy = true; post.noContact = true; this.solids.push(post);   // a target: blade hits on it are hits, not world contact
    const d = { group: grp, pivot: b.sway, head: b.head, armY: b.armY, training: true, impacts: this.dummyFx, pos: new THREE.Vector3(x, y + 1.25, z), radius: 0.38, wob: new THREE.Vector2(), wobV: new THREE.Vector2(),
      hw: new THREE.Vector2(), hwV: new THREE.Vector2(), flash: 0, hitCooldown: 0 };
    this.dummies.push(d);
    return d;
  }
  // every landed blow, from any source (melee, waves, slashes, nova, explosions), goes through here: the target takes it
  // (the boss loses health / poise) and listeners hear it (Berserk is built by hits that land, not by swings)
  hitTarget(d, dmg, pos, kind = 'melee', src = null) {
    if (d.dead) return;
    if (kind !== 'melee' && kind !== 'beam') dmg *= this.artsMul || 1;
    dmg *= this.readyMul || 1;   // (user 11:31) Berserk ready: every form hits harder (main.js)   // Berserk boosts its corruption arts (melee carries its own multiplier)
    if (d.onHit) d.onHit(dmg, pos || d.pos, kind, src);
    if (d.training && kind !== 'melee' && kind !== 'burn' && this.dummyFx) this.dummyFx.hit(d, pos || d.pos, null, Math.min(2, 0.7 + dmg / 90));   // waves / slashes / blasts: the same straw burst (melee reports through fx.hitSpark with its swing)
    for (const f of this.hitListeners) f(d, dmg, pos || d.pos, kind, src);
  }
  update(dt) {
    if (this.dummyFx) this.dummyFx.update(dt);
    for (const d of this.dummies) {
      if (d.isBoss) continue;
      // damped spring sway: the post rocks about its foot in the cross base (wob = lean angles from the hit impulses;
      // the post is stiff, so it sways less than the old free pivot did), and the floppy sack head lags it on a second spring
      d.wobV.x += (-d.wob.x * 60 - d.wobV.x * 5) * dt; d.wobV.y += (-d.wob.y * 60 - d.wobV.y * 5) * dt;
      const ax = -d.wob.x * 60 - d.wobV.x * 5, ay = -d.wob.y * 60 - d.wobV.y * 5;   // the post's angular acceleration drives the head
      d.wob.addScaledVector(d.wobV, dt);
      const lean = d.pivot.userData.lean || 0, cy = Math.cos(d.group.rotation.y), sy = Math.sin(d.group.rotation.y);   // world-axis lean -> the dummy's own frame
      const lx = cy * d.wob.x - sy * d.wob.y, lz = sy * d.wob.x + cy * d.wob.y;
      d.pivot.rotation.set(lz * 0.55, 0, -lx * 0.55 + lean);
      if (d.head) {
        d.hwV.x += (-d.hw.x * 38 - d.hwV.x * 3.2 - ax * 0.35) * dt; d.hwV.y += (-d.hw.y * 38 - d.hwV.y * 3.2 - ay * 0.35) * dt;
        d.hw.addScaledVector(d.hwV, dt); d.hw.clampLength(0, 0.45);
        d.head.rotation.set((sy * d.hw.x + cy * d.hw.y) * 0.5, 0, -(cy * d.hw.x - sy * d.hw.y) * 0.5);
      }
      // (no flash / tint / corruption stain on the dummies: d.flash / d.corrupt set by the attacks are inert here)
      d.flash = 0; d.corrupt = 0;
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
      if (p.y <= s.topAt(Math.max(-s.d / 2, Math.min(s.d / 2, lz)))) return s;   // (truthy: the solid struck)
    }
    return false;
  }
  // ---- blade contact (contact.js): the VISIBLE surfaces of the solids (round shafts, lying drums, the low walls that
  // stand under taller invisible colliders). The open floor (no solid) counts too.
  contactInside(s, p) {
    if (s.noContact || p.x < s.bounds[0] || p.x > s.bounds[1] || p.z < s.bounds[2] || p.z > s.bounds[3] || p.y < s.y || p.y > Math.min(s.top, s.vTop ?? 1e9)) return false;
    const [lx, lz] = s.local(p.x, p.z);
    if (s.cyl && p.y >= s.cyl.y0 && p.y <= s.cyl.y1) { const r = s.cylBase && p.y < s.cylBase.y1 ? s.cylBase.r : s.cyl.r; return lx * lx + lz * lz < r * r; }
    if (s.hcyl) { const dy = p.y - s.hcyl.cy; return Math.abs(lz) <= s.d / 2 && lx * lx + dy * dy < s.hcyl.r * s.hcyl.r; }
    if (!s.inside2D(lx, lz, 0)) return false;
    return p.y <= Math.min(s.topAt(Math.max(-s.d / 2, Math.min(s.d / 2, lz))), s.vTop ?? 1e9);
  }
  // outward surface normal of solid s where a point came in from pOut (outside) to pIn
  contactNormal(s, pIn, pOut, out) {
    const [lx, lz] = s.local(pIn.x, pIn.z);
    if (s.cyl && pIn.y >= s.cyl.y0 && pIn.y <= s.cyl.y1) { const l = Math.hypot(lx, lz) || 1; const [wx, wz] = s.toWorldDir(lx / l, lz / l); return out.set(wx, 0, wz); }
    if (s.hcyl) { const dy = pIn.y - s.hcyl.cy, l = Math.hypot(lx, dy) || 1; const [wx, wz] = s.toWorldDir(lx / l, 0); return out.set(wx, dy / l, wz).normalize(); }
    const [ox, oz] = s.local(pOut.x, pOut.z);
    const top = Math.min(s.topAt(Math.max(-s.d / 2, Math.min(s.d / 2, oz))), s.vTop ?? 1e9);
    const ex = Math.abs(ox) - s.w / 2, ez = Math.abs(oz) - s.d / 2, ey = pOut.y - top;
    if (ey > -0.005 && ey * 3 >= Math.max(ex, ez)) {   // came in through the top (ramps: their sloped normal)
      if (s.rise && !(s.vTop < top)) { const sl = s.rise / s.d; const [wx, wz] = s.toWorldDir(0, -sl); return out.set(wx, 1, wz).normalize(); }
      return out.set(0, 1, 0);
    }
    if (ex >= ez) { const [wx, wz] = s.toWorldDir(Math.sign(ox) || 1, 0); return out.set(wx, 0, wz); }
    const [wx, wz] = s.toWorldDir(0, Math.sign(oz) || 1); return out.set(wx, 0, wz);
  }
  // (perf) the solids whose footprint (+ margin) reaches within R of (x, z): callers that collide many points in a small
  // region (the skirt sim: ~1800 points a frame) test only these instead of all ~250 solids
  solidsNear(x, z, R, out = []) { out.length = 0; for (const s of this.solids) if (x >= s.bounds[0] - R && x <= s.bounds[1] + R && z >= s.bounds[2] - R && z <= s.bounds[3] + R) out.push(s); return out; }
  collidePoint(p, r, solids = this.solids) {
    let contact = false;
    if (p.y < this.floorY + r) { p.y = this.floorY + r; contact = true; }
    for (const s of solids) {
      if (p.x < s.bounds[0] - r || p.x > s.bounds[1] + r || p.z < s.bounds[2] - r || p.z > s.bounds[3] + r) continue;
      if (p.y > s.top + r || p.y < s.y - r) continue;
      const ddx = p.x - s.x, ddz = p.z - s.z, lx = ddx * s.c - ddz * s.s, lz = ddx * s.s + ddz * s.c;   // (= s.local, inlined: no array per test)
      if (!s.inside2D(lx, lz, r)) continue;
      const top = s.topAt(Math.max(-s.d / 2, Math.min(s.d / 2, lz)));
      if (p.y > top + r) continue;
      // penetration depths
      const dTop = top + r - p.y;
      const dx = s.w / 2 + r - Math.abs(lx), dz = s.d / 2 + r - Math.abs(lz);
      if (dTop <= dx && dTop <= dz) { p.y = top + r; contact = true; }
      else if (dx < dz) { const ox = Math.sign(lx) * dx; p.x += ox * s.c; p.z += -ox * s.s; }   // (= s.toWorldDir(ox, 0))
      else { const oz = Math.sign(lz) * dz; p.x += oz * s.s; p.z += oz * s.c; }
    }
    return contact;
  }
}
