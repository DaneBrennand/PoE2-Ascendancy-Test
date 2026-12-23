// Unified input: gamepad (primary) + keyboard/mouse. Produces a per-frame "intent" snapshot with
// edge detection, hold timers and a short input buffer for fluid action chaining.
const DEAD = 0.18;
function dz(x, y) {
  const m = Math.hypot(x, y);
  if (m < DEAD) return [0, 0, 0];
  const s = Math.min(1, (m - DEAD) / (1 - DEAD));
  return [x / m * s, y / m * s, s];
}

// logical buttons
export const B = {
  LIGHT: 'light', HEAVY: 'heavy', DODGE: 'dodge', SWAP: 'swap', LOCK: 'lock', SKILL: 'skill',
  S1: 's1', S2: 's2', S3: 's3', S4: 's4', WALK: 'walk', HELP: 'help', DEBUG: 'debug', SLOW: 'slow', SPRINT: 'sprint',
  JUMP: 'jump', BUFF: 'buff', WARP: 'warp', CAM: 'camMode', BERSERK: 'berserk',
};

export class Input {
  constructor(dom) {
    this.dom = dom;
    this.keys = new Set(); this.mouseBtn = new Set(); this.latch = new Set(); this.mlatch = new Set();
    this.mouseDX = 0; this.mouseDY = 0; this.wheel = 0;
    this.state = {}; this.prev = {}; this.held = {}; this.pressT = {};
    this.move = { x: 0, y: 0, mag: 0 }; this.look = { x: 0, y: 0 };
    this.device = 'kbm'; this.padType = 'xbox';
    this.walkToggle = false;
    this.buffer = []; // {btn, t}
    this.time = 0;
    this.pointerLocked = false;
    // (00:37) cursor mode (keyboard + mouse in the isometric camera, PoE2's WASD): no pointer lock, the game's own arrow
    // cursor, the character faces where it points. cx / cy: the cursor in client px (main.js turns it into a ground point)
    this.cursorMode = false; this.cx = innerWidth / 2; this.cy = innerHeight / 2; this.cursorSeen = false; this.dragDX = 0; this.dragDY = 0;
    this.padIso = false; this.padPan = false; this.rs = { x: 0, y: 0 };
    this.makeCursor(dom);
    addEventListener('keydown', (e) => {
      if (e.repeat) return; this.keys.add(e.code); this.latch.add(e.code); this.device = 'kbm';
      if (['Space', 'Tab', 'AltLeft', 'F1', 'F2', 'Backquote', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouseBtn.clear(); });
    dom.addEventListener('mousedown', (e) => {
      this.mouseBtn.add(e.button); this.mlatch.add(e.button); this.device = 'kbm';
      if (!this.pointerLocked && !this.cursorMode) this.lock(dom);
      e.preventDefault();
    });
    addEventListener('mouseup', (e) => this.mouseBtn.delete(e.button));
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    // mouselook: raw (unaccelerated) pointer-lock deltas. Chrome on Windows occasionally reports one bogus jump of
    // hundreds of px (cursor re-centre / lock glitch) that snapped the camera: an event far larger than the recent
    // typical motion is dropped (a genuine fast flick builds up over several events, so it still passes)
    this.mAvg = 8;
    addEventListener('mousemove', (e) => {
      // (01:07) cursor mode: a middle-button drag turns / tilts the isometric camera (the cursor stays a cursor)
      if (this.cursorMode && this.mouseBtn.has(1) && this.cursorSeen) { this.dragDX += e.clientX - this.cx; this.dragDY += e.clientY - this.cy; }
      if (Math.abs(e.clientX - this.cx) + Math.abs(e.clientY - this.cy) > 6 && !this.pointerLocked) this.device = 'kbm';   // the mouse moved: keyboard + mouse again (the arrow comes back)
      this.cx = e.clientX; this.cy = e.clientY; this.cursorSeen = true; if (!this.pointerLocked) return;
      const dx = e.movementX || 0, dy = e.movementY || 0, m = Math.hypot(dx, dy);
      if (m > 120 && m > this.mAvg * 6) return;   // spike: ignore
      this.mAvg += (Math.min(m, 400) - this.mAvg) * 0.2; if (this.mAvg < 8) this.mAvg = 8;
      this.mouseDX += dx; this.mouseDY += dy; });
    addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { this.pointerLocked = document.pointerLockElement === dom; });
    addEventListener('gamepadconnected', (e) => { this.device = 'pad'; this.detectPad(e.gamepad); });
  }
  // the arrow cursor (assets/ui/cursor.png) sized like the Windows pointer: ?cur= is Windows' CursorBaseSize (32 at the
  // default size, 48 / 64 / ... with Accessibility > Mouse pointer size), read by the launcher. The arrow fills its 128 px
  // image, the Windows arrow ~2/3 of its box, so it is drawn at 0.7 x that size; a hardware cursor (CSS), so it never lags
  makeCursor(dom) {
    const base = Math.max(16, Math.min(256, +(new URLSearchParams(location.search).get('cur')) || 32));
    const css = Math.round(base * 0.7), dpr = Math.min(4, devicePixelRatio || 1), px = Math.min(128, Math.round(css * dpr));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, px, px);
      const url = c.toDataURL('image/png'), k = (px / css).toFixed(3);
      const st = document.createElement('style');
      st.textContent = `html, body, canvas { cursor: url("${url}") 0 0, default; cursor: -webkit-image-set(url("${url}") ${k}x) 0 0, default; }
        html.nocur, html.nocur * { cursor: none !important; }`;
      document.head.appendChild(st); this.curStyle = st;
    };
    // (01:05) coming back to the window (alt-tab, leaving it): the arrow is re-applied (re-inserting the rule makes Chrome
    // re-evaluate the cursor - it could stay hidden) and a stale pointer lock is let go in cursor mode
    const back = () => {
      if (this.cursorMode && document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) {} }
      if (this.curStyle) { this.curStyle.remove(); document.head.appendChild(this.curStyle); }
    };
    addEventListener('focus', back); document.addEventListener('visibilitychange', () => { if (!document.hidden) back(); });
    document.addEventListener('mouseenter', back);
    img.src = 'assets/ui/cursor.png';
  }
  setCursorMode(on) {
    if (on === this.cursorMode) return;
    this.cursorMode = on;
    if (on && this.pointerLocked) { try { document.exitPointerLock(); } catch (e) {} }
    // back to the third-person camera: mouse-look again (the camera key press is still a recent user gesture)
    if (!on && !this.pointerLocked && this.device === 'kbm' && document.hasFocus()) this.lock(this.dom);
  }
  lock(dom) {   // prefer raw input (no OS acceleration, no Windows re-centre spikes); fall back where unsupported
    const plain = () => { try { const r2 = dom.requestPointerLock(); if (r2 && r2.catch) r2.catch(() => {}); } catch (e) {} };   // (no user gesture yet: it simply waits for the next click)
    try { const r = dom.requestPointerLock({ unadjustedMovement: true }); if (r && r.catch) r.catch(plain); }
    catch (e) { plain(); }
  }
  detectPad(gp) {
    const id = (gp && gp.id || '').toLowerCase();
    // Xbox first: an Xbox pad over Bluetooth reports 'Xbox Wireless Controller', which the generic 'wireless controller' (Sony) test also matches
    this.padType = /xbox|xinput|045e/.test(id) ? 'xbox' : /054c|playstation|dualsense|dualshock|sony|wireless controller/.test(id) ? 'ps' : 'xbox';
  }
  pad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p && p.connected) return p;
    return null;
  }
  update(dt) {
    this.time += dt;
    this.prev = this.state; const s = {};
    const k = (c) => this.keys.has(c) || this.latch.has(c);
    const mb = (b) => this.mouseBtn.has(b) || this.mlatch.has(b);
    // ---------------- gamepad
    const gp = this.pad();
    let mx = 0, my = 0, lx = 0, ly = 0, padActive = false;
    if (gp) {
      const ax = gp.axes; const bt = (i) => gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.4);
      const [x1, y1] = dz(ax[0] || 0, ax[1] || 0); const [x2, y2] = dz(ax[2] || 0, ax[3] || 0);
      mx = x1; my = -y1; lx = x2; ly = y2;
      const any = Math.abs(x1) + Math.abs(y1) + Math.abs(x2) + Math.abs(y2) > 0 || gp.buttons.some((b) => b.pressed);
      if (any && this.device !== 'pad') { this.device = 'pad'; this.detectPad(gp); }
      padActive = this.device === 'pad';
      if (padActive) {
        s.light = bt(5); s.heavy = bt(7); s.dodge = bt(1); s.swap = bt(3); s.lock = bt(11) && !this.padIso; s.camPan = bt(11) && !!this.padIso; s.skill = bt(6);   // (01:58) isometric on the pad: R3 = camera control toggle, no lock-on
        s.s1 = bt(0); s.s2 = bt(2); s.s3 = bt(1); s.s4 = bt(3); s.guard = bt(4);
        // utility row (each has a HUD slot): D↑ Berserk · D→ debug panel · D↓ camera switch · D← warp (test area ⇄ Sanctum)
        s.help = bt(9); s.slow = bt(8); s.debug = bt(15); s.camMode = bt(13); s.warp = bt(14); s.berserk = bt(12);
        s.jump = bt(0); s.buff = bt(2);   // A / ✕ Jump · X / □ Blade Buff
        s.dpadUp = bt(12); s.dpadDown = bt(13); s.dpadLeft = bt(14); s.dpadRight = bt(15);
        s.walkClick = bt(10);
      }
    }
    // ---------------- keyboard / mouse
    if (!padActive) {
      mx = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0); my = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0);
      const m = Math.hypot(mx, my); if (m > 1) { mx /= m; my /= m; }
      const walk = k('ControlLeft') || k('AltLeft');
      if (k('CapsLock') && !(this.prev.capsDown)) this.walkToggle = !this.walkToggle; s.capsDown = k('CapsLock');
      if (walk !== this.walkToggle) { mx *= 0.45; my *= 0.45; }
      s.light = mb(0); s.heavy = mb(2); s.dodge = k('Space'); s.sprintKey = k('ShiftLeft') || k('ShiftRight');
      s.swap = k('KeyF'); s.lock = !this.cursorMode && (mb(1) || k('Tab'));   // (01:07) no lock-on in cursor mode: the middle button turns the camera s.guard = k('KeyQ'); s.skill = k('KeyE');
      s.s1 = k('Digit1'); s.s2 = k('Digit2'); s.s3 = k('Digit3'); s.s4 = k('Digit4');
      // utility row: letter keys (shown on the HUD) + the arrow keys mirroring the D-pad (↑ Berserk, → debug, ↓ camera, ← warp)
      s.help = k('KeyH') || k('F1'); s.slow = k('KeyP'); s.mblur = k('KeyM');
      s.berserk = k('KeyV') || k('ArrowUp'); s.debug = k('Backquote') || k('ArrowRight');   // debug panel: the ~ key (left of 1), user 14:00 (was F2)
      s.camMode = k('KeyC') || k('ArrowDown'); s.warp = k('KeyB') || k('ArrowLeft');
      s.jump = k('KeyX'); s.buff = k('KeyR');   // Space stays Roll / Sprint (the core action, unchanged)
      lx = this.mouseDX * 0.0022; ly = this.mouseDY * 0.0022;
      if (this.cursorMode) { lx = this.dragDX * 0.006; ly = this.dragDY * 0.004; }
    }
    this.mouseDX = 0; this.mouseDY = 0; this.dragDX = 0; this.dragDY = 0; this.latch.clear(); this.mlatch.clear();
    // (01:05) no arrow while playing on a gamepad
    const nc = this.device === 'pad'; if (nc !== this._nocur) { this._nocur = nc; document.documentElement.classList.toggle('nocur', nc); }
    this.move.x = mx; this.move.y = my; this.move.mag = Math.min(1, Math.hypot(mx, my));
    this.look.x = lx; this.look.y = ly; this.lookIsRate = padActive;
    this.rs.x = padActive ? lx : 0; this.rs.y = padActive ? ly : 0;   // (the raw right stick: the isometric twin-stick aim, main.js)
    this.state = s;
    for (const key of Object.keys(s)) {
      if (s[key]) { this.held[key] = (this.held[key] || 0) + dt; } else { this.held[key] = 0; }
      if (s[key] && !this.prev[key]) { this.pressT[key] = this.time; this.buffer.push({ btn: key, t: this.time }); }
    }
    this.buffer = this.buffer.filter((b) => this.time - b.t < 0.4);
  }
  pressed(b) { return !!this.state[b] && !this.prev[b]; }
  released(b) { return !this.state[b] && !!this.prev[b]; }
  down(b) { return !!this.state[b]; }
  holdTime(b) { return this.held[b] || 0; }
  // consume a buffered press (returns true once)
  consume(b, maxAge = 0.4) {
    const i = this.buffer.findIndex((x) => x.btn === b && this.time - x.t <= maxAge);
    if (i >= 0) { this.buffer.splice(i, 1); return true; }
    return false;
  }
  peek(b, maxAge = 0.4) { return this.buffer.some((x) => x.btn === b && this.time - x.t <= maxAge); }
  clearBuffer(b) { this.buffer = b ? this.buffer.filter((x) => x.btn !== b) : []; }
  rumble(strong = 0.5, weak = 0.5, ms = 120) {
    const gp = this.pad();
    if (gp && gp.vibrationActuator && this.device === 'pad') {
      gp.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
    }
  }
}
