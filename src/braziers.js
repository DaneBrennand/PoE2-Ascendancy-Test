// (user 14:20) torch braziers outside the boss room (15:28: worn gold bowls, a burning coal bed): a pair at the foot of the grand staircase and a pair at its top
// on the portico floor, either side of the approach to the great doors. Iron stand + bronze bowl (same build as the
// Sanctum's braziers), an ordinary orange wood fire (flipbook flame + rising embers through the shared GPU particles),
// and a flickering point light each - virtual lights picked up by the point-light pool (main.js), so the shader light
// count never changes.
import * as THREE from 'three';
import { MAP } from './world.js';
import { ELEMENT } from './theme.js';
import { goldMaterial, coalBed } from './brazierfx.js';

export class TempleBraziers {
  constructor(scene, world, gp) {
    this.gp = gp; this.pos = []; this.lights = []; this.t = 0;
    const X0 = MAP.X0, F = MAP.F, St = MAP.stair;
    const spots = [
      [X0 - 15.6, St.zFoot + 1.6, F], [X0 + 15.6, St.zFoot + 1.6, F],   // the foot, just outside the cheek walls
      [X0 - 8.0, MAP.stylo.z1 - 0.9, 0], [X0 + 8.0, MAP.stylo.z1 - 0.9, 0],   // the top, between the portico columns and the stair head
    ];
    const iron = new THREE.MeshStandardMaterial({ color: 0x2a2724, metalness: 0.85, roughness: 0.55 });
    const bronze = goldMaterial();   // (user 15:28) the level's one worn gold (brazierfx.js)
    const G = new THREE.Group(); scene.add(G);
    for (const [x, z, y] of spots) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 0.16, 32), iron); foot.position.set(x, y + 0.08, z);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.2, 1.35, 24), iron); stem.position.set(x, y + 0.83, z);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.28, 0.4, 32, 1, true), bronze); bowl.position.set(x, y + 1.66, z);
      // (user 15:41) the coal bed sits at the bowl's bottom and stays inside its cone
      const bed = coalBed(0.28, 'orange', this.pos.length + 11, 0.3 / 0.4); bed.position.set(x, y + 1.66 - 0.2, z);   // (user 15:28) textured burning coals
      for (const m of [foot, stem, bowl]) { m.castShadow = true; m.receiveShadow = true; G.add(m); }
      G.add(bed);
      world.addCollider({ x, z, y, w: 1.15, d: 1.15, h: 1.9 });
      const p = new THREE.Vector3(x, y + 1.64, z); this.pos.push(p);   // (the flames rise off the coals)
      const L = new THREE.PointLight(0xff7a2e, 0, 12, 2); L.position.copy(p).y += 0.55; scene.add(L); this.lights.push(L);
    }
  }
  update(dt) {
    this.t += dt; const t = this.t, gp = this.gp;
    for (let i = 0; i < this.lights.length; i++) this.lights[i].intensity = 4.0 + 1.2 * Math.sin(t * 8.3 + i * 1.9) * Math.sin(t * 3.7 + i * 0.7) + 0.25 * Math.sin(t * 23 + i);
    if (!gp) return;
    // natural orange fire: stamped red-element at birth (the hell ramp), never the bone form's ghostflame tint
    const fr = ELEMENT.force; ELEMENT.force = true;
    for (const b of this.pos) {
      for (let k = 0, n = Math.floor(dt * 55 + Math.random()); k < n; k++) {   // flame tongues filling the bowl
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.26, c = 1 - r / 0.26;
        gp.emit(b.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.02, Math.sin(a) * r)), new THREE.Vector3(-Math.cos(a) * r * 0.4, 0.35 + 0.35 * c, -Math.sin(a) * r * 0.4), 0.5 + Math.random() * 0.4, 11, (0.024 + Math.random() * 0.014) * (0.75 + 0.35 * c));
      }
      if (Math.random() < dt * 6) gp.emit(b.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.2, (Math.random() - 0.5) * 0.3)), new THREE.Vector3((Math.random() - 0.5) * 0.5, 1.1 + Math.random() * 0.9, (Math.random() - 0.5) * 0.5), 0.9 + Math.random() * 0.9, 22, 0.003 + Math.random() * 0.003);   // embers
    }
    ELEMENT.force = fr;
  }
}
