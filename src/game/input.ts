/** Raw keyboard/mouse state with pointer lock. Call endFrame() once per frame. */
export class Input {
  locked = false;
  keys = new Set<string>();
  pressed = new Set<string>(); // keys pressed this frame
  buttons = new Set<number>();
  mdx = 0; mdy = 0; wheel = 0;

  constructor(el: HTMLElement, onLockChange: (locked: boolean) => void) {
    el.addEventListener('click', () => { if (!this.locked) el.requestPointerLock(); });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === el;
      if (!this.locked) { this.keys.clear(); this.buttons.clear(); }
      onLockChange(this.locked);
    });
    document.addEventListener('mousemove', (e) => { if (this.locked) { this.mdx += e.movementX; this.mdy += e.movementY; } });
    window.addEventListener('mousedown', (e) => { if (this.locked) this.buttons.add(e.button); });
    window.addEventListener('mouseup', (e) => this.buttons.delete(e.button));
    window.addEventListener('wheel', (e) => { if (this.locked) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    window.addEventListener('keydown', (e) => {
      if (!this.locked) return;
      if (e.code === 'Space') e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  endFrame(): void { this.mdx = 0; this.mdy = 0; this.wheel = 0; this.pressed.clear(); }
}
