// Data-driven block registry. Ids are STABLE (saves depend on them): only ever append.
export interface BlockTextures { top: string; bottom: string; side: string }
export interface BlockDef {
  id: number;
  name: string;
  opaque: boolean;     // hides neighbouring faces
  solid: boolean;      // collides
  liquid?: boolean;    // swimmable, not targetable
  cullSame?: boolean;  // hide faces against the same block (water, lava)
  shape?: 'cube' | 'cross';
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
  { id: 3, name: 'grass', opaque: true, solid: true, tex: { top: 'grass_top', bottom: 'dirt', side: 'grass_side' } },
  cube(4, 'sand'),
  log(5, 'log'),
  { id: 6, name: 'leaves', opaque: false, solid: true, tex: all('leaves') },
  cube(7, 'planks'),
  cube(8, 'cobblestone'),
  cube(9, 'bedrock'),
  { id: 10, name: 'water', opaque: false, solid: false, liquid: true, cullSame: true, tex: all('water') },
  { id: 11, name: 'lava', opaque: false, solid: false, liquid: true, cullSame: true, tex: all('lava') },
  cube(12, 'gravel'), cube(13, 'sandstone'), cube(14, 'red_sand'), cube(15, 'snow'), cube(16, 'ice'), cube(17, 'clay'),
  cube(18, 'coal_ore'), cube(19, 'iron_ore'), cube(20, 'gold_ore'), cube(21, 'diamond_ore'), cube(22, 'redstone_ore'), cube(23, 'lapis_ore'),
  { id: 24, name: 'cactus', opaque: true, solid: true, tex: { top: 'cactus_top', bottom: 'cactus_top', side: 'cactus_side' } },
  plant(25, 'tall_grass'), plant(26, 'dandelion'), plant(27, 'poppy'), plant(28, 'dead_bush'),
  log(29, 'birch_log'), log(30, 'spruce_log'), log(31, 'jungle_log'), log(32, 'acacia_log'),
  cube(33, 'terracotta'), cube(34, 'orange_terracotta'), cube(35, 'red_terracotta'), cube(36, 'white_terracotta'), cube(37, 'yellow_terracotta'),
  cube(38, 'andesite'), cube(39, 'diorite'), cube(40, 'granite'),
  { id: 41, name: 'crafting_table', opaque: true, solid: true, tex: { top: 'crafting_table_top', bottom: 'planks', side: 'crafting_table_side' } },
];

export const Id = {
  AIR: 0, STONE: 1, DIRT: 2, GRASS: 3, SAND: 4, LOG: 5, LEAVES: 6, PLANKS: 7, COBBLESTONE: 8, BEDROCK: 9,
  WATER: 10, LAVA: 11, GRAVEL: 12, SANDSTONE: 13, RED_SAND: 14, SNOW: 15, ICE: 16, CLAY: 17,
  COAL_ORE: 18, IRON_ORE: 19, GOLD_ORE: 20, DIAMOND_ORE: 21, REDSTONE_ORE: 22, LAPIS_ORE: 23,
  CACTUS: 24, TALL_GRASS: 25, DANDELION: 26, POPPY: 27, DEAD_BUSH: 28,
  BIRCH_LOG: 29, SPRUCE_LOG: 30, JUNGLE_LOG: 31, ACACIA_LOG: 32,
  TERRACOTTA: 33, ORANGE_TERRACOTTA: 34, RED_TERRACOTTA: 35, WHITE_TERRACOTTA: 36, YELLOW_TERRACOTTA: 37,
  ANDESITE: 38, DIORITE: 39, GRANITE: 40, CRAFTING_TABLE: 41,
} as const;

export function blockTextureNames(): string[] {
  const set = new Set<string>();
  for (const b of BLOCKS) for (const t of [b.tex.top, b.tex.bottom, b.tex.side]) if (t) set.add(t);
  return [...set];
}

/** Default creative hotbar for new worlds. */
export const DEFAULT_HOTBAR: number[] = [Id.GRASS, Id.DIRT, Id.STONE, Id.COBBLESTONE, Id.PLANKS, Id.LOG, Id.SAND, Id.LEAVES, Id.BEDROCK];
