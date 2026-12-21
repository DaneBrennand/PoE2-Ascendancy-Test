// Dark-fantasy HUD: stance emblem + swap prompt, stamina, device-aware keymap, L2 skill palette,
// World Splitter charge tiers, help overlay and debug panel.
import { SKILLS, SKILL_NAMES } from './moves.js';

const GLYPH = {
  xbox: { arena: 'D→', light: 'RB', heavy: 'RT', dodge: 'B', swap: 'Y', lock: 'R3', skill: 'LT', guard: 'LB', s1: 'A', s2: 'X', s3: 'B', s4: 'Y', move: 'LS', look: 'RS', help: '☰', debug: 'D←', cam: '⧉', berserk: 'D↑' },
  ps: { arena: 'D→', light: 'R1', heavy: 'R2', dodge: '○', swap: '△', lock: 'R3', skill: 'L2', guard: 'L1', s1: '✕', s2: '□', s3: '○', s4: '△', move: 'L', look: 'R', help: 'OPT', debug: 'D←', cam: 'SHR', berserk: 'D↑' },
  kbm: { arena: 'B', light: 'LMB', heavy: 'RMB', dodge: 'SPACE', swap: 'F', lock: 'TAB', skill: 'E', guard: 'Q', s1: '1', s2: '2', s3: '3', s4: '4', move: 'WASD', look: 'MOUSE', help: 'H', debug: '`', cam: 'C', berserk: 'V', sprint: 'SHIFT', walk: 'CTRL' },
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
      <div id="palette"></div>
      <div id="stancep"></div>
      <div id="charge"><div class="pips"><i></i><i></i><i></i></div><div id="charge-label">World Splitter</div></div>
      <div id="rage"><div class="lbl">Berserk</div><div class="line"><b></b></div></div>
      <div id="bar"><div class="rule"></div><div id="prompts"></div></div>
      <div id="toast"></div>
      <div id="help"></div>
      <div id="debug"></div>
      <div id="lockmark"></div>`;
    this.el = (id) => root.querySelector('#' + id);
    this.toastT = 0;
  }
  // quiet notices above the bar (the game's own effects carry the big moments)
  toast(msg, t = 1.6) {
    const e = this.el('toast'); e.innerHTML = msg;
    e.style.opacity = 1; this.toastT = t;
  }
  // the bottom bar: the essential prompts as one elegant line of tooltips (full list on H)
  promptsHTML(dev, stance, berserk) {
    const P = (a, n, i) => `<span class="p">${glyph(dev, a)}${n}${i ? ` <i>${i}</i>` : ''}</span>`;
    const sep = '';
    return [P('arena', this.inArena ? 'Warp to Temple' : 'Warp to Sanctum', 'debug'), P('light', 'Strike'), P('heavy', 'Dashing Thrust'), P('guard', 'Ready Stance', 'hold'), P('skill', 'Arts', 'hold'),
      P('dodge', berserk ? 'Dash' : 'Roll', 'hold: sprint'), P('swap', 'Weapon Swap'), P('berserk', berserk ? 'Calm' : 'Berserk'), P('help', 'Controls')].join(sep);
  }
  keymapHTML(dev, stance) {
    const rows = [
      ['light', 'Light Attack', 'chain for combos'], ['heavy', 'Dashing Thrust', 'press again: 2nd thrust'],
      ['guard', 'Ready Stance', 'hold · move & turn'], ['skill', 'Sword Arts', 'hold'],
      ['dodge', 'Roll / Backstep', 'hold: sprint'], ['swap', 'Weapon Swap', ''], ['lock', 'Lock On', ''],
    ];
    let h = rows.map(([a, n, s]) => `<div class="row">${glyph(dev, a)}<span class="n">${n}</span>${s ? `<span class="s">${s}</span>` : ''}</div>`).join('');
    if (dev === 'kbm') h += `<div class="row">${glyph(dev, 'sprint')}<span class="n">Sprint</span></div><div class="row">${glyph(dev, 'walk')}<span class="n">Walk</span><span class="s">Caps: toggle</span></div>`;
    h += `<div class="row">${glyph(dev, 'berserk')}<span class="n">Berserk</span><span class="s">tap: transform</span></div>`;
    h += `<div class="row dim">${glyph(dev, 'cam')}<span class="n">Camera: third-person / isometric</span></div>`;
    h += `<div class="row dim">${glyph(dev, 'help')}<span class="n">Controls</span>${glyph(dev, 'debug')}<span class="n">Debug</span></div>`;
    return h;
  }
  paletteHTML(dev, stance) {
    const sk = SKILLS[stance];
    const cell = (slot) => `<div class="cell sh">${glyph(dev, slot)}<span>${SKILL_NAMES[sk[slot].split('/')[1]]}</span></div>`;
    return `<div class="ptitle">${stance === 'gs' ? 'Greatsword Arts' : 'Twin Blade Arts'}${stance === 'gs' ? ' <em>· hold to charge</em>' : ''}</div><div class="cells">${cell('light')}${cell('heavy')}</div>`;
  }
  stanceHTML(dev) {
    const row = (b, n) => `<div class="cell">${glyph(dev, b)}<span>${n}</span></div>`;
    return `<div class="ptitle">Ready Stance</div><div class="cells">${row('light', 'Readied Dash')}${row('heavy', 'Unleash')}</div>`;
  }
  helpHTML(dev) {
    const d = dev === 'kbm' ? 'kbm' : dev;
    const L = (a) => glyph(d, a);
    return `<h1>Beast Shell</h1><h2>Controls — ${dev === 'kbm' ? 'Keyboard & Mouse' : dev === 'ps' ? 'PlayStation' : 'Xbox'}</h2>
      <div class="cols"><div>
        <h3>Movement</h3>
        <p>${L('move')} Move (tilt for walk / run)</p><p>${L('look')} Camera</p>
        <p>${L('dodge')} tap: Roll (direction) / Backstep (neutral) · in Berserk: Dash attack (forward / back / strafe when locked on)</p><p>${L('dodge')} hold: Sprint ${d === 'kbm' ? '(or ' + L('sprint') + ')' : ''}</p>
        <p>${L('lock')} Lock on to training posts — strafing locomotion</p>
        <h3>Stances</h3>
        <p>${L('swap')} Weapon Swap: twin blades ↔ greatsword. Works mid-movement and between combo hits.</p>
      </div><div>
        <h3>Combat</h3>
        <p>${L('light')} Light chain (alternating swings)</p>
        <p>${L('heavy')} Dashing Thrust (press again for the 2nd thrust)</p>
        <p>Roll → ${L('light')} Roll attack · Roll → ${L('heavy')} Lacerate</p>
        <p>Backstep → ${L('light')} Upward Strikes · Backstep → ${L('heavy')} Lacerate</p>
        <p>Sprint → ${L('light')} Leaping strike · Sprint → ${L('heavy')} Engage</p>
        <h3>Arts — hold ${L('skill')}</h3>
        <p>${L('skill')} + ${L('light')} Execute · ${L('skill')} + ${L('heavy')} Lunging Strike (twin) / <b>World Splitter</b> (greatsword: hold to charge)</p>
        <h3>Berserk — ${L('berserk')}</h3>
        <p>Swing ten times in bone form to unlock it (the skull's eyes flare red). The beast burns for ten seconds, then recedes in a blood-red nova.</p>
        <h3>Ready Stance — hold ${L('guard')}</h3>
        <p>Move and turn while holding. ${L('light')} Readied Dash · ${L('heavy')} Unleash. Readied attacks return to the stance.</p>
      </div></div><p class="close">press ${L('help')} to close</p>`;
  }
  update(dt, player, input, debugInfo) {
    const dev = input.device === 'pad' ? input.padType : 'kbm';
    const bzOn = !!(this.bz && this.bz.active);
    if (dev !== this.dev || player.stance !== this.lastStance || bzOn !== this.lastBz || this.inArena !== this.lastArena) {
      this.dev = dev; this.lastStance = player.stance; this.lastBz = bzOn; this.lastArena = this.inArena;
      this.el('prompts').innerHTML = this.promptsHTML(dev, player.stance, bzOn);
      {   // never let the bar run off the screen edges (the first prompt was being clipped): scale the row to fit
        const el = this.el('prompts'); el.style.transform = ''; const a = el.firstElementChild, z = el.lastElementChild;
        if (a && z) { const w = z.getBoundingClientRect().right - a.getBoundingClientRect().left, k = Math.min(1, (innerWidth - 32) / Math.max(1, w)); el.style.transform = k < 1 ? `scale(${k.toFixed(3)})` : ''; el.style.transformOrigin = '50% 50%'; }
      }
      this.el('palette').innerHTML = this.paletteHTML(dev, player.stance);
      this.el('stancep').innerHTML = this.stanceHTML(dev);
      this.el('help').innerHTML = this.helpHTML(dev);
    }
    this.el('palette').classList.toggle('on', player.modifier);
    this.el('stancep').classList.toggle('on', !!(player.action && player.action.mv.stanceHold) || !!(player.action && player.action.mv.toStance));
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
    if (this.bz) {   // rage gauge
      const r = this.el('rage'), bz = this.bz;
      r.classList.toggle('ready', bz.ready && !bz.active); r.classList.toggle('active', bz.active);
      r.querySelector('.lbl').textContent = bz.active ? 'Berserk' : bz.ready ? 'Berserk Ready' : 'Berserk';
      const f = bz.active ? bz.timer / bz.DURATION : bz.ready ? 1 : Math.min(1, bz.meter || 0);
      r.querySelector('.line b').style.width = (100 * f).toFixed(1) + '%';
    }
  }
  lockMarker(screen) {
    const e = this.el('lockmark');
    if (!screen) { e.style.display = 'none'; return; }
    e.style.display = 'block'; e.style.transform = `translate3d(${screen.x.toFixed(2)}px, ${screen.y.toFixed(2)}px, 0)`;   // sub-pixel, no layout snapping
  }
}
