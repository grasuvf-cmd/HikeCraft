// Item registry. Ids < 256 are BLOCK items (id == block id). Ids >= 256 are non-block items. Ids are STABLE: only append.
import { BLOCKS } from '../world/blocks';

export type ToolType = 'pickaxe' | 'axe' | 'shovel' | 'sword' | 'hoe' | 'shears';
export interface ToolDef { type: ToolType; tier: number; speed: number; durability: number; damage: number }
export interface FoodDef { hunger: number; sat: number }
export interface ArmorDef { slot: number; points: number; durability: number }
export interface RangedDef { durability: number }
export interface ItemDef { id: number; name: string; icon: string; maxStack: number; block?: number; tool?: ToolDef; food?: FoodDef; armor?: ArmorDef; ranged?: RangedDef }

export const Item = { STICK: 256, COAL: 257, IRON_INGOT: 258, GOLD_INGOT: 259, DIAMOND: 260, REDSTONE: 261, LAPIS: 262, APPLE: 263, BREAD: 264, DOOR: 300, SEEDS: 301, WHEAT: 302,
  RAW_BEEF: 303, COOKED_BEEF: 304, RAW_PORKCHOP: 305, COOKED_PORKCHOP: 306, RAW_MUTTON: 307, COOKED_MUTTON: 308, RAW_CHICKEN: 309, COOKED_CHICKEN: 310, LEATHER: 311, FEATHER: 312, SHEARS: 313, BED: 314, EGG: 315, TATTERED_CLOTH: 316, SILK_THREAD: 317, FLINT: 318, BOW: 319, ARROW: 336 } as const;

/** Armor: ids 320-335 = 320 + material*4 + slot (0 helmet, 1 chestplate, 2 leggings, 3 boots). */
export const ARMOR_BASE = 320;
export const ARMOR_SLOTS = ['helmet', 'chestplate', 'leggings', 'boots'] as const;
export const ARMOR_MATERIALS = [
  { key: 'leather', points: [1, 3, 2, 1], durability: [55, 80, 75, 65] },
  { key: 'iron', points: [2, 6, 5, 2], durability: [165, 240, 225, 195] },
  { key: 'golden', points: [2, 5, 3, 1], durability: [77, 112, 105, 91] },
  { key: 'diamond', points: [3, 8, 6, 3], durability: [363, 528, 495, 429] },
] as const;
export const armorId = (material: number, slot: number): number => ARMOR_BASE + material * 4 + slot;

export const TOOL_BASE = 270;
export const TOOL_TYPES: ToolType[] = ['pickaxe', 'axe', 'shovel', 'sword']; // order defines ids 270-289
export const HOE_BASE = 290; // hoes: 290-294 (separate range so earlier tool ids never change)
// tier: minimum "harvest level" (wood 0, stone 1, iron 2, diamond 3; gold harvests like wood but mines fastest)
export const TOOL_MATERIALS = [
  { key: 'wooden', tier: 0, speed: 2, durability: 59, bonus: 0 },
  { key: 'stone', tier: 1, speed: 4, durability: 131, bonus: 1 },
  { key: 'iron', tier: 2, speed: 6, durability: 250, bonus: 2 },
  { key: 'golden', tier: 0, speed: 12, durability: 32, bonus: 0 },
  { key: 'diamond', tier: 3, speed: 8, durability: 1561, bonus: 3 },
] as const;
const BASE_DAMAGE: Record<ToolType, number> = { pickaxe: 2, axe: 3, shovel: 1.5, sword: 4, hoe: 1, shears: 1 };
export const toolId = (type: ToolType, material: number): number => (type === 'hoe' ? HOE_BASE + material : TOOL_BASE + material * 4 + TOOL_TYPES.indexOf(type));

const ITEMS = new Map<number, ItemDef>();
const plain = (id: number, name: string, extra: Partial<ItemDef> = {}) => ITEMS.set(id, { id, name, icon: 'item_' + name, maxStack: 64, ...extra });
plain(Item.STICK, 'stick'); plain(Item.COAL, 'coal'); plain(Item.IRON_INGOT, 'iron_ingot'); plain(Item.GOLD_INGOT, 'gold_ingot');
plain(Item.DIAMOND, 'diamond'); plain(Item.REDSTONE, 'redstone'); plain(Item.LAPIS, 'lapis_lazuli');
plain(Item.APPLE, 'apple', { food: { hunger: 4, sat: 2.4 } }); plain(Item.BREAD, 'bread', { food: { hunger: 5, sat: 6 } });
TOOL_MATERIALS.forEach((m, mi) => TOOL_TYPES.forEach((t) => {
  const id = toolId(t, mi), name = `${m.key}_${t}`;
  ITEMS.set(id, { id, name, icon: 'item_' + name, maxStack: 1, tool: { type: t, tier: m.tier, speed: m.speed, durability: m.durability, damage: BASE_DAMAGE[t] + m.bonus - (t === 'shovel' ? 0.5 : 0) } });
}));

TOOL_MATERIALS.forEach((m, mi) => {
  const id = HOE_BASE + mi;
  ITEMS.set(id, { id, name: `${m.key}_hoe`, icon: `item_${m.key}_hoe`, maxStack: 1, tool: { type: 'hoe', tier: m.tier, speed: m.speed, durability: m.durability, damage: 1 } });
});
plain(Item.RAW_BEEF, 'raw_beef', { food: { hunger: 3, sat: 1.8 } }); plain(Item.COOKED_BEEF, 'cooked_beef', { food: { hunger: 8, sat: 12.8 } });
plain(Item.RAW_PORKCHOP, 'raw_porkchop', { food: { hunger: 3, sat: 1.8 } }); plain(Item.COOKED_PORKCHOP, 'cooked_porkchop', { food: { hunger: 8, sat: 12.8 } });
plain(Item.RAW_MUTTON, 'raw_mutton', { food: { hunger: 2, sat: 1.2 } }); plain(Item.COOKED_MUTTON, 'cooked_mutton', { food: { hunger: 6, sat: 9.6 } });
plain(Item.RAW_CHICKEN, 'raw_chicken', { food: { hunger: 2, sat: 1.2 } }); plain(Item.COOKED_CHICKEN, 'cooked_chicken', { food: { hunger: 6, sat: 7.2 } });
plain(Item.LEATHER, 'leather'); plain(Item.FEATHER, 'feather'); plain(Item.BED, 'bed'); plain(Item.EGG, 'egg');
ITEMS.set(Item.SHEARS, { id: Item.SHEARS, name: 'shears', icon: 'item_shears', maxStack: 1, tool: { type: 'shears', tier: 0, speed: 1.5, durability: 238, damage: 1 } });
plain(Item.TATTERED_CLOTH, 'tattered_cloth'); plain(Item.SILK_THREAD, 'silk_thread'); plain(Item.FLINT, 'flint'); plain(Item.ARROW, 'arrow');
ITEMS.set(Item.BOW, { id: Item.BOW, name: 'bow', icon: 'item_bow', maxStack: 1, ranged: { durability: 384 } });
ARMOR_MATERIALS.forEach((m, mi) => ARMOR_SLOTS.forEach((slot, si) => {
  const id = armorId(mi, si);
  ITEMS.set(id, { id, name: `${m.key}_${slot}`, icon: `item_${m.key}_${slot}`, maxStack: 1, armor: { slot: si, points: m.points[si], durability: m.durability[si] } });
}));
plain(Item.DOOR, 'wooden_door'); plain(Item.SEEDS, 'wheat_seeds'); plain(Item.WHEAT, 'wheat');

export function getItem(id: number): ItemDef | undefined {
  if (id >= 256) return ITEMS.get(id);
  const b = BLOCKS[id];
  if (!b || id === 0 || b.liquid || b.hidden) return undefined;
  return { id, name: b.name, icon: b.tex.side, maxStack: 64, block: id };
}
export const isValidItem = (id: number): boolean => Number.isInteger(id) && getItem(id) !== undefined;
export const maxStack = (id: number): number => getItem(id)?.maxStack ?? 64;
export const itemName = (id: number): string => (getItem(id)?.name ?? 'unknown').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
/** Non-block item icon texture names (for the atlas). */
export const itemIconNames = (): string[] => [...ITEMS.values()].map((i) => i.icon);
/** Everything a creative player can pick: all block items, then all other items. */
export function allItemIds(): number[] {
  const ids: number[] = [];
  for (const b of BLOCKS) if (isValidItem(b.id)) ids.push(b.id);
  return ids.concat([...ITEMS.keys()].sort((a, b) => a - b));
}
