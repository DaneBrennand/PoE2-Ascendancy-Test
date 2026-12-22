// fix_bossdeath: kill the Arbiter in the middle of Divine Ire; log every light near him through the death and capture
// the floor where he fell (a light used to stay hanging there). Muted, god-mode probe player.
import { lib } from './boss2_lib.js';
export default async function (T) {
  const { G, THREE, sleep, log } = T; const L = lib(T); await L.warp(); L.god(true);
  const B = G.boss; L.B = B;
  L.place(L.C.x, L.C.z + 9, Math.PI);
  await sleep(0.5); B.force('ire'); await sleep(2.2);
  const lights = []; G.scene.traverse((o) => { if (o.isPointLight || o.isSpotLight) lights.push(o); });
  const near = () => lights.filter((l) => l.visible && l.intensity > 0.01 && l.position.distanceTo(B.pos) < 14).map((l) => `${l.intensity.toFixed(2)}@${l.position.y.toFixed(1)}`).join(' ');
  await log('during ire', 'ireS', !!B.ireS, 'beam', B.beam.mesh.visible, 'lights', near());
  const at = B.pos.clone();
  L.view = { eye: at.clone().add(new THREE.Vector3(5, 4, 7)), at: at.clone().add(new THREE.Vector3(0, 0.8, 0)) };
  B.hp = 0; B.die();
  for (const t of [0.5, 2, 4, 6, 8, 11]) {
    while (B.deathT < t) await sleep(0.1);
    await log('t', t, 'state', B.state, 'gone', B.gone, 'boss light', B.light.intensity.toFixed(2), 'beam', B.beam.mesh.visible, B.beam.light.intensity.toFixed(2), B.beam.hitLight.intensity.toFixed(2), '| lights', near());
    await L.snap('death_' + t); delete window.__fixedDt;
  }
  L.view = null;
}
