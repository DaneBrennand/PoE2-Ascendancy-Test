// perf_upl (perf pass): which geometry attributes are re-uploaded every frame, and how many bytes (the profile shows
// ~12% of the frame in bufferSubData inside RenderPass). Tracks attribute .version changes per object per frame.
import { helpers } from './perf2_lib.js';
export default async function (T) {
  const { G, sleep, frame, log } = T; if (G.audio && G.audio.setMuted) G.audio.setMuted(true);
  const H = helpers(T), Pl = G.player; G.combat.grace = 99;
  const gl = G.renderer.getContext(); const bs = gl.bufferSubData.bind(gl), bd = gl.bufferData.bind(gl); let nBS = 0, bBS = 0, nBD = 0, bBD = 0;
  gl.bufferSubData = function (t, o, d, so, len) { nBS++; bBS += len ? len * (d.BYTES_PER_ELEMENT || 1) : (d.byteLength || 0); return bs(t, o, d, so, len); };
  gl.bufferData = function (t, d, u) { nBD++; bBD += (d && d.byteLength) || 0; return bd(t, d, u); };
  const ts = gl.texSubImage2D.bind(gl); let nTS = 0, bTS = 0; gl.texSubImage2D = function (...a) { nTS++; const d = a[a.length - 1]; if (d && d.byteLength) bTS += d.byteLength; else if (a.length > 6 && typeof a[4] === 'number') bTS += a[4] * a[5] * 4; return ts(...a); };
  const ti = gl.texImage2D.bind(gl); let nTI = 0, bTI = 0; gl.texImage2D = function (...a) { nTI++; const d = a[a.length - 1]; if (d && d.byteLength) bTI += d.byteLength; return ti(...a); };
  const name = (o) => { const p = []; let x = o; while (x && p.length < 4) { p.push((x.name || x.type) + (x.material && x.material.type ? '[' + (x.material.name || x.material.type) + ']' : '')); x = x.parent; } return p.join('<'); };
  const scan = async (tag, secs, during) => {
    const last = new Map(), acc = new Map(); let F = 0; nBS = bBS = nBD = bBD = nTS = bTS = nTI = bTI = 0;
    const end = performance.now() + secs * 1000;
    while (performance.now() < end) { if (during) during(); await frame(); F++;
      G.scene.traverse((o) => { const g = o.geometry; const at = []; if (g && g.attributes) for (const k in g.attributes) at.push([k, g.attributes[k]]);
        if (o.isInstancedMesh) { at.push(['instanceMatrix', o.instanceMatrix]); if (o.instanceColor) at.push(['instanceColor', o.instanceColor]); }
        for (const [k, a] of at) { const key = a; const v = a.version; const pv = last.get(key); last.set(key, v); if (pv === undefined || pv === v) continue;
          const bytes = a.array.byteLength; const rng = (a.updateRanges && a.updateRanges.length) ? a.updateRanges.reduce((s, r) => s + r.count, 0) * a.array.BYTES_PER_ELEMENT : bytes;
          const id = name(o) + ' .' + k + (o.visible ? '' : ' (hidden)'); const e = acc.get(id) || { n: 0, b: 0, full: bytes }; e.n++; e.b += rng; acc.set(id, e); } }); }
    await log(`UPL ${tag} frames ${F} bufferSubData ${(nBS / F).toFixed(1)}/f ${(bBS / F / 1024).toFixed(1)}KB/f  bufferData ${(nBD / F).toFixed(1)}/f ${(bBD / F / 1024).toFixed(1)}KB/f  texSub ${(nTS / F).toFixed(1)}/f ${(bTS / F / 1024).toFixed(1)}KB/f  texImage ${(nTI / F).toFixed(1)}/f ${(bTI / F / 1024).toFixed(1)}KB/f`);
    for (const [id, e] of [...acc].sort((a, b) => b[1].b - a[1].b).slice(0, 22)) await log(`  ${(e.b / F / 1024).toFixed(1).padStart(7)} KB/f  ${(e.n / F).toFixed(2)}x  full ${(e.full / 1024).toFixed(0)}KB  ${id}`);
  };
  await sleep(3);
  {   // census: objects per top-level scene child, how many auto-update, how many actually moved in 3 s
    const snap = new Map(); G.scene.traverse((o) => snap.set(o, o.matrixWorld.elements.slice()));
    for (let i = 0; i < 180; i++) { H.orbit(); await frame(); }
    const top = new Map(); let tot = 0, tAuto = 0, tMoved = 0;
    for (const c of G.scene.children) { let n = 0, au = 0, mv = 0, mesh = 0; c.traverse((o) => { n++; if (o.matrixAutoUpdate) au++; if (o.isMesh || o.isPoints || o.isLine) mesh++; const a = snap.get(o); if (!a) { mv++; return; } const e = o.matrixWorld.elements; for (let k = 0; k < 16; k++) if (Math.abs(a[k] - e[k]) > 1e-6) { mv++; break; } });
      const id = (c.name || c.type) + '#' + c.id; top.set(id, [n, au, mv, mesh]); tot += n; tAuto += au; tMoved += mv; }
    await log(`CENSUS objects ${tot} autoUpdate ${tAuto} moved ${tMoved}`);
    for (const [id, [n, au, mv, me]] of [...top].sort((a, b) => b[1][0] - a[1][0]).slice(0, 25)) await log(`  ${String(n).padStart(6)} obj ${String(au).padStart(6)} auto ${String(mv).padStart(6)} moved ${String(me).padStart(5)} drawables  ${id}`);
  }
  await scan('hub_idle', 3, H.orbit);
  G.char.setHuman(false); Pl.human = false; await sleep(1.5);
  await scan('bone_swings', 3, H.attackSpam(3));
  G.bz.meter = 1; G.bz.ready = true; await sleep(0.5); Pl.startAction(Pl.stance + '/berserk', { blendIn: 0.15 }); await sleep(4.5); G.bz.timer = 30;
  await scan('bz_swings', 3, () => { G.bz.timer = 30; H.attackSpam(3)(); });
}
