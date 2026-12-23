// cursor_cam (01:07): isometric keyboard + mouse - Tab / middle click no longer lock on; a middle drag turns / tilts the
// camera; the arrow hides on the gamepad (html.nocur)
export default async function (T) {
  const { G, sleep, frame, log, key } = T; const I = G.input, R = G.rig, P = G.player;
  if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  await sleep(1.5); if (R.mode !== 'iso') R.toggleMode(); I.device = 'kbm'; I.cursorSeen = true; await sleep(0.5);
  await log('cursorMode ' + I.cursorMode + ' photo ' + G.photo.on);
  const d = G.world.dummies[0]; P.pos.copy(d.pos).add(new T.THREE.Vector3(0, 0, 3)); await sleep(0.3);
  key('Tab'); await sleep(0.1); key('Tab', false); await sleep(0.2); await log('Tab lock -> ' + !!P.lock);
  const y0 = R.isoYaw, p0 = R.isoPitch ?? 0.68;
  I.mouseBtn.add(1); for (let i = 0; i < 20; i++) { dispatchEvent(new MouseEvent('mousemove', { clientX: I.cx + 8, clientY: I.cy + 3 })); await frame(); }
  I.mouseBtn.delete(1); await sleep(0.3);
  await log('drag: isoYaw ' + (R.isoYaw - y0).toFixed(2) + ' isoPitch ' + ((R.isoPitch ?? 0.68) - p0).toFixed(2) + ' lock ' + !!P.lock);
  I.device = 'pad'; await frame(); await frame(); await log('pad nocur ' + document.documentElement.classList.contains('nocur') + ' cursorMode ' + I.cursorMode);
  I.device = 'kbm'; await frame(); await frame(); await log('kbm nocur ' + document.documentElement.classList.contains('nocur') + ' cursorMode ' + I.cursorMode);
  R.toggleMode(); await sleep(0.3); await log('third: cursorMode ' + I.cursorMode + ' photo ' + G.photo.on);
}
