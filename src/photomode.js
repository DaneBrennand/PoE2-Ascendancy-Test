// Photo mode: Esc pauses the game (time frozen - particles, cloth, blades, everything holds) and frees the camera.
// From here the character can be exported exactly as posed: skinned body (incl. the skirt cloth sim, which drives
// bones), the currently equipped weapons (whatever phase they're in), baked down to static meshes in character space
// (character at the origin facing +Z, Y up, centimetres) with UVs, normals and one named material slot per material.
//   FBX (ASCII 7.4) - Marmoset Toolbag / Maya / Blender / Unreal.   GLB - glTF 2.0 binary, same content.
// Material slots keep the game's material names (e.g. BeastShellBody_Opaque, BeastEdge) so the original texture sets
// (<name>_albedo / _normal / _orm / _glow) drop straight on.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _nm = new THREE.Matrix3();

export class PhotoMode {
  constructor({ camera, dom, player, char, weapons, input }) {
    Object.assign(this, { camera, dom, player, char, weapons, input });
    this.on = false; this.drag = 0; this.yaw = 0; this.pitch = 0.1; this.dist = 3; this.target = new THREE.Vector3();
    this.ui = document.createElement('div'); this.ui.id = 'photo';
    this.ui.innerHTML = `<div class="rule"></div><div class="row">
      <span class="ttl">Photo Mode</span>
      <span class="p"><span class="g key">LMB</span>Orbit</span><span class="p"><span class="g key">RMB</span>Pan</span><span class="p"><span class="g key">WHEEL</span>Zoom</span>
      <button data-x="fbx">Export FBX</button><button data-x="glb">Export GLB</button>
      <span class="p"><span class="g key">ESC</span>Resume</span></div><div class="msg"></div>`;
    document.body.appendChild(this.ui);
    this.msg = this.ui.querySelector('.msg');
    this.ui.querySelectorAll('button').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); this.export(b.dataset.x); }));
    addEventListener('keydown', (e) => { if (e.code === 'Escape' && !e.repeat) { e.preventDefault(); if (performance.now() - (this.enteredAt || 0) > 350) this.toggle(); } });
    // in pointer lock the browser takes Esc to release the mouse (the page never sees the key): losing the lock while
    // playing is the pause
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && !this.on && document.hasFocus() && !this._resuming && !this.input.cursorMode) this.enter(); });   // (01:04) not the release for the isometric cursor mode (Esc still pauses there: the page sees it)
    dom.addEventListener('mousedown', (e) => { if (!this.on) return; e.stopImmediatePropagation(); this.drag = e.button === 2 ? 2 : 1; this.lx = e.clientX; this.ly = e.clientY; }, true);
    addEventListener('mouseup', () => { this.drag = 0; });
    addEventListener('mousemove', (e) => {
      if (!this.on || !this.drag) return;
      const dx = e.clientX - this.lx, dy = e.clientY - this.ly; this.lx = e.clientX; this.ly = e.clientY;
      if (this.drag === 1) { this.yaw -= dx * 0.006; this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch + dy * 0.005)); }
      else {
        const r = _v.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); this.target.addScaledVector(r, -dx * this.dist * 0.0012);
        this.target.y += dy * this.dist * 0.0012;
      }
    });
    dom.addEventListener('wheel', (e) => { if (this.on) this.dist = Math.max(0.4, Math.min(14, this.dist * Math.exp(Math.sign(e.deltaY) * 0.1))); }, { passive: true });
  }
  toggle() { if (this.on) this.exit(); else this.enter(); }
  enter() {
    if (this.on) return; this.on = true; this.enteredAt = performance.now();
    document.body.classList.add('photo'); if (document.pointerLockElement) document.exitPointerLock();
    // start from the gameplay camera, orbiting the chest
    this.player.b.chest.getWorldPosition(this.target);
    const d = _v.copy(this.camera.position).sub(this.target);
    this.dist = d.length(); this.yaw = Math.atan2(d.x, d.z); this.pitch = Math.asin(Math.max(-1, Math.min(1, d.y / this.dist)));
    this.msg.textContent = '';
  }
  exit() {
    if (!this.on) return; this.on = false; document.body.classList.remove('photo');
    this._resuming = true; this.dom.requestPointerLock?.(); setTimeout(() => { this._resuming = false; }, 300);
    this.input.keys.clear(); this.input.mouseBtn.clear();
  }
  updateCamera() {
    const c = Math.cos(this.pitch);
    this.camera.position.set(this.target.x + Math.sin(this.yaw) * c * this.dist, this.target.y + Math.sin(this.pitch) * this.dist, this.target.z + Math.cos(this.yaw) * c * this.dist);
    this.camera.lookAt(this.target);
  }

  // ---- bake -----------------------------------------------------------------------------------------------------
  // Every visible character / weapon mesh -> { name, mat, P (cm), N, UV, I } in character space.
  bake() {
    const toChar = new THREE.Matrix4().copy(this.player.group.matrixWorld).invert();
    const out = []; const mats = new Set(Object.values(this.char.materials));
    const visible = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    this.player.group.updateMatrixWorld(true);
    // body: every skinned / static mesh of the character model that uses one of its own materials (no FX attachments)
    this.char.root.traverse((o) => {
      if (!o.isMesh || !visible(o) || !mats.has(o.material)) return;
      out.push(this.bakeMesh(o, o.material.name, o.name || o.material.name, toChar));
    });
    // equipped weapons: whatever is on screen right now (a blade that is mostly dissolved away is left out)
    for (const [k, o] of Object.entries(this.weapons.items)) {
      if (!visible(o)) continue;
      const m = o.isMesh ? o : o.children.find((c) => c.isMesh); if (!m) continue;
      const dv = m.material.userData.dissolve ? m.material.userData.dissolve.value : 0;
      if (dv > 0.5) continue;
      out.push(this.bakeMesh(m, 'BeastEdge', 'Weapon_' + k, toChar));
    }
    return out;
  }
  bakeMesh(mesh, mat, name, toChar) {
    const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, n = pos.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), UV = new Float32Array(n * 2);
    const world = new THREE.Matrix4().multiplyMatrices(toChar, mesh.matrixWorld);
    if (mesh.isSkinnedMesh) {
      const sk = mesh.skeleton; sk.update();
      const bm = sk.boneMatrices, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
      const acc = new Float32Array(16), M = new THREE.Matrix4(), full = new THREE.Matrix4();
      for (let i = 0; i < n; i++) {
        acc.fill(0);
        for (let k = 0; k < 4; k++) {
          const w = sw.getComponent(i, k); if (w === 0) continue; const o = si.getComponent(i, k) * 16;
          for (let e = 0; e < 16; e++) acc[e] += bm[o + e] * w;
        }
        M.fromArray(acc);
        // same chain as the vertex shader: bindMatrixInverse * (sum w * bone * boneInverse) * bindMatrix
        full.copy(mesh.bindMatrixInverse).multiply(M).multiply(mesh.bindMatrix).premultiply(world);
        _v.fromBufferAttribute(pos, i).applyMatrix4(full); P[i * 3] = _v.x * 100; P[i * 3 + 1] = _v.y * 100; P[i * 3 + 2] = _v.z * 100;
        if (nor) { _nm.getNormalMatrix(full); _n.fromBufferAttribute(nor, i).applyMatrix3(_nm).normalize(); N[i * 3] = _n.x; N[i * 3 + 1] = _n.y; N[i * 3 + 2] = _n.z; }
      }
    } else {
      _nm.getNormalMatrix(world);
      for (let i = 0; i < n; i++) {
        _v.fromBufferAttribute(pos, i).applyMatrix4(world); P[i * 3] = _v.x * 100; P[i * 3 + 1] = _v.y * 100; P[i * 3 + 2] = _v.z * 100;
        if (nor) { _n.fromBufferAttribute(nor, i).applyMatrix3(_nm).normalize(); N[i * 3] = _n.x; N[i * 3 + 1] = _n.y; N[i * 3 + 2] = _n.z; }
      }
    }
    if (uv) for (let i = 0; i < n; i++) { UV[i * 2] = uv.getX(i); UV[i * 2 + 1] = uv.getY(i); }
    let I;
    if (g.index) I = Uint32Array.from(g.index.array); else { I = new Uint32Array(n); for (let i = 0; i < n; i++) I[i] = i; }
    // a negative-scale transform flips the winding; keep faces pointing out
    if (world.determinant() < 0) for (let t = 0; t < I.length; t += 3) { const a = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = a; }
    return { name: name.replace(/[^A-Za-z0-9_]/g, '_'), mat, P, N, UV, I, hasN: !!nor, hasUV: !!uv };
  }

  // ---- FBX 7.4 ASCII ------------------------------------------------------------------------------------------------
  toFBX(meshes) {
    const f = (x) => { const s = (Math.round(x * 1e5) / 1e5).toString(); return s === '-0' ? '0' : s; };
    const arr = (a, conv = f) => { const parts = []; for (let i = 0; i < a.length; i += 4096) parts.push(Array.from(a.subarray(i, i + 4096), conv).join(',')); return parts.join(','); };
    let id = 1000000; const nid = () => ++id;
    const matIds = new Map(); for (const m of meshes) if (!matIds.has(m.mat)) matIds.set(m.mat, nid());
    const now = new Date();
    const L = [];
    L.push('; FBX 7.4.0 project file', '; BeastShell photo mode export', '', 'FBXHeaderExtension:  {', '\tFBXHeaderVersion: 1003', '\tFBXVersion: 7400',
      '\tCreationTimeStamp:  {', '\t\tVersion: 1000', `\t\tYear: ${now.getFullYear()}`, `\t\tMonth: ${now.getMonth() + 1}`, `\t\tDay: ${now.getDate()}`, `\t\tHour: ${now.getHours()}`, `\t\tMinute: ${now.getMinutes()}`, '\t\tSecond: 0', '\t\tMillisecond: 0', '\t}',
      '\tCreator: "BeastShell Demo"', '}',
      'GlobalSettings:  {', '\tVersion: 1000', '\tProperties70:  {',
      '\t\tP: "UpAxis", "int", "Integer", "",1', '\t\tP: "UpAxisSign", "int", "Integer", "",1', '\t\tP: "FrontAxis", "int", "Integer", "",2', '\t\tP: "FrontAxisSign", "int", "Integer", "",1',
      '\t\tP: "CoordAxis", "int", "Integer", "",0', '\t\tP: "CoordAxisSign", "int", "Integer", "",1', '\t\tP: "OriginalUpAxis", "int", "Integer", "",1', '\t\tP: "OriginalUpAxisSign", "int", "Integer", "",1',
      '\t\tP: "UnitScaleFactor", "double", "Number", "",1', '\t\tP: "OriginalUnitScaleFactor", "double", "Number", "",1', '\t}', '}',
      'Documents:  {', '\tCount: 1', '\tDocument: 1, "", "Scene" {', '\t\tRootNode: 0', '\t}', '}', 'References:  {', '}',
      'Definitions:  {', '\tVersion: 100', `\tCount: ${1 + meshes.length * 2 + matIds.size}`,
      '\tObjectType: "GlobalSettings" {', '\t\tCount: 1', '\t}',
      '\tObjectType: "Model" {', `\t\tCount: ${meshes.length}`, '\t}',
      '\tObjectType: "Geometry" {', `\t\tCount: ${meshes.length}`, '\t}',
      '\tObjectType: "Material" {', `\t\tCount: ${matIds.size}`, '\t}', '}', 'Objects:  {');
    const conns = [];
    for (const m of meshes) {
      const gid = nid(), mid = nid(); const tri = m.I.length / 3;
      const pvi = new Int32Array(m.I.length); for (let t = 0; t < m.I.length; t++) pvi[t] = (t % 3 === 2) ? -m.I[t] - 1 : m.I[t];
      L.push(`\tGeometry: ${gid}, "Geometry::${m.name}", "Mesh" {`);
      L.push(`\t\tVertices: *${m.P.length} {`, '\t\t\ta: ' + arr(m.P), '\t\t}');
      L.push(`\t\tPolygonVertexIndex: *${pvi.length} {`, '\t\t\ta: ' + arr(pvi, String), '\t\t}', '\t\tGeometryVersion: 124');
      if (m.hasN) {
        // per polygon-vertex normals (the most widely supported mapping)
        const nn = new Float32Array(m.I.length * 3); for (let t = 0; t < m.I.length; t++) { const v = m.I[t] * 3; nn[t * 3] = m.N[v]; nn[t * 3 + 1] = m.N[v + 1]; nn[t * 3 + 2] = m.N[v + 2]; }
        L.push('\t\tLayerElementNormal: 0 {', '\t\t\tVersion: 101', '\t\t\tName: ""', '\t\t\tMappingInformationType: "ByPolygonVertex"', '\t\t\tReferenceInformationType: "Direct"',
          `\t\t\tNormals: *${nn.length} {`, '\t\t\t\ta: ' + arr(nn), '\t\t\t}', '\t\t}');
      }
      if (m.hasUV) {
        // glTF's UV origin is top-left, FBX's bottom-left: flip V back to the authoring (Maya) convention
        const uv = new Float32Array(m.UV.length); for (let i = 0; i < m.UV.length; i += 2) { uv[i] = m.UV[i]; uv[i + 1] = 1 - m.UV[i + 1]; }
        L.push('\t\tLayerElementUV: 0 {', '\t\t\tVersion: 101', '\t\t\tName: "map1"', '\t\t\tMappingInformationType: "ByPolygonVertex"', '\t\t\tReferenceInformationType: "IndexToDirect"',
          `\t\t\tUV: *${uv.length} {`, '\t\t\t\ta: ' + arr(uv), '\t\t\t}', `\t\t\tUVIndex: *${m.I.length} {`, '\t\t\t\ta: ' + arr(m.I, String), '\t\t\t}', '\t\t}');
      }
      L.push('\t\tLayerElementMaterial: 0 {', '\t\t\tVersion: 101', '\t\t\tName: ""', '\t\t\tMappingInformationType: "AllSame"', '\t\t\tReferenceInformationType: "IndexToDirect"', '\t\t\tMaterials: *1 {', '\t\t\t\ta: 0', '\t\t\t}', '\t\t}');
      L.push('\t\tLayer: 0 {', '\t\t\tVersion: 100');
      if (m.hasN) L.push('\t\t\tLayerElement:  {', '\t\t\t\tType: "LayerElementNormal"', '\t\t\t\tTypedIndex: 0', '\t\t\t}');
      if (m.hasUV) L.push('\t\t\tLayerElement:  {', '\t\t\t\tType: "LayerElementUV"', '\t\t\t\tTypedIndex: 0', '\t\t\t}');
      L.push('\t\t\tLayerElement:  {', '\t\t\t\tType: "LayerElementMaterial"', '\t\t\t\tTypedIndex: 0', '\t\t\t}', '\t\t}', '\t}');
      L.push(`\tModel: ${mid}, "Model::${m.name}", "Mesh" {`, '\t\tVersion: 232', '\t\tProperties70:  {', '\t\t\tP: "DefaultAttributeIndex", "int", "Integer", "",0', '\t\t}', '\t\tShading: T', '\t\tCulling: "CullingOff"', '\t}');
      conns.push(`\tC: "OO",${mid},0`, `\tC: "OO",${gid},${mid}`, `\tC: "OO",${matIds.get(m.mat)},${mid}`);
      void tri;
    }
    for (const [name, mid] of matIds) {
      L.push(`\tMaterial: ${mid}, "Material::${name}", "" {`, '\t\tVersion: 102', '\t\tShadingModel: "phong"', '\t\tMultiLayer: 0', '\t\tProperties70:  {',
        '\t\t\tP: "DiffuseColor", "Color", "", "A",0.8,0.8,0.8', '\t\t\tP: "Diffuse", "Vector3D", "Vector", "",0.8,0.8,0.8', '\t\t}', '\t}');
    }
    L.push('}', 'Connections:  {', ...conns, '}', '');
    return L.join('\n');
  }

  // ---- GLB ----------------------------------------------------------------------------------------------------------
  async toGLB(meshes) {
    const scene = new THREE.Scene(); const mats = new Map();
    for (const m of meshes) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(m.P.map((x) => x / 100), 3));   // glTF is metres
      if (m.hasN) g.setAttribute('normal', new THREE.BufferAttribute(m.N, 3));
      if (m.hasUV) g.setAttribute('uv', new THREE.BufferAttribute(m.UV, 2));
      g.setIndex(new THREE.BufferAttribute(m.I, 1));
      if (!mats.has(m.mat)) { const mm = new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.6 }); mm.name = m.mat; mats.set(m.mat, mm); }
      const mesh = new THREE.Mesh(g, mats.get(m.mat)); mesh.name = m.name; scene.add(mesh);
    }
    return await new GLTFExporter().parseAsync(scene, { binary: true });
  }

  async export(kind) {
    try {
      this.msg.textContent = 'Baking…';
      await new Promise((r) => setTimeout(r, 30));
      const meshes = this.bake();
      const stance = this.player.stance === 'gs' ? 'Greatsword' : 'DualSwords';
      const stem = `BeastShell_${this.player.berserk ? 'Berserk' : 'Bone'}_${stance}`;
      // numbered, not dated: _00, _01, ... per form + stance, remembered between sessions (the game window keeps its profile)
      let n = 0; try { n = +(localStorage.getItem('exportN:' + stem + '.' + kind) || 0); localStorage.setItem('exportN:' + stem + '.' + kind, String(n + 1)); } catch (e) { n = (this._n = (this._n || 0) + 1) - 1; }
      const base = `${stem}_${String(n).padStart(2, '0')}`;
      let blob;
      if (kind === 'fbx') blob = new Blob([this.toFBX(meshes)], { type: 'application/octet-stream' });
      else blob = new Blob([await this.toGLB(meshes)], { type: 'model/gltf-binary' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = base + '.' + kind; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      const tris = meshes.reduce((s, m) => s + m.I.length / 3, 0);
      this.msg.textContent = `Exported ${a.download} · ${meshes.length} meshes · ${tris.toLocaleString()} triangles · materials: ${[...new Set(meshes.map((m) => m.mat))].join(', ')}`;
      this.last = { meshes, name: a.download };
    } catch (e) { console.error(e); this.msg.textContent = 'Export failed: ' + e.message; }
  }
}
