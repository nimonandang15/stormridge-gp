// Keyboard + mouse input for Stormridge GP. Arrows or WASD drive, Space is
// the handbrake, P pauses, M mutes, R restarts, Enter/Space/click starts.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();
    this.mouseDown = false;
    this.mouseX = 0;
    this.mouseY = 0;
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!this.keys.has(k)) this.pressed.add(k);
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
    canvas.addEventListener('mousedown', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = (e.clientX - rect.left) * (canvas.width / rect.width);
      this.mouseY = (e.clientY - rect.top) * (canvas.height / rect.height);
      this.mouseDown = true;
    });
    window.addEventListener('mouseup', () => {
      this.mouseDown = false;
    });
  }

  down(key) {
    return this.keys.has(key);
  }

  /** True once, on the frame the key went down. */
  wasPressed(key) {
    return this.pressed.has(key);
  }

  endFrame() {
    this.pressed.clear();
  }

  /** Steering: -1 left, +1 right, from arrows or A/D. */
  steer() {
    let s = 0;
    if (this.down('arrowleft') || this.down('a')) s -= 1;
    if (this.down('arrowright') || this.down('d')) s += 1;
    return s;
  }

  /** Throttle: +1 accelerate, -1 brake/reverse, from arrows or W/S. */
  throttle() {
    let t = 0;
    if (this.down('arrowup') || this.down('w')) t += 1;
    if (this.down('arrowdown') || this.down('s')) t -= 1;
    return t;
  }

  handbrake() {
    return this.down(' ');
  }
}
