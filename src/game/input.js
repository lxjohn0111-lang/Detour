// Keyboard (physical key codes, so AZERTY/QWERTZ work), mouse orbit, wheel
// zoom, gamepad and on-screen touch controls (joystick + action buttons).
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();     // edge-triggered this frame
    this.canvas = canvas;
    this.orbit = { dx: 0, dy: 0, zoom: 0, active: false, lastT: 0 };
    this.pointer = { x: 0, y: 0, nx: 0, ny: 0, inside: false, clicked: false, moved: false };
    this.touch = { steer: 0, throttle: 0, brake: 0, hb: false, active: false };
    this.enabled = true;
    this.uiCapture = false;
    this.mode = 'keyboard';
    const prevent = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
    addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (prevent.has(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      this.mode = 'keyboard';
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    addEventListener('blur', () => { this.keys.clear(); });
    // mouse orbit (drag) + pointer for crane targeting
    let dragging = false, lx = 0, ly = 0, downX = 0, downY = 0;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      dragging = true; lx = e.clientX; ly = e.clientY; downX = lx; downY = ly;
      this.pointer.moved = false;
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      this.pointer.x = e.clientX; this.pointer.y = e.clientY;
      this.pointer.nx = (e.clientX / innerWidth) * 2 - 1; this.pointer.ny = -(e.clientY / innerHeight) * 2 + 1;
      this.pointer.inside = true;
      if (dragging) {
        const dx = e.clientX - lx, dy = e.clientY - ly;
        if (Math.abs(e.clientX - downX) + Math.abs(e.clientY - downY) > 6) { this.pointer.moved = true; this.orbit.active = true; }
        if (this.orbit.active) { this.orbit.dx += dx; this.orbit.dy += dy; this.orbit.lastT = performance.now(); }
        lx = e.clientX; ly = e.clientY;
      }
    });
    addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') return;
      if (dragging && !this.pointer.moved && e.target === canvas) this.pointer.clicked = true;
      dragging = false; this.orbit.active = false;
    });
    canvas.addEventListener('wheel', (e) => { this.orbit.zoom += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // touch camera orbit on the canvas (right half drag)
    const touches = new Map();
    canvas.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) touches.set(t.identifier, { x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY, t: performance.now() });
      this.mode = 'touch';
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        const p = touches.get(t.identifier); if (!p) continue;
        this.orbit.dx += (t.clientX - p.x) * 1.2; this.orbit.dy += (t.clientY - p.y) * 1.2; this.orbit.lastT = performance.now();
        p.x = t.clientX; p.y = t.clientY;
      }
    }, { passive: true });
    canvas.addEventListener('touchend', (e) => {
      for (const t of e.changedTouches) {
        const p = touches.get(t.identifier);
        if (p && Math.hypot(t.clientX - p.sx, t.clientY - p.sy) < 10 && performance.now() - p.t < 300) {
          this.pointer.x = t.clientX; this.pointer.y = t.clientY;
          this.pointer.nx = (t.clientX / innerWidth) * 2 - 1; this.pointer.ny = -(t.clientY / innerHeight) * 2 + 1;
          this.pointer.clicked = true; this.pointer.tap = true;
        }
        touches.delete(t.identifier);
      }
    }, { passive: true });
  }

  down(...codes) { if (!this.enabled) return false; return codes.some((c) => this.keys.has(c)); }
  hit(...codes) { if (!this.enabled) return false; return codes.some((c) => this.pressed.has(c)); }
  press(code) { this.pressed.add(code); }   // virtual buttons

  // driving axes
  axes() {
    let throttle = 0, brake = 0, steer = 0, hb = false;
    if (this.enabled && !this.uiCapture) {
      if (this.down('KeyW', 'ArrowUp')) throttle = 1;
      if (this.down('KeyS', 'ArrowDown')) brake = 1;
      if (this.down('KeyA', 'ArrowLeft')) steer += 1;
      if (this.down('KeyD', 'ArrowRight')) steer -= 1;
      hb = this.down('Space');
      // touch joystick
      if (this.touch.active) {
        steer = this.touch.steer; throttle = Math.max(throttle, this.touch.throttle); brake = Math.max(brake, this.touch.brake); hb = hb || this.touch.hb;
      }
      // gamepad
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const p of pads) {
        if (!p) continue;
        const ax = p.axes[0] || 0;
        if (Math.abs(ax) > 0.12) { steer = -ax; this.mode = 'gamepad'; }
        const rt = p.buttons[7] ? p.buttons[7].value : 0, lt = p.buttons[6] ? p.buttons[6].value : 0;
        if (rt > 0.05) { throttle = Math.max(throttle, rt); this.mode = 'gamepad'; }
        if (lt > 0.05) { brake = Math.max(brake, lt); this.mode = 'gamepad'; }
        if (p.buttons[1] && p.buttons[1].pressed) hb = true;
        const map = [[0, 'KeyE'], [2, 'KeyF'], [3, 'KeyH'], [9, 'Tab'], [8, 'KeyM'], [5, 'KeyC'], [4, 'KeyR']];
        this._padPrev = this._padPrev || {};
        for (const [b, code] of map) { const on = p.buttons[b] && p.buttons[b].pressed; if (on && !this._padPrev[b]) this.pressed.add(code); this._padPrev[b] = on; }
        const rx = p.axes[2] || 0, ry = p.axes[3] || 0;
        if (Math.abs(rx) > 0.15 || Math.abs(ry) > 0.15) { this.orbit.dx += rx * 14; this.orbit.dy += ry * 10; this.orbit.lastT = performance.now(); }
      }
    }
    return { throttle, brake, steer, hb };
  }

  endFrame() { this.pressed.clear(); this.pointer.clicked = false; this.pointer.tap = false; this.orbit.dx = 0; this.orbit.dy = 0; this.orbit.zoom = 0; }
}
