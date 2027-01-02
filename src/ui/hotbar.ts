import { TILE, type Atlas } from '../render/atlas';
import { getItem } from '../game/items';
import type { Inventory } from '../game/inventory';
import { drawItemIcon, durabilityBar } from './icons';

export class Hotbar {
  private slots: HTMLDivElement[] = [];
  private canvases: HTMLCanvasElement[] = [];
  private counts: HTMLSpanElement[] = [];
  private bars: HTMLDivElement[] = [];
  private shown: string[] = [];
  private sel = -1;

  constructor(private atlas: Atlas) {
    const style = document.createElement('style');
    style.textContent = `#hotbar{display:none;position:fixed;left:50%;bottom:14px;transform:translateX(-50%);gap:4px;padding:4px;background:rgba(0,0,0,.45);border-radius:4px;pointer-events:none}
body.ingame #hotbar{display:flex}
#hotbar .slot{width:46px;height:46px;box-sizing:border-box;border:3px solid #555;background:rgba(90,90,90,.55);display:flex;align-items:center;justify-content:center;position:relative}
#hotbar .slot.sel{border-color:#fff;background:rgba(150,150,150,.6)}
#hotbar canvas{width:32px;height:32px;image-rendering:pixelated}
#hotbar .num{position:absolute;left:2px;top:-1px;font:10px monospace;color:#fff;text-shadow:1px 1px #000}
#hotbar .cnt{position:absolute;right:2px;bottom:0;font:bold 13px monospace;color:#fff;text-shadow:1px 1px #000,-1px 1px #000,1px -1px #000,-1px -1px #000}
#hotbar .dur{position:absolute;left:5px;right:5px;bottom:2px;height:3px;background:#000;display:none}#hotbar .dur i{display:block;height:100%}`;
    document.head.appendChild(style);
    const bar = document.createElement('div');
    bar.id = 'hotbar';
    for (let i = 0; i < 9; i++) {
      const slot = document.createElement('div');
      slot.className = 'slot';
      const c = document.createElement('canvas');
      c.width = TILE; c.height = TILE;
      const num = document.createElement('span'); num.className = 'num'; num.textContent = String(i + 1);
      const cnt = document.createElement('span'); cnt.className = 'cnt';
      const dur = document.createElement('div'); dur.className = 'dur'; dur.appendChild(document.createElement('i'));
      slot.append(c, num, cnt, dur);
      bar.appendChild(slot);
      this.slots.push(slot); this.canvases.push(c); this.counts.push(cnt); this.bars.push(dur); this.shown.push('?');
    }
    document.body.appendChild(bar);
  }

  /** Redraws only slots whose contents changed. */
  update(inv: Inventory, selected: number): void {
    for (let i = 0; i < 9; i++) {
      const s = inv.get(i);
      const sig = s ? `${s.id}:${s.n}:${s.dmg}` : '';
      if (this.shown[i] === sig) continue;
      this.shown[i] = sig;
      drawItemIcon(this.canvases[i].getContext('2d')!, this.atlas, s ? s.id : 0);
      this.counts[i].textContent = s && s.n > 1 ? String(s.n) : '';
      const it = s ? getItem(s.id) : undefined, maxD = it?.tool?.durability ?? it?.ranged?.durability ?? it?.armor?.durability;
      const bar = this.bars[i];
      if (s && maxD && s.dmg > 0) {
        const { frac, color } = durabilityBar(s.dmg, maxD);
        bar.style.display = 'block';
        const fill = bar.firstElementChild as HTMLElement;
        fill.style.width = `${frac * 100}%`; fill.style.background = color;
      } else bar.style.display = 'none';
    }
    if (selected !== this.sel) { this.sel = selected; this.slots.forEach((s, j) => s.classList.toggle('sel', selected === j)); }
  }
}
