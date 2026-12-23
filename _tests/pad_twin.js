// pad_twin (01:58): the gamepad in the isometric camera = twin-stick. A fake XInput pad: right stick to the screen's
// right -> the character faces screen-right (and turns its layered way); R3 toggles the right stick to camera control
// (it then turns the camera, not the aim); R3 never locks on here.
export default async function (T) {
  const { G, THREE, sleep, frame, log } = T; const P = G.player, I = G.input, R = G.rig;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const pad = { connected: true, id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  navigator.getGamepads = () => [pad];
  await sleep(1.5); if (R.mode !== 'iso') R.toggleMode();
  const d = G.world.dummies[0]; P.pos.copy(d.pos).add(new THREE.Vector3(0, 0, 3)); P.pos.y = G.world.groundAt(P.pos.x, P.pos.z, 50).y;
  pad.axes[0] = 0.3; await sleep(0.1); pad.axes[0] = 0; await sleep(0.8);   // (wakes the pad as the active device)
  const deg = (x) => Math.round(x * 180 / Math.PI); const ad = (a, b) => ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  const camR = () => { const f = new THREE.Vector3(); G.camera.getWorldDirection(f); return Math.atan2(-f.z, f.x); };   // screen-right heading
  const rep = async (lab) => { const A = P.aimT || {}; await log(`${lab}: device ${I.device} padIso ${I.padIso} pan ${I.padPan} aim ${!!P.aim} yaw-vs-screenRight ${deg(ad(camR(), P.yaw))} head ${deg(A.head || 0)} spine ${deg(A.spine || 0)} piv ${A.piv ? 1 : 0} lock ${!!P.lock} isoYaw ${R.isoYaw.toFixed(2)}`); };
  await rep('start');
  pad.axes[2] = 1; for (const t of [0.1, 0.3, 0.6, 1.2]) { await sleep(t === 0.1 ? 0.1 : t - [0.1, 0.3, 0.6, 1.2][[0.1, 0.3, 0.6, 1.2].indexOf(t) - 1]); await rep('stick right ' + t + 's'); }
  pad.axes[2] = 0; pad.axes[3] = 1; await sleep(1.2); await rep('stick down (toward camera) 1.2s');
  pad.axes[3] = 0; await sleep(0.2); await rep('released 0.2s'); await sleep(0.5); await rep('released 0.7s');
  // R3: camera control
  pad.buttons[11] = { pressed: true, value: 1 }; await sleep(0.1); pad.buttons[11] = { pressed: false, value: 0 }; await sleep(0.2);
  const y0 = R.isoYaw; pad.axes[2] = 1; await sleep(0.8); pad.axes[2] = 0; await sleep(0.2); await rep('pan mode, stick right 0.8s (camera turned ' + (R.isoYaw - y0).toFixed(2) + ')');
  pad.buttons[11] = { pressed: true, value: 1 }; await sleep(0.1); pad.buttons[11] = { pressed: false, value: 0 }; await sleep(0.2); await rep('R3 again');
  // walk with aim (strafe)
  pad.axes[2] = 1; pad.axes[1] = -1; await sleep(1.0); await rep('walk up + aim right'); pad.axes[1] = 0; pad.axes[2] = 0; await sleep(0.6);
}
