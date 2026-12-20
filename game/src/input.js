// input.js — keyboard and mouse flight controls.
// One job: turn keys and mouse position into a control state the plane reads.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouseX = 0; this.mouseY = 0; this.mouseSteer = false;
    this.pressed = new Set();
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!this.keys.has(k)) this.pressed.add(k);
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousemove', (e) => {
      this.mouseX = (e.clientX / window.innerWidth - 0.5) * 2;
      this.mouseY = (e.clientY / window.innerHeight - 0.5) * 2;
    });
    canvas.addEventListener('mousedown', () => { this.mouseSteer = true; });
    window.addEventListener('mouseup', () => { this.mouseSteer = false; });
  }
  down(...names) { return names.some((n) => this.keys.has(n)); }
  tapped(name) {
    if (this.pressed.has(name)) { this.pressed.delete(name); return true; }
    return false;
  }
  endFrame() { this.pressed.clear(); }
  controls() {
    let pitch = 0, roll = 0, throttleDelta = 0;
    if (this.down('arrowdown', 's')) pitch += 1;        // pull back, nose up
    if (this.down('arrowup', 'w')) pitch -= 1;          // push, nose down
    if (this.down('arrowright', 'd')) roll += 1;
    if (this.down('arrowleft', 'a')) roll -= 1;
    if (this.mouseSteer) {
      roll += Math.max(-1, Math.min(1, this.mouseX * 1.4));
      pitch += Math.max(-1, Math.min(1, this.mouseY * 1.2));
    }
    if (this.down('shift')) throttleDelta += 1;
    if (this.down('control', 'c')) throttleDelta -= 0;  // C is camera; handled in main
    if (this.down('x')) throttleDelta -= 1;
    if (this.down('pageup')) throttleDelta += 1;
    if (this.down('pagedown')) throttleDelta -= 1;
    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      throttleDelta,
      brake: this.down(' '), // Space brakes; B drops cargo, handled in main
    };
  }
}
export const HELP_LINES = [
  ['Shift / X', 'Throttle up / down'],
  ['W S or ↑ ↓', 'Push / pull the stick'],
  ['A D or ← →', 'Bank left / right'],
  ['Hold mouse', 'Steer with the mouse'],
  ['F', 'Flaps: up · take-off · landing'],
  ['B', 'Drop the cargo crate'],
  ['Space', 'Brake on water and strip'],
  ['C', 'Camera: chase · cockpit · tower'],
  ['M', 'Chart overlay'],
  ['P', 'Pause'],
  ['R', 'Restart the sortie'],
];
