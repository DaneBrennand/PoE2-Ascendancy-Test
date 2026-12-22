// bzfix_jump: jump landings, real time (no pausing). Records the canvas (webm, 60 fps) + a per-frame per-foot trace:
// ankle (final, after IK) and the clip's animated target (F.dbgA), in the facing frame relative to the start spot,
// plus lock / step / rstep / drop flags and planterW. &jforms=h,b &jmodes=s,r
export default async function (T) {
  const { G, THREE, sleep, frame, log, key } = T; const P = G.player, W = G.world, rig = G.rig, A = G.audio;
  if (A && A.setMuted) A.setMuted(true);   // MUTED
  const Q = new URLSearchParams(location.search), forms = (Q.get('jforms') || 'h,b').split(','), modes = (Q.get('jmodes') || 's,r,rh').split(',');
  const oR = G.composer.render.bind(G.composer); let rows = null, ref = null, camQ = null;
  const fmt = (v) => { const d = v.clone().sub(ref.p); return `${d.dot(ref.f).toFixed(3)},${d.dot(ref.r).toFixed(3)},${(v.y - ref.p.y).toFixed(3)}`; };
  G.composer.render = (...a) => {
    let sv = null; if (camQ) { const c = G.camera, q = P.group.position; sv = [c.position.clone(), c.quaternion.clone()]; c.position.set(q.x + camQ.r.x * 4.6, camQ.y, q.z + camQ.r.z * 4.6); c.lookAt(q.x, camQ.y - 0.2, q.z); c.updateMatrixWorld(); }
    const out = oR(...a);
    if (sv) { G.camera.position.copy(sv[0]); G.camera.quaternion.copy(sv[1]); G.camera.updateMatrixWorld(); }
    if (rows) { const ac = P.action; let s = `${(performance.now() / 1000).toFixed(3)} ${ac ? ac.key.split('/')[1] : '-'} ${ac ? ac.t.toFixed(3) : '-'} ${P.jumpAir ? 'A' : 'g'} pw${P.planterW.toFixed(2)} ${P.planterMode}`;
      for (const sd of ['L', 'R']) { const F = P.feet[sd], an = new THREE.Vector3(); P.b[sd].ankle.getWorldPosition(an);
        s += ` ${sd}[${fmt(an)}|clip ${F.dbgA ? fmt(F.dbgA) : '-'}|${F.lock ? 'K' : '-'}${F.step ? 'S' : ''}${F.rstep ? 'R' : ''}${F.drop ? 'D' : ''} w${(F.w || 0).toFixed(2)}]`; }
      rows.push(s); }
    return out; };
  const place = () => { const yaw = Math.PI; const y = W.groundAt(-24, 37, 50).y; const p = new THREE.Vector3(-24, y, 37); const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp);
    P.pos.copy(p); P.visualY = y; P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.lock = null; P.group.position.copy(p); G.skirt.inited = false; rig.yaw = yaw + Math.PI; rig.pitch = 0.2; return p; };
  const stream = G.renderer.domElement.captureStream(60);
  const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
  for (const form of forms) {
    G.char.setHuman(form === 'h'); P.human = form === 'h'; if (G.setHumanFx) G.setHumanFx(form === 'h'); await sleep(1.5);
    for (const mode of modes) {
      const p0 = place(); await sleep(1.0);
      const f = P.facingVec().clone(); const r = new THREE.Vector3(f.z, 0, -f.x); ref = { p: p0.clone(), f, r }; camQ = { r, y: p0.y + 0.7 };
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8e6 }); const parts = []; rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); }; rec.start(500);
      rows = [];
      if (mode !== 's') { key('KeyW'); key('ShiftLeft'); await sleep(1.6); }
      key('KeyX'); await sleep(0.1); key('KeyX', false);
      if (mode === 'r') { await sleep(0.35); key('ShiftLeft', false); key('KeyW', false); }   // let go mid-air -> planted landing from a run
      if (mode === 'rh') { await sleep(1.6); key('ShiftLeft', false); key('KeyW', false); }   // run held through the landing (jump_land_run)
      await sleep(mode === 'rh' ? 1.4 : mode === 'r' ? 2.4 : 3.2);
      const tag = `${form}_${mode}`; const rr = rows; rows = null;
      await new Promise((res) => { rec.onstop = res; rec.stop(); });
      await fetch(`/cap?run=${encodeURIComponent(T.run)}&name=${tag}.webm`, { method: 'POST', body: new Blob(parts, { type: mime }) });
      await fetch(`/cap?run=${encodeURIComponent(T.run)}&name=${tag}_trace.txt`, { method: 'POST', body: rr.join('\n') });
      await log(tag, 'frames', rr.length);
    }
  }
  camQ = null; G.composer.render = oR;
}
