// (24 Dec 13:03) touch controls for the phone build (platform.js MOBILE). They drive the game as a virtual Xbox pad -
// every move, combo and hold works exactly as on a controller - plus a drag-to-look camera:
//   left half  : a floating stick (appears under the thumb) - walk / run, push to the rim to run
//   right half : drag anywhere free to turn the camera
//   buttons    : Light (RB) · Heavy (RT) · Dodge (B, hold = sprint) · Jump (A) · Stance (LB, hold) · Arts (LT, hold)
//                War Cry (X) · Swap (Y) · Lock (R3) · Ascend / Berserk (D-pad up) · Camera (D-pad down)
// The first touch goes full screen and locks landscape; held portrait shows a "turn your phone" card.
const BTN = {   // name: [pad button index, label, size px, right px, bottom px, hold-style]
  light: [5, 'Light', 74, 34, 46], heavy: [7, 'Heavy', 58, 124, 30], dodge: [1, 'Dodge', 58, 40, 136], jump: [0, 'Jump', 50, 128, 108],
  stance: [4, 'Stance', 46, 206, 40], arts: [6, 'Arts', 46, 200, 104], cry: [2, 'Cry', 44, 110, 186], swap: [3, 'Swap', 44, 176, 168],
  lock: [11, 'Lock', 38, 22, 214], ascend: [12, 'Ascend', 44, 262, 150], cam: [13, 'Cam', 38, 70, 248],
};
export class TouchControls {
  constructor(input) {
    this.input = input; this.active = false; this.dx = 0; this.dy = 0;
    const pad = this.pad = { id: 'Touch controls (XInput STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0,
      axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    const orig = navigator.getGamepads ? navigator.getGamepads.bind(navigator) : () => [];
    // a real controller, once used, still wins; the virtual pad is offered first while touch is in use
    navigator.getGamepads = () => { const r = Array.from(orig() || []); return this.active ? [pad, ...r.filter((g) => g)] : r; };
    this.build();
  }
  build() {
    const st = document.createElement('style');
    st.textContent = `
      #touch{position:fixed;inset:0;z-index:40;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
      #touch .tb{position:absolute;border-radius:50%;display:flex;align-items:center;justify-content:center;
        font:600 12px/1 'Cormorant SC','Cormorant Garamond',serif;letter-spacing:.08em;color:#e8dcc8;
        background:radial-gradient(circle at 40% 35%,rgba(70,58,52,.55),rgba(16,12,12,.55));border:1.5px solid rgba(201,163,98,.55);
        box-shadow:0 0 10px rgba(0,0,0,.6),inset 0 0 8px rgba(0,0,0,.7);text-shadow:0 1px 2px #000}
      #touch .tb.on{background:radial-gradient(circle at 40% 35%,rgba(150,40,48,.75),rgba(40,10,12,.7));border-color:rgba(230,190,120,.9)}
      #touch .tb.big{font-size:15px}
      #touch .stk{position:absolute;width:128px;height:128px;margin:-64px 0 0 -64px;border-radius:50%;display:none;
        border:1.5px solid rgba(201,163,98,.35);background:radial-gradient(circle,rgba(20,14,14,.25),rgba(20,14,14,.45))}
      #touch .nub{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;
        background:radial-gradient(circle at 40% 35%,rgba(120,100,90,.7),rgba(30,22,22,.7));border:1.5px solid rgba(201,163,98,.6)}
      #turn{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;flex-direction:column;background:#050404;
        color:#d9c3c6;font:600 20px/1.4 'Cormorant SC',serif;letter-spacing:.25em;text-align:center}
      @media (orientation:portrait){#turn.m{display:flex}}`;
    document.head.appendChild(st);
    const root = this.root = document.createElement('div'); root.id = 'touch';
    const stk = this.stk = document.createElement('div'); stk.className = 'stk'; const nub = this.nub = document.createElement('div'); nub.className = 'nub'; stk.appendChild(nub); root.appendChild(stk);
    this.btn = {};
    for (const [k, [i, label, size, r, b]] of Object.entries(BTN)) {
      const e = document.createElement('div'); e.className = 'tb' + (size > 60 ? ' big' : ''); e.textContent = label;
      // (clear of the mana globe in the bottom-right corner; long labels set smaller so they fit their circle)
      Object.assign(e.style, { width: size + 'px', height: size + 'px', right: r + 96 + 'px', bottom: b + 14 + 'px', fontSize: label.length > 5 ? '10px' : '' }); e.dataset.i = i;
      root.appendChild(e); this.btn[k] = e;
    }
    const turn = document.createElement('div'); turn.id = 'turn'; turn.className = 'm'; turn.innerHTML = 'turn your phone<br>sideways'; document.body.appendChild(turn);
    document.body.appendChild(root);
    this.touches = new Map();   // touch id -> { kind: 'stick' | 'look' | 'btn', ... }
    const opt = { passive: false };
    root.addEventListener('touchstart', (e) => this.start(e), opt); root.addEventListener('touchmove', (e) => this.move(e), opt);
    root.addEventListener('touchend', (e) => this.end(e), opt); root.addEventListener('touchcancel', (e) => this.end(e), opt);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  wake() {
    this.active = true; this.input.device = 'pad';
    if (!this._fs) {
      this._fs = true; const d = document.documentElement;
      try { const p = d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : null; if (p && p.then) p.then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {}); } catch (e) {}
    }
  }
  setBtn(i, on) { const b = this.pad.buttons[i]; b.pressed = on; b.touched = on; b.value = on ? 1 : 0; this.pad.timestamp = performance.now(); }
  start(e) {
    e.preventDefault(); this.wake();
    for (const t of e.changedTouches) {
      const el = document.elementFromPoint(t.clientX, t.clientY);
      if (el && el.classList.contains('tb')) { const i = +el.dataset.i; this.setBtn(i, true); el.classList.add('on'); this.touches.set(t.identifier, { kind: 'btn', i, el }); continue; }
      if (t.clientX < innerWidth * 0.45 && ![...this.touches.values()].some((v) => v.kind === 'stick')) {
        this.touches.set(t.identifier, { kind: 'stick', x0: t.clientX, y0: t.clientY });
        Object.assign(this.stk.style, { display: 'block', left: t.clientX + 'px', top: t.clientY + 'px' }); this.nub.style.transform = '';
      } else this.touches.set(t.identifier, { kind: 'look', x: t.clientX, y: t.clientY });
    }
  }
  move(e) {
    e.preventDefault();
    for (const t of e.changedTouches) {
      const s = this.touches.get(t.identifier); if (!s) continue;
      if (s.kind === 'stick') {
        let dx = t.clientX - s.x0, dy = t.clientY - s.y0; const R = 54, l = Math.hypot(dx, dy);
        if (l > R) { dx *= R / l; dy *= R / l; }
        this.nub.style.transform = `translate(${dx}px,${dy}px)`; this.pad.axes[0] = dx / R; this.pad.axes[1] = dy / R; this.pad.timestamp = performance.now();
      } else if (s.kind === 'look') { this.dx += t.clientX - s.x; this.dy += t.clientY - s.y; s.x = t.clientX; s.y = t.clientY; }
    }
  }
  end(e) {
    e.preventDefault();
    for (const t of e.changedTouches) {
      const s = this.touches.get(t.identifier); if (!s) continue; this.touches.delete(t.identifier);
      if (s.kind === 'btn') { this.setBtn(s.i, false); s.el.classList.remove('on'); }
      else if (s.kind === 'stick') { this.pad.axes[0] = this.pad.axes[1] = 0; this.stk.style.display = 'none'; }
    }
  }
  // after input.update: a drag on the free right side turns the camera like a mouse (a stick would feel sluggish)
  apply(input) {
    if (!this.active) return;
    if (this.dx || this.dy) { input.look.x = this.dx * 0.0062; input.look.y = this.dy * 0.0045; input.lookIsRate = false; this.dx = this.dy = 0; }
  }
  // hidden while the game is paused (photo mode) or still loading
  show(on) { const d = on ? '' : 'none'; if (this.root.style.display !== d) this.root.style.display = d; }
}
