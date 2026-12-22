// X skill (pad X / key R) - replaces the old Blade Buff (bladebuff.js stays in the tree, unused). Cast on the same war-cry
// clip (moves.js */buff, cast at buffAt = the arms flung open):
//   (xnova2 22:37) both use the Ascension nova's full layered treatment at this size: the defined blade rim, its own set of
//   ghostflame wake ribbons (corruption.js gfMini, same program; red ramp for the Berserk twin), dense caustic streams + rolling
//   mist + embers off the whole rim (distance LOD), heat shimmer, the cracked floor burst, burst spokes / outflow threads, light + lens flash
//   bone form  -> a SMALL ghostflame nova: the transform nova's blade ring (corruption.js novaRing, second mesh, same
//                 program) in the Ascension's cyan, ~6 m reach instead of 22, thinner, faster to fade; a light frost burst
//   Berserk    -> the same small nova in the Berserk red
//   human form -> WAR CRY: a physical force blast (no element, no glow): a screen-space refraction shock (radialburst.js),
//                 fine rock dust driven out along the floor in a ring (gpuparticles kind 4.03 fine grains), a small shake,
//                 a shove + flinch on whatever is near (token damage), then stamina recovers faster for WARCRY_DUR s.
// Both novas hit / knock back through world.hitTarget ('nova'), like the big one. Nothing here creates a shader program.
import * as THREE from 'three';
import { ELEMENT } from './theme.js';

export const XS = { NOVA_CD: 3.0, WARCRY_CD: 12, WARCRY_DUR: 7, WARCRY_REGEN: 1.75, WARCRY_R: 4.5 };
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const _v = new THREE.Vector3();

export class XSkill {
  constructor(fx) { this.fx = fx; this.cd = 0; this.cdMax = 1; this.wcT = 0; this.log = []; }
  ready() { return this.cd <= 0; }
  cast(player) {
    if (player.human) this.warcry(player); else this.nova(player, !!player.berserk);
  }
  nova(player, red) {
    const cx = this.fx.cx, gp = this.fx.gp, W = player.world; if (!cx) return;
    const p = player.pos, g = W ? W.groundAt(p.x, p.z, p.y + 0.5).y : p.y - 1.1;
    const c = new THREE.Vector3(p.x, g + 0.9, p.z);
    cx.hitLog = this.log;
    const S = cx.novaRing(c, player, g, { red, Rmax: 6.5, speed: 12, thick: 0.55, dens: 0.6, dmg: 70, push: 6, xp: 0.45 });
    const ef = ELEMENT.force, fr = gp ? gp.forceRed : null; ELEMENT.force = red; if (gp) gp.forceRed = red;
    try {
      if (cx.scorchField) cx.scorchField.addBurst(new THREE.Vector3(c.x, g, c.z), { radius: 2.0, frost: !red, heat: 0.75, life: 0.55, speed: 12 });   // the cracked burst at the feet (Ascension nova's at this scale)
      cx.miniBurst(c, g, red, player);   // (xnova2) the Ascension nova's launch layers scaled: spokes, outflow threads, mist / shadow shed, lit floor + lens flash
      if (gp) {
        gp.flowBurst(c, 260, 3.6, 0.5, { ring: true, radius: 0.3, size: 0.0024, kind: 20.6, per: 8 });   // (nova3) a ring of fine flame shed with the blade (was a crackle ring with tails: read as 'hair')
        if (!red) gp.flowBurst(c.clone().setY(g + 0.15), 320, 1.6, 0.9, { radius: 0.4, size: 0.003, kind: 20.45, per: 10 });   // fine frost mist rolled off the body
      }
    } finally { ELEMENT.force = ef; if (gp) gp.forceRed = fr; }
    this.fx.addShake(0.16); this.fx.hitstop = Math.max(this.fx.hitstop || 0, 0.04);
    if (player.input && player.input.rumble) player.input.rumble(0.7, 0.6, 220);
    this.cd = this.cdMax = XS.NOVA_CD;
    this.log.push({ t: +(performance.now() / 1000).toFixed(2), cast: red ? 'nova_bz' : 'nova_bone', R: S.Rmax });
  }
  warcry(player) {
    const gp = this.fx.gp, W = player.world;
    const p = player.pos, g = W ? W.groundAt(p.x, p.z, p.y + 0.5).y : p.y - 1.1;
    if (window.GAME && window.GAME.radialBurst) window.GAME.radialBurst(0.42, 0.5);   // the refraction shock pushing the picture outward (compiled at load)
    this.fx.addShake(0.22); this.fx.hitstop = Math.max(this.fx.hitstop || 0, 0.05);
    if (player.input && player.input.rumble) player.input.rumble(0.9, 0.7, 300);
    if (gp) {   // rock dust (fine grains, 4.03) driven out along the floor in a ring: clusters, so the curl field threads them into streams
      const fr = gp.forceRed; gp.forceRed = null;
      const ns = [Math.random() * 6.28, Math.random() * 6.28];
      for (let k = 0; k < 260; k++) {
        const a = Math.random() * Math.PI * 2, st = 0.5 + 0.5 * Math.sin(a * 7 + ns[0] + Math.sin(a * 3 + ns[1]) * 1.5);   // denser filaments, gaps between
        if (Math.random() > 0.25 + 0.75 * st) continue;
        const dir = _v.set(Math.sin(a), 0, Math.cos(a)).clone(), r = 0.35 + Math.random() * 0.5, sp = 3.2 + Math.random() * 3.2;
        const cx = p.x + dir.x * r, cz = p.z + dir.z * r, cy = g + 0.03 + Math.pow(Math.random(), 2) * 0.35, life = 0.7 + Math.random() * 0.6;
        const v = dir.clone().multiplyScalar(sp).add(new THREE.Vector3(0, 0.15 + Math.random() * 0.4, 0));
        for (let m = 0; m < 14; m++) gp.emit(new THREE.Vector3(cx + rnd(0.08), cy + rnd(0.04), cz + rnd(0.08)), v.clone().add(new THREE.Vector3(rnd(0.3), rnd(0.12), rnd(0.3))), life * (0.8 + Math.random() * 0.4), 4.03, 0.008 + Math.random() * 0.007);
      }
      gp.forceRed = fr;
    }
    // the force: a shove and a flinch on what is near (token damage - it is a shout, not an attack)
    if (W) for (const d of W.dummies) {
      if (d.dead) continue;
      const dx = d.pos.x - p.x, dz = d.pos.z - p.z, dist = Math.hypot(dx, dz); if (dist > XS.WARCRY_R) continue;
      const f = 1 - dist / XS.WARCRY_R;
      W.hitTarget(d, Math.round(4 + 8 * f), d.pos, 'blast', player);
      if (d.wobV) { d.wobV.x += dx / (dist + 0.1) * 9 * f; d.wobV.y += dz / (dist + 0.1) * 9 * f; }
      this.log.push({ t: +(performance.now() / 1000).toFixed(2), warcryHit: d.isBoss ? 'boss' : 'dummy', dist: +dist.toFixed(2) });
    }
    this.wcT = XS.WARCRY_DUR;
    this.cd = this.cdMax = XS.WARCRY_CD;
    this.log.push({ t: +(performance.now() / 1000).toFixed(2), cast: 'warcry' });
  }
  update(dt, player) {
    this.cd = Math.max(0, this.cd - dt); this.wcT = Math.max(0, this.wcT - dt);
    if (player.human === false) this.wcT = 0;   // the boost belongs to the human form (ascending ends it)
    player.warcryT = this.wcT;
    // HUD X slot level line: the War Cry's remaining boost while it runs, otherwise the cooldown draining
    player.xFrac = this.wcT > 0 ? this.wcT / XS.WARCRY_DUR : this.cd > 0 ? this.cd / this.cdMax : 0;
  }
}
