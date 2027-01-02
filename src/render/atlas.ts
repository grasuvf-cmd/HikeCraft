// Original procedural pixel-art textures drawn to a canvas atlas (no external assets).
import * as THREE from 'three';
import { blockTextureNames } from '../world/blocks';
import { itemIconNames, TOOL_MATERIALS, ARMOR_MATERIALS, ARMOR_SLOTS, type ToolType } from '../game/items';
import { TINTED, TINTS } from '../world/biomes';
import type { UVRect } from './mesher';

export const TILE = 16;
export const ATLAS_COLS = 16;
type RGBA = [number, number, number, number];
type Tint = [number, number, number];
type Painter = (x: number, y: number, r: () => number, t: Tint) => RGBA;

function rng(seed: number): () => number {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const noisy = (base: Tint, amt: number, r: () => number, off = 0): RGBA => {
  const n = (r() - 0.5) * 2 * amt + off;
  return [clamp(base[0] + n), clamp(base[1] + n), clamp(base[2] + n), 255];
};
const cellHash = (cx: number, cy: number) => rng((cx * 73856093) ^ (cy * 19349663))();
const sc = (c: Tint, k: number): Tint => [c[0] * k, c[1] * k, c[2] * k];
const CLEAR: RGBA = [0, 0, 0, 0];
const STONE: Tint = [125, 125, 125], DIRT: Tint = [134, 96, 67];

const flat = (c: Tint, amt: number, off?: (x: number, y: number) => number): Painter => (x, y, r) => noisy(c, amt, r, off ? off(x, y) : 0);
const ore = (seed: number, col: Tint): Painter => (x, y, r) => (cellHash(x >> 1, (y >> 1) + seed * 31) < 0.2 ? noisy(col, 12, r) : noisy(STONE, 16, r));
const logSide = (base: Tint, mark: Tint, p: number): Painter => (x, y, r) => (cellHash(x, y >> 1) < p ? noisy(mark, 6, r) : noisy(base, 6, r, x % 4 === 0 ? -10 : 0));
const logTop = (ring: Tint, bark: Tint): Painter => (x, y, r) => {
  const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
  return d >= 7 ? noisy(bark, 6, r) : noisy(Math.floor(d) % 2 === 0 ? ring : sc(ring, 0.8), 6, r);
};
const stem = (x: number, y: number): boolean => (x === 7 || x === 8) && y >= 8;
const flower = (petal: Tint, center: Tint): Painter => (x, y, r) => {
  if (stem(x, y)) return noisy([60, 130, 40], 10, r);
  if (x >= 5 && x <= 10 && y >= 3 && y <= 8 && !((x === 5 || x === 10) && (y === 3 || y === 8))) return (x === 7 || x === 8) && (y === 5 || y === 6) ? noisy(center, 8, r) : noisy(petal, 12, r);
  return CLEAR;
};

const PAINTERS: Record<string, Painter> = {
  stone: flat(STONE, 16), dirt: flat(DIRT, 14), sand: flat([219, 207, 142], 8),
  grass_top: (_x, _y, r, t) => noisy(t, 16, r),
  grass_side: (_x, y, r, t) => (y < 3 || (y < 5 && r() < 0.5) ? noisy(t, 16, r) : noisy(DIRT, 14, r)),
  leaves: (_x, _y, r, t) => (r() < 0.18 ? CLEAR : noisy(sc(t, 0.62), 24, r)),
  tall_grass: (x, y, r, t) => {
    if (![1, 3, 4, 6, 8, 9, 11, 13, 14].includes(x)) return CLEAR;
    return y < 16 - (5 + Math.floor(cellHash(x, 3) * 9)) ? CLEAR : noisy(sc(t, 0.9), 18, r);
  },
  log_side: logSide([102, 81, 51], [102, 81, 51], 0), log_top: logTop([160, 130, 80], [102, 81, 51]),
  planks: flat([157, 125, 75], 7, (_x, y) => (y % 4 === 3 ? -22 : 0)),
  cobblestone: (x, y, r) => { const b = 90 + cellHash(x >> 2, y >> 2) * 50; return noisy([b, b, b], 6, r, x % 4 === 0 || y % 4 === 0 ? -25 : 0); },
  bedrock: flat([50, 50, 50], 35),
  water: flat([36, 88, 200], 10),
  lava: (_x, _y, r) => (r() < 0.15 ? noisy([255, 210, 70], 10, r) : noisy([220, 90, 20], 20, r)),
  gravel: (x, y, r) => { const b = 110 + cellHash(x >> 1, y >> 1) * 50; return noisy([b, b - 4, b - 8], 10, r); },
  sandstone: flat([216, 200, 150], 6, (_x, y) => (y % 8 === 7 ? -16 : 0)),
  red_sand: flat([190, 100, 40], 8), snow: flat([245, 248, 250], 4), ice: flat([160, 200, 240], 6), clay: flat([160, 166, 178], 6),
  coal_ore: ore(1, [30, 30, 30]), iron_ore: ore(2, [216, 175, 147]), gold_ore: ore(3, [252, 238, 75]),
  diamond_ore: ore(4, [93, 219, 213]), redstone_ore: ore(5, [200, 20, 20]), lapis_ore: ore(6, [38, 80, 180]),
  cactus_side: (x, _y, r) => (x % 5 === 2 ? noisy([10, 80, 25], 8, r) : noisy([20, 120, 45], 10, r)),
  cactus_top: flat([30, 135, 55], 10),
  dandelion: flower([250, 220, 40], [200, 160, 20]), poppy: flower([200, 30, 30], [30, 20, 20]),
  dead_bush: (x, y, r) => ((y >= 6 && Math.abs(x - 7.5) <= (15 - y) * 0.6 && cellHash(x, y) < 0.3) || (x >= 7 && x <= 8 && y >= 11) ? noisy([110, 80, 40], 10, r) : CLEAR),
  birch_log_side: logSide([215, 215, 205], [60, 60, 55], 0.1), birch_log_top: logTop([200, 185, 130], [215, 215, 205]),
  spruce_log_side: logSide([58, 37, 16], [58, 37, 16], 0), spruce_log_top: logTop([120, 90, 50], [58, 37, 16]),
  jungle_log_side: logSide([85, 67, 25], [60, 80, 25], 0.08), jungle_log_top: logTop([150, 110, 60], [85, 67, 25]),
  acacia_log_side: logSide([103, 96, 86], [103, 96, 86], 0), acacia_log_top: logTop([168, 90, 50], [103, 96, 86]),
  terracotta: flat([150, 92, 66], 6), orange_terracotta: flat([161, 83, 37], 6), red_terracotta: flat([143, 61, 46], 6),
  white_terracotta: flat([209, 178, 161], 6), yellow_terracotta: flat([186, 133, 35], 6),
  andesite: flat([136, 136, 136], 10), diorite: (x, y, r) => noisy([190, 190, 190], cellHash(x >> 1, y >> 1) < 0.3 ? 25 : 8, r), granite: flat([150, 103, 86], 12),
};


// ---- item icons (16x16 pixel art, transparent background) ----
type Pts = [number, number][];
const diag = (x0: number, y0: number, n: number): Pts => Array.from({ length: n }, (_, i) => [x0 + i, y0 - i] as [number, number]);
const rows = (spec: [number, number, number][]): Pts => spec.flatMap(([y, a, b]) => Array.from({ length: b - a + 1 }, (_, i) => [a + i, y] as [number, number]));
const layered = (layers: { pts: Pts; col: Tint; amt?: number; fn?: (x: number, y: number) => number }[]): Painter => {
  const m = new Map<number, (typeof layers)[number]>();
  for (const l of layers) for (const [x, y] of l.pts) m.set(x + y * 16, l);
  return (x, y, r) => { const l = m.get(x + y * 16); return l ? noisy(l.col, l.amt ?? 8, r, l.fn ? l.fn(x, y) : 0) : CLEAR; };
};
const blob = (cx: number, cy: number, rx: number, ry: number): Pts => {
  const out: Pts = [];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) out.push([x, y]);
  return out;
};
const HANDLE: Tint = [118, 84, 44];
type HeadType = Exclude<ToolType, 'shears'>;
const HEADS: Record<HeadType, { pts: Pts; handle: Pts }> = {
  pickaxe: { handle: diag(3, 13, 9), pts: [[7, 3], [8, 2], [9, 2], [10, 2], [11, 3], [12, 4], [13, 5], [13, 6], [14, 7], [8, 3], [9, 3], [10, 3], [11, 4], [12, 5]] },
  axe: { handle: diag(3, 13, 9), pts: [[9, 2], [10, 2], [11, 2], [8, 3], [9, 3], [10, 3], [11, 3], [12, 3], [9, 4], [10, 4], [11, 4], [12, 4], [10, 5], [11, 5]] },
  shovel: { handle: diag(2, 14, 10), pts: [[11, 2], [12, 2], [10, 3], [11, 3], [12, 3], [13, 3], [10, 4], [11, 4], [12, 4], [13, 4], [11, 5], [12, 5]] },
  hoe: { handle: diag(3, 13, 9), pts: [[8, 2], [9, 2], [10, 2], [11, 2], [12, 2], [8, 3], [12, 3]] },
  sword: { handle: [[3, 13], [4, 12]], pts: [...diag(5, 11, 9), ...diag(6, 11, 9), [3, 10], [4, 11], [5, 12], [6, 13]] },
};
const toolIcon = (type: HeadType, head: Tint): Painter => layered([{ pts: HEADS[type].handle, col: HANDLE }, { pts: HEADS[type].pts, col: head, amt: 10 }]);
const ingot = (col: Tint): Painter => layered([
  { pts: rows([[6, 6, 13]]), col: sc(col, 1.15) }, { pts: rows([[7, 5, 12], [8, 4, 11]]), col }, { pts: rows([[9, 3, 10], [10, 3, 10]]), col: sc(col, 0.72) },
]);
const MATERIAL_COLORS: Tint[] = [[160, 130, 80], [125, 125, 125], [216, 216, 216], [252, 238, 75], [93, 219, 213]];
const ITEM_PAINTERS: Record<string, Painter> = {
  item_stick: layered([{ pts: [...diag(3, 13, 10), ...diag(4, 13, 9)], col: HANDLE }]),
  item_coal: layered([{ pts: blob(8, 9, 5, 4), col: [38, 38, 38], amt: 14 }, { pts: [[6, 7], [10, 8], [7, 11]], col: [90, 90, 90] }]),
  item_iron_ingot: ingot([216, 216, 216]), item_gold_ingot: ingot([252, 232, 70]),
  item_diamond: layered([{ pts: rows([[3, 7, 8], [4, 6, 9], [5, 5, 10], [6, 4, 11], [7, 3, 12], [8, 4, 11], [9, 5, 10], [10, 6, 9], [11, 7, 8]]), col: [93, 219, 213], amt: 10 }, { pts: rows([[4, 7, 8], [5, 6, 8]]), col: [200, 255, 250] }]),
  item_redstone: layered([{ pts: blob(8, 11, 6, 3), col: [190, 20, 20], amt: 25 }, { pts: [[6, 10], [9, 11], [11, 10]], col: [255, 80, 60] }]),
  item_lapis_lazuli: layered([{ pts: blob(8, 9, 5, 4), col: [38, 80, 190], amt: 14 }, { pts: [[6, 7], [10, 9]], col: [120, 160, 240] }]),
  item_apple: layered([{ pts: blob(8, 9, 5, 5), col: [200, 30, 30], amt: 14 }, { pts: [[6, 7], [7, 7]], col: [250, 150, 140] }, { pts: [[8, 3], [8, 4], [8, 5]], col: HANDLE }, { pts: [[9, 3], [10, 3], [10, 4]], col: [60, 150, 50] }]),
  item_bread: layered([{ pts: blob(8, 9, 6, 3.5), col: [190, 140, 70], amt: 10 }, { pts: rows([[7, 4, 11]]), col: [150, 100, 45] }, { pts: [[6, 8], [9, 8]], col: [230, 190, 120] }]),
};
TOOL_MATERIALS.forEach((m, mi) => { for (const t of ['pickaxe', 'axe', 'shovel', 'sword', 'hoe'] as HeadType[]) ITEM_PAINTERS[`item_${m.key}_${t}`] = toolIcon(t, MATERIAL_COLORS[mi]); });
const wheatStage = (stage: number): Painter => (x, y, r) => {
  if (![1, 4, 7, 10, 13].includes(x) && ![2, 5, 8, 11, 14].includes(x)) return CLEAR;
  const h = 3 + stage * 1.7 + (cellHash(x, 5) * 2 - 1);
  if (y < 16 - h) return CLEAR;
  const t = stage / 7;
  return noisy([Math.round(70 + t * 150), Math.round(150 - t * 15), Math.round(40 - t * 10)] as Tint, 14, r);
};
const meat = (base: Tint, mark: Tint, bone: Tint): Painter => layered([
  { pts: blob(8, 9, 5, 4), col: base, amt: 10 }, { pts: [[6, 8], [9, 10], [7, 11], [10, 8]], col: mark, amt: 6 }, { pts: [[3, 13], [4, 12], [2, 14]], col: bone, amt: 4 },
]);
const bevel = (base: Tint, edge: number): Painter => (x, y, r) => noisy(base, 5, r, x === 0 || y === 0 || x === 15 || y === 15 ? -edge : x === 1 || y === 1 ? edge / 2 : 0);
Object.assign(PAINTERS, ITEM_PAINTERS, {
  torch: (x: number, y: number, r: () => number) => (x === 7 || x === 8) ? (y >= 6 && y <= 7 ? noisy(y === 6 ? [255, 220, 90] : [255, 150, 40], 10, r) : y >= 8 ? noisy([128, 90, 48], 10, r) : CLEAR) : CLEAR,
  glass: (x: number, y: number, r: () => number): RGBA => (x === 0 || y === 0 || x === 15 || y === 15 ? noisy([205, 230, 238], 8, r) : (x + y === 5 || x + y === 6 || x + y === 11 ? [235, 247, 252, 255] : CLEAR)),
  furnace_top: (x: number, y: number, r: () => number) => noisy([112, 112, 112], 8, r, x === 0 || y === 0 || x === 15 || y === 15 ? -30 : 0),
  furnace_front: (x: number, y: number, r: () => number) => ((x >= 4 && x <= 11 && y >= 8 && y <= 13) ? noisy([34, 34, 34], 6, r, y === 8 ? 12 : 0) : (x >= 5 && x <= 10 && y >= 3 && y <= 4) ? noisy([50, 50, 50], 5, r) : noisy([125, 125, 125], 14, r, x === 0 || x === 15 ? -22 : 0)),
  furnace_front_lit: (x: number, y: number, r: () => number) => ((x >= 4 && x <= 11 && y >= 8 && y <= 13) ? (y >= 11 ? noisy([255, 205, 70], 15, r) : noisy([226, 110, 28], 20, r)) : (x >= 5 && x <= 10 && y >= 3 && y <= 4) ? noisy([50, 50, 50], 5, r) : noisy([125, 125, 125], 14, r, x === 0 || x === 15 ? -22 : 0)),
  chest_top: (x: number, y: number, r: () => number) => noisy([160, 116, 56], 7, r, x === 0 || y === 0 || x === 15 || y === 15 ? -40 : x === 1 || y === 1 ? -12 : 0),
  chest_side: (x: number, y: number, r: () => number) => ((x === 7 || x === 8) && y >= 5 && y <= 8) ? noisy([205, 205, 200], 6, r) : noisy([160, 116, 56], 7, r, y === 5 || y === 6 ? -45 : x === 0 || x === 15 || y === 0 || y === 15 ? -35 : 0),
  ladder: (x: number, y: number, r: () => number) => ([2, 3, 12, 13].includes(x) || (y % 4 === 1 && x >= 4 && x <= 11) ? noisy([128, 90, 48], 9, r) : CLEAR),
  door_lower: (x: number, y: number, r: () => number) => (x === 0 || x === 15 || y === 0 || y === 15 ? noisy([105, 75, 38], 6, r) : x === 12 && (y === 8 || y === 9) ? noisy([190, 190, 185], 5, r) : (x >= 3 && x <= 12 && y >= 3 && y <= 12 && (x === 3 || x === 12 || y === 3 || y === 12)) ? noisy([128, 92, 48], 6, r) : noisy([158, 118, 62], 7, r)),
  door_upper: (x: number, y: number, r: () => number) => (x === 0 || x === 15 || y === 0 || y === 15 ? noisy([105, 75, 38], 6, r) : x >= 4 && x <= 11 && y >= 3 && y <= 8 ? noisy([150, 190, 210], 8, r, (x === 7 || y === 5) ? -50 : 0) : noisy([158, 118, 62], 7, r)),
  farmland_top: (x: number, y: number, r: () => number) => noisy([100, 66, 40], 7, r, y % 4 === 0 ? -22 : 0),
  farmland_wet_top: (x: number, y: number, r: () => number) => noisy([62, 40, 26], 6, r, y % 4 === 0 ? -16 : 0),
  sapling: (x: number, y: number, r: () => number) => ((x === 7 || x === 8) && y >= 9 ? noisy([110, 80, 44], 8, r) : (x >= 4 && x <= 11 && y >= 3 && y <= 9 && (x - 7.5) ** 2 + (y - 6) ** 2 < 13) ? noisy([54, 140, 44], 18, r) : CLEAR),
  item_wooden_door: (x: number, y: number, r: () => number) => (x >= 4 && x <= 11 && y >= 1 && y <= 14 ? (x === 10 && y === 8 ? noisy([200, 200, 195], 5, r) : noisy([150, 108, 56], 8, r, x === 4 || x === 11 || y === 1 || y === 14 ? -30 : 0)) : CLEAR),
  item_wheat_seeds: (x: number, y: number, r: () => number) => (cellHash(x >> 1, y >> 1) < 0.22 && x > 2 && x < 13 && y > 5 && y < 14 ? noisy([90, 140, 50], 14, r) : CLEAR),
  item_wheat: (x: number, y: number, r: () => number) => ([5, 8, 11].some((c) => Math.abs(x - c - (14 - y) * 0.15) < 0.9) && y >= 2 ? noisy(y < 7 ? [214, 180, 70] : [150, 125, 55], 14, r) : CLEAR),
  wool: (x: number, y: number, r: () => number) => noisy([238, 235, 226], 9, r, cellHash(x >> 1, y >> 1) < 0.22 ? -16 : 0),
  item_raw_beef: meat([198, 70, 76], [232, 150, 150], [236, 232, 220]), item_cooked_beef: meat([138, 78, 44], [96, 54, 30], [236, 232, 220]),
  item_raw_porkchop: meat([236, 150, 156], [250, 206, 208], [236, 232, 220]), item_cooked_porkchop: meat([190, 120, 78], [138, 82, 50], [236, 232, 220]),
  item_raw_mutton: meat([176, 62, 70], [214, 120, 124], [236, 232, 220]), item_cooked_mutton: meat([128, 72, 42], [88, 50, 28], [236, 232, 220]),
  item_raw_chicken: meat([240, 196, 174], [252, 226, 210], [236, 232, 220]), item_cooked_chicken: meat([206, 144, 70], [150, 96, 44], [236, 232, 220]),
  item_leather: layered([{ pts: rows([[4, 4, 11], [5, 3, 12], [6, 3, 12], [7, 3, 12], [8, 3, 12], [9, 3, 12], [10, 3, 12], [11, 4, 11]]), col: [150, 96, 54], amt: 12 }, { pts: [[5, 5], [5, 9], [10, 5], [10, 9], [7, 7], [8, 8]], col: [108, 66, 36] }]),
  item_feather: layered([{ pts: diag(3, 13, 10), col: [220, 218, 210] }, { pts: [...diag(5, 13, 8), ...diag(4, 11, 7)], col: [246, 244, 238], amt: 6 }, { pts: [[11, 4], [12, 3], [12, 5]], col: [200, 198, 190] }]),
  bed_top_foot: (x: number, y: number, r: () => number) => noisy([164, 58, 56], 7, r, x === 0 || x === 15 || y === 15 ? -26 : (x + y) % 5 === 0 ? 10 : 0),
  bed_top_head: (x: number, y: number, r: () => number) => (y < 7 ? noisy([238, 232, 216], 6, r, x === 0 || x === 15 || y === 0 ? -22 : 0) : noisy([164, 58, 56], 7, r, x === 0 || x === 15 ? -26 : (x + y) % 5 === 0 ? 10 : 0)),
  bed_side: (x: number, y: number, r: () => number) => (y < 6 ? noisy([164, 58, 56], 7, r, y === 5 ? -20 : 0) : noisy([158, 122, 72], 7, r, y === 6 ? -26 : 0)),
  item_shears: layered([{ pts: diag(4, 12, 8), col: [208, 210, 216], amt: 6 }, { pts: Array.from({ length: 8 }, (_, i) => [4 + i, 4 + i] as [number, number]), col: [176, 178, 186], amt: 6 }, { pts: [[2, 13], [3, 14], [2, 14], [3, 13], [2, 3], [3, 2], [2, 2], [3, 3]], col: [190, 62, 50], amt: 8 }]),
  item_bed: layered([{ pts: rows([[5, 2, 5], [6, 2, 5]]), col: [238, 232, 216], amt: 5 }, { pts: rows([[5, 6, 13], [6, 6, 13], [7, 2, 13], [8, 2, 13]]), col: [164, 58, 56], amt: 8 }, { pts: rows([[9, 2, 3], [9, 12, 13], [10, 2, 3], [10, 12, 13]]), col: [120, 88, 48], amt: 5 }]),
  item_egg: layered([{ pts: blob(8, 9, 4, 5), col: [238, 228, 204], amt: 7 }, { pts: [[7, 7], [9, 10], [6, 11], [10, 8]], col: [200, 176, 140], amt: 5 }]),
  iron_block: bevel([222, 222, 222], 28), gold_block: bevel([250, 224, 70], 34), diamond_block: bevel([98, 222, 214], 36),
  coal_block: bevel([28, 28, 30], 14), redstone_block: bevel([172, 22, 22], 34), lapis_block: bevel([40, 82, 182], 30),
  crafting_table_top: (x: number, y: number, r: () => number) => noisy([150, 112, 62], 6, r, x % 5 === 0 || y % 5 === 0 ? -35 : 0),
  crafting_table_side: (x: number, y: number, r: () => number) => (y < 3 ? noisy([95, 68, 38], 6, r) : noisy([157, 125, 75], 7, r, (x + y) % 6 === 0 ? -30 : y % 4 === 3 ? -18 : 0)),
});

for (let i = 0; i < 8; i++) PAINTERS[`wheat_${i}`] = wheatStage(i);
const ARMOR_COLORS: Tint[] = [[150, 96, 54], [214, 214, 220], [250, 222, 72], [96, 220, 214]];
const ARMOR_SHAPES: [number, number, number][][] = [
  [[3, 4, 11], [4, 3, 12], [5, 3, 12], [6, 3, 12], [7, 3, 12], [8, 3, 5], [8, 10, 12], [9, 3, 5], [9, 10, 12]],                                   // helmet
  [[3, 3, 5], [3, 10, 12], [4, 2, 13], [5, 3, 12], [6, 4, 11], [7, 4, 11], [8, 4, 11], [9, 4, 11], [10, 4, 11], [11, 4, 11], [12, 4, 11]],         // chestplate
  [[3, 4, 11], [4, 4, 11], [5, 4, 11], [6, 4, 11], [7, 4, 7], [7, 8, 11], [8, 4, 7], [8, 8, 11], [9, 4, 7], [9, 8, 11], [10, 4, 7], [10, 8, 11], [11, 4, 6], [11, 9, 11]], // leggings
  [[6, 3, 6], [7, 3, 6], [8, 3, 6], [9, 3, 6], [10, 2, 7], [11, 2, 7], [6, 9, 12], [7, 9, 12], [8, 9, 12], [9, 9, 12], [10, 9, 13], [11, 9, 13]],   // boots
];
ARMOR_MATERIALS.forEach((m, mi) => ARMOR_SLOTS.forEach((slot, si) => {
  const shape = ARMOR_SHAPES[si];
  PAINTERS[`item_${m.key}_${slot}`] = layered([{ pts: rows(shape), col: ARMOR_COLORS[mi], amt: 9 }, { pts: rows(shape.slice(-2).map(([y, a, b]) => [y, a, b] as [number, number, number])), col: sc(ARMOR_COLORS[mi], 0.72), amt: 6 }, { pts: [[shape[1][1] + 1, shape[1][0]]], col: sc(ARMOR_COLORS[mi], 1.25), amt: 4 }]);
}));
PAINTERS.item_tattered_cloth = layered([{ pts: rows([[4, 4, 11], [5, 3, 12], [6, 3, 12], [7, 3, 12], [8, 3, 12], [9, 4, 12], [10, 5, 11], [11, 5, 9]]), col: [128, 104, 80], amt: 12 }, { pts: [[5, 6], [8, 9], [7, 4], [10, 7]], col: [92, 72, 54], amt: 6 }]);
PAINTERS.item_flint = layered([{ pts: rows([[5, 7, 9], [6, 6, 10], [7, 5, 11], [8, 5, 11], [9, 4, 11], [10, 4, 10], [11, 6, 9]]), col: [74, 78, 86], amt: 10 }, { pts: [[7, 7], [8, 6], [9, 9], [6, 10]], col: [128, 134, 144], amt: 5 }]);
PAINTERS.item_bow = layered([{ pts: [[9, 2], [10, 2], [11, 3], [12, 4], [13, 5], [13, 6], [14, 7], [14, 8], [13, 9], [13, 10], [12, 11], [11, 12], [10, 13], [9, 13], [10, 3], [12, 5], [13, 7], [13, 8], [12, 10], [10, 12]], col: [142, 100, 56], amt: 10 }, { pts: Array.from({ length: 10 }, (_, i) => [8, 3 + i] as [number, number]), col: [226, 226, 232], amt: 5 }, { pts: [[13, 7], [13, 8]], col: [92, 62, 34], amt: 5 }]);
PAINTERS.item_arrow = layered([{ pts: diag(3, 13, 10), col: [138, 106, 66], amt: 7 }, { pts: [[12, 3], [13, 3], [13, 4], [14, 2], [12, 2]], col: [96, 102, 112], amt: 8 }, { pts: [[2, 12], [3, 12], [4, 14], [4, 13], [1, 13], [3, 15]], col: [236, 234, 226], amt: 6 }]);
PAINTERS.item_silk_thread = layered([{ pts: [...diag(3, 12, 10), ...diag(4, 12, 9)], col: [226, 226, 232], amt: 6 }, { pts: [[3, 13], [4, 13], [12, 3], [13, 3]], col: [190, 192, 200] }]);

export interface Atlas { texture: THREE.CanvasTexture; uv: (name: string) => UVRect; canvas: HTMLCanvasElement }

export function buildAtlas(): Atlas {
  const tiles: { name: string; base: string; tint: Tint }[] = [];
  const names = [...blockTextureNames(), ...itemIconNames()];
  for (const name of names) {
    if (TINTED.has(name)) TINTS.forEach((t, i) => tiles.push({ name: `${name}#${i}`, base: name, tint: t }));
    else tiles.push({ name, base: name, tint: [255, 255, 255] });
  }
  const rows = Math.ceil(tiles.length / ATLAS_COLS);
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * TILE;
  canvas.height = rows * TILE;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(TILE, TILE);
  const rects = new Map<string, UVRect>();
  const inset = 0.0004;

  tiles.forEach(({ name, base, tint }, i) => {
    const painter = PAINTERS[base] ?? (() => [255, 0, 255, 255] as RGBA); // missing texture = magenta
    const r = rng(i * 9973 + 17);
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const [R, G, B, A] = painter(x, y, r, tint);
      const o = (y * TILE + x) * 4;
      img.data[o] = R; img.data[o + 1] = G; img.data[o + 2] = B; img.data[o + 3] = A;
    }
    const col = i % ATLAS_COLS, row = Math.floor(i / ATLAS_COLS);
    ctx.putImageData(img, col * TILE, row * TILE);
    rects.set(name, [col / ATLAS_COLS + inset, 1 - (row + 1) / rows + inset, (col + 1) / ATLAS_COLS - inset, 1 - row / rows - inset]);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  return { texture, canvas, uv: (n) => rects.get(n) ?? rects.get(n + '#0') ?? [0, 0, 0, 0] };
}
