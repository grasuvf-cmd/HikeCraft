// Furnace rules: what smelts into what, what burns for how long, and the per-tick state machine. Pure.
import { Id } from '../world/blocks';
import type { BlockEntity } from '../world/blockEntity';
import { Item, maxStack } from './items';

export const SMELT_TIME = 10; // seconds per item
export const SMELTS: Record<number, number> = {
  [Id.IRON_ORE]: Item.IRON_INGOT, [Id.GOLD_ORE]: Item.GOLD_INGOT, [Id.SAND]: Id.GLASS, [Id.COBBLESTONE]: Id.STONE,
  [Id.RED_SAND]: Id.GLASS, [Id.CLAY]: Id.TERRACOTTA,
  [Item.RAW_BEEF]: Item.COOKED_BEEF, [Item.RAW_PORKCHOP]: Item.COOKED_PORKCHOP, [Item.RAW_MUTTON]: Item.COOKED_MUTTON, [Item.RAW_CHICKEN]: Item.COOKED_CHICKEN,
};
/** Burn time in seconds. */
export const FUELS: Record<number, number> = {
  [Item.COAL]: 80, [Id.COAL_BLOCK]: 800, [Id.LOG]: 15, [Id.BIRCH_LOG]: 15, [Id.SPRUCE_LOG]: 15, [Id.JUNGLE_LOG]: 15, [Id.ACACIA_LOG]: 15,
  [Id.PLANKS]: 15, [Id.CRAFTING_TABLE]: 15, [Id.CHEST]: 15, [Item.STICK]: 5,
};
export const IN = 0, FUEL = 1, OUT = 2;

function canSmelt(e: BlockEntity): boolean {
  const input = e.slots[IN];
  if (!input) return false;
  const out = SMELTS[input.id];
  if (out === undefined) return false;
  const o = e.slots[OUT];
  return !o || (o.id === out && o.n < maxStack(out));
}

/** Advances a furnace by dt seconds. Returns true while it is burning (used to swap the lit/unlit block). */
export function updateFurnace(e: BlockEntity, dt: number): boolean {
  let left = dt;
  // step in slices so a long frame can't skip over a finished item or an exhausted fuel
  while (left > 1e-9) {
    const smeltable = canSmelt(e);
    if (e.burn <= 0 && smeltable) {
      const f = e.slots[FUEL];
      const t = f ? FUELS[f.id] : undefined;
      if (f && t) { f.n -= 1; if (f.n <= 0) e.slots[FUEL] = null; e.burn = e.burnMax = t; }
    }
    if (e.burn <= 0) { e.cook = Math.max(0, e.cook - left * 2); break; }
    let step = Math.min(left, e.burn);
    if (smeltable) step = Math.min(step, SMELT_TIME - e.cook);
    e.burn -= step; left -= step;
    if (smeltable) {
      e.cook += step;
      if (e.cook >= SMELT_TIME - 1e-9) {
        const input = e.slots[IN]!, out = SMELTS[input.id];
        input.n -= 1; if (input.n <= 0) e.slots[IN] = null;
        const o = e.slots[OUT];
        if (o) o.n += 1; else e.slots[OUT] = { id: out, n: 1, dmg: 0 };
        e.cook = 0;
      }
    } else e.cook = Math.max(0, e.cook - step * 2);
  }
  return e.burn > 0;
}
