// Data-driven block registry. Ids are STABLE (saves depend on them): only ever append.
export interface BlockTextures { top: string; bottom: string; side: string }
export interface BlockDef {
  id: number;
  name: string;
  opaque: boolean;     // hides neighbouring faces
  solid: boolean;      // collides
  liquid?: boolean;    // swimmable, not targetable
  cullSame?: boolean;  // hide faces against the same block (water, lava)
  shape?: 'cube' | 'cross' | 'torch' | 'boxes';
  boxKind?: 'slab' | 'stairs' | 'fence' | 'ladder' | 'door' | 'farmland' | 'bed'; // shape 'boxes': geometry + collision come from world/shapes.ts
  tall?: boolean;   // collision reaches 1.5 blocks high (fences)
  tick?: boolean;   // receives random ticks (growth, spreading, decay)
  stages?: number;  // crops: texture `${tex.side}_${meta}` per growth stage
  emit?: number;          // block light emitted (0-15)
  lightOpacity?: number;  // light absorbed passing through (default: 15 if opaque, else 0)
  hidden?: boolean;       // internal variant: not an item, not in the creative picker
  support?: 'below' | 'px' | 'nx' | 'pz' | 'nz' | 'meta' | 'farmland' | 'door'; // 'meta': the wall direction is stored in the block's metadata // must be attached to a block in this direction or it pops off
  torch?: { cx: number; cz: number; y0: number }; // where the thin torch box sits inside its cell
  tex: BlockTextures;
}
const all = (t: string): BlockTextures => ({ top: t, bottom: t, side: t });
const cube = (id: number, name: string): BlockDef => ({ id, name, opaque: true, solid: true, tex: all(name) });
const plant = (id: number, name: string): BlockDef => ({ id, name, opaque: false, solid: false, shape: 'cross', tex: all(name) });
const log = (id: number, name: string): BlockDef => ({ id, name, opaque: true, solid: true, tex: { top: name + '_top', bottom: name + '_top', side: name + '_side' } });

export const BLOCKS: BlockDef[] = [
  { id: 0, name: 'air', opaque: false, solid: false, tex: all('') },
  cube(1, 'stone'),
  cube(2, 'dirt'),
  { id: 3, name: 'grass', opaque: true, solid: true, tick: true, tex: { top: 'grass_top', bottom: 'dirt', side: 'grass_side' } },
  cube(4, 'sand'),
  log(5, 'log'),
  { id: 6, name: 'leaves', opaque: false, solid: true, lightOpacity: 1, tick: true, tex: all('leaves') },
  cube(7, 'planks'),
  cube(8, 'cobblestone'),
  cube(9, 'bedrock'),
  { id: 10, name: 'water', opaque: false, solid: false, liquid: true, cullSame: true, lightOpacity: 1, tex: all('water') },
  { id: 11, name: 'lava', opaque: false, solid: false, liquid: true, cullSame: true, emit: 15, tex: all('lava') },
  cube(12, 'gravel'), cube(13, 'sandstone'), cube(14, 'red_sand'), cube(15, 'snow'), cube(16, 'ice'), cube(17, 'clay'),
  cube(18, 'coal_ore'), cube(19, 'iron_ore'), cube(20, 'gold_ore'), cube(21, 'diamond_ore'), cube(22, 'redstone_ore'), cube(23, 'lapis_ore'),
  { id: 24, name: 'cactus', opaque: true, solid: true, tex: { top: 'cactus_top', bottom: 'cactus_top', side: 'cactus_side' } },
  plant(25, 'tall_grass'), plant(26, 'dandelion'), plant(27, 'poppy'), plant(28, 'dead_bush'),
  log(29, 'birch_log'), log(30, 'spruce_log'), log(31, 'jungle_log'), log(32, 'acacia_log'),
  cube(33, 'terracotta'), cube(34, 'orange_terracotta'), cube(35, 'red_terracotta'), cube(36, 'white_terracotta'), cube(37, 'yellow_terracotta'),
  cube(38, 'andesite'), cube(39, 'diorite'), cube(40, 'granite'),
  { id: 41, name: 'crafting_table', opaque: true, solid: true, tex: { top: 'crafting_table_top', bottom: 'planks', side: 'crafting_table_side' } },
  { id: 42, name: 'torch', opaque: false, solid: false, shape: 'torch', emit: 14, support: 'below', torch: { cx: 0.5, cz: 0.5, y0: 0 }, tex: all('torch') },
  { id: 43, name: 'torch_px', hidden: true, opaque: false, solid: false, shape: 'torch', emit: 14, support: 'px', torch: { cx: 0.85, cz: 0.5, y0: 0.2 }, tex: all('torch') },
  { id: 44, name: 'torch_nx', hidden: true, opaque: false, solid: false, shape: 'torch', emit: 14, support: 'nx', torch: { cx: 0.15, cz: 0.5, y0: 0.2 }, tex: all('torch') },
  { id: 45, name: 'torch_pz', hidden: true, opaque: false, solid: false, shape: 'torch', emit: 14, support: 'pz', torch: { cx: 0.5, cz: 0.85, y0: 0.2 }, tex: all('torch') },
  { id: 46, name: 'torch_nz', hidden: true, opaque: false, solid: false, shape: 'torch', emit: 14, support: 'nz', torch: { cx: 0.5, cz: 0.15, y0: 0.2 }, tex: all('torch') },
  { id: 47, name: 'glass', opaque: false, solid: true, cullSame: true, tex: all('glass') },
  { id: 48, name: 'furnace', opaque: true, solid: true, tex: { top: 'furnace_top', bottom: 'furnace_top', side: 'furnace_front' } },
  { id: 49, name: 'chest', opaque: true, solid: true, tex: { top: 'chest_top', bottom: 'chest_top', side: 'chest_side' } },
  cube(50, 'iron_block'), cube(51, 'gold_block'), cube(52, 'diamond_block'), cube(53, 'coal_block'), cube(54, 'redstone_block'), cube(55, 'lapis_block'),
  { id: 57, name: 'planks_slab', opaque: false, solid: true, shape: 'boxes', boxKind: 'slab', tex: all('planks') },
  { id: 58, name: 'cobblestone_slab', opaque: false, solid: true, shape: 'boxes', boxKind: 'slab', tex: all('cobblestone') },
  { id: 59, name: 'stone_slab', opaque: false, solid: true, shape: 'boxes', boxKind: 'slab', tex: all('stone') },
  { id: 60, name: 'sandstone_slab', opaque: false, solid: true, shape: 'boxes', boxKind: 'slab', tex: all('sandstone') },
  { id: 61, name: 'planks_stairs', opaque: false, solid: true, shape: 'boxes', boxKind: 'stairs', tex: all('planks') },
  { id: 62, name: 'cobblestone_stairs', opaque: false, solid: true, shape: 'boxes', boxKind: 'stairs', tex: all('cobblestone') },
  { id: 63, name: 'stone_stairs', opaque: false, solid: true, shape: 'boxes', boxKind: 'stairs', tex: all('stone') },
  { id: 64, name: 'sandstone_stairs', opaque: false, solid: true, shape: 'boxes', boxKind: 'stairs', tex: all('sandstone') },
  { id: 65, name: 'fence', opaque: false, solid: true, shape: 'boxes', boxKind: 'fence', tall: true, tex: all('planks') },
  { id: 66, name: 'ladder', opaque: false, solid: false, shape: 'boxes', boxKind: 'ladder', support: 'meta', tex: all('ladder') },
  { id: 67, name: 'door_lower', hidden: true, opaque: false, solid: true, shape: 'boxes', boxKind: 'door', support: 'below', tex: all('door_lower') },
  { id: 68, name: 'door_upper', hidden: true, opaque: false, solid: true, shape: 'boxes', boxKind: 'door', support: 'door', tex: all('door_upper') },
  { id: 69, name: 'farmland', hidden: true, opaque: false, solid: true, shape: 'boxes', boxKind: 'farmland', tick: true, tex: { top: 'farmland_top', bottom: 'dirt', side: 'dirt' } },
  { id: 70, name: 'wheat', hidden: true, opaque: false, solid: false, shape: 'cross', support: 'farmland', tick: true, stages: 8, tex: all('wheat') },
  { id: 71, name: 'sapling', opaque: false, solid: false, shape: 'cross', tick: true, tex: all('sapling') },
  { id: 72, name: 'farmland_wet', hidden: true, opaque: false, solid: true, shape: 'boxes', boxKind: 'farmland', tick: true, tex: { top: 'farmland_wet_top', bottom: 'dirt', side: 'dirt' } },
  cube(73, 'wool'),
  { id: 74, name: 'bed_foot', hidden: true, opaque: false, solid: true, shape: 'boxes', boxKind: 'bed', tex: { top: 'bed_top_foot', bottom: 'planks', side: 'bed_side' } },
  { id: 75, name: 'bed_head', hidden: true, opaque: false, solid: true, shape: 'boxes', boxKind: 'bed', tex: { top: 'bed_top_head', bottom: 'planks', side: 'bed_side' } },
  { id: 56, name: 'furnace_lit', hidden: true, opaque: true, solid: true, emit: 13, tex: { top: 'furnace_top', bottom: 'furnace_top', side: 'furnace_front_lit' } },
];

BLOCKS.sort((a, b) => a.id - b.id);

export const Id = {
  AIR: 0, STONE: 1, DIRT: 2, GRASS: 3, SAND: 4, LOG: 5, LEAVES: 6, PLANKS: 7, COBBLESTONE: 8, BEDROCK: 9,
  WATER: 10, LAVA: 11, GRAVEL: 12, SANDSTONE: 13, RED_SAND: 14, SNOW: 15, ICE: 16, CLAY: 17,
  COAL_ORE: 18, IRON_ORE: 19, GOLD_ORE: 20, DIAMOND_ORE: 21, REDSTONE_ORE: 22, LAPIS_ORE: 23,
  CACTUS: 24, TALL_GRASS: 25, DANDELION: 26, POPPY: 27, DEAD_BUSH: 28,
  BIRCH_LOG: 29, SPRUCE_LOG: 30, JUNGLE_LOG: 31, ACACIA_LOG: 32,
  TERRACOTTA: 33, ORANGE_TERRACOTTA: 34, RED_TERRACOTTA: 35, WHITE_TERRACOTTA: 36, YELLOW_TERRACOTTA: 37,
  ANDESITE: 38, DIORITE: 39, GRANITE: 40, CRAFTING_TABLE: 41,
  TORCH: 42, TORCH_PX: 43, TORCH_NX: 44, TORCH_PZ: 45, TORCH_NZ: 46, GLASS: 47, FURNACE: 48, CHEST: 49,
  IRON_BLOCK: 50, GOLD_BLOCK: 51, DIAMOND_BLOCK: 52, COAL_BLOCK: 53, REDSTONE_BLOCK: 54, LAPIS_BLOCK: 55, FURNACE_LIT: 56,
  PLANKS_SLAB: 57, COBBLESTONE_SLAB: 58, STONE_SLAB: 59, SANDSTONE_SLAB: 60, PLANKS_STAIRS: 61, COBBLESTONE_STAIRS: 62, STONE_STAIRS: 63, SANDSTONE_STAIRS: 64,
  FENCE: 65, LADDER: 66, DOOR_LOWER: 67, DOOR_UPPER: 68, FARMLAND: 69, WHEAT: 70, SAPLING: 71, FARMLAND_WET: 72, WOOL: 73, BED_FOOT: 74, BED_HEAD: 75,
} as const;

export function blockTextureNames(): string[] {
  const set = new Set<string>();
  for (const b of BLOCKS) for (const t of [b.tex.top, b.tex.bottom, b.tex.side]) {
    if (!t) continue;
    if (b.stages) for (let i = 0; i < b.stages; i++) set.add(`${t}_${i}`); else set.add(t);
  }
  return [...set];
}

/** Default creative hotbar for new worlds. */
export const DEFAULT_HOTBAR: number[] = [Id.GRASS, Id.DIRT, Id.STONE, Id.COBBLESTONE, Id.PLANKS, Id.LOG, Id.SAND, Id.LEAVES, Id.BEDROCK];
