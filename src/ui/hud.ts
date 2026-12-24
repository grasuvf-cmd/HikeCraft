import type { Vitals } from '../game/vitals';

const HEART = ['..XX.XX..', '.XXXXXXX.', 'XXXXXXXXX', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '...XXX...', '....X....'];
const MEAT = ['.....MMM.', '....MMMMM', '....MMMMM', '....MMMMM', '...MMMMM.', '..MMMM...', '.BBM.....', 'BB.......'];
const SHIELD = ['XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
const BUBBLE = ['..XXX..', '.X...X.', 'X.....X', 'X.....X', 'X.....X', '.X...X.', '..XXX..'];
const S = 2; // pixel scale

function draw(ctx: CanvasRenderingContext2D, bmp: string[], ox: number, fill: (ch: string, x: number) => string | null): void {
  const w = bmp[0].length;
  ctx.fillStyle = '#000';
  for (let y = 0; y < bmp.length; y++) for (let x = 0; x < w; x++) if (bmp[y][x] !== '.') for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.fillRect(ox + (x + dx) * S, 1 + (y + dy) * S, S, S);
  for (let y = 0; y < bmp.length; y++) for (let x = 0; x < w; x++) { const c = fill(bmp[y][x], x); if (c && bmp[y][x] !== '.') { ctx.fillStyle = c; ctx.fillRect(ox + x * S, 1 + y * S, S, S); } }
}

/** Hearts, hunger and air bubbles above the hotbar (survival only). */
export class Hud {
  private root = document.createElement('div');
  private hearts = document.createElement('canvas');
  private hunger = document.createElement('canvas');
  private air = document.createElement('canvas');
  private armor = document.createElement('canvas');
  private sig = '';

  constructor() {
    const st = document.createElement('style');
    st.textContent = `#hud{display:none;position:fixed;left:50%;bottom:72px;transform:translateX(-50%);width:452px;pointer-events:none;flex-wrap:wrap;justify-content:space-between}
body.ingame.survival #hud{display:flex}#hud canvas{image-rendering:pixelated}#hud .airrow{width:100%;display:flex;justify-content:flex-end;height:22px}`;
    document.head.appendChild(st);
    this.root.id = 'hud';
    this.hearts.width = 10 * 20; this.hearts.height = 20;
    this.hunger.width = 10 * 20; this.hunger.height = 20;
    this.air.width = 10 * 16; this.air.height = 18;
    this.armor.width = 10 * 20; this.armor.height = 20;
    const airRow = document.createElement('div'); airRow.className = 'airrow'; airRow.appendChild(this.air);
    const armorRow = document.createElement('div'); armorRow.style.cssText = 'width:100%;height:22px'; armorRow.appendChild(this.armor);
    this.root.append(airRow, armorRow, this.hearts, this.hunger);
    document.body.appendChild(this.root);
  }

  update(v: Vitals, armor = 0): void {
    const bubbles = v.air < 15 ? Math.max(0, Math.ceil(v.air / 1.5)) : 0;
    const hp = Math.ceil(v.health - 1e-9); // armor makes damage fractional: show whole (half) hearts
    const sig = `${hp}|${v.hunger}|${bubbles}|${armor}`;
    if (sig === this.sig) return;
    this.sig = sig;
    const h = this.hearts.getContext('2d')!, u = this.hunger.getContext('2d')!, a = this.air.getContext('2d')!;
    const ar = this.armor.getContext('2d')!; ar.clearRect(0, 0, 200, 20);
    if (armor > 0) for (let i = 0; i < 10; i++) { const av = armor - i * 2; draw(ar, SHIELD, i * 20, (_c, x) => (av >= 2 ? '#c9d2de' : av === 1 ? (x < 3.5 ? '#c9d2de' : '#3a3f48') : '#3a3f48')); }
    h.clearRect(0, 0, 200, 20); u.clearRect(0, 0, 200, 20); a.clearRect(0, 0, 160, 18);
    for (let i = 0; i < 10; i++) {
      const hv = hp - i * 2; // >=2 full, 1 half
      draw(h, HEART, i * 20, (_c, x) => (hv >= 2 ? '#e8262b' : hv === 1 ? (x < 4.5 ? '#e8262b' : '#3b1d1d') : '#3b1d1d'));
      const fv = v.hunger - (9 - i) * 2; // drawn right-to-left like the original
      draw(u, MEAT, i * 20, (c) => (c === 'B' ? (fv >= 1 ? '#f2eee0' : '#4a4a4a') : fv >= 2 ? '#b8672f' : fv === 1 ? '#8a5a37' : '#3f2d22'));
    }
    for (let i = 0; i < bubbles; i++) draw(a, BUBBLE, (10 - bubbles + i) * 16, () => '#9fd8ff');
  }
}
