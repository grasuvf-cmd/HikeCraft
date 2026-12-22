// Armor: worn in 4 slots (helmet, chestplate, leggings, boots). Each armor point removes 4% of incoming damage (max 20 points = 80%).
import { getItem } from './items';
import type { Inventory, Stack } from './inventory';

export const armorPoints = (inv: Inventory): number => {
  let p = 0;
  for (const s of inv.armor) if (s) p += getItem(s.id)?.armor?.points ?? 0;
  return p;
};
export const reduceDamage = (dmg: number, points: number): number => dmg * (1 - Math.min(20, points) / 25);

/** After a hit of `dmg`, every worn piece loses max(1, floor(dmg/4)) durability; broken pieces disappear. Returns true if one broke. */
export function wearArmor(inv: Inventory, dmg: number): boolean {
  let broke = false;
  for (let i = 0; i < 4; i++) {
    const s = inv.armor[i];
    if (!s) continue;
    s.dmg += Math.max(1, Math.floor(dmg / 4));
    if (s.dmg >= (getItem(s.id)?.armor?.durability ?? 1)) { inv.armor[i] = null; broke = true; }
  }
  return broke;
}

/** Puts `s` into its armor slot; returns the previously worn piece (to put back in the hand/inventory), or null. `undefined` = not armor. */
export function equip(inv: Inventory, s: Stack): Stack | null | undefined {
  const a = getItem(s.id)?.armor;
  if (!a) return undefined;
  const old = inv.armor[a.slot];
  inv.armor[a.slot] = { ...s, n: 1 };
  return old;
}
