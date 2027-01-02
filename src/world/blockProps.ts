// Mining rules: hardness, preferred tool, harvest tier and drops. Default: hardness 1, drops itself.
import { BLOCKS, Id } from './blocks';
import { Item, type ToolDef, type ToolType } from '../game/items';

export interface DropSpec { id: number; min: number; max: number; chance: number }
export interface BlockProps { hardness: number; tool?: ToolType; tier: number; requiresTool: boolean; drops: DropSpec[] | 'self' }
const d = (id: number, min = 1, max = min, chance = 1): DropSpec => ({ id, min, max, chance });

const stoneLike = (hardness: number, tier: number, drops: DropSpec[] | 'self' = 'self'): Partial<BlockProps> => ({ hardness, tool: 'pickaxe', tier, requiresTool: true, drops });
const P: Record<number, Partial<BlockProps>> = {
  [Id.STONE]: stoneLike(1.5, 0, [d(Id.COBBLESTONE)]), [Id.COBBLESTONE]: stoneLike(2, 0), [Id.SANDSTONE]: stoneLike(0.8, 0),
  [Id.ANDESITE]: stoneLike(1.5, 0), [Id.DIORITE]: stoneLike(1.5, 0), [Id.GRANITE]: stoneLike(1.5, 0),
  [Id.TERRACOTTA]: stoneLike(1.25, 0), [Id.ORANGE_TERRACOTTA]: stoneLike(1.25, 0), [Id.RED_TERRACOTTA]: stoneLike(1.25, 0),
  [Id.WHITE_TERRACOTTA]: stoneLike(1.25, 0), [Id.YELLOW_TERRACOTTA]: stoneLike(1.25, 0),
  [Id.COAL_ORE]: stoneLike(3, 0, [d(Item.COAL)]), [Id.IRON_ORE]: stoneLike(3, 1), [Id.GOLD_ORE]: stoneLike(3, 2),
  [Id.DIAMOND_ORE]: stoneLike(3, 2, [d(Item.DIAMOND)]), [Id.REDSTONE_ORE]: stoneLike(3, 2, [d(Item.REDSTONE, 4, 5)]), [Id.LAPIS_ORE]: stoneLike(3, 1, [d(Item.LAPIS, 4, 8)]),
  [Id.ICE]: { hardness: 0.5, tool: 'pickaxe', drops: [] },
  [Id.DIRT]: { hardness: 0.5, tool: 'shovel' }, [Id.GRASS]: { hardness: 0.6, tool: 'shovel', drops: [d(Id.DIRT)] },
  [Id.SAND]: { hardness: 0.5, tool: 'shovel' }, [Id.RED_SAND]: { hardness: 0.5, tool: 'shovel' }, [Id.GRAVEL]: { hardness: 0.6, tool: 'shovel' },
  [Id.CLAY]: { hardness: 0.6, tool: 'shovel' }, [Id.SNOW]: { hardness: 0.2, tool: 'shovel' },
  [Id.LOG]: { hardness: 2, tool: 'axe' }, [Id.BIRCH_LOG]: { hardness: 2, tool: 'axe' }, [Id.SPRUCE_LOG]: { hardness: 2, tool: 'axe' },
  [Id.JUNGLE_LOG]: { hardness: 2, tool: 'axe' }, [Id.ACACIA_LOG]: { hardness: 2, tool: 'axe' }, [Id.PLANKS]: { hardness: 2, tool: 'axe' },
  [Id.CRAFTING_TABLE]: { hardness: 2.5, tool: 'axe' },
  [Id.LEAVES]: { hardness: 0.2, drops: [d(Item.STICK, 1, 2, 0.05), d(Item.APPLE, 1, 1, 0.02), d(Id.SAPLING, 1, 1, 0.05)] },
  [Id.CACTUS]: { hardness: 0.4 }, [Id.TALL_GRASS]: { hardness: 0, drops: [d(Item.SEEDS, 1, 1, 0.125)] }, [Id.DEAD_BUSH]: { hardness: 0, drops: [d(Item.STICK, 0, 2)] },
  [Id.DANDELION]: { hardness: 0 }, [Id.POPPY]: { hardness: 0 },
  [Id.TORCH]: { hardness: 0 }, [Id.TORCH_PX]: { hardness: 0, drops: [d(Id.TORCH)] }, [Id.TORCH_NX]: { hardness: 0, drops: [d(Id.TORCH)] },
  [Id.TORCH_PZ]: { hardness: 0, drops: [d(Id.TORCH)] }, [Id.TORCH_NZ]: { hardness: 0, drops: [d(Id.TORCH)] },
  [Id.GLASS]: { hardness: 0.3, drops: [] },
  [Id.FURNACE]: stoneLike(3.5, 0), [Id.FURNACE_LIT]: stoneLike(3.5, 0, [d(Id.FURNACE)]), [Id.CHEST]: { hardness: 2.5, tool: 'axe' },
  [Id.IRON_BLOCK]: stoneLike(5, 1), [Id.GOLD_BLOCK]: stoneLike(3, 2), [Id.DIAMOND_BLOCK]: stoneLike(5, 2),
  [Id.COAL_BLOCK]: stoneLike(5, 0), [Id.REDSTONE_BLOCK]: stoneLike(5, 0), [Id.LAPIS_BLOCK]: stoneLike(3, 1),
  [Id.PLANKS_SLAB]: { hardness: 2, tool: 'axe' }, [Id.PLANKS_STAIRS]: { hardness: 2, tool: 'axe' }, [Id.FENCE]: { hardness: 2, tool: 'axe' },
  [Id.COBBLESTONE_SLAB]: stoneLike(2, 0), [Id.STONE_SLAB]: stoneLike(2, 0), [Id.SANDSTONE_SLAB]: stoneLike(2, 0),
  [Id.COBBLESTONE_STAIRS]: stoneLike(2, 0), [Id.STONE_STAIRS]: stoneLike(2, 0), [Id.SANDSTONE_STAIRS]: stoneLike(2, 0),
  [Id.LADDER]: { hardness: 0.4, tool: 'axe' },
  [Id.DOOR_LOWER]: { hardness: 3, tool: 'axe', drops: [d(Item.DOOR)] }, [Id.DOOR_UPPER]: { hardness: 3, tool: 'axe', drops: [] },
  [Id.FARMLAND]: { hardness: 0.6, tool: 'shovel', drops: [d(Id.DIRT)] }, [Id.FARMLAND_WET]: { hardness: 0.6, tool: 'shovel', drops: [d(Id.DIRT)] },
  [Id.WOOL]: { hardness: 0.8 }, [Id.BED_FOOT]: { hardness: 0.2, drops: [d(Item.BED)] }, [Id.BED_HEAD]: { hardness: 0.2, drops: [] }, [Id.WHEAT]: { hardness: 0 }, [Id.SAPLING]: { hardness: 0 },
  [Id.BEDROCK]: { hardness: -1 }, [Id.WATER]: { hardness: -1 }, [Id.LAVA]: { hardness: -1 },
};

export function blockProps(id: number): BlockProps {
  return { hardness: 1, tier: 0, requiresTool: false, drops: 'self', ...(P[id] ?? {}) };
}

export const canHarvest = (id: number, tool: ToolDef | null): boolean => {
  const p = blockProps(id);
  if (!p.requiresTool) return true;
  return !!tool && tool.type === p.tool && tool.tier >= p.tier;
};

/** Seconds to break `id` while holding `tool` (null = bare hand). Infinity = unbreakable. */
export function breakTime(id: number, tool: ToolDef | null): number {
  const p = blockProps(id);
  if (p.hardness < 0) return Infinity;
  if (p.hardness === 0) return 0;
  const right = !!tool && tool.type === p.tool;
  return (p.hardness * (canHarvest(id, tool) ? 1.5 : 5)) / (right ? tool!.speed : 1);
}

/** Items dropped by breaking `id` (empty if the tool is too weak). */
export function rollDrops(id: number, tool: ToolDef | null, rnd: () => number = Math.random, meta = 0): { id: number; n: number }[] {
  if (!BLOCKS[id] || !canHarvest(id, tool)) return [];
  if (id === Id.GRAVEL) return [{ id: rnd() < 0.1 ? Item.FLINT : Id.GRAVEL, n: 1 }]; // gravel sometimes yields flint instead of itself
  if (id === Id.LEAVES && tool?.type === 'shears') return [{ id: Id.LEAVES, n: 1 }]; // shears keep the leaves
  if (id === Id.WHEAT) { // ripe wheat gives wheat + seeds, a young crop only gives its seed back
    if (meta < 7) return [{ id: Item.SEEDS, n: 1 }];
    const seeds = Math.floor(rnd() * 4);
    return seeds > 0 ? [{ id: Item.WHEAT, n: 1 }, { id: Item.SEEDS, n: seeds }] : [{ id: Item.WHEAT, n: 1 }];
  }
  const p = blockProps(id);
  if (p.drops === 'self') return [{ id, n: 1 }];
  const out: { id: number; n: number }[] = [];
  for (const s of p.drops) {
    if (rnd() >= s.chance) continue;
    const n = s.min + Math.floor(rnd() * (s.max - s.min + 1));
    if (n > 0) out.push({ id: s.id, n });
  }
  return out;
}
