// light: global brightness vs camera orbit / pitch at 3 spots, and a real walk through the temple doors
export default async function (T) {
  const { G, sleep, frame, cap, lum, log, key } = T;
  const X0 = G.MAP.X0;
  const place = (x, y, z, yaw, pitch) => { const P = G.player; const g = G.world.groundAt(x, z, y + 1.5); const yy = g ? g.y : y;
    P.pos.set(x, yy, z); P.vel.set(0, 0, 0); P.group.position.copy(P.pos); G.rig.pivot.set(x, yy + 1.82, z); G.rig.anchor.set(x, yy + 1.82, z); G.rig.yaw = yaw; G.rig.pitch = pitch; G.updateZone(0, true); };
  const progs0 = G.renderer.info.programs.length;
  await log('canvas', G.renderer.domElement.width + 'x' + G.renderer.domElement.height, 'programs', progs0);
  const spots = { test: [X0 - 50, -6.4, 36], approach: [X0 + 6, -6.4, 22], sanct: [X0 + 8, 0, -50] };
  for (const [name, [x, y, z]] of Object.entries(spots)) {
    place(x, y, z, 0, 0.12); await sleep(1.2);
    const L = [];
    for (let i = 0; i < 36; i++) { G.rig.yaw = i * Math.PI * 2 / 36; await frame(); await frame(); L.push(+(await lum()).toFixed(1)); if (i % 9 === 0) await cap(name + '_yaw' + String(i).padStart(2, '0')); }
    await log(name, 'orbit lum (10 deg steps)', L);
    const Pp = [];
    for (let i = 0; i < 12; i++) { G.rig.yaw = 0.3; G.rig.pitch = -0.5 + i * 0.13; await frame(); await frame(); Pp.push(+(await lum()).toFixed(1)); }
    await log(name, 'pitch lum (-0.5..0.93)', Pp);
    await log(name, 'pool', G.scene.children.filter((o) => o.isPointLight && o.userData.pool).map((l) => l.intensity.toFixed(2)).join(','));
  }
  // walk through the great doors (fixed camera heading), log brightness per ~6 frames
  place(X0, 0, -4, 0, 0.15); await sleep(1.0);
  const W = []; key('KeyW');
  for (let i = 0; i < 70; i++) { G.rig.yaw = 0; G.rig.pitch = 0.15; for (let k = 0; k < 5; k++) await frame();
    const l = +(await lum()).toFixed(1); W.push([+G.player.pos.z.toFixed(1), l, G.zone]); if (i % 14 === 0) await cap('door_' + String(i).padStart(2, '0')); }
  key('KeyW', false);
  await log('door walk [z, lum, zone]', W);
  await log('sun', G.scene.children.filter((o) => o.isDirectionalLight).map((l) => l.intensity.toFixed(3)).join(','), 'programs after', G.renderer.info.programs.length, 'new', G.renderer.info.programs.length - progs0);
}
