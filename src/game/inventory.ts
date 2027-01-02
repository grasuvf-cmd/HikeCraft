import { getItem, isValidItem, maxStack } from './items';

export interface Stack { id: number; n: number; dmg: number }
export type RawStack = [number, number, number];
export const INV_SIZE = 36; // 0-8 hotbar, 9-35 main
export const HOTBAR_SIZE = 9;

export const stackOf = (id: number, n = 1, dmg = 0): Stack => ({ id, n, dmg });

export class Inventory {
  slots: (Stack | null)[] = Array.from({ length: INV_SIZE }, () => null);
  /** Worn armor: [helmet, chestplate, leggings, boots]. Saved with the inventory. */
  armor: (Stack | null)[] = [null, null, null, null];

  get(i: number): Stack | null { return this.slots[i]; }
  set(i: number, s: Stack | null): void { this.slots[i] = s && s.n > 0 ? s : null; }
  decrement(i: number, n = 1): void { const s = this.slots[i]; if (!s) return; s.n -= n; if (s.n <= 0) this.slots[i] = null; }

  /** Adds a stack (merging first, then empty slots, hotbar first). Returns what did not fit, or null. */
  add(s: Stack): Stack | null {
    let n = s.n;
    const max = maxStack(s.id);
    if (max > 1) {
      for (let i = 0; i < INV_SIZE && n > 0; i++) {
        const t = this.slots[i];
        if (t && t.id === s.id && t.dmg === s.dmg && t.n < max) { const m = Math.min(max - t.n, n); t.n += m; n -= m; }
      }
    }
    for (let i = 0; i < INV_SIZE && n > 0; i++) {
      if (!this.slots[i]) { const m = Math.min(max, n); this.slots[i] = { id: s.id, n: m, dmg: s.dmg }; n -= m; }
    }
    return n > 0 ? { id: s.id, n, dmg: s.dmg } : null;
  }

  /** Removes n items of this kind from anywhere in the inventory. All or nothing: returns false (and changes nothing) if there are fewer than n. */
  take(id: number, n = 1): boolean {
    if (this.total(id) < n) return false;
    for (let i = INV_SIZE - 1; i >= 0 && n > 0; i--) { const s = this.slots[i]; if (s && s.id === id) { const m = Math.min(s.n, n); this.decrement(i, m); n -= m; } }
    return true;
  }

  total(id: number): number { let t = 0; for (const s of this.slots) if (s && s.id === id) t += s.n; return t; }
  clear(): Stack[] { const all = [...this.slots, ...this.armor].filter((s): s is Stack => !!s); this.slots = this.slots.map(() => null); this.armor = [null, null, null, null]; return all; }

  serialize(): (RawStack | null)[] { return this.slots.map((s) => (s ? [s.id, s.n, s.dmg] : null)); }
  serializeArmor(): (RawStack | null)[] { return this.armor.map((s) => (s ? [s.id, 1, s.dmg] : null)); }
  static restore(raw: unknown, armorRaw?: unknown): Inventory {
    const inv = new Inventory();
    if (Array.isArray(armorRaw)) for (let i = 0; i < 4; i++) {
      const r = armorRaw[i];
      if (Array.isArray(r) && isValidItem(r[0]) && getItem(r[0])?.armor?.slot === i) inv.armor[i] = { id: r[0], n: 1, dmg: Number.isInteger(r[2]) && r[2] > 0 ? r[2] : 0 };
    }
    if (!Array.isArray(raw)) return inv;
    for (let i = 0; i < INV_SIZE; i++) {
      const r = raw[i];
      if (Array.isArray(r) && r.length >= 2 && isValidItem(r[0]) && Number.isInteger(r[1]) && r[1] >= 1 && r[1] <= maxStack(r[0])) {
        inv.slots[i] = { id: r[0], n: r[1], dmg: Number.isInteger(r[2]) && r[2] > 0 ? r[2] : 0 };
      }
    }
    return inv;
  }
}
