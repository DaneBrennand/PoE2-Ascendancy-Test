// lance_trace: Lunging Strike (dual L2 > R2) sound timeline + the game's audio output (muted speakers), bone form
// (and Berserk when ?bz=1 in the run args via T.extra is not available: the test always does bone, then Berserk).
// Three casts per form: at a dummy, into open air, into a column. Frames: gameplay + close (photo) per cast.
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, key } = T;
  const A = G.audio, ctx = A.ctx, P = G.player, rig = G.rig;
  if (ctx.state !== 'running') { await ctx.resume().catch(() => {}); await sleep(0.3); }
  const progs0 = G.renderer.info.programs.length;
  G.char.setHuman(false); P.human = false; await sleep(2.0);
  const mute = ctx.createGain(); mute.gain.value = 0; A.out.disconnect(); mute.connect(ctx.destination);
  const sp = ctx.createScriptProcessor(4096, 2, 2); const pcm = []; let pt0 = null;
  sp.onaudioprocess = (e) => { if (pt0 === null) pt0 = e.playbackTime; pcm.push([new Float32Array(e.inputBuffer.getChannelData(0)), new Float32Array(e.inputBuffer.getChannelData(1))]); };
  A.out.connect(sp); sp.connect(mute);
  A.log = []; const M = (s) => A.log.push([+ctx.currentTime.toFixed(3), '#' + s]);
  const place = (x, z, yaw, camYaw = null, pitch = 0.2) => {
    const y = G.world.groundAt(x, z, 50).y; const p = new THREE.Vector3(x, y, z);
    const dp = p.clone().sub(P.pos); rig.pivot.add(dp); rig.anchor.add(dp); if (rig.lockAim) rig.lockAim.add(dp);
    P.pos.copy(p); P.vel.set(0, 0, 0); P.yaw = yaw; P.action = null; P.group.position.copy(p); G.skirt.inited = false;
    rig.yaw = (camYaw ?? yaw) + Math.PI; rig.pitch = pitch;
  };
  const L = G.lunge;
  async function cast(tag, close) {
    if (P.stance !== 'dual') { P.trySwap(); await sleep(1.6); }
    if (G.bz.active) G.bz.timer = G.bz.DURATION;
    M(tag + '_start'); P.startAction('dual/leap'); const a = P.action; let ig = null, bl = null, end = null, ci = 0;
    const shots = [0.7, 0.8];
    for (let f = 0; f < 600; f++) {
      const t = P.action === a ? a.t : 9;
      if (ig === null && L.I > 0.01) { ig = t; M(tag + '_beam_on t=' + t.toFixed(3)); }
      if (bl === null && L.act === a && L.blasted) { bl = t; M(tag + '_detonate t=' + t.toFixed(3)); }
      if (ig !== null && end === null && L.I <= 0.003) { end = t; M(tag + '_beam_off t=' + t.toFixed(3)); }
      if (ci < shots.length && t >= shots[ci]) {
        if (close) { G.photo.enter(); const ph = document.getElementById('photo'); if (ph) ph.style.display = 'none'; const Ph = G.photo; Ph.target.copy(L.from).lerp(L.to, 0.5).setY(L.from.y); Ph.target.copy(L.from).addScaledVector(L.dir, Math.min(4, L.from.distanceTo(L.to) * 0.5)); Ph.dist = 4.5; Ph.pitch = 0.12; Ph.yaw = Math.atan2(L.dir.x, L.dir.z) + 1.35; Ph.updateCamera(); await frame(); await cap(tag + '_c' + ci); G.photo.exit(); }
        else cap(tag + '_' + ci);
        ci++;
      }
      if (t >= 1.5 && f > 10) break;
      await frame();
    }
    await sleep(2.2); M(tag + '_end');
  }
  const d0 = G.world.dummies[0].pos;
  const runForm = async (form) => {
    place(d0.x - 9, d0.z, Math.PI / 2); await sleep(1.0); await cast(form + '_dummy', false);
    place(d0.x - 9, d0.z, Math.PI / 2, Math.PI / 2 + 0.75, 0.15); await sleep(1.0); await cast(form + '_dummyside', false);
    place(d0.x - 9, d0.z + 1, -Math.PI / 2, -Math.PI / 2 + 0.5); await sleep(1.0); await cast(form + '_open', false);
    place(d0.x - 9, d0.z + 5, Math.PI, Math.PI + 0.7, 0.15); await sleep(1.0); await cast(form + '_col', false);
    place(d0.x - 9, d0.z, Math.PI / 2); await sleep(1.0); await cast(form + '_close', true);
  };
  await runForm('bone');
  await log('programs after bone', progs0, '->', G.renderer.info.programs.length);
  // Berserk
  G.bz.meter = 1; G.bz.ready = true; key('KeyV'); await sleep(0.12); key('KeyV', false);
  for (let i = 0; i < 60 && !G.bz.active; i++) await sleep(0.1);
  await sleep(2.5); if (G.bz.DURATION) G.bz.timer = G.bz.DURATION;
  await log('berserk active', G.bz.active, 'P.berserk', P.berserk);
  await runForm('bz');
  await log('programs end', progs0, '->', G.renderer.info.programs.length);
  sp.disconnect(); A.out.disconnect(); A.out.connect(ctx.destination);
  const n = pcm.reduce((a, b) => a + b[0].length, 0), w = new DataView(new ArrayBuffer(44 + n * 4));
  const s = (o, x) => { for (let i = 0; i < x.length; i++) w.setUint8(o + i, x.charCodeAt(i)); };
  s(0, 'RIFF'); w.setUint32(4, 36 + n * 4, true); s(8, 'WAVE'); s(12, 'fmt '); w.setUint32(16, 16, true); w.setUint16(20, 1, true); w.setUint16(22, 2, true);
  w.setUint32(24, ctx.sampleRate, true); w.setUint32(28, ctx.sampleRate * 4, true); w.setUint16(32, 4, true); w.setUint16(34, 16, true); s(36, 'data'); w.setUint32(40, n * 4, true);
  let o = 44, pk = 0; for (const [Lc, Rc] of pcm) for (let i = 0; i < Lc.length; i++) for (const v of [Lc[i], Rc[i]]) { pk = Math.max(pk, Math.abs(v)); w.setInt16(o, Math.max(-1, Math.min(1, v)) * 32767, true); o += 2; }
  await fetch(`/cap?run=${encodeURIComponent(T.run)}&name=audio.wav`, { method: 'POST', body: w.buffer });
  await fetch(`/cap?run=${encodeURIComponent(T.run)}&name=events.json`, { method: 'POST', body: JSON.stringify({ pcmT0: pt0, log: A.log }) });
  await log('peak dBFS', (20 * Math.log10(pk)).toFixed(2), 'drops', JSON.stringify(A.stats.drops));
}
