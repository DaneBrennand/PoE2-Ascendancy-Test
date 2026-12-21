// boot_cam: per-frame log while walking forward / strafing (no readbacks): the game's dt, player position, camera
// position + angles, pivot - to see whether the camera (and so the whole world on screen) moves smoothly
export default async function (T) {
  const { G, sleep, log, key } = T;
  await sleep(1.5);
  const P = new URLSearchParams(location.search); const k = P.get('k') || 'KeyW';
  const rows = []; const e = new (G.camera.rotation.constructor)();
  const rec = () => { const c = G.camera; e.setFromQuaternion(c.quaternion, 'YXZ'); const p = G.player.pos, v = G.rig.pivot;
    rows.push([+(1000 / 60 / G.mblur.scale).toFixed(1), ...[p.x, p.y, p.z, c.position.x, c.position.y, c.position.z, v.x, v.y, v.z].map((x) => +x.toFixed(4)), +(e.y * 57.2958).toFixed(3), +(e.x * 57.2958).toFixed(3)]);
    if (rows.length < 400) window.__afterRender = rec; else window.__afterRender = null; };
  key(k); window.__afterRender = rec; await sleep(3.0); key(k, false); await sleep(1.0); window.__afterRender = null;
  await log('cols dt_ms, px,py,pz, cx,cy,cz, pivx,pivy,pivz, yaw, pitch');
  for (let i = 0; i < rows.length; i += 40) await log(rows.slice(i, i + 40).map((r) => r.join(',')).join('\n'));
}
