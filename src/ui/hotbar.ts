import { BLOCKS } from '../world/blocks';
import { TILE, type Atlas } from '../render/atlas';

export class Hotbar {
  private slots: HTMLDivElement[] = [];
  private canvases: HTMLCanvasElement[] = [];
  private shown: number[] = [];
  private sel = -1;

  constructor(private atlas: Atlas) {
    const style = document.createElement('style');
    style.textContent = `#hotbar{display:none;position:fixed;left:50%;bottom:14px;transform:translateX(-50%);display:flex;gap:4px;padding:4px;background:rgba(0,0,0,.45);border-radius:4px;pointer-events:none}
body.ingame #hotbar{display:flex}
#hotbar .slot{width:46px;height:46px;box-sizing:border-box;border:3px solid #555;background:rgba(90,90,90,.55);display:flex;align-items:center;justify-content:center;position:relative}
#hotbar .slot.sel{border-color:#fff;background:rgba(150,150,150,.6)}
#hotbar canvas{width:32px;height:32px;image-rendering:pixelated}
#hotbar .num{position:absolute;left:2px;top:-1px;font:10px monospace;color:#fff;text-shadow:1px 1px #000}`;
    document.head.appendChild(style);
    const bar = document.createElement('div');
    bar.id = 'hotbar';
    for (let i = 0; i < 9; i++) {
      const slot = document.createElement('div');
      slot.className = 'slot';
      const c = document.createElement('canvas');
      c.width = TILE; c.height = TILE;
      const num = document.createElement('span');
      num.className = 'num'; num.textContent = String(i + 1);
      slot.append(c, num);
      bar.appendChild(slot);
      this.slots.push(slot); this.canvases.push(c); this.shown.push(-1);
    }
    document.body.appendChild(bar);
  }

  /** Redraws only slots whose block changed. */
  update(blockIds: number[], selected: number): void {
    const W = this.atlas.canvas.width, H = this.atlas.canvas.height;
    blockIds.forEach((id, i) => {
      if (this.shown[i] === id) return;
      this.shown[i] = id;
      const ctx = this.canvases[i].getContext('2d')!;
      ctx.clearRect(0, 0, TILE, TILE);
      const [u0, , , v1] = this.atlas.uv(BLOCKS[id].tex.side);
      ctx.drawImage(this.atlas.canvas, Math.round(u0 * W), Math.round((1 - v1) * H), TILE, TILE, 0, 0, TILE, TILE);
    });
    if (selected !== this.sel) { this.sel = selected; this.slots.forEach((s, j) => s.classList.toggle('sel', selected === j)); }
  }
}
