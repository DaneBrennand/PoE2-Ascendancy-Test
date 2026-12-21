// light: fine camera sweeps (2 deg yaw, small pitch steps) measuring the DISTANT part of the frame (top 45%),
// SSCS on vs off and GTAO on vs off, to find any view-dependent brightness pops
export default async function (T) {
  const { G, frame, sleep, cap, log } = T;
  const X0 = G.MAP.X0;
  const place = (x, y, z, yaw, pitch) => { const P = G.player; const g = G.world.groundAt(x, z, y + 1.5); const yy = g ? g.y : y;
    P.pos.set(x, yy, z); P.vel.set(0, 0, 0); P.group.position.copy(P.pos); G.rig.pivot.set(x, yy + 1.82, z); G.rig.anchor.set(x, yy + 1.82, z); G.rig.yaw = yaw; G.rig.pitch = pitch; G.updateZone(0, true); };
  const top = () => new Promise((res) => { window.__afterRender = () => { window.__afterRender = null;
    const gl = G.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, y0 = Math.floor(h * 0.55), hh = h - y0, px = new Uint8Array(w * hh * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, y0, w, hh, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let s = 0, n = 0; for (let i = 0; i < px.length; i += 4 * 53) { s += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; n++; } res(+(s / n).toFixed(1)); }; });
  const gt = G.composer.passes.find((p) => p.constructor.name === 'GTAOPass');
  const sweep = async (tag) => { const Y = [], P = [];
    for (let i = 0; i < 30; i++) { G.rig.yaw = -0.5 + i * 2 * Math.PI / 180; G.rig.pitch = 0.05; await frame(); await frame(); Y.push(await top()); }
    for (let i = 0; i < 20; i++) { G.rig.yaw = 0; G.rig.pitch = -0.3 + i * 0.03; await frame(); await frame(); P.push(await top()); }
    await log(tag, 'yaw', Y); await log(tag, 'pitch', P); };
  for (const [name, v] of Object.entries({ test: [X0 - 50, -6.4, 40], appr: [X0 + 6, -6.4, 24], sanct: [X0, 0, -40] })) {
    place(v[0], v[1], v[2], 0, 0.05); await sleep(0.8); await cap(name);
    await sweep(name + ' base');
    G.sscsPass.enabled = false; G.SSCS.uSSCSOn.value = 0; await sweep(name + ' noSSCS'); G.sscsPass.enabled = true; G.SSCS.uSSCSOn.value = 1;
    gt.enabled = false; await sweep(name + ' noGTAO'); gt.enabled = true;
  }
}
