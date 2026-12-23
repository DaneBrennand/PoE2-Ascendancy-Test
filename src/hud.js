// Dark-fantasy HUD: the ornate player frame at the bottom (skill slots with live input prompts, the liquid Berserk +
// stun bars, Berserk lights the frame up red), the health / energy shield globe (left) and mana / spirit globe (right) and the boss frame at the top (hudframe.js), World Splitter charge tiers,
// quiet notices, the help overlay, the debug panel and the lock-on reticle.
import { PlayerHUD, BossHUD, GlobeHUD } from './hudframe.js';

const GLYPH = {
  xbox: { arena: 'D←', light: 'RB', heavy: 'RT', dodge: 'B', swap: 'Y', lock: 'R3', skill: 'LT', guard: 'LB', jump: 'A', buff: 'X', move: 'LS', look: 'RS', help: '☰', debug: 'D→', cam: 'D↓', berserk: 'D↑', slow: '⧉' },
  ps: { arena: 'D←', light: 'R1', heavy: 'R2', dodge: '○', swap: '△', lock: 'R3', skill: 'L2', guard: 'L1', jump: '✕', buff: '□', move: 'L', look: 'R', help: 'OPT', debug: 'D→', cam: 'D↓', berserk: 'D↑', slow: 'CREATE' },
  kbm: { arena: 'B', light: 'LMB', heavy: 'RMB', dodge: 'SPACE', swap: 'F', lock: 'TAB', skill: 'E', guard: 'Q', jump: 'X', buff: 'R', move: 'WASD', look: 'MOUSE', help: 'H', debug: '~', cam: 'C', berserk: 'V', sprint: 'SHIFT', walk: 'CTRL', slow: 'P', mblur: 'M', photo: 'ESC', dview: 'F4' },
};
const FACE_COL = { xbox: { A: '#5fae3e', B: '#c8392b', X: '#2f6fd1', Y: '#d8a72a' }, ps: { '✕': '#7d9ad8', '□': '#d57ab4', '○': '#d6574a', '△': '#4fb39c' } };

function glyph(dev, act) {
  const g = GLYPH[dev][act] || act; const col = (FACE_COL[dev] || {})[g];
  const cls = dev === 'kbm' ? 'key' : (col ? 'face' : 'shoulder');
  return `<span class="g ${cls}" ${col ? `style="--c:${col}"` : ''}>${g}</span>`;
}

export class HUD {
  constructor(root) {
    this.root = root; this.dev = null; this.lastStance = null; this.lastBz = null; this.showHelp = false; this.showDebug = false; this.bz = null;
    root.innerHTML = `
      <div id="charge"><div class="pips"><i></i><i></i><i></i></div><div id="charge-label">World Splitter</div></div>
      <div id="toast"></div>
      <div id="help"></div>
      <div id="debug"></div>
      <div id="lockmark"></div>`;
    this.el = (id) => root.querySelector('#' + id);
    this.toastT = 0;
    this.frame = new PlayerHUD(root); this.boss = new BossHUD(root); this.hpGlobe = new GlobeHUD(root, 'hp'); this.mpGlobe = new GlobeHUD(root, 'mp');
    this.combat = null;   // set by main (health, mana, shield, stun, the boss)
    const q = new URLSearchParams(location.search); this.prParam = q.has('hudpr') ? +q.get('hudpr') : q.has('pr') ? +q.get('pr') : 0;
  }
  get pr() { return this.prParam || devicePixelRatio || 1; }
  // quiet notices above the bar (the game's own effects carry the big moments)
  // (user 17:00) no text pops up in game ('Greatsword only', camera / mode notices...): toasts are switched off
  toast(msg, t = 1.6) { }
  // (user 17:09) the camera-mode notice stays (the only one), shown higher - clear of the HUD
  notice(msg, t = 1.6) {
    const e = this.el('toast'); e.innerHTML = msg; e.style.bottom = '30vh';
    e.style.opacity = 1; this.toastT = t;
  }
  keymapHTML(dev, stance) {
    const rows = [
      ['light', 'Light Attack', 'chain for combos'], ['heavy', 'Dashing Thrust', 'press again: 2nd thrust'],
      ['guard', 'Ready Stance', 'hold · move & turn'], ['skill', 'Sword Arts', 'hold'],
      ['dodge', 'Roll / Backstep', 'hold: sprint'], ['swap', 'Weapon Swap', ''], ['lock', 'Lock On', ''],
      ['jump', 'Jump', ''], ['buff', 'War Cry / Nova', 'health / frost / blood'],
    ];
    let h = rows.map(([a, n, s]) => `<div class="row">${glyph(dev, a)}<span class="n">${n}</span>${s ? `<span class="s">${s}</span>` : ''}</div>`).join('');
    if (dev === 'kbm') h += `<div class="row">${glyph(dev, 'sprint')}<span class="n">Sprint</span></div><div class="row">${glyph(dev, 'walk')}<span class="n">Walk</span><span class="s">Caps: toggle</span></div>`;
    h += this.human ? `<div class="row">${glyph(dev, 'berserk')}<span class="n">Ascend</span><span class="s">tap: become the bone Ascendancy</span></div>`
      : `<div class="row">${glyph(dev, 'berserk')}<span class="n">Berserk</span><span class="s">tap: transform</span></div>`;
    h += `<div class="row dim">${glyph(dev, 'cam')}<span class="n">Camera: third-person / isometric</span><span class="s">hold in isometric: zoom</span></div>`;
    h += `<div class="row dim">${glyph(dev, 'arena')}<span class="n">Warp: test area ⇄ Sanctum</span></div>`;
    h += `<div class="row dim">${glyph(dev, 'help')}<span class="n">Controls</span>${glyph(dev, 'debug')}<span class="n">Debug</span></div>`;
    return h;
  }
  helpHTML(dev) {
    const d = dev === 'kbm' ? 'kbm' : dev;
    const L = (a) => glyph(d, a);
    return `<h1>SLAYER</h1><h2>Controls — ${dev === 'kbm' ? 'Keyboard & Mouse' : dev === 'ps' ? 'PlayStation' : 'Xbox'}</h2>
      <div class="cols"><div>
        <h3>Movement</h3>
        <p>${L('move')} Move (tilt for walk / run)</p><p>${L('look')} Camera</p>
        <p>${L('dodge')} tap: Roll (direction) / Backstep (neutral) · in Berserk: Dash attack (forward / back / strafe when locked on)</p><p>${L('dodge')} hold: Sprint ${d === 'kbm' ? '(or ' + L('sprint') + ')' : ''}</p>
        <p>${L('lock')} Lock on to training posts — strafing locomotion</p>
        <p>${L('jump')} Jump</p>
        <h3>Stances</h3>
        <p>${L('swap')} Weapon Swap: twin blades ↔ greatsword. Works mid-movement and between combo hits.</p>
        <p>${L('buff')} War Cry (human form: a force blast that quickens health recovery) / Nova (bone form: a frost ghostflame nova, Berserk: a blood-red nova)</p>
        <h3>Utility</h3>
        <p>${L('cam')} Camera: third-person / isometric${d === 'kbm' ? ' (or ↓)' : ''} — hold in isometric to zoom in / out</p>
        <p>${L('arena')} Warp: test area ⇄ Boss Sanctum${d === 'kbm' ? ' (or ←)' : ''}</p>
        <p>${L('debug')} Debug panel${d === 'kbm' ? ' (or →, \`) · ' + L('dview') + ' debug views' : ''}</p>
        <p>${L('slow')} Slow motion${d === 'kbm' ? ' · ' + L('mblur') + ' Motion blur · ' + L('photo') + ' Photo mode' : ''}</p>
      </div><div>
        <h3>Combat</h3>
        <p>${L('light')} Light chain (alternating swings)</p>
        <p>${L('heavy')} Dashing Thrust (press again for the 2nd thrust)</p>
        <p>Roll → ${L('light')} Roll attack · Roll → ${L('heavy')} Lacerate</p>
        <p>Backstep → ${L('light')} Upward Strikes · Backstep → ${L('heavy')} Lacerate</p>
        <p>Sprint → ${L('light')} Leaping strike · Sprint → ${L('heavy')} Engage</p>
        <h3>Arts — hold ${L('skill')}</h3>
        <p>${L('skill')} + ${L('light')} Execute · ${L('skill')} + ${L('heavy')} Lunging Strike (twin) / <b>World Splitter</b> (greatsword: hold to charge)</p>
        <h3>Ascend — ${L('berserk')}${d === 'kbm' ? ' (or ↑)' : ''}</h3>
        <p>In human form: burn away the flesh and rise as the bone Ascendancy. The same button is Berserk from then on.</p>
        <h3>Berserk — ${L('berserk')}${d === 'kbm' ? ' (or ↑)' : ''}</h3>
        <p>Swing ten times in bone form to unlock it (the skull's eyes flare red). The beast burns for ten seconds, then recedes in a blood-red nova.</p>
        <h3>Ready Stance — hold ${L('guard')}</h3>
        <p>Move and turn while holding. ${L('light')} Readied Dash · ${L('heavy')} Unleash. Readied attacks return to the stance.</p>
      </div></div><p class="close">press ${L('help')} to close</p>`;
  }
  update(dt, player, input, debugInfo) {
    const dev = input.device === 'pad' ? input.padType : 'kbm';
    const bzOn = !!(this.bz && this.bz.active);
    if (dev !== this.dev || !!player.human !== this.human) { this.dev = dev; this.human = !!player.human; this.el('help').innerHTML = this.helpHTML(dev); if (this.keymapRefresh) this.keymapRefresh(); }
    // charge
    const a = player.action; const ch = this.el('charge');
    if (a && a.charge && !a.charge.released && a.t >= a.mv.charge.holdAt - 0.05) {
      ch.classList.add('on'); const pips = ch.querySelectorAll('i'); pips.forEach((p, i) => p.classList.toggle('lit', i <= a.charge.tier));
      ch.style.setProperty('--p', Math.min(1, a.charge.time / a.mv.charge.tiers[1]));
    } else ch.classList.remove('on');
    if (input.pressed('help')) this.showHelp = !this.showHelp;
    if (input.pressed('debug')) this.showDebug = !this.showDebug;
    this.el('help').classList.toggle('on', this.showHelp);
    this.el('debug').classList.toggle('on', this.showDebug);
    if (this.showDebug) this.el('debug').innerHTML = debugInfo();
    this.toastT -= dt; if (this.toastT <= 0) this.el('toast').style.opacity = 0;
    this.frames(dt, player, dev);
  }
  // the ornate frames: player (bottom) and boss (top)
  frames(dt, player, dev) {
    const C = this.combat, bz = this.bz || {}, a = player.action;
    const st = {
      dev, stance: player.stance, bz: !!bz.active, bzReady: !!(bz.ready && !bz.active), bzMeter: bz.meter || 0, bzTimer: bz.active ? bz.timer / bz.DURATION : 0,
      mod: !!player.modifier, ready: !!(a && (a.mv.stanceHold || a.mv.toStance)),
      hp: C ? Math.max(0, C.hp / C.maxHp) : 1, hpGhost: C ? C.hpChip / C.maxHp : 1, stun: C ? Math.min(1, C.stun) : 0, stunFlash: C ? C.stunFlash : 0, notchFlash: bz.notchFlash || 0,
      low: !!(C && C.hp < C.maxHp * 0.25 && !C.dead), pr: this.pr,
      inArena: !!this.inArena, debugOn: this.showDebug, iso: !!(this.rig && this.rig.mode === 'iso'),
      jumping: !!(a && /jump/.test(a.key)), buffed: !!(player.warcryT > 0 || (a && /buff/.test(a.key))), buffFrac: player.xFrac || 0, splitFrac: player.splitCd > 0 ? player.splitCd / player.splitCdMax : 0, warcry: player.warcryT || 0,
      human: !!player.human, ascending: !!(a && /\/ascend$/.test(a.key)), revertHold: player.revertHold || 0,   // human base form: D↑ / V is Ascend (transform.js), Berserk after
    };
    this.frame.update(dt, st);
    // the globes: health + the ghostflame shield (bone form only), mana + spirit
    const bone = !player.human && !player.berserk;
    this.hpGlobe.update(dt, { fill: st.hp, ghost: st.hpGhost, low: st.low, glow: C ? Math.min(1, C.healGlow || 0) * 0.6 : 0,
      arc: C ? C.es / C.maxEs : 0, arcOn: bone, flash: C ? C.esHit || 0 : 0 }, this.pr);
    this.mpGlobe.update(dt, { fill: C ? C.mana / C.maxMana : 1, ghost: C ? C.manaChip / C.maxMana : 1, blink: C ? Math.min(1, C.manaBlink * 1.6) * (0.5 + 0.5 * Math.sin(performance.now() * 0.03)) : 0,
      arc: C ? C.spirit / C.maxSpirit : 1, arcOn: true }, this.pr);
    const B = C && C.boss;
    this.boss.update(dt, B && B.engaged && !B.gone ? { name: B.displayName, hp: Math.max(0, B.hp / B.maxHp), ghost: B.hpChip / B.maxHp } : null, this.pr);
  }
  lockMarker(screen) {
    const e = this.el('lockmark');
    if (!screen) { e.style.display = 'none'; return; }
    e.style.display = 'block'; e.style.transform = `translate3d(${screen.x.toFixed(2)}px, ${screen.y.toFixed(2)}px, 0)`;   // sub-pixel, no layout snapping
  }
}
