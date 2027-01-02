import { TILE, type Atlas } from '../render/atlas';
import { allItemIds, getItem, itemName, maxStack } from '../game/items';
import { Inventory, stackOf, type Stack } from '../game/inventory';
import { consumeGrid, matchGrid, type CraftMatch } from '../game/crafting';
import { FUELS, SMELTS, SMELT_TIME } from '../game/smelting';
import type { BlockEntity } from '../world/blockEntity';
import type { GameMode } from '../save/types';
import { drawItemIcon, durabilityBar } from './icons';

export type ScreenKind = 'inventory' | 'crafting' | 'chest' | 'furnace';
type Ref = { t: 'inv'; i: number } | { t: 'craft'; i: number } | { t: 'out' } | { t: 'pal'; id: number } | { t: 'ext'; i: number } | { t: 'armor'; i: number };
interface SlotEl { el: HTMLDivElement; canvas: HTMLCanvasElement; cnt: HTMLSpanElement; dur: HTMLDivElement; ref: Ref; sig: string }

const CSS = `#invscreen{position:fixed;inset:0;z-index:15;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.55);font-family:system-ui,sans-serif;color:#fff;user-select:none}
#invscreen.show{display:flex}
#invscreen .invpanel{max-height:96vh;overflow-y:auto;background:#3b3f44;border:3px solid #1b1d20;border-radius:6px;padding:10px 12px;box-shadow:0 8px 30px #000a}
#invscreen .title{font-weight:600;margin:0 0 6px;font-size:14px;opacity:.9}
#invscreen .grid{display:grid;gap:3px}
#invscreen .slot{width:38px;height:38px;box-sizing:border-box;background:#23262a;border:2px solid #14161a;position:relative;display:flex;align-items:center;justify-content:center}
#invscreen .slot:hover{background:#4b5058}
#invscreen canvas{width:30px;height:30px;image-rendering:pixelated;pointer-events:none}
#invscreen .cnt{position:absolute;right:1px;bottom:-1px;font:bold 12px monospace;text-shadow:1px 1px #000,-1px 1px #000,1px -1px #000,-1px -1px #000;pointer-events:none}
#invscreen .dur{position:absolute;left:4px;right:4px;bottom:2px;height:3px;background:#000;display:none;pointer-events:none}#invscreen .dur i{display:block;height:100%}
#invscreen .craftrow{display:flex;align-items:center;gap:14px;margin:4px 0 10px;justify-content:center}
#invscreen .arrow{font-size:26px;opacity:.7}
#invscreen .out .slot{width:46px;height:46px}#invscreen .out canvas{width:36px;height:36px}
#invscreen .palwrap{max-height:208px;overflow-y:auto;margin-bottom:10px;padding-right:4px;background:#2b2e32;padding:3px}
#invscreen .gap{height:8px}
#invscreen .furn{display:flex;align-items:center;gap:16px;justify-content:center;margin:4px 0 10px}
#invscreen .furncol{display:flex;flex-direction:column;align-items:center;gap:6px}
#invscreen .flame{width:22px;height:22px;background:#2a2d31;position:relative;overflow:hidden;border:1px solid #14161a}
#invscreen .flame i{position:absolute;left:0;right:0;bottom:0;background:linear-gradient(#ffd84a,#e8731c);height:0}
#invscreen .prog{width:48px;height:16px;background:#2a2d31;border:1px solid #14161a;position:relative}
#invscreen .prog i{position:absolute;left:0;top:0;bottom:0;background:#e8e8e8;width:0}
#invcursor{position:fixed;z-index:30;pointer-events:none;width:30px;height:30px;display:none}
#invcursor canvas{width:30px;height:30px;image-rendering:pixelated}
#invcursor .cnt{position:absolute;right:-2px;bottom:-4px;font:bold 12px monospace;color:#fff;text-shadow:1px 1px #000,-1px 1px #000,1px -1px #000,-1px -1px #000}
#invtip{position:fixed;z-index:31;pointer-events:none;background:#150a1fee;border:1px solid #5b3a8a;padding:3px 7px;border-radius:3px;font:13px system-ui,sans-serif;color:#fff;display:none;white-space:nowrap}`;

const sameKind = (a: Stack, b: Stack) => a.id === b.id && a.dmg === b.dmg;

/** Inventory / crafting (2x2 or 3x3) / creative item picker. Pure DOM; mutates the Inventory it is given. */
export class InventoryScreen {
  private root = document.createElement('div');
  private cursorEl = document.createElement('div');
  private cursorCanvas = document.createElement('canvas');
  private cursorCnt = document.createElement('span');
  private tip = document.createElement('div');
  private slots: SlotEl[] = [];
  private grid: (Stack | null)[] = [];
  private gw = 2;
  private cursor: Stack | null = null;
  private match: CraftMatch | null = null;
  private hovered: Ref | null = null;
  private opened = false;
  private ext: BlockEntity | null = null;
  private kind: ScreenKind = 'inventory';
  private flameFill: HTMLElement | null = null;
  private arrowFill: HTMLElement | null = null;

  constructor(private atlas: Atlas, private inv: Inventory, private o: { mode: () => GameMode; onClose: () => void; dropOut: (s: Stack) => void }) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.root.id = 'invscreen';
    this.cursorEl.id = 'invcursor'; this.cursorCanvas.width = TILE; this.cursorCanvas.height = TILE; this.cursorCnt.className = 'cnt';
    this.cursorEl.append(this.cursorCanvas, this.cursorCnt);
    this.tip.id = 'invtip';
    document.body.append(this.root, this.cursorEl, this.tip);
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    this.root.addEventListener('mousedown', (e) => {
      if (e.target !== this.root || !this.cursor) return; // click outside the panel: throw the held item away
      if (this.o.mode() === 'survival') this.o.dropOut(e.button === 2 ? { ...this.cursor, n: 1 } : this.cursor);
      if (e.button === 2 && this.cursor.n > 1) this.cursor.n--; else this.cursor = null;
      this.render();
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.opened) return;
      this.cursorEl.style.left = `${e.clientX - 15}px`; this.cursorEl.style.top = `${e.clientY - 15}px`;
      this.tip.style.left = `${e.clientX + 14}px`; this.tip.style.top = `${e.clientY - 28}px`;
    });
    window.addEventListener('keydown', (e) => {
      if (!this.opened) return;
      if (e.code === 'Escape' || e.code === 'KeyE') { e.preventDefault(); this.close(); return; }
      const m = /^Digit([1-9])$/.exec(e.code);
      if (m && this.hovered && this.hovered.t === 'inv') { // hover a slot + press 1-9: swap with that hotbar slot
        const a = this.hovered.i, b = Number(m[1]) - 1, t = this.inv.get(a);
        this.inv.set(a, this.inv.get(b)); this.inv.set(b, t); this.render();
      }
    });
  }

  get isOpen(): boolean { return this.opened; }

  open(kind: ScreenKind, ext: BlockEntity | null = null): void {
    this.kind = kind; this.ext = ext;
    this.gw = kind === 'crafting' ? 3 : 2;
    this.flameFill = this.arrowFill = null;
    this.grid = Array.from({ length: this.gw * this.gw }, () => null);
    this.cursor = null; this.hovered = null; this.slots = [];
    const creative = this.o.mode() === 'creative';
    const panel = document.createElement('div'); panel.className = 'invpanel';
    const title = document.createElement('div'); title.className = 'title';
    title.textContent = kind === 'crafting' ? 'Crafting' : kind === 'chest' ? 'Chest' : kind === 'furnace' ? 'Furnace' : creative ? 'Creative Inventory' : 'Inventory';
    panel.appendChild(title);

    if (kind === 'chest' && ext) {
      panel.appendChild(this.makeGrid(9, ext.slots.map((_, i): Ref => ({ t: 'ext', i }))));
      const g0 = document.createElement('div'); g0.className = 'gap'; panel.appendChild(g0);
    } else if (kind === 'furnace' && ext) {
      const row = document.createElement('div'); row.className = 'furn';
      const col = document.createElement('div'); col.className = 'furncol';
      const flame = document.createElement('div'); flame.className = 'flame'; this.flameFill = document.createElement('i'); flame.appendChild(this.flameFill);
      col.append(this.makeGrid(1, [{ t: 'ext', i: 0 }]), flame, this.makeGrid(1, [{ t: 'ext', i: 1 }]));
      const prog = document.createElement('div'); prog.className = 'prog'; this.arrowFill = document.createElement('i'); prog.appendChild(this.arrowFill);
      const out = document.createElement('div'); out.className = 'out'; out.appendChild(this.makeGrid(1, [{ t: 'ext', i: 2 }]));
      row.append(col, prog, out);
      panel.appendChild(row);
    } else if (kind === 'inventory' && creative) {
      const wrap = document.createElement('div'); wrap.className = 'palwrap';
      wrap.appendChild(this.makeGrid(9, allItemIds().map((id): Ref => ({ t: 'pal', id }))));
      panel.appendChild(wrap);
    } else {
      const row = document.createElement('div'); row.className = 'craftrow';
      if (kind === 'inventory') row.appendChild(this.makeGrid(1, [0, 1, 2, 3].map((i): Ref => ({ t: 'armor', i }))));
      row.appendChild(this.makeGrid(this.gw, this.grid.map((_, i): Ref => ({ t: 'craft', i }))));
      const arrow = document.createElement('span'); arrow.className = 'arrow'; arrow.textContent = '➜';
      const out = document.createElement('div'); out.className = 'out'; out.appendChild(this.makeGrid(1, [{ t: 'out' }]));
      row.append(arrow, out);
      panel.appendChild(row);
    }
    panel.appendChild(this.makeGrid(9, Array.from({ length: 27 }, (_, i): Ref => ({ t: 'inv', i: 9 + i }))));
    const gap = document.createElement('div'); gap.className = 'gap'; panel.appendChild(gap);
    panel.appendChild(this.makeGrid(9, Array.from({ length: 9 }, (_, i): Ref => ({ t: 'inv', i }))));
    this.root.replaceChildren(panel);
    this.root.classList.add('show');
    this.opened = true;
    this.render();
  }

  close(): void {
    if (!this.opened) return;
    this.opened = false;
    for (const s of [...this.grid, this.cursor]) if (s) { const left = this.inv.add(s); if (left && this.o.mode() === 'survival') this.o.dropOut(left); }
    this.grid = []; this.cursor = null; this.ext = null;
    this.root.classList.remove('show'); this.cursorEl.style.display = 'none'; this.tip.style.display = 'none';
    this.o.onClose();
  }

  private makeGrid(cols: number, refs: Ref[]): HTMLDivElement {
    const g = document.createElement('div'); g.className = 'grid'; g.style.gridTemplateColumns = `repeat(${cols}, auto)`;
    for (const ref of refs) {
      const el = document.createElement('div'); el.className = 'slot';
      el.dataset.ref = ref.t === 'inv' || ref.t === 'craft' || ref.t === 'ext' || ref.t === 'armor' ? `${ref.t}${ref.i}` : ref.t === 'pal' ? `pal${ref.id}` : 'out';
      const canvas = document.createElement('canvas'); canvas.width = TILE; canvas.height = TILE;
      const cnt = document.createElement('span'); cnt.className = 'cnt';
      const dur = document.createElement('div'); dur.className = 'dur'; dur.appendChild(document.createElement('i'));
      el.append(canvas, cnt, dur);
      el.addEventListener('mousedown', (e) => { e.preventDefault(); this.click(ref, e.button, e.shiftKey); });
      el.addEventListener('mouseenter', () => { this.hovered = ref; this.showTip(ref); });
      el.addEventListener('mouseleave', () => { if (this.hovered === ref) this.hovered = null; this.tip.style.display = 'none'; });
      g.appendChild(el);
      this.slots.push({ el, canvas, cnt, dur, ref, sig: '?' });
    }
    return g;
  }

  // ---- slot access ----
  private get(ref: Ref): Stack | null {
    switch (ref.t) {
      case 'inv': return this.inv.get(ref.i);
      case 'craft': return this.grid[ref.i];
      case 'out': return this.match ? { ...this.match.result } : null;
      case 'pal': return stackOf(ref.id, maxStack(ref.id));
      case 'ext': return this.ext!.slots[ref.i];
      case 'armor': return this.inv.armor[ref.i];
    }
  }
  private set(ref: Ref, s: Stack | null): void {
    if (ref.t === 'inv') this.inv.set(ref.i, s); else if (ref.t === 'craft') this.grid[ref.i] = s && s.n > 0 ? s : null;
    else if (ref.t === 'ext') this.ext!.slots[ref.i] = s && s.n > 0 ? s : null;
    else if (ref.t === 'armor') this.inv.armor[ref.i] = s && s.n > 0 ? s : null;
  }

  // ---- clicks ----
  private click(ref: Ref, button: number, shift: boolean): void {
    if (ref.t === 'pal') this.clickPalette(ref.id, button, shift);
    else if (ref.t === 'out') this.clickOutput(shift);
    else this.clickSlot(ref, button, shift);
    this.render();
  }

  private clickPalette(id: number, button: number, shift: boolean): void {
    const max = maxStack(id);
    if (shift) { this.inv.add(stackOf(id, max)); return; }
    if (this.cursor) { this.cursor = null; return; } // clicking the palette with an item deletes it
    this.cursor = stackOf(id, button === 2 ? 1 : max);
  }

  /** Furnace slots only accept what they can use; the output slot is take-only. */
  private canPlace(ref: Ref, st: Stack): boolean {
    if (ref.t === 'armor') return getItem(st.id)?.armor?.slot === ref.i;
    if (ref.t !== 'ext' || this.kind !== 'furnace') return true;
    return ref.i === 0 ? SMELTS[st.id] !== undefined : ref.i === 1 ? FUELS[st.id] !== undefined : false;
  }

  private clickSlot(ref: Ref, button: number, shift: boolean): void {
    const cur = this.cursor, s = this.get(ref);
    if (ref.t === 'ext' && this.kind === 'furnace' && ref.i === 2) { // output: take only
      if (shift && s) { const left = this.inv.add(s); this.set(ref, left); }
      else if (s && !cur) { this.cursor = s; this.set(ref, null); }
      else if (s && cur && sameKind(cur, s) && cur.n + s.n <= maxStack(s.id)) { cur.n += s.n; this.set(ref, null); }
      return;
    }
    if (cur && (ref.t === 'ext' || ref.t === 'armor') && !this.canPlace(ref, cur)) return;
    if (shift && s) { this.quickMove(ref, s); return; }
    if (button !== 2) {
      if (!cur) { if (s) { this.cursor = s; this.set(ref, null); } }
      else if (!s) { this.set(ref, cur); this.cursor = null; }
      else if (sameKind(cur, s) && maxStack(s.id) > 1) { const m = Math.min(maxStack(s.id) - s.n, cur.n); s.n += m; cur.n -= m; if (cur.n <= 0) this.cursor = null; }
      else { this.set(ref, cur); this.cursor = s; }
    } else {
      if (!cur) { if (s) { const take = Math.ceil(s.n / 2); this.cursor = { ...s, n: take }; s.n -= take; if (s.n <= 0) this.set(ref, null); } }
      else if (!s) { this.set(ref, { ...cur, n: 1 }); cur.n -= 1; if (cur.n <= 0) this.cursor = null; }
      else if (sameKind(cur, s) && s.n < maxStack(s.id)) { s.n += 1; cur.n -= 1; if (cur.n <= 0) this.cursor = null; }
      else { this.set(ref, cur); this.cursor = s; }
    }
  }

  private quickMove(ref: Ref, s: Stack): void {
    if (ref.t === 'craft' || ref.t === 'ext' || ref.t === 'armor') { const left = this.inv.add(s); this.set(ref, left); return; }
    if (ref.t !== 'inv') return;
    const worn = getItem(s.id)?.armor; // shift-click armor to put it on
    if (worn && !this.ext && this.o.mode() === 'survival' && !this.inv.armor[worn.slot]) { this.inv.armor[worn.slot] = { ...s, n: 1 }; this.inv.decrement(ref.i); return; }
    if (this.ext) { // shift-click from the inventory into the open container
      const e = this.ext, max = maxStack(s.id);
      const range = e.type === 'furnace' ? (SMELTS[s.id] !== undefined && FUELS[s.id] === undefined ? [0] : FUELS[s.id] !== undefined ? [1] : []) : e.slots.map((_, i) => i);
      let left = s.n;
      for (const i of range) { const t = e.slots[i]; if (t && sameKind(t, s) && t.n < max && left > 0) { const m = Math.min(max - t.n, left); t.n += m; left -= m; } }
      for (const i of range) if (!e.slots[i] && left > 0) { const m = Math.min(max, left); e.slots[i] = { ...s, n: m }; left -= m; }
      if (!range.length) { /* nothing here accepts it: fall through to the normal inventory shuffle */ }
      else { if (left <= 0) this.inv.set(ref.i, null); else s.n = left; return; }
    }
    const to = ref.i < 9 ? ([9, 36] as const) : ([0, 9] as const);
    const max = maxStack(s.id);
    let n = s.n;
    for (let i = to[0]; i < to[1] && n > 0; i++) { const t = this.inv.get(i); if (t && sameKind(t, s) && t.n < max) { const m = Math.min(max - t.n, n); t.n += m; n -= m; } }
    for (let i = to[0]; i < to[1] && n > 0; i++) if (!this.inv.get(i)) { const m = Math.min(max, n); this.inv.set(i, { ...s, n: m }); n -= m; }
    if (n <= 0) this.inv.set(ref.i, null); else s.n = n;
  }

  private clickOutput(shift: boolean): void {
    const take = () => {
      if (!this.match) return false;
      const r = { ...this.match.result };
      if (shift) { const left = this.inv.add(r); if (left) { if (this.o.mode() === 'survival') this.o.dropOut(left); } }
      else if (!this.cursor) this.cursor = r;
      else if (sameKind(this.cursor, r) && this.cursor.n + r.n <= maxStack(r.id)) this.cursor.n += r.n;
      else return false;
      consumeGrid(this.grid);
      this.match = matchGrid(this.grid, this.gw);
      return true;
    };
    if (!shift) { take(); return; }
    for (let i = 0; i < 64 && take(); i++) { /* craft as many as the ingredients allow */ }
  }

  /** Call every frame while open: animates the furnace and keeps slot contents in sync with the running furnace. */
  tick(): void {
    if (!this.opened) return;
    if (this.ext && this.kind === 'furnace') {
      if (this.flameFill) this.flameFill.style.height = `${this.ext.burnMax > 0 ? Math.max(0, Math.min(1, this.ext.burn / this.ext.burnMax)) * 100 : 0}%`;
      if (this.arrowFill) this.arrowFill.style.width = `${Math.min(1, this.ext.cook / SMELT_TIME) * 100}%`;
    }
    if (this.ext) this.render();
  }

  // ---- drawing ----
  private showTip(ref: Ref): void {
    const s = this.get(ref);
    if (!s || this.cursor) { this.tip.style.display = 'none'; return; }
    this.tip.textContent = itemName(s.id);
    this.tip.style.display = 'block';
  }

  private paint(el: HTMLElement, canvas: HTMLCanvasElement, cnt: HTMLElement, dur: HTMLElement, s: Stack | null): void {
    drawItemIcon(canvas.getContext('2d')!, this.atlas, s ? s.id : 0);
    cnt.textContent = s && s.n > 1 ? String(s.n) : '';
    const it = s ? getItem(s.id) : undefined, maxD = it?.tool?.durability ?? it?.armor?.durability ?? it?.ranged?.durability;
    if (s && maxD && s.dmg > 0) {
      const { frac, color } = durabilityBar(s.dmg, maxD);
      dur.style.display = 'block';
      const f = dur.firstElementChild as HTMLElement; f.style.width = `${frac * 100}%`; f.style.background = color;
    } else dur.style.display = 'none';
    void el;
  }

  private render(): void {
    this.match = matchGrid(this.grid, this.gw);
    for (const sl of this.slots) {
      const s = this.get(sl.ref);
      const sig = s ? `${s.id}:${s.n}:${s.dmg}` : '';
      if (sig === sl.sig) continue;
      sl.sig = sig;
      this.paint(sl.el, sl.canvas, sl.cnt, sl.dur, s);
    }
    this.paint(this.cursorEl, this.cursorCanvas, this.cursorCnt, document.createElement('div'), this.cursor);
    this.cursorEl.style.display = this.cursor ? 'block' : 'none';
    if (this.cursor) this.tip.style.display = 'none';
  }
}
