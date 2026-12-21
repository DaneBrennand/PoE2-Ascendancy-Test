// hitfx: what a hit looks like, per form (run id _b bone / _z Berserk / _h human): an energy wave (bone / Berserk) or a
// sword blow (human) into a wall, the floor, a training dummy and the Arbiter. The game is stepped one 60 fps frame at
// a time and frozen for each capture: the strike frame and ~0.05 / 0.13 / 0.27 / 0.5 s after it.
import { lib } from './contact2_lib.js';
export default async function (T) {
  const { G, THREE, sleep, frame, cap, log, lum } = T; const P = G.player, cx = G.fx.cx; const L = lib(T);
  const form = /_z/.test(T.run) ? 'z' : /_h/.test(T.run) ? 'h' : 'b';
  const progs0 = G.renderer.info.programs.length;
  await L.form(form); await L.stance('dual');
  let hits = 0; const wrap = (o, k) => { const f = o[k].bind(o); o[k] = (...a) => { hits++; return f(...a); }; };
  wrap(cx, 'explode'); wrap(cx, 'sectionBurst'); wrap(cx, 'hit'); if (G.fx.van) wrap(G.fx.van, 'hit'); wrap(G.fx, 'hitSpark'); if (G.contact) wrap(G.contact, 'strike');
  const seq = async (tag, launch) => {
    L.hold(true); const h0 = hits; await launch();
    let f = 0; for (; f < 240 && hits === h0; f++) await L.step();
    const ls = [];
    for (const [k, s] of [[0, 0], [1, 3], [2, 5], [3, 8], [4, 14]].map((x) => x)) { await L.step(s); await frame(); ls.push(+(await lum()).toFixed(1)); await cap(`${form}_${tag}_${k}`); }
    await log(tag, 'impact after frames', f, 'hit', hits > h0, 'lum', JSON.stringify(ls));
    L.hold(false); await sleep(1.2);
  };
  const wave = (o = {}) => () => cx.wave(P, { scale: 1.0, power: 1.2, ...o });
  const swing = (move) => () => P.startAction(move);
  // wall: the ruin's south face 4 m ahead
  L.tp(11, 40.6, Math.PI, Math.PI / 2 + 0.45, 0.15, 5.0); await sleep(0.8);
  await seq('wall', form === 'h' ? (() => { L.tp(11, 37.2, Math.PI, Math.PI / 2 + 0.45, 0.15, 4.2); return P.startAction('dual/light_a'); }) : wave());
  // floor: a crescent standing on edge, low enough that its lower sections run into the paving
  L.tp(-24, 30, 0, Math.PI - 0.9, 0.3, 5.0); await sleep(0.8);
  await seq('floor', form === 'h' ? swing('gs/lacerate') : wave({ along: new THREE.Vector3(0, 1, 0), origin: P.pos.clone().add(new THREE.Vector3(0, 0.95, 0.6)) }));
  // training dummy, 3.5 m ahead (human: a sword blow at 1.6 m)
  const d0 = G.world.dummies.find((d) => !d.isBoss).pos;
  const dd = form === 'h' ? 1.6 : 3.5;
  L.tp(d0.x - dd, d0.z, Math.PI / 2, Math.PI / 2 + Math.PI - 0.6, 0.15, 4.4); await sleep(0.8);
  await seq('dummy', form === 'h' ? swing('dual/light_a') : wave({ origin: P.pos.clone().add(new THREE.Vector3(0.6, 1.25, 0)) }));
  // the Arbiter (frozen), 4 m ahead
  G.startWarp(); for (let i = 0; i < 40 && !(G.arena.active && +document.getElementById('veil').style.opacity < 0.05); i++) await sleep(0.5);
  await sleep(1.0);
  const B = G.boss; if (B) {
    const bp = B.target ? B.target.pos : B.pos; B.update = () => {};
    const dx = P.pos.x - bp.x, dz = P.pos.z - bp.z, l = Math.hypot(dx, dz) || 1, dist = form === 'h' ? 2.0 : 4.5;
    const x = bp.x + dx / l * dist, z = bp.z + dz / l * dist, yaw = Math.atan2(bp.x - x, bp.z - z);
    L.tp(x, z, yaw, yaw + Math.PI - 0.6, 0.15, 5.0); await sleep(0.8);
    await seq('boss', form === 'h' ? swing('dual/light_a') : wave({ origin: P.pos.clone().add(new THREE.Vector3(Math.sin(yaw) * 0.6, 1.5, Math.cos(yaw) * 0.6)) }));
  }
  await log('programs', progs0, '->', G.renderer.info.programs.length);
}
