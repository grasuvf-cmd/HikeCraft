import { BLOCKS } from '../world/blocks';
import { TILE, type Atlas } from '../render/atlas';

export class Hotbar {
  private slots: HTMLDivElement[] = [];

  constructor(blockIds: number[], atlas: Atlas) {
    const style = document.createElement('style');
    style.textContent = `#hotbar{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);display:flex;gap:4px;padding:4px;background:rgba(0,0,0,.45);border-radius:4px;pointer-events:none}
#hotbar .slot{width:46px;height:46px;box-sizing:border-box;border:3px solid #555;background:rgba(90,90,90,.55);display:flex;align-items:center;justify-content:center;position:relative}
#hotbar .slot.sel{border-color:#fff;background:rgba(150,150,150,.6)}
#hotbar canvas{width:32px;height:32px;image-rendering:pixelated}
#hotbar .num{position:absolute;left:2px;top:-1px;font:10px monospace;color:#fff;text-shadow:1px 1px #000}`;
    document.head.appendChild(style);
    const bar = document.createElement('div');
    bar.id = 'hotbar';
    const W = atlas.canvas.width, H = atlas.canvas.height;
    blockIds.forEach((id, i) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      const c = document.createElement('canvas');
      c.width = TILE; c.height = TILE;
      const [u0, , , v1] = atlas.uv(BLOCKS[id].tex.side);
      c.getContext('2d')!.drawImage(atlas.canvas, Math.round(u0 * W), Math.round((1 - v1) * H), TILE, TILE, 0, 0, TILE, TILE);
      const num = document.createElement('span');
      num.className = 'num'; num.textContent = String(i + 1);
      slot.append(c, num);
      bar.appendChild(slot);
      this.slots.push(slot);
    });
    document.body.appendChild(bar);
    this.select(0);
  }

  select(i: number): void { this.slots.forEach((s, j) => s.classList.toggle('sel', i === j)); }
}
