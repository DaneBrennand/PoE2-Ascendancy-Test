// contact2 recoil: a head-on wall strike stepped one simulated frame at a time (every frame captured, ~0.6 s around
// the impact) - twin blades (run id _t) or greatsword (_g); logs blade tip / hand motion and foot drift per frame
import { lib } from './contact2_lib.js';
export default async function (T) {
  const { G, THREE, sleep, cap, log } = T; const P = G.player, C = G.contact; const L = lib(T);
  const gs = /_g/.test(T.run); C.noHold = /nohold/.test(T.run); const form = /_z/.test(T.run) ? 'z' : 'b';
  await L.form(form); await L.stance(gs ? 'gs' : 'dual');
  L.tp(11, 37.2, Math.PI, Math.PI + Math.PI / 2 + 0.25, 0.12, 3.4); await sleep(0.8);
  L.hold(true); const n0 = C.count; P.startAction(gs ? 'gs/light_a' : 'dual/light_a'); const a = P.action;
  const rows = []; let hitAt = -1, k = 0;
  const v3 = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
  for (let i = 0; i < 400 && P.action === a; i++) {
    await L.step();
    const tip = G.weapons.bladeSamples(2)[0].pts[1], hand = v3(gs ? G.weapons.handR : G.weapons.handR), la = v3(P.b.L.ankle), ra = v3(P.b.R.ankle);
    rows.push({ t: +a.t.toFixed(3), tip: tip.toArray().map((x) => +x.toFixed(3)), hand: hand.toArray().map((x) => +x.toFixed(3)), la: la.toArray().map((x) => +x.toFixed(3)), ra: ra.toArray().map((x) => +x.toFixed(3)), drag: +(P.clipDrag ?? 1).toFixed(2), rec: C.recoil ? +C.recoil.t.toFixed(3) : -1 });
    if (hitAt < 0 && C.count > n0) hitAt = rows.length - 1;
    const rel = hitAt < 0 ? -1 : rows.length - 1 - hitAt;
    if ((hitAt < 0 && a.t > (a.mv.hits[0][0] - 0.12)) || (rel >= 0 && rel < 30)) { await cap(`r_${gs ? 'g' : 't'}_${String(k).padStart(2, '0')}`); k++; }
    if (rel >= 40) break;
  }
  L.hold(false);
  await log('hitAt', hitAt, 'contact', JSON.stringify(C.log.slice(-1)));
  await log('rows', JSON.stringify(rows));
}
