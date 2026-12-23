// sky_look: the atmosphere at several times of day from the gameplay camera, + a sky view up at the moon, program
// count before / after the time changes (no compiles), GPU-ish frame time. Muted.
export default async function (T) {
  const { G, THREE, sleep, cap, log, frame } = T; const S = G.sky, P = G.player, rig = G.rig;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  G.combat.grace = 99; S.reset(); await sleep(2.5);
  const progs = () => G.renderer.info.programs.length;
  const ft = async (n) => { const t0 = performance.now(); for (let i = 0; i < n; i++) await frame(); return ((performance.now() - t0) / n).toFixed(2); };
  const p0 = progs();
  await log('default', JSON.stringify(S.s), 'key', S.keyDir.toArray().map((x) => x.toFixed(2)).join(','), 'sun I', G.sun ? '' : '', 'expo', G.renderer.toneMappingExposure.toFixed(3), 'progs', p0, 'ms', await ft(60));
  await cap('t00_30');
  { let sn = null; G.scene.traverse((o) => { if (o.isDirectionalLight && o.castShadow) sn = o; }); await log('key light', sn && sn.intensity.toFixed(3), sn && sn.color.getHexString(), 'env', G.scene.environmentIntensity.toFixed(3), 'fog', G.scene.fog.color.getHexString(), G.scene.fog.density.toFixed(4)); }
  S.set({ clouds: 0 }); await sleep(1.2); await cap('night_clear'); S.reset(); await sleep(1);
  const up = rig.update.bind(rig);
  const look = (dir, h = 1.6) => { rig.update = (...a) => { up(...a); G.camera.position.copy(P.pos).add(new THREE.Vector3(0, h + 2.5, 0)).addScaledVector(dir.clone().setY(0).normalize(), -4); G.camera.lookAt(G.camera.position.clone().add(dir)); if (window.__fovO) { G.camera.fov = window.__fovO; G.camera.updateProjectionMatrix(); } G.camera.updateMatrixWorld(); }; };
  S.set({ clouds: 0.15 }); window.__fovO = 10; look(S.moonDir.clone(), 6); await sleep(1.5); await cap('moon_view'); window.__fovO = 0; S.reset(); await sleep(1.0);
  look(new THREE.Vector3(S.moonDir.x, 0.25, S.moonDir.z).normalize()); await sleep(1.0); await cap('moon_wide');
  look(new THREE.Vector3(S.moonDir.x, 0.12, S.moonDir.z).normalize(), -0.9); await sleep(1.0); await cap('moon_ground');
  rig.update = up;
  for (const [t, c] of [[3, 0.5], [6.2, 0.5], [9, 0.5], [13, 0.6], [18.6, 0.5], [21, 0.5], [0.5, 0.15], [0.5, 0.9]]) {
    S.set({ time: t, clouds: c }); await sleep(1.6);
    await log('time', t, 'clouds', c, 'expo', G.renderer.toneMappingExposure.toFixed(3), 'progs', progs(), 'ms', await ft(30));
    await cap('t' + String(t).replace('.', '_') + '_c' + Math.round(c * 100));
    if (t === 13 || t === 18.6) { look(new THREE.Vector3(Math.sin(P.yaw), 0.35, Math.cos(P.yaw)).normalize()); await sleep(0.8); await cap('t' + String(t).replace('.', '_') + '_sky'); rig.update = up; }
  }
  S.reset(); await sleep(1);
  await log('progs at end', progs(), 'start', p0);
}
