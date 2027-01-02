// Recipe data + grid matching. Pure. Grids are row-major arrays (2x2 = 4 cells, 3x3 = 9 cells).
import { Id } from '../world/blocks';
import { Item, TOOL_MATERIALS, toolId, armorId } from './items';
import type { Stack } from './inventory';

type Ing = number | string | null; // item id, '#tag', or empty
export interface Recipe { w: number; h: number; cells: Ing[]; result: { id: number; n: number }; shapeless: boolean }

const TAGS: Record<string, number[]> = {
  '#logs': [Id.LOG, Id.BIRCH_LOG, Id.SPRUCE_LOG, Id.JUNGLE_LOG, Id.ACACIA_LOG],
  '#planks': [Id.PLANKS],
};
const matches = (ing: Ing, id: number): boolean => (typeof ing === 'string' ? (TAGS[ing] ?? []).includes(id) : ing === id);

function shaped(rows: string[], key: Record<string, Ing>, id: number, n = 1): Recipe {
  const w = Math.max(...rows.map((r) => r.length));
  const cells: Ing[] = [];
  for (const r of rows) for (let x = 0; x < w; x++) { const c = r[x] ?? ' '; cells.push(c === ' ' ? null : key[c]); }
  return { w, h: rows.length, cells, result: { id, n }, shapeless: false };
}
const shapeless = (ings: Ing[], id: number, n = 1): Recipe => ({ w: 0, h: 0, cells: ings, result: { id, n }, shapeless: true });

export const RECIPES: Recipe[] = [
  shapeless(['#logs'], Id.PLANKS, 4),
  shaped(['P', 'P'], { P: '#planks' }, Item.STICK, 4),
  shaped(['PP', 'PP'], { P: '#planks' }, Id.CRAFTING_TABLE),
  shaped(['SS', 'SS'], { S: Id.SAND }, Id.SANDSTONE),
];
RECIPES.push(
  shaped(['CCC', 'C C', 'CCC'], { C: Id.COBBLESTONE }, Id.FURNACE),
  shaped(['PPP', 'P P', 'PPP'], { P: '#planks' }, Id.CHEST),
  shaped(['C', 'S'], { C: Item.COAL, S: Item.STICK }, Id.TORCH, 4),
);
for (const [item, block] of [[Item.IRON_INGOT, Id.IRON_BLOCK], [Item.GOLD_INGOT, Id.GOLD_BLOCK], [Item.DIAMOND, Id.DIAMOND_BLOCK], [Item.COAL, Id.COAL_BLOCK], [Item.REDSTONE, Id.REDSTONE_BLOCK], [Item.LAPIS, Id.LAPIS_BLOCK]] as const) {
  RECIPES.push(shaped(['III', 'III', 'III'], { I: item }, block), shapeless([block], item, 9));
}
const SLAB_OF: [number, number, number][] = [[Id.PLANKS, Id.PLANKS_SLAB, Id.PLANKS_STAIRS], [Id.COBBLESTONE, Id.COBBLESTONE_SLAB, Id.COBBLESTONE_STAIRS], [Id.STONE, Id.STONE_SLAB, Id.STONE_STAIRS], [Id.SANDSTONE, Id.SANDSTONE_SLAB, Id.SANDSTONE_STAIRS]];
for (const [base, slab, stairs] of SLAB_OF) {
  const m = base === Id.PLANKS ? '#planks' : base;
  RECIPES.push(shaped(['MMM'], { M: m }, slab, 6), shaped(['M  ', 'MM ', 'MMM'], { M: m }, stairs, 4));
}
RECIPES.push(
  shaped([' I', 'I '], { I: Item.IRON_INGOT }, Item.SHEARS),
  shaped(['WWW', 'PPP'], { W: Id.WOOL, P: '#planks' }, Item.BED),
  shaped(['PSP', 'PSP'], { P: '#planks', S: Item.STICK }, Id.FENCE, 3),
  shaped(['S S', 'SSS', 'S S'], { S: Item.STICK }, Id.LADDER, 3),
  shaped(['PP', 'PP', 'PP'], { P: '#planks' }, Item.DOOR, 3),
  shaped(['WWW'], { W: Item.WHEAT }, Item.BREAD),
);
RECIPES.push(
  shaped([' ST', 'S T', ' ST'], { S: Item.STICK, T: Item.SILK_THREAD }, Item.BOW),
  shaped(['F', 'S', 'E'], { F: Item.FLINT, S: Item.STICK, E: Item.FEATHER }, Item.ARROW, 4),
);
const ARMOR_INPUT: (number | string)[] = [Item.LEATHER, Item.IRON_INGOT, Item.GOLD_INGOT, Item.DIAMOND];
ARMOR_INPUT.forEach((m, mi) => {
  const k = { M: m };
  RECIPES.push(shaped(['MMM', 'M M'], k, armorId(mi, 0)), shaped(['M M', 'MMM', 'MMM'], k, armorId(mi, 1)), shaped(['MMM', 'M M', 'M M'], k, armorId(mi, 2)), shaped(['M M', 'M M'], k, armorId(mi, 3)));
});
const HEAD = ['#planks', Id.COBBLESTONE, Item.IRON_INGOT, Item.GOLD_INGOT, Item.DIAMOND];
TOOL_MATERIALS.forEach((_, mi) => {
  const key = { M: HEAD[mi], S: Item.STICK };
  RECIPES.push(shaped(['MMM', ' S ', ' S '], key, toolId('pickaxe', mi)), shaped(['MM', 'MS', ' S'], key, toolId('axe', mi)),
    shaped(['M', 'S', 'S'], key, toolId('shovel', mi)), shaped(['M', 'M', 'S'], key, toolId('sword', mi)), shaped(['MM', ' S', ' S'], key, toolId('hoe', mi)));
});

export interface CraftMatch { recipe: Recipe; result: Stack }

/** Finds the recipe for a gw x gw grid of stacks (position inside the grid doesn't matter; shaped recipes may be mirrored). */
export function matchGrid(grid: (Stack | null)[], gw: number): CraftMatch | null {
  let minX = gw, minY = gw, maxX = -1, maxY = -1;
  for (let i = 0; i < grid.length; i++) if (grid[i]) { const x = i % gw, y = Math.floor(i / gw); minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  if (maxX < 0) return null;
  const w = maxX - minX + 1, h = maxY - minY + 1;
  const sub: (number | null)[] = [];
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) sub.push(grid[x + y * gw]?.id ?? null);

  for (const r of RECIPES) {
    let ok = false;
    if (r.shapeless) {
      const have = sub.filter((v): v is number => v !== null);
      if (have.length === r.cells.length) {
        const left = [...have];
        ok = r.cells.every((ing) => { const i = left.findIndex((id) => matches(ing, id)); if (i < 0) return false; left.splice(i, 1); return true; });
      }
    } else if (r.w === w && r.h === h) {
      const test = (mirror: boolean) => r.cells.every((ing, i) => {
        const x = i % w, y = Math.floor(i / w), got = sub[(mirror ? w - 1 - x : x) + y * w];
        return ing === null ? got === null : got !== null && matches(ing, got);
      });
      ok = test(false) || test(true);
    }
    if (ok) return { recipe: r, result: { id: r.result.id, n: r.result.n, dmg: 0 } };
  }
  return null;
}

/** Uses up one of each ingredient in the grid (call after the player takes the result). */
export function consumeGrid(grid: (Stack | null)[]): void {
  for (let i = 0; i < grid.length; i++) { const s = grid[i]; if (s) { s.n -= 1; if (s.n <= 0) grid[i] = null; } }
}
